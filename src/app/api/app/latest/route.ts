import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const manifestRes = await fetch(
      "https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/latest.json",
      { cache: "no-store", redirect: "follow" }
    );
    if (!manifestRes.ok) {
      return NextResponse.json({ error: "manifest status " + manifestRes.status }, { status: 404 });
    }
    const manifest = await manifestRes.json() as { versionName?: string };
    if (!manifest?.versionName) {
      return NextResponse.json({ error: "invalid manifest" }, { status: 404 });
    }
    const apkUrl = `https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/UNOWORLD-${manifest.versionName}.apk`;
    const apkRes = await fetch(apkUrl, { cache: "no-store", redirect: "follow" });
    if (!apkRes.ok || !apkRes.body) {
      return NextResponse.json({ error: "apk status " + apkRes.status }, { status: 404 });
    }
    const headers = new Headers();
    headers.set("Content-Type", "application/vnd.android.package-archive");
    headers.set("Content-Disposition", `attachment; filename="UNOWORLD-${manifest.versionName}.apk"`);
    return new NextResponse(apkRes.body, { status: 200, headers });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
