import { NextRequest, NextResponse } from "next/server";
import { adminAuthConfigured, createAdminCookie, isTrustedOrigin, verifyAdminPassword } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const attempts = new Map<string, { count: number; startedAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

export async function POST(request: NextRequest) {
  if (!isTrustedOrigin(request)) return NextResponse.json({ error: "Request origin rejected." }, { status: 403 });
  if (!adminAuthConfigured()) return NextResponse.json({ error: "Admin authentication is not configured." }, { status: 503 });

  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const previous = attempts.get(client);
  const state = !previous || now - previous.startedAt > WINDOW_MS ? { count: 0, startedAt: now } : previous;
  if (state.count >= MAX_ATTEMPTS) return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  state.count += 1;
  attempts.set(client, state);

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 2048) return NextResponse.json({ error: "Invalid request." }, { status: 413 });
  let body: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > 2048) return NextResponse.json({ error: "Invalid request." }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const password = body && typeof body === "object" && "password" in body ? body.password : null;
  if (typeof password !== "string" || password.length > 256 || !verifyAdminPassword(password)) {
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  attempts.delete(client);
  const response = NextResponse.json({ authenticated: true });
  response.headers.set("Set-Cookie", createAdminCookie());
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
