import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { getStats } from "@/lib/download-stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control":"private, no-store" };

export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({error:"Sign in to see downloads."}, {status:401,headers});
  }
  try {
    return NextResponse.json(await getStats(), {headers});
  } catch {
    return NextResponse.json({error:"Download history is temporarily unavailable."}, {status:503,headers});
  }
}
