import "server-only";

import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "ajay_admin_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;

function sessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

export function adminAuthConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD_HASH && sessionSecret());
}

export function isTrustedOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const configuredOrigin = process.env.ADMIN_ORIGIN;
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(request.url).protocol.replace(":", "");
  const expected = configuredOrigin || (host ? `${protocol}://${host}` : "");
  try {
    return new URL(origin).origin === new URL(expected).origin;
  } catch {
    return false;
  }
}

function signature(payload: string) {
  const secret = sessionSecret();
  if (!secret) throw new Error("Admin session signing is not configured.");
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createAdminCookie() {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS })).toString("base64url");
  const token = `${payload}.${signature(payload)}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function clearAdminCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`;
}

export function hasAdminSession(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token || !sessionSecret()) return false;
  const [payload, suppliedSignature, extra] = token.split(".");
  if (!payload || !suppliedSignature || extra) return false;
  let expectedSignature: string;
  let parsed: { exp?: number };
  try {
    expectedSignature = signature(payload);
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
  } catch {
    return false;
  }
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  return typeof parsed.exp === "number" && parsed.exp > Math.floor(Date.now() / 1000);
}

export function verifyAdminPassword(password: string) {
  const stored = process.env.ADMIN_PASSWORD_HASH ?? "";
  const [algorithm, saltHex, digestHex, extra] = stored.split("$");
  if (algorithm !== "scrypt" || !/^[a-f\d]{32}$/i.test(saltHex ?? "") || !/^[a-f\d]{128}$/i.test(digestHex ?? "") || extra) return false;

  try {
    const expected = Buffer.from(digestHex, "hex");
    const supplied = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length, {
      N: 32768,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    }) as Buffer;
    return timingSafeEqual(expected, supplied);
  } catch {
    return false;
  }
}

export { SESSION_TTL_SECONDS };
