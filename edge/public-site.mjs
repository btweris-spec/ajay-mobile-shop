// Independent storefront. Mirror public data only. The existing origin remains
// authoritative for owner authentication, catalog writes and download accounting.
import {DurableObject} from "cloudflare:workers";
import {put,read} from "./context.mjs";
import {isCatalog} from "./.runtime/lib/catalog-format";
import {getAppRelease,getReleaseUrl} from "./.runtime/lib/app-release";
import seed from "./.runtime/data/compatibility.json";

const host="https://rajmobile.shop";
const staging="https://combo-solution.btweris.workers.dev";
const catalog="/api/catalog";
const revision=catalog+"/revision";
const events=catalog+"/events";
const headers={"Cache-Control":"no-store","X-Combo-Site":"cloudflare","Content-Type":"application/json"};
const error=status=>Response.json({error:"Unavailable"},{status,headers});
const first={catalog:seed,revision:40,updatedAt:"2026-12-28T12:50:23.536Z"};
const marker="X-Combo-Public-Read";

async function fromOrigin(path){
  const response=await fetch(host+path,{headers:{Accept:"application/json",[marker]:"1"},
    cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(5500)});
  if(!response.ok||!response.headers.get("content-type")?.includes("application/json")||
     Number(response.headers.get("content-length"))>8*1024*1024) throw Error("Public source unavailable");
  const value=await response.json();
  if(!Number.isSafeInteger(value.revision)||value.revision<1||!Number.isFinite(Date.parse(value.updatedAt))) throw Error("Invalid revision");
  return value;
}
export class Shop extends DurableObject{
  constructor(ctx,env){
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS documents(name TEXT,pos INTEGER,chunk BLOB NOT NULL,PRIMARY KEY(name,pos))");
    this.data=read(this.sql,"public")||first;
    this.status={autoSync:true,lastSourceCheck:null,lastSourceSuccess:null,sourceAvailable:false};
    this.checked=0;
  }
  async refresh(){
    try{
      const info=await fromOrigin(revision);
      if(info.revision<this.data.revision)throw Error("Older copy");
      if(!this.confirmed||info.revision!==this.data.revision){
        const s=await fromOrigin(catalog);
        if(s.revision<info.revision||!isCatalog(s.catalog)||!s.catalog.categories.length)throw Error("Catalog unavailable");
        const next={catalog:s.catalog,revision:s.revision,updatedAt:s.updatedAt};
        if(!read(this.sql,"public")||next.revision!==this.data.revision){
          this.ctx.storage.transactionSync(()=>put(this.sql,"public",next));
        }
        this.confirmed=true;
        this.data=next;
        this.cached=null;
      }
      this.status={autoSync:!!info.autoSync,lastSourceCheck:info.lastSourceCheck??null,
        lastSourceSuccess:info.lastSourceSuccess??null,sourceAvailable:!!info.sourceAvailable};
      this.healthy=true;
    }catch{
      this.healthy=false;
      this.status={...this.status,lastSourceCheck:new Date().toISOString(),sourceAvailable:false};
    }
    this.checked=Date.now();
  }
  async sync(){
    if(this.checked&&Date.now()-this.checked<10000)return;
    if(!this.active) this.active=this.refresh().finally(()=>{this.active=null;});
    await this.active;
  }
  signal(){return JSON.stringify({revision:this.data.revision,delayed:!this.status.sourceAvailable});}
  async alarm(){
    const clients=this.ctx.getWebSockets();
    if(!clients.length)return;
    await this.ctx.storage.setAlarm(Date.now()+30000);
    await this.sync();
    const payload=this.signal();
    for(const ws of clients){try{ws.send(payload);}catch{}}
  }
  webSocketMessage(ws){ws.close(1008,"Read only");}
  webSocketClose(ws){ws.close(1000,"Closing");}
  webSocketError(ws){ws.close(1011,"Disconnected");}
  async fetch(request){
    const u=new URL(request.url);
    if(u.pathname===events){
      if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket"||request.headers.get("Origin")!==u.origin)return error(403);
      const [client,server]=Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      if(!(await this.ctx.storage.getAlarm()))await this.ctx.storage.setAlarm(Date.now()+30000);
      server.send(this.signal());
      return new Response(null,{status:101,webSocket:client});
    }
    await this.sync();
    const h={...headers,"X-Combo-Catalog":this.healthy?"synced":"saved"};
    if(u.pathname===revision){
      const {revision,updatedAt}=this.data;
      return Response.json({revision,updatedAt,...this.status},{headers:h});
    }
    return new Response(this.cached??=JSON.stringify(this.data),{headers:h});
  }
}
async function release(request,path){
  try{
    const current=await getAppRelease();
    if(path==="/api/app/latest-manifest")return Response.json(current.manifest,{headers});
    const h=new Headers({"Accept-Encoding":"identity","User-Agent":"ComboSolution"});
    const range=request.headers.get("range");
    if(range&&/^bytes=(?:\d+-\d*|-\d+)$/.test(range)){
      h.set("Range",range);
      if(request.headers.has("if-range"))h.set("If-Range",request.headers.get("if-range"));
    }
    const file=await fetch(await getReleaseUrl(current),{method:request.method,headers:h,redirect:"follow",signal:request.signal});
    if(![200,206,416].includes(file.status)||file.headers.get("content-type")?.includes("text/html"))return error(503);
    const out=new Headers({"Cache-Control":"no-store","Content-Type":"application/vnd.android.package-archive",
      "X-Content-Type-Options":"nosniff","Content-Disposition":'attachment; filename="'+current.manifest.fileName+'"'});
    for(const key of ["content-length","content-range","accept-ranges","etag","last-modified"])
      if(file.headers.has(key))out.set(key,file.headers.get(key));
    return new Response(file.body,{status:file.status,headers:out});
  }catch{return error(503);}
}
const site={
  async fetch(request,env){
    const u=new URL(request.url);
    if(u.protocol==="http:"&&u.hostname==="rajmobile.shop")return Response.redirect(host+u.pathname+u.search,308);
    if(![host,staging].includes(u.origin))return error(404);
    const path=u.pathname;
    if([catalog,revision,events].includes(path)&&request.method==="GET"){
      if(u.origin===host&&path!==events&&request.headers.get(marker)==="1"){
        return fetch(host+path,{headers:{Accept:"application/json"},redirect:"manual",cache:"no-store"});
      }
      const stub=env.SHOP.get(env.SHOP.idFromName("public-catalog-v1"));
      const safe=new Headers();
      if(path===events){
        if(request.headers.get("origin")!==u.origin||request.headers.get("upgrade")?.toLowerCase()!=="websocket")return error(403);
        safe.set("Upgrade","websocket");safe.set("Origin",u.origin);
      }
      return stub.fetch(new Request(u.origin+path,{headers:safe}));
    }
    const apk=["/api/app/latest-manifest","/api/app/latest"].includes(path)&&["GET","HEAD"].includes(request.method);
    if(u.origin===host&&(path.startsWith("/api/admin/")||path==="/api/app/first-open"||apk)){
      // Never cache private responses or replay POST/PUT. Use the same hostname and origin TLS.
      try{
        const result=await fetch(request,{redirect:"manual",cache:"no-store"});
        if(!apk||result.status<500)return result;
        await result.body?.cancel();
      }catch{if(!apk)return error(503);}
    }
    if(apk)return release(request,path);
    return error(404);
  }
};
export default site;
