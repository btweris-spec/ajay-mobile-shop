import { NextResponse } from "next/server";
import { getCatalogRepository } from "@/lib/catalog-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { revision, updatedAt } = (await getCatalogRepository()).read();
    return NextResponse.json({ revision, updatedAt }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Catalog is temporarily unavailable." }, { status: 503 });
  }
}
