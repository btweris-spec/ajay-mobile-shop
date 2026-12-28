"use client";

import {useEffect, useMemo, useRef, useState} from "react";
import Image from "next/image";
import {Smartphone, ShieldCheck, Layers3, Cpu, BatteryCharging, Scan, SmartphoneNfc, Power, PlugZap, CardSim, Camera, Speaker, PanelsTopLeft, Cable, Fingerprint, Search, X, ChevronRight, ArrowLeft, Download, MessageCircle, Phone, MapPin, Copy, Check, ArrowUpRight, Clock3, List, LayoutGrid, RefreshCw, Shield} from "lucide-react";
import seed from "@/data/compatibility.json";
import {cleanCatalog, SOON} from "@/lib/catalog-clean";
import {partName, searchCatalogEntries, searchTokens} from "@/lib/catalog-search";
import type {AdminCatalog} from "@/lib/admin-catalog";
import {usePartsNavigation} from "./use-parts-navigation";
import {fromInstagram} from "@/lib/download-source";
import "./store.css";

const shop = {
  name: "Ajay Mobile Shop", address:"Banduk Wali Gali, Ghanta Ghar, Raebareli, Uttar Pradesh 229001",
  phones:["9651198682","7992173502","7889275113"],
  whatsapp:"https://whatsapp.com/channel/0029Vb9JVypDzgT84vHgL13P",
  instagram:"https://www.instagram.com/combo_solution/"
};
const icons = [Smartphone,ShieldCheck,Layers3,Cpu,BatteryCharging,Scan,SmartphoneNfc,Power,PlugZap,CardSim,Camera,Speaker,PanelsTopLeft,Cable,Fingerprint];
const serial = /^\d+(?:\s*\.\s*|\s+)/;
function title(name:string) {
  return partName(name).replace(serial,"").replace(/\s*\/\s*/g," / ").replace(/ LIST$/i,"").toLowerCase()
    .replace(/\b[a-z]/g, s=>s.toUpperCase()).replace(/\b(Sim|Oca|Lcd|Usb|Uv|Pcb)\b/g,s=>s.toUpperCase());
}
function count(n:number) { return n === 0 ? SOON : n.toLocaleString("en-IN")+(n===1?" entry":" entries"); }
function Mark({value,query}:{value:string;query:string}) {
  const parts = searchTokens(query).filter(Boolean).sort((a,b)=>b.length-a.length);
  if(!parts.length) return <>{value}</>;
  const re = new RegExp("("+parts.join("|")+")","gi");
  return <>{value.split(re).map((part,i)=>i%2===1?<mark key={i}>{part}</mark>:part)}</>;
}
function ModelCard({model,query,brand,category,top,open,setOpen}:{model:string;query:string;brand:string;category:string;top:boolean;open:boolean;setOpen:(v:boolean)=>void}) {
  const [copy,setCopy]=useState<"Copy"|"Copied"|"Select text">("Copy");
  const textRef=useRef<HTMLParagraphElement>(null);
  const raw=model.replace(serial,"");
  const line=raw.replace(/^=\s*/,"").replace(/[=✅\s]+$/gu,"");
  const parts=line.split(/\s*=\s*/g).filter(Boolean);
  const long=parts.length>8 || (parts.length>1 && line.length>220);
  const keys=searchTokens(query);
  const picked=keys.length ? parts.filter(p=>keys.some(k=>p.toLowerCase().includes(k))) : [];
  const exact=picked.filter(p=>keys.some(k=>p.toLowerCase().split(/[^a-z0-9]+/).includes(k)));
  const short=Array.from(new Set([...exact,...picked,...parts])).slice(0,7);
  const visible=long && !open ? short : parts;
  const onCopy=async()=>{
    try {
      await navigator.clipboard.writeText([title(category)+" · "+brand,line,"https://rajmobile.shop"].filter(Boolean).join("\n"));
      setCopy("Copied");
    } catch {
      setOpen(true);
      requestAnimationFrame(()=>{ if(textRef.current) window.getSelection()?.selectAllChildren(textRef.current); });
      setCopy("Select text");
    }
    setTimeout(()=>setCopy("Copy"),2200);
  };
  return <article className="ps-result">
    <div className="ps-result-head"><div>{top&&<b>Top match</b>}{title(category)}<span> / </span>{brand}</div>
      <button type="button" onClick={onCopy} aria-label="Copy compatibility">{copy==="Copied"?<Check/>:<Copy/>}{copy}</button></div>
    <p ref={textRef}>{visible.map((v,i)=><span key={i}>{i>0&&<em> = </em>}<Mark value={v} query={query}/></span>)}</p>
    {long&&<button type="button" className="ps-expand" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Show less":"Show full list"}</button>}
  </article>;
}

export default function Home(){
  const [data,setData]=useState<AdminCatalog>(seed);
  const [live,setLive]=useState(false);
  const {view,go,run,back,toggle,setList,more}=usePartsNavigation();
  const {category,brand,query,list,limit,expanded}=view;
  const [lastUpdate,setLastUpdate]=useState("");
  const [refreshing,setRefreshing]=useState(false);
  const [delayed,setDelayed]=useState(false);
  const refresh=useRef<()=>void>(()=>{});
  const input=useRef<HTMLInputElement>(null);
  const downloadLink=useRef<HTMLAnchorElement>(null);
  const lastRequest=useRef(0);
  const [apkHelp,setApkHelp]=useState<"first"|"repeat"|null>(null);
  const [apkHref,setApkHref]=useState("/api/app/latest");
  useEffect(()=>{
    if(downloadLink.current && fromInstagram(location.href,document.referrer,navigator.userAgent)){
      setApkHref("/api/app/latest?utm_source=instagram");
    }
  },[]);
  function requestApk(event:React.MouseEvent<HTMLAnchorElement>){
    const now=Date.now();
    // Browsers do not report the Android install outcome. Guard repeated taps,
    // keeping an explicit re-download available if the original request failed.
    if(lastRequest.current && now-lastRequest.current<5*60*1000){
      event.preventDefault();
      setApkHelp("repeat");
      return;
    }
    lastRequest.current=now;
    setApkHelp("first");
  }
  useEffect(()=>{
    const controller=new AbortController();
    let rev=-1, busy=false;
    // The Worker can notify visible pages when the catalog changes. The ordinary
    // HTTP revision check stays available on Railway, offline and on older WebViews.
    const push=process.env.NEXT_PUBLIC_CATALOG_PUSH==="1";
    let socket:WebSocket|null=null;
    let dirty=false;
    let changedRevision=-1;
    let lastSignal=0;
    async function update(){
      if (busy||document.hidden||controller.signal.aborted) return;
      busy=true;
      const fresh=dirty;
      dirty=false;
      const opts={signal:controller.signal,cache:"no-store" as const};
      try {
        const r=await fetch("/api/catalog/revision"+(fresh?"?fresh=1":""),opts);
        if(!r.ok) throw Error();
        const info=await r.json();
        if(controller.signal.aborted) return;
        setDelayed(info.autoSync && !info.sourceAvailable && !!info.lastSourceCheck);
        if(info.revision!==rev){
          const res=await fetch("/api/catalog"+(push?"?revision="+info.revision:""),opts);
          if(!res.ok) throw Error();
          const snap=await res.json();
          const clean=cleanCatalog(snap.catalog);
          if(controller.signal.aborted) return;
          setData(clean);rev=snap.revision;
          setLastUpdate(new Date(snap.updatedAt).toLocaleString("en-IN",{day:"numeric",month:"short",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"}));
        }
        setLive(true);
      } catch{ if(!controller.signal.aborted)setLive(false); }
      finally{
        busy=false;
        if(!controller.signal.aborted){
          setRefreshing(false);
          if(dirty && changedRevision!==rev) void update();
        }
      }
    }
    function disconnect(){
      const old=socket;
      socket=null;
      old?.close();
    }
    function connect(){
      if(!push||socket||document.hidden||controller.signal.aborted||typeof WebSocket==="undefined") return;
      try{
        const url=new URL("/api/catalog/events",window.location.href);
        url.protocol=location.protocol==="https:"?"wss:":"ws:";
        const ws=new WebSocket(url);
        socket=ws;
        lastSignal=Date.now();
        ws.onmessage=e=>{
          if(socket!==ws) return;
          try{
            const info=JSON.parse(e.data);
            if(!Number.isSafeInteger(info.revision)) return;
            lastSignal=Date.now();
            setDelayed(Boolean(info.delayed));
            if(info.revision!==rev){changedRevision=info.revision;dirty=true;void update();}
          }catch{disconnect();}
        };
        ws.onclose=()=>{if(socket===ws)socket=null;};
      }catch{disconnect();}
    }
    function resume(){
      if(document.hidden){disconnect();return;}
      connect();
      void update();
    }
    refresh.current=()=>{if(!busy){dirty=true;setRefreshing(true);void update();}};
    resume();
    const timer=setInterval(()=>{
      if(!push||!socket||Date.now()-lastSignal>120000){disconnect();resume();}
    },push?45000:15000);
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("online",resume);
    window.addEventListener("pageshow",resume);
    window.addEventListener("pagehide",disconnect);
    return ()=>{
      controller.abort();
      disconnect();
      clearInterval(timer);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("online",resume);
      window.removeEventListener("pageshow",resume);
      window.removeEventListener("pagehide",disconnect);
    };
  },[]);
  const cats=useMemo(()=>data.categories.map(c=>{
    const brands=c.brands.map(b=>({...b,pending:b.models.includes(SOON),models:b.models.filter(m=>m!==SOON)}));
    return {...c,brands,total:brands.reduce((sum,b)=>sum+b.models.length,0)};
  }),[data]);
  const current=cats.find(c=>c.name===category);
  const group=current?.brands.find(b=>b.name===brand);
  const q=query.trim();
  const filtered=useMemo(()=>{
    const scope=current?[current]:cats;
    const rows=scope.flatMap(c=>(group?[group]:c.brands).flatMap(b=>b.models.map(model=>({category:c,brand:b,model}))));
    return q?searchCatalogEntries(rows,q):rows;
  },[cats,current,group,q]);
  const groups=current?.brands.filter(b=>!q||searchTokens(q).every(term=>b.name.toLowerCase().includes(term)))??[];
  const results=!!group || !!q;
  const placeholder=group?"Search these models":current?"Search brands or models":"Search by model, brand or part";
  const backLabel=expanded?"Close full list":q?(group?brand:current?title(category):"All categories"):group?title(category):"All categories";
  const total=cats.reduce((s,c)=>s+c.total,0);
  const nGroups=cats.reduce((s,c)=>s+c.brands.length,0);
  const first=!current&&!q;
  return <main className="ps" id="top">
    <header className="ps-header"><div className="ps-wrap">
      <button className="ps-logo" onClick={()=>go()}>
        <Image src="/combo-solution.png" width={46} height={46} unoptimized alt=""/>
        <span>Combo Solution<small>{shop.name}</small></span>
      </button>
      <nav aria-label="Main">
        <button onClick={()=>go()}>Catalog</button><a href="#support">Support</a><a href="/admin">Admin</a>
      </nav>
      <a className="ps-admin-mobile" href="/admin" aria-label="Admin panel"><Shield/></a>
      <a className="ps-download" ref={downloadLink} href={apkHref} onClick={requestApk} download="Combo Solution.apk" aria-label="Download Combo Solution APK"><Download/> <span>Download APK</span></a>
    </div></header>
    <div className="ps-wrap">
      {apkHelp&&<aside className="ps-install" aria-label="APK installation help">
        <div className="ps-install-text" role="status">
          <strong>{apkHelp==="repeat"?"Check Downloads before trying again":"Installing Combo Solution?"}</strong>
          <p>If Android shows “Installing…”, keep the current app and avoid starting another install. Check notifications for a prompt. You can search all parts here while you wait.</p>
          <p>New models sync automatically in the app.</p>
        </div>
        <div className="ps-install-actions">
          <button type="button" onClick={()=>{setApkHelp(null);input.current?.focus();}}>Use catalog now <ChevronRight/></button>
          {apkHelp==="repeat"&&<a href={apkHref} download="Combo Solution.apk" onClick={()=>{lastRequest.current=Date.now();setApkHelp("first");}}>Download again</a>}
        </div>
        <button type="button" aria-label="Close installation help" onClick={()=>{setApkHelp(null);downloadLink.current?.focus();}}><X/></button>
      </aside>}
      <section className={"ps-banner"+(first?"":" ps-compact")}>
        {first&&<Image className="ps-hero-art" src="/parts.svg" alt="" width={440} height={310} unoptimized priority/>}
        <div className="ps-banner-content">
          {first?<><div className="ps-kicker"><span className={live&&!delayed?"ps-live":""}/>{live?(delayed?"Saved catalog":"Live catalog"):"Local catalog"} <i/> {total.toLocaleString("en-IN")} entries</div>
          <h1>Find compatible parts</h1></>:<button className="ps-back" onClick={back}><ArrowLeft/>{backLabel}</button>}
          <div className="ps-search"><Search/><input ref={input} aria-label="Search catalog" placeholder={placeholder} value={query} maxLength={96} autoComplete="off"
            onChange={e=>run(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"){if(!first)back()}if(e.key==="Enter") input.current?.blur()}}/>
            {query?<button aria-label="Clear search" onClick={()=>{run("")}}><X/></button>:null}
          </div>
          {first&&<div className="ps-examples"><span>Try</span>{["Y20 folder","PCB","BLP923"].map(term=><button key={term} onClick={()=>run(term)}>{term}</button>)}</div>}
        </div>
      </section>
      <div className="ps-sync">
        <span>{live?(delayed?"Showing the last saved catalog":lastUpdate?"Updated "+lastUpdate:"Live catalog"):"Saved catalog"}</span>
        <button type="button" onClick={()=>refresh.current()} disabled={refreshing}><RefreshCw size={15}/>{refreshing?"Checking…":"Refresh"}</button>
      </div>
      <section className="ps-section" aria-label="Parts catalog">
        <div className="ps-heading"><div>
          <h2>{first?"Browse categories":group?brand:current?title(category):"Search results"}</h2>
          <p aria-live="polite">{first?cats.length+" categories · "+nGroups+" brand groups":results?(filtered.length===1?"1 matching entry":filtered.length+" matching entries"):groups.length+" brand groups"}</p>
        </div>
        {!results&&<div className="ps-switch">{[LayoutGrid,List].map((Icon,i)=><button key={i} aria-label={i?"List view":"Grid view"} aria-pressed={list===!!i} onClick={()=>setList(!!i)}><Icon/></button>)}</div>}</div>
        {first&&<div className={"ps-grid"+(list?" ps-list":"")}>{cats.map((c,i)=>{
          const Icon=icons[i]??Layers3;
          return <button className="ps-tile" key={c.name} onClick={()=>go(c.name)}>
            <span className={"ps-icon tone-"+i%6}><Icon/></span>
            <span className="ps-tiletext"><strong>{title(c.name)}</strong>
            <small className={c.total?"":"ps-soon"}>{c.total?c.brands.length+" groups · ":""}{count(c.total)}</small></span>
            <ChevronRight className="ps-next"/>
          </button>})}</div>}
        {current&&!group&&groups.length>0&&<div className={"ps-grid ps-brands"+(list||q?" ps-list":"")}>
          {groups.map(b=><button className="ps-tile" key={b.name} onClick={()=>go(category,b.name)}>
            <span className="ps-tiletext"><strong><Mark value={b.name} query={q}/></strong>
            <small className={b.models.length?"":"ps-soon"}>{count(b.models.length)}</small></span><ChevronRight className="ps-next"/>
          </button>)}</div>}
        {results&&filtered.length>0&&<div className="ps-results">
          {filtered.slice(0,limit).map((hit,i)=>{
            const id=[hit.category.name,hit.brand.name,hit.model,i].join("/");
            return <ModelCard key={id} open={expanded===id} setOpen={v=>toggle(id,v)} top={!!q&&i===0} category={hit.category.name} brand={hit.brand.name} model={hit.model} query={q}/>;
          })}
          {limit<filtered.length&&<button className="ps-more" onClick={more}>Show more ({filtered.length-limit})</button>}
        </div>}
        {results&&q&&!filtered.length&&(!current||group||!groups.length)&&<div className="ps-blank"><Search/><strong>No matching model</strong><p>Check the model number or try another brand.</p><button onClick={()=>run("")}>Clear search</button></div>}
        {!q&&((group?.pending&&limit>=filtered.length)||(current&&!current.brands.length))&&<div className="ps-blank"><Clock3/><strong>{SOON}</strong><p>New model details will appear here once added.</p></div>}
      </section>
      <footer id="support"><div><h2>{shop.name}</h2><p><MapPin/>{shop.address}</p>
        <div className="ps-calls">{shop.phones.map(n=><a key={n} href={"tel:"+n}><Phone/>{n}</a>)}</div></div>
        <div className="ps-social"><a href={shop.whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle/>WhatsApp Channel<ArrowUpRight/></a>
        <a href={shop.instagram} target="_blank" rel="noopener noreferrer"><Camera/>@combo_solution<ArrowUpRight/></a><a href="/admin">Admin sign in <ChevronRight/></a></div>
      </footer>
    </div>
  </main>;
}
