import { NextRequest, NextResponse } from "next/server";
import { adminAuthConfigured, createAdminCookie, hasAdminSession, isTrustedOrigin } from "@/lib/admin-auth";
import { checkPassword, gmailAddress, owner, changePassword, type Owner } from "@/lib/admin-account";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control":"private, no-store" };
const attempts = new Map<string, { count:number; until:number }>();
const WINDOW_MS=15*60*1000;
const MAX_ATTEMPTS=8;

function limitReached(key:string) {
  const now=Date.now();
  let state=attempts.get(key);
  if (!state || now >= state.until) {
    if (attempts.size >= 4096) {
      for (const [ip,entry] of attempts) if (entry.until <= now) attempts.delete(ip);
      if (attempts.size >= 4096) return true;
    }
    state={count:0,until:now+WINDOW_MS};
    attempts.set(key,state);
  }
  state.count++;
  return state.count > MAX_ATTEMPTS;
}

function fail(error:string,status:number) {
  return NextResponse.json({error},{status,headers});
}
function unavailable() {
  return fail("Admin sign-in is unavailable. Please try again later.",503);
}
function signedIn(account:Owner) {
  const res=NextResponse.json({authenticated:true},{headers});
  res.headers.set("Set-Cookie",createAdminCookie(account));
  return res;
}

// Do not expose the configured email until the admin is authenticated.
export async function GET(request:NextRequest) {
  if (!adminAuthConfigured()) return unavailable();
  try {
    const account=owner();
    return NextResponse.json({
      configured:true,
      ...(hasAdminSession(request)?{email:account.email}:{})
    },{headers});
  } catch { return unavailable(); }
}

async function submit(request:NextRequest, action:"login"|"account") {
  if (!isTrustedOrigin(request)) return fail("Request origin rejected.",403);
  if (!adminAuthConfigured()) return unavailable();
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return fail("Invalid request.",400);
  }
  const client=request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim().slice(0,64)||"unknown";
  if (limitReached(client)) return fail("Too many attempts. Please wait 15 minutes.",429);
  if (Number(request.headers.get("content-length"))>4096) return fail("Invalid request.",413);
  let body:Record<string,unknown>;
  try {
    const text=await request.text();
    if (Buffer.byteLength(text)>4096) return fail("Invalid request.",413);
    body=JSON.parse(text);
    if (!body || typeof body!=="object" || Array.isArray(body)) return fail("Invalid request.",400);
  } catch { return fail("Invalid request.",400); }

  try {
    const account=owner();
    const email=gmailAddress(body.email);
    const password=body.password;
    const invalid=()=>fail("Check your Gmail ID and admin password.",401);
    if (typeof password!=="string" || !password || password.length>256) return invalid();
    if (action==="login") {
      const valid=checkPassword(password,account.verifier);
      if (!valid || !account.email || email!==account.email) return invalid();
      attempts.delete(client);
      return signedIn(account);
    }

    if (!hasAdminSession(request)) return fail("Sign in again to change your password.",401);
    if (!checkPassword(password,account.verifier)) return fail("Check your current admin password.",401);
    const next=body.newPassword;
    if (typeof next!=="string" || next.trim().length<14 || next.length>256) {
      return fail("Use 14 to 256 characters for your new admin password.",400);
    }
    if (next!==body.confirmPassword) return fail("The new passwords do not match.",400);
    if (next===password) return fail("Choose a different admin password.",400);
    const updated=changePassword(account,next);
    attempts.delete(client);
    return signedIn(updated);
  } catch { return unavailable(); }
}
export function POST(request:NextRequest) { return submit(request,"login"); }
export function PUT(request:NextRequest) { return submit(request,"account"); }
