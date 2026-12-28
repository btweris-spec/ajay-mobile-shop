"use strict";
// Run at the source, with app writes quiesced. Private data never passes through a client or Git.
const fs=require("node:fs");
const path=require("node:path");
const {DatabaseSync}=require("node:sqlite");
const {createHash}=require("node:crypto");
const sha=x=>createHash("sha256").update(x).digest("hex");
function check(ok){if(!ok) throw Error("Migration precondition failed");}
function withReadOnly(file,fn){
  check(fs.lstatSync(file).isFile());
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec("PRAGMA busy_timeout=3000");
    check(db.prepare("PRAGMA integrity_check").get().integrity_check==="ok");
    return fn(db);
  } finally{db.close();}
}
function capture(env){
  const root=fs.realpathSync(env.RAILWAY_VOLUME_MOUNT_PATH);
  const base=fs.realpathSync(env.CATALOG_DB_PATH);
  check(base.startsWith(root+path.sep));
  const snapshots=fs.mkdtempSync(path.join(root,"pre-cloudflare-"));
  fs.chmodSync(snapshots,0o700);
  const files=["",".owner.sqlite",".stats.sqlite"];
  const bytes=files.reduce((sum,suffix)=>sum+fs.statSync(base+suffix).size,0);
  const st=fs.statfsSync(root);
  check(st.bsize*st.bavail > 2*bytes+8*1024*1024);
  for(const [i,suffix] of files.entries()){
    const target=path.join(snapshots,i+".sqlite");
    withReadOnly(base+suffix,db=>db.prepare("VACUUM INTO ?").run(target));
    fs.chmodSync(target,0o600);
  }
  const load=(i,fn)=>withReadOnly(path.join(snapshots,i+".sqlite"),fn);
  const {catalog,source}=load(0,db=>{
    const row=db.prepare("SELECT catalog_json,revision,updated_at FROM catalog_state WHERE id=1").get();
    const origin=db.prepare("SELECT body,changed_at,summary FROM combo_source WHERE id=1").get();
    check(row&&origin);
    return {catalog:{catalog:JSON.parse(row.catalog_json),revision:row.revision,updatedAt:row.updated_at},
      source:{catalog:JSON.parse(origin.body),changedAt:origin.changed_at,changes:JSON.parse(origin.summary||"null")}};
  });
  const initial=env.ADMIN_PASSWORD_HASH;
  const email=env.ADMIN_EMAIL.trim().toLowerCase();
  check(email&&initial);
  const owner=load(1,db=>{
    const row=db.prepare("SELECT verifier,revision FROM owner WHERE id=1 AND baseline=?").get(sha(initial));
    return {email,verifier:row?row.verifier:initial,revision:row?row.revision:0};
  });
  const stats=load(2,db=>{
    const track=db.prepare("SELECT started,release_json FROM tracking WHERE id=1").get();
    const totals=db.prepare("SELECT day,downloads,instagram,updates,opens FROM totals ORDER BY day").all();
    const receipts=db.prepare("SELECT lower(hex(digest)) AS digest FROM receipts ORDER BY digest").all().map(r=>r.digest);
    check(receipts.length===totals.reduce((sum,t)=>sum+t.opens,0));
    return {started:track.started,release:JSON.parse(track.release_json||"null"),totals,receipts};
  });
  return {format:1,catalog,source,owner,...stats};
}
async function transfer(env=process.env){
  const dest=new URL(env.TRANSFER_ORIGIN);
  check(dest.origin===env.TRANSFER_ORIGIN && dest.protocol==="https:" &&
    /^combo-solution\.[a-z0-9-]+\.workers\.dev$/.test(dest.hostname)&&!dest.port);
  check(/^[0-9a-f]{64}$/.test(env.TRANSFER_TOKEN));
  const snapshot=capture(env);
  const body=JSON.stringify(snapshot);
  const digest=sha(body);
  const result=await fetch(dest.origin+"/api/_transfer",{method:"POST",redirect:"error",
    headers:{"Content-Type":"application/json","Authorization":"Bearer "+env.TRANSFER_TOKEN,
      "X-Transfer-Digest":digest},body,signal:AbortSignal.timeout(20000)});
  check(result.status===201);
  const receipt=await result.json();
  check(receipt.verified && receipt.digest===digest && receipt.revision===snapshot.catalog.revision &&
    receipt.days===snapshot.totals.length && receipt.receipts===snapshot.receipts.length);
  console.info("Cloudflare snapshot verified by readback. Catalog revision",receipt.revision);
}
module.exports={capture,transfer};
if(require.main===module) transfer().catch(()=>{console.error("Transfer not confirmed. Keep original service online and reconcile before retrying.");process.exitCode=1;});
