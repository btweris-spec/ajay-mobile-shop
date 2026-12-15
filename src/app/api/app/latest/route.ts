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
    if (!apiRes.ok) return NextResponse.json({ error: "github api " + apiRes.status }, { status: 502 });

    const release = await apiRes.json() as { assets?: { name: string; browser_download_url: string }[] };
    const apk = (release.assets || []).find(a => a.name.endsWith(".apk"));
    if (!apk) return NextResponse.json({ error: "no apk asset" }, { status: 404 });

    const apkRes = await fetch(apk.browser_download_url, { cache: "no-store" });
    if (!apkRes.ok) return NextResponse.json({ error: "download " + apkRes.status }, { status: 502 });

    const data = await apkRes.arrayBuffer();
    cache = { data, name: apk.name, ts: Date.now() };

    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": `attachment; filename="${apk.name}"`,
        "Content-Length": String(data.byteLength),
      },
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
