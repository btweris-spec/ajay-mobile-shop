import {readFile,writeFile} from "node:fs/promises";
import {deepStrictEqual,ok} from "node:assert";
import {cleanCatalog,SOON,isPending,withoutShopLabels} from "../src/lib/catalog-clean.ts";
const [, , input, ...files] = process.argv;
if (!input || !files.length) throw new Error("Usage: node scripts/prepare-catalog.mjs raw.json catalog.json [android.json]");
const raw = JSON.parse(await readFile(input,"utf8"));
const data = cleanCatalog(raw);
deepStrictEqual(data,cleanCatalog(data));
for (const test of ["58.", "58 .", "58", "  ", "App List", "2. NEW LIST", "59. ✅", "3.\u00a0coming soon list", "8.(Example telecom City) ✅"]) ok(isPending(test),test);
for (const test of ["58. Moto G24", "A58", "58. Vivo T1 5G ✅", "3. (OLED ONLY) Vivo S1 = Vivo S2", "BLP923 5000 mAh"]) ok(!isPending(test),test);
for (const [input,expected] of [
  ["1. (Example Mobile City) Vivo Y20 = Vivo Y20G ✅","1. Vivo Y20 = Vivo Y20G ✅"],
  ["2. = Example Telicom City) Vivo Y19e = Vivo Y04","2. Vivo Y19e = Vivo Y04"],
  ["3. * Example Mobile (City) Realme C25 = Realme C25s","3. Realme C25 = Realme C25s"],
  ["4. Samsung A16 = (Example Communication) Samsung M16","4. Samsung A16 = Samsung M16"],
  ["5. [Example Mobile (City)] Moto G24 (India)","5. Moto G24 (India)"],
  ["6. (OLED ONLY) Vivo S1 = Vivo S2 (Curved)","6. (OLED ONLY) Vivo S1 = Vivo S2 (Curved)"],
  ["7. Example Mobile service point",""]
]) deepStrictEqual(withoutShopLabels(input),expected);
const groups = data.categories.flatMap(c=>c.brands);
const rows = groups.flatMap(b=>b.models);
const compat = rows.filter(m=>m!==SOON);
const inputRows=raw.categories.flatMap(c=>c.brands.flatMap(b=>b.models));
ok(compat.length >= 2000 && data.categories.length >= 15 && groups.length >= 103,"Unexpectedly small source");
ok(compat.every(m=>m.length<=4000 && !isPending(m)) && groups.every(b=>b.models.length));
ok(inputRows.filter(r=>r.includes("=")).length===compat.filter(r=>r.includes("=")).length);
console.log({categories:data.categories.length, groups:groups.length, input:inputRows.length, modelRows:compat.length,total:rows.length,pendingGroups:rows.length-compat.length,emptyGroups:groups.filter(b=>b.models[0]===SOON).length,headers:inputRows.map(withoutShopLabels).filter(r=>!isPending(r)).length-compat.length, placeholders:inputRows.map(withoutShopLabels).filter(isPending).length});
for (const file of files) await writeFile(file,JSON.stringify(data,null,2)+"\n");
