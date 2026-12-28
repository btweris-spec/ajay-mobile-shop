"use client";

import {useEffect,useMemo,useRef,useState,useSyncExternalStore,type FormEvent,type ChangeEvent} from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft, ArrowUpRight, ChartColumn, Check, CheckCircle2, ChevronRight, CircleAlert, Clock3,
  DatabaseBackup, Download, UserRound, FolderOpen, Layers3, ListChecks, LogOut,
  Pencil, Plus, RefreshCw, Search, ShieldCheck, Smartphone, Trash2, Upload, X
} from "lucide-react";
import {partName} from "@/lib/catalog-search";
import {searchAdminCatalog, type AdminCatalogEntry} from "@/lib/admin-catalog";
import {isPending,SOON,withoutShopLabels} from "@/lib/catalog-clean";
import type {CatalogSnapshot} from "@/lib/catalog-db";
import type {SyncStatus} from "@/lib/catalog-feed";
import "./panel.css";
import AppDownloads from "./app-downloads";
import AdminAccount, {PasswordField} from "./account";

function watchTab(changed:()=>void){
  window.addEventListener("hashchange", changed);
  return ()=>window.removeEventListener("hashchange", changed);
}

type Snapshot=CatalogSnapshot & {sync?:SyncStatus};
type Op="addCategory"|"addBrand"|"renameCategory"|"renameBrand"|"deleteCategory"|"deleteBrand"|"add"|"edit"|"delete"|"restore";
type Editor={op:Op;category:number;brand:number;row:number;value:string;original:string;file?:File};
const titles:Record<Op,string>={
  addCategory:"Add category",addBrand:"Add brand group",renameCategory:"Rename category",renameBrand:"Rename brand group",
  deleteCategory:"Delete category",deleteBrand:"Delete brand group",add:"Add models",edit:"Edit model",delete:"Delete model",restore:"Restore backup"
};
const label=(s:string)=>s.replace(/^\d+\s*\.\s*/,"");
const when=(s?:string|null)=>s?new Date(s).toLocaleString("en-IN",{day:"numeric",month:"short",hour:"numeric",minute:"2-digit",second:"2-digit",timeZone:"Asia/Kolkata"}):"Waiting for first check";
const err=(e:unknown)=>e instanceof Error?e.message:"Please try again.";
async function request(path:string,init?:RequestInit) {
  const res=await fetch("/api/admin/"+path,{cache:"no-store",...init});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error||"Could not complete the request.");
  return data as Snapshot;
}

