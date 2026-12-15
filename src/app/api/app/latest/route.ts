import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const manifestRes = await fetch(
      "https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/latest.json",
      { cache: "no-store" }
    );
    if (!manifestRes.ok) {
      return NextResponse.json({ error: "APK manifest unavailable" }, { status: 404 });
    }
    const manifest = await manifestRes.json() as { versionName: string };
    if (!manifest?.versionName) {
      return NextResponse.json({ error: "Invalid manifest" }, { status: 404 });
    }
    const apkUrl = `https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/UNOWORLD-${manifest.versionName}.apk`;
    const apkRes = await fetch(apkUrl, { cache: "no-store" });
    if (!apkRes.ok || !apkRes.body) {
      return NextResponse.json({ error: "APK unavailable" }, { status: 404 });
    }
    const headers = new Headers();
    headers.set("Content-Type", "application/vnd.android.package-archive");
    headers.set("Content-Disposition", `attachment; filename="UNOWORLD-${manifest.versionName}.apk"`);
    const len = apkRes.headers.get("content-length");
    if (len) headers.set("Content-Length", len);
    return new NextResponse(apkRes.body, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "APK download service unavailable" }, { status: 500 });
  }
}
