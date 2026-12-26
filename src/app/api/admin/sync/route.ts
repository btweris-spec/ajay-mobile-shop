import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession, isTrustedOrigin } from "@/lib/admin-auth";
import { getCatalogRepository } from "@/lib/catalog-db";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function POST(request:NextRequest) {
  if (!isTrustedOrigin(request)) return NextResponse.json({error:"Request origin rejected."},{status:403});
  if (!hasAdminSession(request)) return NextResponse.json({error:"Sign in again."},{status:401});
  try {
    const repo=await getCatalogRepository();
    await repo.sync();
    const sync=repo.status();
    return NextResponse.json({...repo.read(),sync},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return NextResponse.json({error:"Could not check for updates."},{status:503});
  }
}
