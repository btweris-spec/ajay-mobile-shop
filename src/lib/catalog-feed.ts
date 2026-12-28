import "server-only";
import { cleanCatalog } from "./catalog-clean";
import type { AdminCatalog } from "./admin-catalog";

const url = "https://combosupport.in/wp-content/uploads/appdatanew/data_reader.php";
const limit=4*1024*1024;
export const intervalSeconds=30;
export const autoSync=()=>process.env.CATALOG_AUTO_SYNC!=="0" &&
    (!!process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.CATALOG_AUTO_SYNC==="1");

export type SyncStatus = {
  automatic:boolean; intervalSeconds:number; running:boolean;
  checkedAt:string|null; successAt:string|null; changedAt:string|null;
  error:string|null; changes:{added:number;updated:number;conflicts:number}|null;
};

export async function fetchSource(valid:(value:unknown)=>value is AdminCatalog) {
  const response=await fetch(url+"?t="+Date.now(),{
    cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(12000),
    headers:{Accept:"application/json","User-Agent":"ComboSolution-Catalog/3.7 (+https://rajmobile.shop)"}
  });
  if(!response.ok || !response.body || Number(response.headers.get("content-length"))>limit) throw new Error("Feed unavailable");
  const reader=response.body.getReader();
  const parts:Uint8Array[]=[];
  let size=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.byteLength;
    if(size>limit) {await reader.cancel(); throw new Error("Oversized feed");}
    parts.push(value);
  }
  const data:unknown=JSON.parse(Buffer.concat(parts).toString("utf8").replace(/^\uFEFF/,""));
  if(!valid(data)) throw new Error("Invalid catalog");
  return cleanCatalog({categories:data.categories});
}
