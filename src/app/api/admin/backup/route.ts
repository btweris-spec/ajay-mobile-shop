import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { getCatalogRepository } from "@/lib/catalog-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  try {
    const repository = await getCatalogRepository();
    const bytes = Buffer.from(await repository.backup());
    return new NextResponse(bytes, {
      headers: {
        "Cache-Control": "no-store, private",
        "Content-Disposition": 'attachment; filename="combo-solution-catalog.sqlite"',
        "Content-Type": "application/vnd.sqlite3",
      },
    });
  } catch {
    return NextResponse.json({ error: "Catalog backup is unavailable." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = process.env.ADMIN_ORIGIN ?? new URL(request.url).origin;
  if (origin !== expectedOrigin || !hasAdminSession(request)) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "Backup file exceeds the 10 MB limit." }, { status: 413 });
  }

  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "Backup file is empty or exceeds the 10 MB limit." }, { status: 400 });
    }
    const snapshot = await (await getCatalogRepository()).restore(bytes);
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store, private" } });
  } catch (error) {
    const invalid = error instanceof Error && (error.message.includes("backup") || error.message.includes("Backup"));
    return NextResponse.json(
      { error: invalid ? "Backup is invalid or incompatible." : "Catalog restore is unavailable." },
      { status: invalid ? 400 : 503 },
    );
  }
}
