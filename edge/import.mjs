// A short-lived, destination-bound transfer. No export route is ever exposed by the old site.
// Disable imports by removing the transfer bindings. A committed store cannot be overwritten.
import {createHash,randomBytes,timingSafeEqual} from "node:crypto";
import {gmailAddress,verifierFormat} from "./.runtime/lib/owner-password";
import {checkCatalog} from "./catalog.mjs";
import {put,read} from "./context.mjs";
const sha=value=>createHash("sha256").update(value).digest("hex");
const count=n=>Number.isSafeInteger(n)&&n>=0;
const reject=status=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
const names=["catalog","source","owner","started","release"];
export const local=url=>url.protocol==="http:"&&["127.0.0.1","localhost"].includes(url.hostname);
export const liveFor=(env,url)=>env.SERVE==="live"&&(url.origin==="https://rajmobile.shop" || local(url));

function validate(s){
  checkCatalog(s.catalog,s.source);
  if(s.format!==1 || !gmailAddress(s.owner.email) || gmailAddress(s.owner.email)!==s.owner.email ||
    !verifierFormat.test(s.owner.verifier) || !count(s.owner.revision) ||
    !count(s.started)||!s.started||!Object.hasOwn(s,"release")||
    !Array.isArray(s.totals)||!Array.isArray(s.receipts) ||
    s.totals.some(t=>!/^\d{4}-\d{2}-\d{2}$/.test(t.day)||![t.downloads,t.updates,t.instagram,t.opens].every(count)||
      t.updates+t.instagram>t.downloads)||
    s.receipts.some(d=>!/^[0-9a-f]{64}$/.test(d))||
    s.totals.reduce((sum,t)=>sum+t.opens,0)!==s.receipts.length) throw Error("Incomplete transfer");
}
export async function importOnce(request,current){
  const {env,sql,storage}=current;
  const url=new URL(request.url);
  const pin=env.TRANSFER_SHA256||"";
  const token=request.headers.get("Authorization")||"";
  const expires=Date.parse(env.TRANSFER_UNTIL);
  if(!["preview","handover"].includes(env.SERVE)||request.method!=="POST"||request.headers.has("Origin")||
     url.origin!==env.TRANSFER_ORIGIN||!(local(url)||(url.protocol==="https:"&&url.hostname.endsWith(".workers.dev")))||
     !Number.isFinite(expires)||expires<Date.now()||expires>Date.now()+3600000||
     !/^[0-9a-f]{64}$/.test(pin)||!/^Bearer [0-9a-f]{64}$/.test(token)||
     !timingSafeEqual(Buffer.from(sha(token.slice(7))),Buffer.from(pin))) return reject(404);
  const n=Number(request.headers.get("content-length"));
  if(!Number.isSafeInteger(n)||n<=0||n>20*1024*1024) return reject(413);
  const bytes=await request.arrayBuffer();
  if(bytes.byteLength!==n || sha(Buffer.from(bytes))!==request.headers.get("X-Transfer-Digest")) return reject(400);
  // Nothing below this check yields before the transaction completes.
  if(read(sql,"commit") || read(sql,"owner") || read(sql,"catalog")) return reject(409);
  try{
    const s=JSON.parse(Buffer.from(bytes).toString());
    validate(s);
    const digest=sha(Buffer.from(bytes));
    storage.transactionSync(()=>{
      for(const name of names) put(sql,name,s[name]);
      for(const t of s.totals) sql.exec("INSERT INTO totals VALUES (?,?,?,?,?)",t.day,t.downloads,t.instagram,t.updates,t.opens);
      for(const d of s.receipts) sql.exec("INSERT INTO receipts VALUES (?)",d);
      put(sql,"session",randomBytes(32).toString("hex"));
      const restored={format:1};
      for(const name of names) restored[name]=read(sql,name);
      restored.totals=sql.exec("SELECT day,downloads,instagram,updates,opens FROM totals ORDER BY day").toArray();
      restored.receipts=sql.exec("SELECT digest FROM receipts ORDER BY digest").toArray().map(r=>r.digest);
      if(sha(JSON.stringify(restored))!==digest) throw Error("Transfer mismatch");
      put(sql,"commit",{digest,at:Date.now()});
    });
    current.load();
    return Response.json({verified:true,digest,revision:s.catalog.revision,days:s.totals.length,receipts:s.receipts.length},
      {status:201,headers:{"Cache-Control":"private, no-store"}});
  } catch {return reject(422);}
}
