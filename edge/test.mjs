// Only local, temporary SQLite databases and a disposable admin are used here.
import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID,scryptSync} from "node:crypto";
import {mkdtempSync,rmSync,readFileSync,readdirSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {once} from "node:events";
import {createServer} from "node:net";
import {DatabaseSync} from "node:sqlite";
import {setTimeout as sleep} from "node:timers/promises";
import {spawn} from "node:child_process";
import path from "node:path";
import {capture} from "./transfer.cjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const directory=mkdtempSync(path.join(tmpdir(),"combo-worker-"));
const server=createServer();
server.listen(0,"127.0.0.1");
await once(server,"listening");
const port=server.address().port;
await new Promise(resolve=>server.close(resolve));
const origin="http://127.0.0.1:"+port;
const token=randomBytes(32).toString("hex");
const email="test.owner@gmail.com";
const pass=randomBytes(20).toString("hex");
const salt=randomBytes(16);
const verifier="scrypt$"+salt.toString("hex")+"$"+scryptSync(pass,salt,64,{N:32768,r:8,p:1,maxmem:67108864}).toString("hex");
const start=Date.now()-86400000;
const catalog=JSON.parse(readFileSync(process.env.CATALOG_FIXTURE||"src/data/compatibility.json","utf8"));
const snap=catalog.catalog?catalog:{catalog,revision:42,updatedAt:new Date().toISOString()};
const existing=randomUUID();
function fakeData(){
  const name=path.join(directory,"catalog.sqlite");
  const initial=randomBytes(32).toString("hex");
  const db=new DatabaseSync(name);
  db.exec("CREATE TABLE catalog_state(id,catalog_json,revision,updated_at);CREATE TABLE combo_source(id,body,changed_at,summary)");
  db.prepare("INSERT INTO catalog_state VALUES(1,?,?,?)").run(JSON.stringify(snap.catalog),snap.revision,snap.updatedAt);
  db.prepare("INSERT INTO combo_source VALUES(1,?,?,null)").run(JSON.stringify(snap.catalog),snap.updatedAt);
  db.close();
  const acct=new DatabaseSync(name+".owner.sqlite");
  acct.exec("CREATE TABLE owner(id,baseline,verifier,revision)");
  acct.prepare("INSERT INTO owner VALUES(1,?,?,3)").run(sha(initial),verifier);
  acct.close();
  const stats=new DatabaseSync(name+".stats.sqlite");
  stats.exec("PRAGMA journal_mode=WAL;CREATE TABLE totals(day,downloads,instagram,updates,opens);CREATE TABLE receipts(digest);CREATE TABLE tracking(id,started,release_json);");
  stats.prepare("INSERT INTO tracking VALUES(1,?,?)").run(start,JSON.stringify({checked:Date.now(),versions:[]}));
  stats.prepare("INSERT INTO totals VALUES(?,6,2,1,1)").run(new Date(start+19800000).toISOString().slice(0,10));
  stats.prepare("INSERT INTO receipts VALUES(?)").run(Buffer.from(sha(existing),"hex"));
  const payload=capture({RAILWAY_VOLUME_MOUNT_PATH:directory,CATALOG_DB_PATH:name,ADMIN_EMAIL:email,ADMIN_PASSWORD_HASH:initial});
  stats.close();
  assert.equal(payload.owner.revision,3);
  assert.equal(payload.owner.verifier===verifier,true);
  assert.equal(payload.totals[0].downloads,6);
  const folder=readdirSync(directory).find(n=>n.startsWith("pre-cloudflare-"));
  assert.equal(statSync(path.join(directory,folder)).mode&0o777,0o700);
  assert.equal(readdirSync(path.join(directory,folder)).length,3);
  console.log("PASS three protected source backups including WAL and latest owner revision");
  return payload;
}
let worker,log="";
async function stop(){
  if(worker&&worker.exitCode===null&&worker.signalCode===null){worker.kill("SIGTERM");await once(worker,"exit");}
}
async function startWorker(mode){
  await stop();
  const vars={SERVE:mode,TRANSFER_ORIGIN:origin,TRANSFER_UNTIL:new Date(Date.now()+600000).toISOString(),
    STORE_ID:"shop-test",TRANSFER_SHA256:sha(token),SYNC:"off"};
  worker=spawn("edge/node_modules/.bin/wrangler",["dev","--local","--port",String(port),"--ip","127.0.0.1",
    "--persist-to",path.join(directory,"dev"),...Object.entries(vars).flatMap(([k,v])=>["--var",k+":"+v])],
    {env:{...process.env,WRANGLER_SEND_METRICS:"false",WRANGLER_HIDE_BANNER:"true"}});
  worker.stdout.on("data",d=>log+=d);
  worker.stderr.on("data",d=>log+=d);
  for(let i=0;i<160&&!worker.exitCode;i++){
    try{if((await fetch(origin)).status===200) return;}catch{}
    await sleep(150);
  }
  throw Error("Worker startup failed");
}
async function request(route,expected=200,options={}){
  const r=await fetch(origin+route,options);
  assert.equal(r.status,expected,route+" status "+r.status+" expected "+expected);
  return r;
}
const json=async(...args)=>(await request(...args)).json();
const auth=(body,cookie,method="POST")=>({method,headers:{origin,"Content-Type":"application/json",...(cookie?{cookie}:{})},body:JSON.stringify(body)});
const importSnapshot=(data,status,secret=token)=>{
  const body=JSON.stringify(data);
  return request("/api/_transfer",status,{method:"POST",headers:{Authorization:"Bearer "+secret,"X-Transfer-Digest":sha(body)},body});
};
const login=(password,status=200)=>request("/api/admin/login",status,auth({email,password}));
const getCookie=async password=>{
  const r=await login(password);
  const cookie=r.headers.get("set-cookie");
  assert.ok(cookie?.includes("HttpOnly")&&cookie.includes("Secure")&&cookie.includes("SameSite=Strict"));
  return cookie.split(";")[0];
};
const open=receipt=>request("/api/app/first-open",204,{method:"POST",headers:{"content-type":"application/json","x-combo-app":"android"},body:JSON.stringify({receipt})});
try{
  const data=fakeData();
  await startWorker("preview");
  assert.match(await (await request("/")).text(),/Combo Solution/);
  assert.match(await (await request("/admin")).text(),/Catalog Admin/);
  await request("/api/catalog",503);
  await importSnapshot(data,404,"invalid");
  await importSnapshot({...data,receipts:[]},422);
  const record=await (await importSnapshot(data,201)).json();
  assert.equal(record.digest,sha(JSON.stringify(data)));
  await importSnapshot(data,409);
  const initial=await json("/api/catalog");
  assert.equal(initial.revision,snap.revision);
  assert.equal(initial.catalog.categories.length,snap.catalog.categories.length);
  if(process.env.CATALOG_FIXTURE) assert.equal(sha(JSON.stringify(initial.catalog)),sha(JSON.stringify(snap.catalog)));
  await request("/api/admin/catalog",401);
  const preview=await getCookie(pass);
  await request("/api/admin/catalog",409,auth({catalog:snap.catalog,revision:snap.revision},preview,"PUT"));
  await request("/api/app/first-open",409,{method:"POST"});
  console.log("PASS storefront, admin, import digest, replay prevention, read-only preview, catalog",initial.revision);
  await startWorker("live");
  await importSnapshot(data,404);
  await request("/api/admin/downloads",401);
  await request("/api/admin/backup",401);
  await request("/api/admin/login",403,{method:"POST",headers:{origin:"https://invalid.example"}});
  assert.deepEqual(await json("/api/admin/login"),{configured:true});
  await login("incorrect",401);
  const cookie=await getCookie(pass);
  const ses={headers:{cookie}};
  const first=await json("/api/admin/catalog",200,ses);
  assert.equal(sha(JSON.stringify(first.catalog)),sha(JSON.stringify(snap.catalog)));
  const bytes=Buffer.from(await (await request("/api/admin/backup",200,ses)).arrayBuffer());
  assert.equal(bytes.subarray(0,15).toString(),"SQLite format 3");
  assert.ok(!bytes.includes(verifier)&&!bytes.includes(email));
  const edit=structuredClone(first.catalog);
  edit.categories[0].brands[0].models.push("Test model");
  const save=auth({catalog:edit,revision:first.revision},cookie,"PUT");
  await request("/api/admin/catalog",200,save);
  await request("/api/admin/catalog",409,save);
  await request("/api/admin/backup",400,{method:"POST",headers:{origin,cookie},body:"invalid"});
  const restored=await json("/api/admin/backup",200,{method:"POST",headers:{origin,cookie},body:bytes});
  assert.equal(restored.revision,snap.revision+2);
  assert.equal(sha(JSON.stringify(restored.catalog)),sha(JSON.stringify(first.catalog)));
  console.log("PASS authenticated edit, stale writes, private SQLite backup, invalid and valid restore");
  const receipt=randomUUID();
  await open(existing);
  await Promise.all(Array.from({length:5},()=>open(receipt)));
  const stats=await json("/api/admin/downloads",200,ses);
  assert.deepEqual(stats.totals,{downloads:6,opens:2,instagram:2,updates:1});
  const next=randomBytes(20).toString("hex");
  await request("/api/admin/login",200,auth({password:pass,newPassword:next,confirmPassword:next},cookie,"PUT"));
  await request("/api/admin/catalog",401,ses);
  await startWorker("live");
  await login(pass,401);
  const newCookie=await getCookie(next);
  const update=await json("/api/admin/downloads",200,{headers:{cookie:newCookie}});
  assert.deepEqual(update.totals,stats.totals);
  const batch=await Promise.all(Array.from({length:100},()=>json("/api/catalog/revision")));
  assert.ok(batch.every(x=>x.revision===first.revision+2));
  console.log("PASS counts and receipt deduplication, session retirement, restart, 100 parallel local revision requests");
} catch(error) {
  console.error(log.split("\n").filter(x=>/ERROR|Error:|exception|WARN|^.* (POST|PUT|GET) \/api/.test(x)).slice(-12).join("\n"));
  throw error;
} finally{await stop();rmSync(directory,{recursive:true,force:true});}
