import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const apiRes = await fetch(
      "https://api.github.com/repos/btweris-spec/ajay-mobile-shop-app/releases/tags/latest",
      { cache: "no-store", headers: { "User-Agent": "unoworld-site" } }
    );
    if (!apiRes.ok) {
      return NextResponse.json({ error: "github api " + apiRes.status }, { status: 502 });
    }
    const release = await apiRes.json() as { assets?: { name: string; browser_download_url: string }[] };
    const assets = release.assets || [];
    const apk = assets.find(a => a.name.endsWith(".apk"));
    if (!apk) {
      return NextResponse.json({ error: "no apk asset in release" }, { status: 404 });
    }
    const apkRes = await fetch(apk.browser_download_url, { cache: "no-store" });
    if (!apkRes.ok || !apkRes.body) {
      return NextResponse.json({ error: "download apk " + apkRes.status }, { status: 502 });
    }
    const headers = new Headers();
    headers.set("Content-Type", "application/vnd.android.package-archive");
    headers.set("Content-Disposition", `attachment; filename="${apk.name}"`);
    return new NextResponse(apkRes.body, { status: 200, headers });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
