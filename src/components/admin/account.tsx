"use client";

import {useEffect, useState, type FormEvent} from "react";
import {CheckCircle2, Eye, EyeOff, LockKeyhole, ShieldCheck} from "lucide-react";

export function PasswordField({name,label,autoComplete,id=name}:{
  name:string; label:string; autoComplete:"current-password"|"new-password"; id?:string;
}) {
  const [visible,setVisible]=useState(false);
  return <div className="pa-field">
    <label htmlFor={id}>{label}</label>
    <div className="pa-password">
      <input id={id} name={name} type={visible?"text":"password"} autoComplete={autoComplete}
        required maxLength={256} minLength={autoComplete==="new-password"?14:1}
        spellCheck={false} autoCapitalize="none"/>
      <button type="button" aria-label={(visible?"Hide ":"Show ")+label.toLowerCase()}
        aria-controls={id} onClick={()=>setVisible(!visible)}>{visible?<EyeOff/>:<Eye/>}</button>
    </div>
  </div>;
}

export default function AdminAccount(){
  const [email,setEmail]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState(false);
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try {
        const r=await fetch("/api/admin/login",{cache:"no-store",signal:controller.signal});
        const data=await r.json();
        if(!r.ok||!data.email) throw Error();
        if(!controller.signal.aborted)setEmail(data.email);
      } catch {
        if(!controller.signal.aborted)setError("Could not load your account. Reload to sign in again.");
      }
    }
    void load();
    return ()=>controller.abort();
  },[]);
  async function change(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy||!email) return;
    setSuccess(false);
    setError("");
    const form=new FormData(e.currentTarget);
    const password=String(form.get("password"));
    const newPassword=String(form.get("newPassword"));
    const confirmPassword=String(form.get("confirmPassword"));
    if(newPassword!==confirmPassword)return setError("The new passwords do not match.");
    if(newPassword.trim().length<14)return setError("Use at least 14 characters.");
    if(newPassword===password)return setError("Choose a different admin password.");
    setBusy(true);
    try{
      const r=await fetch("/api/admin/login",{method:"PUT",cache:"no-store",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({password,newPassword,confirmPassword})});
      const data=await r.json();
      if(!r.ok){setError(data.error||"Could not change the admin password.");return;}
      setVersion(v=>v+1);
      setSuccess(true);
    }catch{
      setError("Could not confirm the change. Reload and check your login.");
    }finally{setBusy(false);}
  }
  return <section className="pa-account" aria-label="Admin account">
    <div className="pa-identity">
      <div className="pa-eyebrow"><ShieldCheck/>Combo Solution</div>
      <h1>Admin account</h1>
      <p>Gmail ID</p>
      <strong>{email||"—"}</strong>
    </div>
    <div className="pa-panel pa-change">
      <h2>Change admin password</h2>
      <p>This password is only for Combo Solution. Keep your Gmail password separate.</p>
      {email&&<form key={version} onSubmit={change} method="post" onInput={()=>{setError("");setSuccess(false);}}>
        <input type="email" name="email" readOnly value={email} hidden autoComplete="username"/>
        <PasswordField name="password" label="Current admin password" autoComplete="current-password"/>
        <PasswordField name="newPassword" label="New admin password" autoComplete="new-password"/>
        <p className="pa-hint">Use at least 14 characters.</p>
        <PasswordField name="confirmPassword" label="Confirm new password" autoComplete="new-password"/>
        <button type="submit" className="pa-primary" disabled={busy}>
          <LockKeyhole/>{busy?"Saving…":"Change password"}
        </button>
        <p>Other sessions will be signed out.</p>
      </form>}
      {error&&<p className="pa-note" role="alert">{error}</p>}
      {success&&<p className="pa-note" role="status"><CheckCircle2/>Password changed. You’re still signed in here.</p>}
    </div>
  </section>;
}
