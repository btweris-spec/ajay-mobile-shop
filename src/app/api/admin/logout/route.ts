import { NextRequest, NextResponse } from "next/server";
import { clearAdminCookie, isTrustedOrigin } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isTrustedOrigin(request)) return NextResponse.json({ error: "Request origin rejected." }, { status: 403 });
  const response = NextResponse.json({ authenticated: false });
  response.headers.set("Set-Cookie", clearAdminCookie());
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
