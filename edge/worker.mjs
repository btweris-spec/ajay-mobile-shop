import {DurableObject} from "cloudflare:workers";
import {context,read} from "./context.mjs";
import {Catalog} from "./catalog.mjs";
import {importOnce,liveFor,local} from "./import.mjs";
import * as revision from "./.runtime/app/api/catalog/revision/route";
import * as login from "./.runtime/app/api/admin/login/route";
import * as logout from "./.runtime/app/api/admin/logout/route";
import * as catalog from "./.runtime/app/api/admin/catalog/route";
import * as backup from "./.runtime/app/api/admin/backup/route";
import * as sync from "./.runtime/app/api/admin/sync/route";
import * as downloads from "./.runtime/app/api/admin/downloads/route";
import * as open from "./.runtime/app/api/app/first-open/route";
import * as latest from "./.runtime/app/api/app/latest/route";
import * as manifest from "./.runtime/app/api/app/latest-manifest/route";

const routes=new Map([
  ["/api/catalog/revision",revision],["/api/admin/login",login],["/api/admin/logout",logout],
  ["/api/admin/catalog",catalog],["/api/admin/backup",backup],["/api/admin/sync",sync],
  ["/api/admin/downloads",downloads],["/api/app/first-open",open],["/api/app/latest",latest],
  ["/api/app/latest-manifest",manifest]
]);
const fail=status=>Response.json({error:status===503?"Service temporarily unavailable.":"Request not available."},
  {status,headers:{"Cache-Control":"no-store"}});
function limited(request,limit){
  if(!request.body) return request;
  let size=0;
  const body=request.body.pipeThrough(new TransformStream({transform(chunk,c){
    size+=chunk.byteLength;
    if(size>limit) throw Error("Body too large");
    c.enqueue(chunk);
  }}));
  return new Request(request,{body});
}
function cookies(request){
  const all=(request.headers.get("cookie")||"").split(/;\s*/);
  request.cookies={get(name){
    const pair=all.find(x=>x.startsWith(name+"="));
    return pair?{value:pair.slice(name.length+1)}:undefined;
  }};
  return request;
}

