// The browser UI is the same Next export on both hosts. Keep private APIs out of static assets.
import {cpSync, mkdirSync, rmSync, writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const runtime="edge/.runtime", site="edge/.site";
rmSync(runtime,{recursive:true,force:true});
cpSync("src",runtime,{recursive:true});
for(const name of ["admin-account","catalog-db","download-stats"]){
  rmSync(runtime+"/lib/"+name+".ts");
  cpSync("edge/"+name+".mjs",runtime+"/lib/"+name+".js");
}
writeFileSync(runtime+"/tsconfig.json", JSON.stringify({compilerOptions:{paths:{"@/*":["./*"]}}}));
if (!process.argv.includes("--api-only")) {
  rmSync(site,{recursive:true,force:true});
  mkdirSync(site,{recursive:true});
  for(const p of ["src","public","tsconfig.json","postcss.config.mjs","package.json"])
    cpSync(p,site+"/"+p,{recursive:true,filter:s=> !["src/app/api","src/instrumentation.ts"].includes(s.split(path.sep).join("/"))});
  writeFileSync(site+"/next.config.mjs", 'export default {output:"export", images:{unoptimized:true}, experimental:{cpus:2}};\n');
  execFileSync(process.execPath,[path.resolve("node_modules/next/dist/bin/next"),"build","--webpack"],{
    cwd:site,stdio:"inherit",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",NEXT_PUBLIC_CATALOG_PUSH:"1"}
  });
  writeFileSync(site+"/out/_headers",[
    "/*","  X-Content-Type-Options: nosniff","  Referrer-Policy: strict-origin-when-cross-origin",
    "  X-Frame-Options: DENY","/_next/static/*","  Cache-Control: public,max-age=31536000,immutable",
    "/admin","  Cache-Control: no-store","  X-Robots-Tag: noindex",""
  ].join("\n"));
}
