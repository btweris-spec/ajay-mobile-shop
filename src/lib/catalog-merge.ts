import type { AdminCatalog } from "./admin-catalog";

type Group = AdminCatalog["categories"][number]["brands"][number];
const pending = "Coming soon";
const key = (s: string) => s.toLowerCase().replace(/^\s*\d+(?:\s*\.\s*|\s+)/, "").replace(/[✅✔️\s]+/gu,"");
const serial = (s:string) => s.match(/^\s*(\d+)(?:\s*\.|\s+)/)?.[1];
const names = (s:string) => key(s).split("=").filter(Boolean);
const rows = (g?:Group) => g?.models.filter(m => m !== pending && !!m.trim()) ?? [];
export function sourceCounts(c:AdminCatalog) {
  const groups=c.categories.flatMap(x=>x.brands);
  return {categories:c.categories.length,groups:groups.length,models:groups.reduce((n,g)=>n+rows(g).length,0)};
}

export function verifySource(c:AdminCatalog, previous:AdminCatalog) {
  const size=sourceCounts(c), before=sourceCounts(previous);
  if(size.categories<15 || size.groups<103 || size.models<2000 ||
    size.models<before.models*0.95 || size.groups<before.groups*0.95 ||
    c.categories.some(x=>!key(x.name) || x.name===pending || x.brands.some(b=>!key(b.name) || b.name===pending))) {
    throw new Error("Incomplete catalog");
  }
}

export function mergeSource(current:AdminCatalog, previous:AdminCatalog, incoming:AdminCatalog) {
  const catalog=structuredClone(current);
  const changes={added:0,updated:0,conflicts:0};
  for (const category of incoming.categories) {
    const matches = (c:{name:string})=>key(c.name)===key(category.name);
    const oldCategory=previous.categories.find(matches);
    let localCategory=catalog.categories.find(matches);
    if (!localCategory) {
      if (oldCategory) continue; // An administrator removed or renamed it.
      localCategory={name:category.name,brands:[]};
      catalog.categories.push(localCategory);
    }
    for (const group of category.brands) {
      const same=(g:Group)=>key(g.name)===key(group.name);
      const old=oldCategory?.brands.find(same);
      if(old && JSON.stringify(old.models)===JSON.stringify(group.models)) continue;
      let live=localCategory.brands.find(same);
      if(!live) {
        if(old) continue;
        live={name:group.name,models:[]};
        localCategory.brands.push(live);
      }
      const before=rows(old), next=rows(group);
      const priorKeys=new Set(before.map(key)), nextKeys=new Set(next.map(key));
      const localKeys=new Set(rows(live).map(key));
      const removed=before.filter(m=>!nextKeys.has(key(m)));
      const insert:string[]=[];
      for (const row of next) {
        const label=key(row);
        if(!label || priorKeys.has(label) || localKeys.has(label)) continue;
        const id=serial(row);
        // Serial numbers sometimes shift or repeat. A shared model identifies an edited row.
        const parts=new Set(names(row));
        const targets=removed.filter(m=>serial(m)===id && names(m).some(x=>parts.has(x)));
        if(targets.length===1) {
          const oldRow=targets[0];
          const pos=live.models.indexOf(oldRow);
          if(pos<0) {
            // Leave an administrator's correction or removal intact.
            changes.conflicts++;
            continue;
          }
          live.models[pos]=row;
          removed.splice(removed.indexOf(oldRow),1);
          localKeys.delete(key(oldRow));
          changes.updated++;
        } else {
          insert.push(row);
          changes.added++;
        }
        localKeys.add(label);
      }
      if(insert.length) {
        const where=live.models.indexOf(pending);
        live.models.splice(where<0?live.models.length:where,0,...insert);
      }
      if(!old || group.models.includes(pending)!==old.models.includes(pending)) {
        if(group.models.includes(pending) && !live.models.includes(pending)) live.models.push(pending);
        if(!group.models.includes(pending)) live.models=live.models.filter(m=>m!==pending);
      }
      if(!live.models.length) live.models.push(pending);
    }
  }
  return {catalog,changes};
}
