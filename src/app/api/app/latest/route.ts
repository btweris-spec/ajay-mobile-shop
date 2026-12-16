import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

let cached: { url: string; name: string; size: number; ts: number } | null = null;
const TTL = 60 * 60 * 1000;

async function resolveAsset(): Promise<{ url: string; name: string; size: number } | null> {
  if (cached && Date.now() - cached.ts < TTL) return cached;
  try {
    const apiRes = await fetch(
      "https://api.github.com/repos/btweris-spec/ajay-mobile-shop-app/releases/tags/latest",
      { cache: "no-store", headers: { "User-Agent": "unoworld-site" } }
    );
    if (apiRes.ok) {
      const release = await apiRes.json() as { assets?: { name: string; browser_download_url: string; size: number }[] };
      const apks = (release.assets || []).filter(a => a.name.endsWith(".apk"));
      apks.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
      if (apks[0]) {
        cached = { url: apks[0].browser_download_url, name: apks[0].name, size: apks[0].size, ts: Date.now() };
        return cached;
      }
    }
  } catch {}
  return null;
}

export async function GET(req: Request) {
  const asset = await resolveAsset();
  if (!asset) {
    return NextResponse.json({ error: "APK unavailable" }, { status: 502 });
  }

  const range = req.headers.get("range");
  const upstream = await fetch(asset.url, {
    cache: "no-store",
    redirect: "follow",
    headers: range ? { Range: range } : undefined,
  });

  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json({ error: "upstream " + upstream.status }, { status: 502 });
  }

  const headers = new Headers();
  headers.set("Content-Type", "application/vnd.android.package-archive");
  headers.set("Content-Disposition", `attachment; filename="${asset.name}"`);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=300");
  const len = upstream.headers.get("content-length");
  if (len) headers.set("Content-Length", len);
  else headers.set("Content-Length", String(asset.size));
  const cr = upstream.headers.get("content-range");
  if (cr) headers.set("Content-Range", cr);

  const buf = await upstream.arrayBuffer();
  headers.set("Content-Length", String(buf.byteLength));
  return new NextResponse(buf, { status: 200, headers });
}
