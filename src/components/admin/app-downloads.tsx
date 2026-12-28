"use client";

import {useEffect, useState} from "react";
import {Camera, Check, ChevronRight, Copy, Download, History, RefreshCw, Smartphone} from "lucide-react";
import type {AppStats} from "@/lib/download-stats";
import {instagramLink} from "@/lib/download-source";
import "./downloads.css";

const format = (v:number) => v.toLocaleString("en-IN");
const stamp = (time:number) => new Date(time).toLocaleString("en-IN",{
  day:"numeric",month:"short",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"
});
const measure = {downloads:"Downloads",instagram:"Instagram",opens:"First opens"} as const;
type Metric = keyof typeof measure;

function Growth({data}:{data:AppStats}) {
  const [monthly,setMonthly]=useState(false);
  const [metric,setMetric]=useState<Metric>("downloads");
  const [selected,setSelected]=useState("");
  const points=monthly?data.months:data.days;
  const current=points.find(p=>p.period===selected)??points[points.length-1];
  const maximum=Math.max(1,...points.map(p=>p[metric]));
  function label(period:string,full=false) {
    const date=new Date(period+(monthly?"-01":"")+"T00:00:00Z");
    return date.toLocaleDateString("en-IN",{
      timeZone:"UTC",month:monthly||full?"short":undefined,day:monthly?undefined:"numeric",
      year:full?"numeric":undefined
    });
  }
  return <section className="dl-box dl-growth" aria-label="App growth">
    <div className="dl-row">
      <h2>Growth</h2>
      <div className="dl-segment" role="group" aria-label="Chart period">
        {[false,true].map(mode=><button key={String(mode)} aria-pressed={mode===monthly}
          onClick={()=>{setMonthly(mode);setSelected("");}}>{mode?"Monthly":"Daily"}</button>)}
      </div>
    </div>
    <div className="dl-metrics" role="group" aria-label="Chart metric">
      {(Object.keys(measure) as Metric[]).map(key=><button key={key} data-metric={key}
        aria-pressed={key===metric} onClick={()=>setMetric(key)}><i/>{measure[key]}</button>)}
    </div>
    <div className="dl-chart" data-metric={metric} aria-label={monthly?"Last 12 months":"Last 7 days"}>
      {points.map(p=><button key={p.period} aria-pressed={current===p}
        aria-label={label(p.period,true)+" · "+(p.available?format(p[metric])+" "+measure[metric]:"Before tracking")}
        onClick={()=>setSelected(p.period)} onFocus={()=>setSelected(p.period)}>
        <span className="dl-column">
          {p.available?<span className="dl-bar" style={{height:p[metric]?Math.max(3,p[metric]/maximum*100)+"%":"2px"}}>
            <b>{p[metric]>999?Intl.NumberFormat("en",{notation:"compact"}).format(p[metric]):format(p[metric])}</b>
          </span>:<span className="dl-missing">–</span>}
        </span>
        <span>{label(p.period)}</span>
      </button>)}
    </div>
    <div className="dl-detail" aria-live="polite">
      <strong>{label(current.period,true)}</strong>
      {current.available?<span>{format(current.downloads)} downloads · {format(current.instagram)} Instagram · {format(current.opens)} first opens</span>
        :<span>Tracking had not started yet.</span>}
    </div>
    <p>Tracking started {stamp(data.started)} IST. A dash means no coverage.</p>
  </section>;
}

function Releases({data}:{data:AppStats}) {
  const release=data.release;
  const total=release?.versions.reduce((sum,row)=>sum+row.downloads,0)??0;
  return <section className="dl-box dl-releases">
    <h2>All APK versions</h2>
    {release?<><div className="dl-total"><strong>{format(total)}</strong> GitHub downloads</div>
      <div className="dl-versions">
        {release.versions.map(({version,downloads},i)=><div key={version}>
          <div className="dl-row"><span>v{version} {!i&&<small>Latest</small>}</span><b>{format(downloads)}</b></div>
          <div className="dl-track"><div style={{width:(downloads/Math.max(1,total)*100)+"%"}}/></div>
        </div>)}
      </div>
      <p>{data.now-release.checked>300000?"Last saved count":"Checked"} {stamp(release.checked)} IST</p>
      <p>Includes older APKs, updates and repeat requests. Website downloads can already be in this total.</p>
    </>:<p>GitHub counts are unavailable right now. Website tracking continues.</p>}
  </section>;
}

