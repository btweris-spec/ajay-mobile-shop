import { cleanCatalog } from "@/lib/catalog-clean";
import { NextResponse } from "next/server";
import { getCatalogRepository } from "@/lib/catalog-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const snapshot = (await getCatalogRepository()).read();
    return NextResponse.json({ ...snapshot, catalog: cleanCatalog(snapshot.catalog) }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Catalog is temporarily unavailable." }, { status: 503 });
  }
}