export default function AdminDashboard(){
  const tab=useSyncExternalStore(watchTab,()=>location.hash,()=>"");
  const downloads=tab==="#downloads", account=tab==="#account";
  const [snap,setSnap]=useState<Snapshot|null>(null);
  const [checking,setChecking]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [info,setInfo]=useState("");
  const [ci,setCi]=useState(0);
  const [bi,setBi]=useState(0);
  const [query,setQuery]=useState("");
  const [editor,setEditor]=useState<Editor|null>(null);
  const [conflict,setConflict]=useState(false);
  const [limit,setLimit]=useState(30);
  const file=useRef<HTMLInputElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const cat=snap?.catalog.categories[ci],group=cat?.brands[bi];
  const counts=useMemo(()=>{
    const categories=snap?.catalog.categories??[];
    const groups=categories.flatMap(c=>c.brands);
    const models=groups.flatMap(b=>b.models);
    return [categories.length,groups.length,models.filter(x=>!isPending(x)).length,groups.filter(b=>!b.models.length||b.models.some(isPending)).length];
  },[snap?.catalog]);
  const searching=!!query.trim();
  const items=useMemo<AdminCatalogEntry[]>(()=>{
    if(!snap) return [];
    if(searching) return searchAdminCatalog(snap.catalog,query,100000);
    if(!group||!cat) return [];
    return group.models.map((model,modelIndex)=>({model,modelIndex,categoryIndex:ci,brandIndex:bi,category:cat.name,brand:group.name}));
  },[snap,searching,query,group,cat,ci,bi]);
  useEffect(()=>{
    let disposed=false;
    fetch("/api/admin/catalog",{cache:"no-store"}).then(async res=>{
      if(res.status===401) return;
      if(!res.ok) throw new Error("Catalog unavailable. Try again in a moment.");
      const data=await res.json();
      if(!disposed) setSnap(data);
    }).catch(e=>{if(!disposed)setError(err(e));}).finally(()=>{if(!disposed)setChecking(false);});
    return ()=>{disposed=true;};
  },[]);
  const revision=snap?.revision;
  const editing=!!editor;
  useEffect(()=>{
    if(!revision || editing || busy) return;
    let disposed=false;
    const poll=async()=>{
      if(document.hidden) return;
      try {
        const res=await fetch("/api/catalog/revision",{cache:"no-store"});
        if(!res.ok) return;
        const data=await res.json();
        if(data.revision!==revision){
          const latest=await request("catalog");
          if(!disposed) {setSnap(latest);setInfo("Catalog updated.");}
        } else if(!disposed) {
          setSnap(prev=>prev?.sync?{...prev,sync:{...prev.sync,checkedAt:data.lastSourceCheck,successAt:data.lastSourceSuccess,
            error:data.autoSync && data.lastSourceCheck && !data.sourceAvailable?"Source unavailable. Your saved catalog is still live.":null}}:prev);
        }
      }catch{/* Keep the last confirmed version. */}
    };
    const timer=setInterval(poll,15000);
    document.addEventListener("visibilitychange",poll);
    return ()=>{disposed=true;clearInterval(timer);document.removeEventListener("visibilitychange",poll);};
  },[revision,editing,busy]);
  useEffect(()=>{
    if(editing && !dialog.current?.open) dialog.current?.showModal();
    function back(){
      if(editing){
        if(busy || (editor?.value!==editor?.original && !confirm("Discard unsaved changes?"))){
          history.pushState({comboEditor:true},"");
          return;
        }
        setEditor(null);setError("");setConflict(false);
      } else if(!history.state?.comboSearch) {setQuery("");setLimit(30);}
    }
    function before(event:BeforeUnloadEvent){
      if(editor && editor.value!==editor.original){event.preventDefault();event.returnValue=true;}
    }
    window.addEventListener("popstate",back);
    window.addEventListener("beforeunload",before);
    return ()=>{window.removeEventListener("popstate",back);window.removeEventListener("beforeunload",before);};
  },[editor,editing,busy]);

  async function login(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError("");
    try{
      const form=new FormData(e.currentTarget);
      const email=form.get("email"), password=form.get("password");
      await request("login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
      setSnap(await request("catalog"));
    }catch(e){setError(err(e));}finally{setBusy(false);}
  }
  async function logout(){
    setBusy(true);
    try{
      await request("logout",{method:"POST"});
      setSnap(null);setCi(0);setBi(0);setQuery("");setError("");setInfo("");
      if(history.state?.comboSearch) history.back();
    }catch(e){setError(err(e));}finally{setBusy(false);}
  }
  async function checkNow(){
    setBusy(true);setError("");setInfo("");
    try{
      const result=await request("sync",{method:"POST"});
      setSnap(result);
      if(!result.sync?.error) setInfo(result.revision===revision?"Checked just now. No new models.":"Latest changes published to the website and app.");
    }catch(e){setError(err(e));}finally{setBusy(false);}
  }
  function updateSearch(value:string){
    if(value.trim()&&!searching) history.pushState({comboSearch:true},"");
    if(!value.trim()&&searching && history.state?.comboSearch) history.back();
    setQuery(value);setLimit(30);
  }
  function open(op:Op,entry?:AdminCatalogEntry,backup?:File){
    const value=op==="edit"?entry?.model??"":op==="renameCategory"?cat?.name??"":op==="renameBrand"?group?.name??"":"";
    setError("");setInfo("");setConflict(false);
    history.pushState({comboEditor:true,comboSearch:searching},"");
    setEditor({op,category:entry?.categoryIndex??ci,brand:entry?.brandIndex??bi,row:entry?.modelIndex??0,original:value,value,file:backup});
  }
  function dismiss(saved=false){
    if(!saved && editor && editor.value!==editor.original && !confirm("Discard unsaved changes?"))return;
    dialog.current?.close();
    setEditor(null);setConflict(false);setError("");
    if(history.state?.comboEditor) history.back();
  }
  function choose(e:ChangeEvent<HTMLInputElement>){
    const backup=e.target.files?.[0];e.target.value="";
    if(!backup) return;
    if(backup.size>10485760 || !backup.size) return setError("Choose a non-empty SQLite backup up to 10 MB.");
    open("restore",undefined,backup);
  }
  async function save(e:FormEvent){
    e.preventDefault();
    if(!snap||!editor||busy)return;
    setBusy(true);setError("");setInfo("");
    try {
      const {op,category,brand,row}=editor;
      const catalog=structuredClone(snap.catalog);
      const cats=catalog.categories;
      const c=cats[category],b=c?.brands[brand];
      const name=editor.value.trim();
      let targetC=ci,targetB=bi;
      const checkName=(names:{name:string}[],except=-1)=>{
        if(!name||name.length>160||isPending(name))throw new Error("Enter a name of up to 160 characters.");
        if(names.some((n,i)=>i!==except && label(n.name).toLowerCase()===label(name).toLowerCase()))throw new Error("This name already exists.");
      };
      switch(op){
        case "addCategory": checkName(cats);targetC=cats.push({name,brands:[]})-1;targetB=0;break;
        case "addBrand": checkName(c.brands);targetB=c.brands.push({name,models:[]})-1;break;
        case "renameCategory":checkName(cats,category);c.name=name;break;
        case "renameBrand":checkName(c.brands,brand);b.name=name;break;
        case "deleteCategory":cats.splice(category,1);targetC=Math.max(0,category-1);targetB=0;break;
        case "deleteBrand":c.brands.splice(brand,1);targetB=Math.max(0,brand-1);break;
        case "delete":b.models.splice(row,1);break;
        case "edit":{
          const clean=withoutShopLabels(name);
          b.models[row]=isPending(clean)?SOON:clean;break;
        }
        case "add":{
          const seen=new Set(b.models.map(x=>x.toLowerCase()));
          const lines=name.split(/\r?\n/).filter(x=>x.trim()).map(withoutShopLabels).map(x=>isPending(x)?SOON:x)
            .filter(x=>{if(seen.has(x.toLowerCase()))return false;seen.add(x.toLowerCase());return true;});
          if(!lines.length)throw new Error("Enter at least one new model.");
          const end=b.models.indexOf(SOON);
          b.models.splice(end<0?b.models.length:end,0,...lines);
          break;
        }
      }
      let result:Snapshot;
      if(op==="restore"){
        await request("backup",{method:"POST",headers:{"Content-Type":"application/vnd.sqlite3"},body:editor.file});
        result=await request("catalog");targetC=0;targetB=0;
      }else{
        const res=await fetch("/api/admin/catalog",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({catalog,revision:snap.revision})});
        if(res.status===409){
          setConflict(true);
          throw new Error("New data arrived while you were editing. Copy your text and reload before saving.");
        }
        const body=await res.json();
        if(!res.ok)throw new Error(body.error||"Save failed.");
        result=body;
      }
      setSnap(result);setCi(targetC);setBi(targetB);
      if(op==="add")setLimit(Math.max(30,b.models.length));
      if(op==="restore") {setLimit(30);setQuery("");}
      setInfo(op==="restore"?"Backup restored.": "Saved to the website and app.");
      dismiss(true);
    }catch(e){setError(err(e));}finally{setBusy(false);}
  }

  const mark=<Image src="/combo-solution.png" width={40} height={40} unoptimized alt=""/>;
  if(checking)return <main className="pa pa-center"><p>Opening catalog…</p></main>;
  if(!snap)return <main className="pa pa-center">
    <section className="pa-login">
      <div className="pa-art">{mark}<span>Combo Solution</span><ShieldCheck/></div>
      <div className="pa-pad">
        <h1>Admin sign in</h1>
        <p>Use your Gmail ID and a separate Combo Solution admin password.</p>
        <form onSubmit={login} method="post">
          <div className="pa-field">
            <label htmlFor="admin-email">Gmail ID</label>
            <input id="admin-email" name="email" type="email" inputMode="email" maxLength={254}
              autoComplete="username" autoCapitalize="none" spellCheck={false} required placeholder="you@gmail.com"/>
          </div>
          <PasswordField name="password" id="admin-password" label="Admin password" autoComplete="current-password"/>
          {error&&<p role="alert">{error}</p>}
          <button className="pa-primary" disabled={busy}>{busy?"Signing in…":"Sign in"}<ChevronRight/></button>
        </form>
        <Link href="/" className="pa-to-store"><ArrowLeft/>Back to catalog</Link>
      </div>
    </section>
  </main>;

  const sync=snap.sync;
  const target=snap.catalog.categories[editor?.category??ci];
  const selected=target?.brands[editor?.brand??bi];
  const del=editor?.op.startsWith("delete");
  const restore=editor?.op==="restore";
  const stats=[["Categories",FolderOpen],["Brand groups",Layers3],["Live entries",ListChecks],["Pending groups",Clock3]] as const;
  return <main className="pa">
    <header className="pa-head"><div className="pa-wrap">
      <Link href="/" className="pa-logo">{mark}<span>Combo Solution<small>Admin panel</small></span></Link>
      <div className="pa-buttons">
        <Link href="/" title="View catalog" aria-label="View catalog"><ArrowUpRight/><span>View catalog</span></Link>
        <a href="/api/admin/backup" aria-label="Download backup" title="Download backup"><Download/><span>Backup</span></a>
        <button aria-label="Restore backup" title="Restore backup" onClick={()=>file.current?.click()} disabled={busy}><Upload/><span>Restore</span></button>
        <input type="file" hidden ref={file} onChange={choose} accept=".sqlite,.db,application/vnd.sqlite3" aria-label="Choose backup"/>
        <button aria-label="Sign out" title="Sign out" onClick={logout} disabled={busy}><LogOut/><span>Sign out</span></button>
      </div>
    </div></header>
    <div className="pa-wrap">
      <nav className="pa-tabs" aria-label="Admin sections">
        <a href="#catalog" aria-current={!downloads&&!account?"page":undefined}><Layers3/>Catalog</a>
        <a href="#downloads" aria-current={downloads?"page":undefined}><ChartColumn/>App downloads</a>
        <a href="#account" aria-current={account?"page":undefined}><UserRound/>Account</a>
      </nav>
      {account ? <AdminAccount/> : downloads ? <AppDownloads/> : <>
      <section className="pa-hero">
        <div><div className="pa-eyebrow"><i className={sync?.successAt&&!sync.error?"ok":""}/>{sync?.automatic?"Auto sync · "+sync.intervalSeconds+"s":"Manual sync"}</div>
        <h1>Catalog manager</h1><p>Source feed · {sync?.successAt?"Checked "+when(sync.successAt):"Waiting for first check"}</p></div>
        <button className="pa-sync" onClick={checkNow} disabled={busy}><RefreshCw/> {busy?"Checking…":"Sync now"}</button>
      </section>
      <section className="pa-stats">{stats.map(([name,Icon],i)=><div key={name}><Icon/><span>{name}</span><strong>{counts[i].toLocaleString("en-IN")}</strong></div>)}</section>
      {sync?.error&&<p className="pa-note warn"><CircleAlert/>{sync.error}</p>}
      {!!sync?.changes?.conflicts&&<p className="pa-note warn"><CircleAlert/>{sync.changes.conflicts} conflicting source changes skipped to keep your edits.</p>}
      {error&&!editor?<p className="pa-note" role="alert"><CircleAlert/>{error}</p>:info&&<p className="pa-note" role="status"><CheckCircle2/>{info}</p>}
      <div className="pa-layout">
        <aside className="pa-side">
          <div className="pa-row"><h2>Categories</h2><button aria-label="Add category" onClick={()=>open("addCategory")}><Plus/></button></div>
          {snap.catalog.categories.map((c,i)=><button className="pa-link" aria-current={!searching && ci===i} key={i} onClick={()=>{setCi(i);setBi(0);setLimit(30);updateSearch("");}}>
            <span>{label(partName(c.name))}</span><small>{c.brands.length}</small>
          </button>)}
        </aside>
        <section className="pa-panel">
          <div className="pa-search"><Search/><input type="text" maxLength={96} aria-label="Search catalog" value={query} placeholder="Find any model, brand or part" onChange={e=>updateSearch(e.target.value)}/>
            {!!query&&<button aria-label="Clear search" onClick={()=>updateSearch("")}><X/></button>}</div>
          {!searching&&<div className="pa-groups">
            {([true,false] as const).map(isCategory=>{
              const name=isCategory?"Category":"Brand group";
              const list=isCategory?snap.catalog.categories:cat?.brands??[];
              return <div key={name} className="pa-group">
                <div className="pa-row"><label htmlFor={"pa-"+name.replace(" ","")}>{name}</label>
                  <div className="pa-actions">
                    <button aria-label={"Add "+name.toLowerCase()} onClick={()=>open(isCategory?"addCategory":"addBrand")} disabled={!isCategory&&!cat}><Plus/></button>
                    <button aria-label={"Rename "+name.toLowerCase()} onClick={()=>open(isCategory?"renameCategory":"renameBrand")} disabled={!list.length}><Pencil/></button>
                    <button aria-label={"Delete "+name.toLowerCase()} onClick={()=>open(isCategory?"deleteCategory":"deleteBrand")} disabled={!list.length}><Trash2/></button>
                  </div>
                </div>
                <select id={"pa-"+name.replace(" ","")} value={isCategory?ci:bi} disabled={!list.length} onChange={e=>{const i=Number(e.target.value);if(isCategory){setCi(i);setBi(0);}else setBi(i);setLimit(30);}}>
                  {!list.length&&<option value={0}>No {isCategory?"categories":"brand groups"}</option>}
                  {list.map((item,i)=><option key={i} value={i}>{isCategory?label(partName(item.name)):item.name}</option>)}
                </select>
              </div>;
            })}
          </div>}
          <div className="pa-row pa-sub">
            <div><h2>{searching?"Search results":"Models"} <small>{items.length}</small></h2></div>
            {!searching&&<button className="pa-primary" onClick={()=>open("add")} disabled={!group||busy}><Plus/> Add models</button>}
          </div>
          {items.slice(0,limit).map(item=><article key={[item.categoryIndex,item.brandIndex,item.modelIndex].join("/")} className="pa-item">
            <div><small>{searching?label(partName(item.category))+" / "+item.brand:"Row "+(item.modelIndex+1)}</small>
              {isPending(item.model)?<b>Coming soon</b>:<p>{label(item.model)}</p>}</div>
            <div className="pa-actions"><button disabled={busy} aria-label={"Edit row "+(item.modelIndex+1)} onClick={()=>open("edit",item)}><Pencil/></button>
              <button disabled={busy} aria-label={"Delete row "+(item.modelIndex+1)} onClick={()=>open("delete",item)}><Trash2/></button></div>
          </article>)}
          {!items.length&&<div className="pa-empty"><Smartphone/>{searching?"No matches. Try another model.":!cat?"Add a category to get started.":!group?"Add a brand group first.":"No entries yet. Add your first model."}</div>}
          {items.length>limit&&<button className="pa-more" onClick={()=>setLimit(limit+30)}>Show more · {items.length-limit} left</button>}
        </section>
      </div>
      <footer className="pa-foot"><DatabaseBackup/>Revision {snap.revision} · Published {when(snap.updatedAt)} IST</footer>
      </>}
    </div>
    {editor&&<dialog ref={dialog} className="pa-modal" onCancel={e=>{e.preventDefault();if(!busy)dismiss();}}>
      <form onSubmit={save}>
        <div className="pa-row"><h2>{titles[editor.op]}</h2><button type="button" aria-label="Close editor" disabled={busy} onClick={()=>dismiss()}><X/></button></div>
        {restore?<p>Replace the current catalog with {editor.file?.name}? This publishes the backup immediately.</p>:del?
          <p>Delete {editor.op==="delete"?selected?.models[editor.row]:editor.op==="deleteCategory"?partName(target?.name??"")+" and all its groups":selected?.name+" and all its models"}?</p>:
          editor.op==="add"||editor.op==="edit"?<>
            <p>{partName(target?.name??"")} / {selected?.name}</p>
            <label htmlFor="pa-model">{editor.op==="add"?"One model list per line":"Compatibility details"}</label>
            <textarea id="pa-model" rows={6} autoFocus placeholder="Vivo Y20 = Vivo Y20G" required value={editor.value} onChange={e=>setEditor({...editor,value:e.target.value})}/>
            <p>Use “Coming soon” for a pending entry.</p>
          </>:<input autoFocus required aria-label={titles[editor.op]} maxLength={160} value={editor.value} onChange={e=>setEditor({...editor,value:e.target.value})}/>}
        {error&&<p role="alert">{error}</p>}
        <div className="pa-foot-actions"><button type="button" onClick={()=>dismiss()} disabled={busy}>Cancel</button>
          {conflict?<button type="button" className="pa-primary" onClick={()=>location.reload()}>Reload</button>:<button className={del||restore?"pa-danger":"pa-primary"} disabled={busy}>{busy?"Saving…":del?"Delete":restore?"Restore":<><Check/> Save &amp; publish</>}</button>}</div>
      </form>
    </dialog>}
  </main>;
}