function InstagramLink() {
  const [result,setResult]=useState("");
  async function copy(){
    try { await navigator.clipboard.writeText(instagramLink); setResult("Copied"); }
    catch { setResult("Select the link below to copy it."); }
  }
  return <section className="dl-box dl-source">
    <div className="dl-row">
      <h2>Instagram bio link</h2>
      <button className="dl-copy" onClick={copy}>{result==="Copied"?<Check/>:<Copy/>}{result==="Copied"?"Copied":"Copy link"}</button>
    </div>
    {result && result!=="Copied"&&<p role="status">{result}</p>}
    <input aria-label="Instagram tracking link" readOnly value={instagramLink} onFocus={e=>e.currentTarget.select()}/>
    <p>Use this link in your bio. We also recognise Instagram referrals and its in-app browser. A typed address may not show its source.</p>
  </section>;
}

function Overview({data}:{data:AppStats}){
  const [yesterday,today]=data.days.slice(-2);
  const since="Since "+stamp(data.started).split(",")[0];
  const cards=[
    {label:"Today",value:format(today.downloads),hint:"APK downloads",Icon:Download},
    {label:"Yesterday",value:yesterday.available?format(yesterday.downloads):"—",hint:yesterday.available?"APK downloads":"Before tracking",Icon:History},
    {label:"Instagram",value:format(data.totals.instagram),hint:"Of "+format(data.totals.downloads)+" tracked downloads",Icon:Camera},
    {label:"First opens",value:format(data.totals.opens),hint:since,Icon:Smartphone}
  ];
  return <>
    <section className="dl-cards" aria-label="App overview">
      {cards.map(({label,value,hint,Icon})=><div className="dl-box" key={label}>
        <div className="dl-row">{label}<Icon/></div><strong>{value}</strong><p>{hint}</p>
      </div>)}
    </section>
    <div className="dl-grid">
      <Growth data={data}/>
      <Releases data={data}/>
      <section className="dl-box dl-summary">
        <h2>Website downloads</h2>
        <div className="dl-row"><strong>{format(data.totals.downloads)}</strong><span>{since}</span></div>
        <p>Full APK transfers through rajmobile.shop, including {format(data.totals.updates)} marked as in-app updates. Instagram is a subset of this count.</p>
        <details><summary><ChevronRight/>How first opens are counted</summary>
          <p>From v3.7.1, a fresh install reports once on first launch. Upgrades are excluded. Offline reports count when received. Reinstalling can count again.</p>
        </details>
      </section>
      <InstagramLink/>
    </div>
  </>;
}

export default function AppDownloads() {
  const [data,setData]=useState<AppStats|null>(null);
  const [error,setError]=useState("");
  const [cycle,setCycle]=useState(0);
  const [busy,setBusy]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    let loading=false;
    async function refresh(){
      if(loading||document.hidden) return;
      loading=true;
      try {
        const r=await fetch("/api/admin/downloads",{cache:"no-store",signal:controller.signal});
        if(r.status===401) { setData(null); throw Error("Session expired. Reload to sign in."); }
        if(!r.ok) throw Error();
        const stats=await r.json();
        if(!controller.signal.aborted){setData(stats); setError("");}
      } catch(e) {
        if(!controller.signal.aborted) setError(e instanceof Error && e.message.startsWith("Session expired")?
          e.message:"Could not refresh download stats. Try again in a moment.");
      } finally {
        loading=false;
        if(!controller.signal.aborted)setBusy(false);
      }
    }
    void refresh();
    const id=setInterval(refresh,60000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{controller.abort();clearInterval(id);document.removeEventListener("visibilitychange",refresh);};
  },[cycle]);
  return <div className="dl">
    <div className="dl-row dl-head">
      <div><h1>App downloads</h1><p>{data?"Updated "+stamp(data.now)+" IST":busy?"Loading activity…":"Combo Solution"}</p></div>
      <button disabled={busy} onClick={()=>{setBusy(true);setCycle(c=>c+1);}}><RefreshCw/>Refresh</button>
    </div>
    {error&&<p role="alert" className="pa-note">{error}</p>}
    {data&&<Overview data={data}/>}
  </div>;
}
