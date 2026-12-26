"use client";

import {useEffect, useMemo, useRef, useState} from "react";
import Image from "next/image";
import {Smartphone, ShieldCheck, Layers3, Cpu, BatteryCharging, Scan, SmartphoneNfc, Power, PlugZap, CardSim, Camera, Speaker, PanelsTopLeft, Cable, Fingerprint, Search, X, ChevronRight, ArrowLeft, Download, MessageCircle, Phone, MapPin, Copy, Check, ArrowUpRight, Clock3, List, LayoutGrid} from "lucide-react";
import seed from "@/data/compatibility.json";
import {cleanCatalog, SOON} from "@/lib/catalog-clean";
import {searchCatalogEntries, searchTokens} from "@/lib/catalog-search";
import type {AdminCatalog} from "@/lib/admin-catalog";
import "./store.css";

const shop = {
  name: "Ajay Mobile Shop", address:"Banduk Wali Gali, Ghanta Ghar, Raebareli, Uttar Pradesh 229001",
  phones:["9651198682","7992173502","7889275113"],
  whatsapp:"https://whatsapp.com/channel/0029Vb9JVypDzgT84vHgL13P",
  instagram:"https://instagram.com/prime_support_official"
};
const icons = [Smartphone,ShieldCheck,Layers3,Cpu,BatteryCharging,Scan,SmartphoneNfc,Power,PlugZap,CardSim,Camera,Speaker,PanelsTopLeft,Cable,Fingerprint];
const serial = /^\d+(?:\s*\.\s*|\s+)/;
function title(name:string) {
  return name.replace(serial,"").replace(/\s*\/\s*/g," / ").replace(/ LIST$/i,"").toLowerCase()
    .replace(/\b[a-z]/g, s=>s.toUpperCase()).replace(/\b(Sim|Oca|Lcd|Usb|Uv)\b/g,s=>s.toUpperCase());
}
function count(n:number) { return n === 0 ? SOON : n.toLocaleString("en-IN")+(n===1?" entry":" entries"); }
function Mark({value,query}:{value:string;query:string}) {
  const parts = searchTokens(query).filter(Boolean).sort((a,b)=>b.length-a.length);
  if(!parts.length) return <>{value}</>;
  const re = new RegExp("("+parts.join("|")+")","gi");
  return <>{value.split(re).map((part,i)=>i%2===1?<mark key={i}>{part}</mark>:part)}</>;
}
function ModelCard({model,query,brand,category,top}:{model:string;query:string;brand:string;category:string;top:boolean}) {
  const [open,setOpen]=useState(false);
  const [copy,setCopy]=useState<"Copy"|"Copied"|"Select text">("Copy");
  const textRef=useRef<HTMLParagraphElement>(null);
  const raw=model.replace(serial,"");
  const credit=raw.match(/^\(([^)]*(?:mobile|shop|tech spare|telecom|spare parts|enterprise|agency|communication|center|itworld|folders)[^)]*)\)\s*\.?\s*/i);
  const line=raw.slice(credit?.[0].length??0).replace(/[=✅\s]+$/gu,"");
  const parts=line.split(/\s*=\s*/g).filter(Boolean);
  const long=parts.length>8 || (parts.length>1 && line.length>220);
  const keys=searchTokens(query);
  const picked=keys.length ? parts.filter(p=>keys.some(k=>p.toLowerCase().includes(k))) : [];
  const exact=picked.filter(p=>keys.some(k=>p.toLowerCase().split(/[^a-z0-9]+/).includes(k)));
  const short=Array.from(new Set([...exact,...picked,...parts])).slice(0,7);
  const visible=long && !open ? short : parts;
  const onCopy=async()=>{
    try {
      await navigator.clipboard.writeText([title(category)+" · "+brand,line,credit?.[1]?.trim(),"https://rajmobile.shop"].filter(Boolean).join("\n"));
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
    {credit&&<small>{credit[1].trim()}</small>}
  </article>;
}

export default function Home(){
  const [data,setData]=useState<AdminCatalog>(seed);
  const [live,setLive]=useState(false);
  const [category,setCategory]=useState("");
  const [brand,setBrand]=useState("");
  const [query,setQuery]=useState("");
  const [list,setList]=useState(false);
  const [limit,setLimit]=useState(24);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const controller=new AbortController();
    let rev=-1, busy=false;
    async function update(){
      if (busy||document.hidden||controller.signal.aborted) return;
      busy=true;
      const opts={signal:controller.signal,cache:"no-store" as const};
      try {
        const r=await fetch("/api/catalog/revision",opts);
        if(!r.ok) throw Error();
        if((await r.json()).revision!==rev){
          const res=await fetch("/api/catalog",opts);
          if(!res.ok) throw Error();
          const snap=await res.json();
          const clean=cleanCatalog(snap.catalog);
          if(controller.signal.aborted) return;
          setData(clean);rev=snap.revision;
        }
        setLive(true);
      } catch{ if(!controller.signal.aborted)setLive(false); }
      finally{busy=false;}
    }
    void update();
    const timer=setInterval(update,15000);
    document.addEventListener("visibilitychange",update);
    window.addEventListener("online",update);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",update);window.removeEventListener("online",update);};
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
  const run=(val:string)=>{setQuery(val);setLimit(24)};
  function go(c="",b=""){ setCategory(c);setBrand(b);run(""); window.scrollTo({top:0,behavior:"instant"}); }
  const placeholder=group?"Search these models":current?"Search brands or models":"Search by model, brand or part";
  const back=()=>go(group?category:"");
  const total=cats.reduce((s,c)=>s+c.total,0);
  const nGroups=cats.reduce((s,c)=>s+c.brands.length,0);
  const first=!current&&!q;
  return <main className="ps" id="top">
    <header className="ps-header"><div className="ps-wrap">
      <button className="ps-logo" onClick={()=>go()}>
        <Image src="/prime.png" width={46} height={46} unoptimized alt=""/>
        <span>{shop.name}<small>Prime Support</small></span>
      </button>
      <nav aria-label="Main">
        <button onClick={()=>go()}>Catalog</button><a href="#support">Support</a><a href="/admin">Admin</a>
      </nav>
      <a className="ps-download" href="/api/app/latest" download><Download/> <span>Download APK</span></a>
    </div></header>
    <div className="ps-wrap">
      <section className={"ps-banner"+(first?"":" ps-compact")}>
        {first&&<Image className="ps-hero-art" src="/parts.svg" alt="" width={440} height={310} unoptimized priority/>}
        <div className="ps-banner-content">
          {first?<><div className="ps-kicker"><span className={live?"ps-live":""}/>{live?"Live catalog":"Local catalog"} <i/> {total.toLocaleString("en-IN")} entries</div>
          <h1>Find compatible parts</h1></>:<button className="ps-back" onClick={back}><ArrowLeft/>{group?title(category):"All categories"}</button>}
          <div className="ps-search"><Search/><input ref={input} aria-label="Search catalog" placeholder={placeholder} value={query} maxLength={96} autoComplete="off"
            onChange={e=>run(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"){if(query)run("");else back()}if(e.key==="Enter") input.current?.blur()}}/>
            {query?<button aria-label="Clear search" onClick={()=>{run("");input.current?.focus()}}><X/></button>:null}
          </div>
          {first&&<div className="ps-examples"><span>Try</span>{["Y20 folder","A15 glass","BLP923"].map(term=><button key={term} onClick={()=>run(term)}>{term}</button>)}</div>}
        </div>
      </section>
      <section className="ps-section" aria-label="Parts catalog">
        <div className="ps-heading"><div>
          <h2>{first?"Browse categories":group?brand:current?title(category):"Search results"}</h2>
          <p aria-live="polite">{first?cats.length+" categories · "+nGroups+" brand groups":results?filtered.length+" matching entries":groups.length+" brand groups"}</p>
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
          {filtered.slice(0,limit).map((hit,i)=><ModelCard key={[q,hit.category.name,hit.brand.name,i].join("/")} top={!!q&&i===0} category={hit.category.name} brand={hit.brand.name} model={hit.model} query={q}/>)}
          {limit<filtered.length&&<button className="ps-more" onClick={()=>setLimit(n=>n+24)}>Show more ({filtered.length-limit})</button>}
        </div>}
        {results&&q&&!filtered.length&&(!current||group||!groups.length)&&<div className="ps-blank"><Search/><strong>No matching model</strong><p>Check the model number or try another brand.</p><button onClick={()=>run("")}>Clear search</button></div>}
        {!q&&((group?.pending&&limit>=filtered.length)||(current&&!current.brands.length))&&<div className="ps-blank"><Clock3/><strong>{SOON}</strong><p>New model details will appear here once added.</p></div>}
      </section>
      <footer id="support"><div><h2>{shop.name}</h2><p><MapPin/>{shop.address}</p>
        <div className="ps-calls">{shop.phones.map(n=><a key={n} href={"tel:"+n}><Phone/>{n}</a>)}</div></div>
        <div className="ps-social"><a href={shop.whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle/>WhatsApp Channel<ArrowUpRight/></a>
        <a href={shop.instagram} target="_blank" rel="noopener noreferrer"><Camera/>Instagram<ArrowUpRight/></a><a href="/admin">Admin sign in <ChevronRight/></a></div>
      </footer>
    </div>
  </main>;
}
