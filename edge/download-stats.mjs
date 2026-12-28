import {createHash} from "node:crypto";
import {shop,read,put} from "../../context.mjs";
import {localDay,summarizeAssets,timeline} from "./stats-report";

export function recordDownload(source){
  const current=shop();
  if(!current.live) return;
  current.sql.exec("INSERT INTO totals(day,downloads,instagram,updates) VALUES(?,1,?,?) "+
    "ON CONFLICT(day) DO UPDATE SET downloads=downloads+1, instagram=instagram+excluded.instagram, updates=updates+excluded.updates",
    localDay(Date.now()),Number(source==="instagram"),Number(source==="update"));
}
export function recordOpen(receipt){
  const {storage,sql}=shop();
  const digest=createHash("sha256").update(receipt).digest("hex");
  storage.transactionSync(()=>{
    if(sql.exec("INSERT OR IGNORE INTO receipts VALUES(?)",digest).rowsWritten){
      sql.exec("INSERT INTO totals(day,opens) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET opens=opens+1",localDay(Date.now()));
    }
  });
}
async function getRelease(current,previous){
  if(!current.live || Date.now()-(previous?.checked||0)<300000 || current.retryAt>Date.now()) return previous;
  current.retryAt=Date.now()+60000;
  try {
    const res=await fetch("https://api.github.com/repos/btweris-spec/ajay-mobile-shop-app/releases/tags/latest",{
      headers:{"User-Agent":"ComboSolution",Accept:"application/vnd.github+json"},signal:AbortSignal.timeout(4000)
    });
    if(!res.ok) return previous;
    const versions=summarizeAssets((await res.json()).assets);
    if(!versions.length) return previous;
    const release={checked:Date.now(),versions};
    current.storage.transactionSync(()=>put(current.sql,"release",release));
    return release;
  } catch {return previous;}
}
export async function getStats(){
  const current=shop();
  const release=await getRelease(current,read(current.sql,"release"));
  const rows=current.sql.exec("SELECT day,downloads,instagram,updates,opens FROM totals ORDER BY day").toArray();
  return {...timeline(rows,read(current.sql,"started"),Date.now()),release};
}
