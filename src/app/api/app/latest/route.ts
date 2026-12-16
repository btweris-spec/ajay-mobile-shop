import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let cache: { data: ArrayBuffer; name: string; ts: number } | null = null;
const TTL = 5 * 60 * 1000;

export async function GET() {
  try {
    if (cache && Date.now() - cache.ts < TTL) {
      return new NextResponse(cache.data, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.android.package-archive",
          "Content-Disposition": `attachment; filename="${cache.name}"`,
          "Content-Length": String(cache.data.byteLength),
        },
      });
    }

    const apiRes = await fetch(
      "https://api.github.com/repos/btweris-spec/ajay-mobile-shop-app/releases/tags/latest",
      { cache: "no-store", headers: { "User-Agent": "unoworld-site" } }
    );
    let apkName = "";
    let apkUrl = "";

    if (apiRes.ok) {
      const release = await apiRes.json() as { assets?: { name: string; browser_download_url: string }[] };
      const apks = (release.assets || []).filter(a => a.name.endsWith(".apk"));
      apks.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
      if (apks[0]) {
        apkName = apks[0].name;
        apkUrl = apks[0].browser_download_url;
      }
    }

    if (!apkUrl) {
      const manifestRes = await fetch(
        "https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/latest.json",
        { cache: "no-store", redirect: "follow" }
      );
      if (!manifestRes.ok) {
        return NextResponse.json({ error: "github api " + apiRes.status }, { status: 502 });
      }
      const manifest = await manifestRes.json() as { versionName?: string };
      if (!manifest?.versionName) {
        return NextResponse.json({ error: "invalid manifest" }, { status: 404 });
      }
      apkName = `UNOWORLD-${manifest.versionName}.apk`;
      apkUrl = `https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/${apkName}`;
    }

    const apkRes = await fetch(apkUrl, { cache: "no-store" });
    if (!apkRes.ok) {
      return NextResponse.json({ error: "download " + apkRes.status }, { status: 502 });
    }

    const data = await apkRes.arrayBuffer();
    cache = { data, name: apkName, ts: Date.now() };

    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": `attachment; filename="${apkName}"`,
        "Content-Length": String(data.byteLength),
      },
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
