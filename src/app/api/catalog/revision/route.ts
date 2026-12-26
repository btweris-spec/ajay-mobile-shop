import { NextResponse } from "next/server";
import { getCatalogRepository } from "@/lib/catalog-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const repository=await getCatalogRepository();
    const { revision, updatedAt } = repository.read();
    const { successAt, checkedAt, automatic, error } = repository.status();
    return NextResponse.json({ revision, updatedAt, autoSync:automatic, lastSourceCheck:checkedAt, lastSourceSuccess:successAt, sourceAvailable:!!successAt && !error }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Catalog is temporarily unavailable." }, { status: 503 });
  }
}
