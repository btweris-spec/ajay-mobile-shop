import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

let cached: { data: ArrayBuffer; name: string; ts: number } | null = null;
const TTL = 30 * 60 * 1000;

async function downloadApk(): Promise<{ data: ArrayBuffer; name: string } | null> {
  if (cached && Date.now() - cached.ts < TTL) return cached;

  let apkName = "";
  let apkUrl = "";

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
        apkName = apks[0].name;
        apkUrl = apks[0].browser_download_url;
      }
    }
  } catch {}

  if (!apkUrl) {
    const manifestRes = await fetch(
      "https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/latest.json",
      { cache: "no-store", redirect: "follow" }
    );
    if (!manifestRes.ok) return null;
    const manifest = await manifestRes.json() as { versionName?: string };
    if (!manifest?.versionName) return null;
    apkName = `UNOWORLD-${manifest.versionName}.apk`;
    apkUrl = `https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/${apkName}`;
  }

  const apkRes = await fetch(apkUrl, { cache: "no-store" });
  if (!apkRes.ok) return null;
  const data = await apkRes.arrayBuffer();
  cached = { data, name: apkName, ts: Date.now() };
  return cached;
}

export async function GET() {
  const asset = await downloadApk();
  if (!asset) {
    return NextResponse.json({ error: "APK unavailable" }, { status: 502 });
  }
  return new Response(asset.data, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": `attachment; filename="${asset.name}"`,
      "Content-Length": String(asset.data.byteLength),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=600",
    },
  });
}