export class Shop extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.storage=ctx.storage;
    this.sql=this.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS documents(name TEXT,pos INTEGER,chunk BLOB NOT NULL,PRIMARY KEY(name,pos));"+
      "CREATE TABLE IF NOT EXISTS totals(day TEXT PRIMARY KEY,downloads INTEGER DEFAULT 0,instagram INTEGER DEFAULT 0,updates INTEGER DEFAULT 0,opens INTEGER DEFAULT 0);"+
      "CREATE TABLE IF NOT EXISTS receipts(digest TEXT PRIMARY KEY);");
    this.load();
  }
  load(){
    this.live=this.env.SERVE==="live"||this.env.SERVE==="handover";
    this.sessionKey=read(this.sql,"session");
    this.catalog=new Catalog(this);
  }
  // The same singleton handles readiness and the one-shot commit. Never forward to a
  // stale origin on storage errors or once a verified owner and snapshot are present.
  ready(){
    const committed=!!read(this.sql,"commit");
    if(committed!==!!this.sessionKey) throw Error("Incomplete store");
    return committed;
  }
  async arm(){
    if(!this.live||!this.sessionKey||this.env.SYNC==="off") return;
    if(!(await this.storage.getAlarm())) await this.storage.setAlarm(Date.now()+1000);
    this.armed=true;
  }
  async alarm(){
    if(!this.live||!this.sessionKey||this.env.SYNC==="off") return;
    await this.storage.setAlarm(Date.now()+30000);
    await this.catalog.sync();
    this.notify();
  }
  signal(){
    return JSON.stringify({revision:this.catalog.read().revision,delayed:!!this.catalog.status().error});
  }
  notify(){
    const notice=this.signal();
    for(const socket of this.ctx.getWebSockets()){
      try{socket.send(notice);}catch{ /* Connection closed while a check was running. */ }
    }
  }
  webSocketMessage(ws){ws.close(1008,"Read only");}
  webSocketClose(ws,code,reason){ws.close(code===1005||code===1006?1000:code,reason);}
  webSocketError(ws){ws.close(1011,"Disconnected");}
  subscribe(request,url){
    if(request.method!=="GET"||request.headers.get("upgrade")?.toLowerCase()!=="websocket"||
       !this.live||request.headers.get("origin")!==url.origin) return fail(403);
    const [client,server]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.send(this.signal());
    return new Response(null,{status:101,webSocket:client});
  }
  async dispatch(request){
    const url=new URL(request.url);
    const path=url.pathname;
    if(path==="/api/_transfer") return importOnce(request,this);
    if(!this.sessionKey) return fail(503);
    if(this.live&&!this.armed) await this.arm();
    if(path==="/api/catalog/events") return this.subscribe(request,url);
    if(path==="/api/catalog"&&request.method==="GET")
      return new Response(this.catalog.publicJson(),{headers:{"X-Catalog-Revision":String(this.catalog.read().revision),"Content-Type":"application/json","Cache-Control":"no-store"}});
    const handlers=routes.get(path);
    if(!handlers) return fail(404);
    if(!["GET","POST","PUT","HEAD"].includes(request.method)||!handlers[request.method]) return fail(405);
    // Preview supports sign-in and readback without changing the owner's data.
    if(!this.live&&!["GET","HEAD"].includes(request.method)&&
       !(request.method==="POST"&&[login,logout].includes(handlers))) return fail(409);
    if(path.startsWith("/api/admin/")){
      if(request.method!=="GET"&&request.headers.get("origin")!==url.origin) return fail(403);
      request=limited(request,handlers===login?4096:10*1024*1024);
    }
    const response=await handlers[request.method](cookies(request));
    if(response.ok&&request.method!=="GET"&&[catalog,sync,backup].includes(handlers)) this.notify();
    if(path.startsWith("/api/admin/")) response.headers.set("Cache-Control","private, no-store");
    return response;
  }
  async fetch(request){
    try{return await context.run(this,()=>this.dispatch(request));}
    catch{return fail(503);}
  }
}
const worker={
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    if(!url.pathname.startsWith("/api/")) return fail(404);
    if(env.SERVE==="live"&&!liveFor(env,url)) return fail(404);
    if(env.SERVE==="preview"&&!local(url)&&url.origin!==env.TRANSFER_ORIGIN) return fail(404);
    const switching=env.SERVE==="handover";
    const importing=url.pathname==="/api/_transfer";
    if(switching && (importing ? url.origin!==env.TRANSFER_ORIGIN : url.origin!=="https://rajmobile.shop")) return fail(404);
    if(!["live","preview","handover"].includes(env.SERVE)||!/^shop-[a-z0-9-]{1,40}$/.test(env.STORE_ID||"")) return fail(503);
    if(importing&&!switching&&env.SERVE!=="preview") return fail(404);
    const headers=new Headers(request.headers);
    headers.set("x-forwarded-for",request.headers.get("cf-connecting-ip")||"unknown");
    headers.set("x-forwarded-host",url.host);
    headers.set("x-forwarded-proto",url.protocol.slice(0,-1));
    if(!url.pathname.startsWith("/api/admin/")) headers.delete("cookie");
    if(url.pathname!=="/api/_transfer") headers.delete("authorization");
    const stub=env.SHOP.get(env.SHOP.idFromName(env.STORE_ID));
    if(switching&&!importing){
      let ready;
      try{ready=await stub.ready();}catch{return fail(503);}
      if(!ready){
        if(url.pathname==="/api/catalog/events") return fail(503);
        const existing=await fetch(request,{redirect:"manual"});
        const out=new Response(existing.body,existing);
        out.headers.set("X-Combo-Stage","origin");
        return out;
      }
    }
    // Coalesce only public reads at the edge. Never cache APK transfers or any admin traffic.
    const rev=url.searchParams.get("revision")||"";
    const cacheable=request.method==="GET"&&env.SERVE==="live"&&!url.searchParams.has("fresh")&&
      (!rev||/^\d{1,12}$/.test(rev))&&
      ["/api/catalog","/api/catalog/revision"].includes(url.pathname)&&!local(url);
    const key=cacheable?new Request(url.origin+url.pathname+"?store="+env.STORE_ID+"&revision="+rev):null;
    if(key){
      const hit=await caches.default.match(key);
      if(hit) return new Response(hit.body,{headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    }
    const response=await stub.fetch(new Request(request,{headers}));
    if(switching&&!importing&&url.pathname==="/api/catalog/revision"){
      const out=new Response(response.body,response);
      out.headers.set("X-Combo-Stage","verified");
      return out;
    }
    if(key&&response.ok&&(!rev||response.headers.get("X-Catalog-Revision")===rev)){
      const cached=new Response(response.clone().body,{headers:{"Content-Type":"application/json","Cache-Control":"public,max-age=5"}});
      ctx.waitUntil(caches.default.put(key,cached).catch(()=>{}));
    }
    return response;
  }
};

export default worker;
