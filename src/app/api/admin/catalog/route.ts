import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession, isTrustedOrigin } from "@/lib/admin-auth";
import { getCatalogRepository, isCatalog } from "@/lib/catalog-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_CATALOG_BYTES = 10 * 1024 * 1024;

export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  try {
    const repository = await getCatalogRepository();
    const snapshot = repository.read();
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "Catalog storage is unavailable." }, { status: 503 });
  }
}

export async function PUT(request: NextRequest) {
  if (!isTrustedOrigin(request)) return NextResponse.json({ error: "Request origin rejected." }, { status: 403 });
  if (!hasAdminSession(request)) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_CATALOG_BYTES) return NextResponse.json({ error: "Catalog is too large." }, { status: 413 });

  let body: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_CATALOG_BYTES) return NextResponse.json({ error: "Catalog is too large." }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid catalog JSON." }, { status: 400 });
  }

  const catalog = body && typeof body === "object" && "catalog" in body ? body.catalog : body;
  if (!isCatalog(catalog)) return NextResponse.json({ error: "Catalog data did not match the expected format." }, { status: 400 });

  try {
    const snapshot = await (await getCatalogRepository()).save(catalog);
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "Catalog could not be published." }, { status: 500 });
  }
}
