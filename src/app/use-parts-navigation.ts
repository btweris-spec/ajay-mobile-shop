"use client";
import {useEffect,useRef,useState} from "react";

const home = {category:"",brand:"",query:"",list:false,limit:24,expanded:"",depth:0,y:0};
type View=typeof home;
function snapshot(v:View) {
  window.history.replaceState({...window.history.state,comboCatalog:v},"");
}
function scroll(y:number) {
  requestAnimationFrame(()=>window.scrollTo({top:y,behavior:"instant"}));
}

export function usePartsNavigation(){
  const [view,display]=useState(home);
  const active=useRef(home);
  const leaving=useRef(false);
  const edit=useRef<string|null>(null);
  useEffect(()=>{
    const previous=history.scrollRestoration;
    history.scrollRestoration="manual";
    function restore(){
      const next=history.state?.comboCatalog as View | undefined;
      leaving.current=false;
      const query=edit.current;
      edit.current=null;
      const state=query===null ? next??home : {...(next??home),query,limit:24,expanded:"",y:0};
      if(query!==null) snapshot(state);
      active.current=state;
      display(state);
      if(query===null && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
      if(!location.hash) scroll(state.y);
    }
    const cachePosition=()=>snapshot({...active.current,y:window.scrollY});
    if(history.state?.comboCatalog) restore(); else snapshot(home);
    window.addEventListener("popstate",restore);
    window.addEventListener("pagehide",cachePosition);
    return ()=>{
      history.scrollRestoration=previous;
      window.removeEventListener("popstate",restore);
      window.removeEventListener("pagehide",cachePosition);
    };
  },[]);
  function show(change:Partial<View>, push=false, top=false){
    if(leaving.current) return;
    const before={...active.current,y:window.scrollY};
    const next={...before,...change,y:top?0:before.y,depth:before.depth+Number(push)};
    if(push) {
      snapshot(before);
      history.pushState({comboCatalog:next},"");
    } else snapshot(next);
    active.current=next;
    display(next);
    if(top) scroll(0);
  }
  function retreat(steps=1){
    if(leaving.current) return;
    if(active.current.depth>=steps && steps>0 && history.state?.comboCatalog && history.length>steps) {
      leaving.current=true;
      history.go(-steps);
    } else show({...home,list:active.current.list},false,true);
  }
  function go(category="",brand=""){
    if(!category) {
      if(active.current.depth) retreat(active.current.depth);
      else show({...home,list:active.current.list},false,true);
    } else show({category,brand,query:"",limit:24,expanded:""},true,true);
  }
  function run(value:string) {
    const v=active.current;
    if(!value.trim() && v.query.trim()) return retreat(v.expanded?2:1);
    if(v.expanded) {
      if(v.query.trim()) {edit.current=value;retreat();}
      else show({query:value,limit:24,expanded:""},false,true);
      return;
    }
    const first=!!value.trim() && !v.query.trim();
    show({query:value,limit:24,expanded:""},first,first);
  }
  function toggle(key:string,open:boolean) {
    if(!open) retreat();
    else show({expanded:key},!active.current.expanded);
  }
  return {view,go,run,back:()=>retreat(),toggle,setList:(list:boolean)=>show({list}),more:()=>show({limit:active.current.limit+24})};
}
