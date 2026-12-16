import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const res = await fetch(
      "https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/latest.json",
      { cache: "no-store" }
    );
    if (!res.ok) {
      return NextResponse.json({ versionName: "", versionCode: 0, apkUrl: "https://rajmobile.shop/api/app/latest" });
    }
    const data = await res.json() as { versionName?: string; versionCode?: number };
    return NextResponse.json({
      versionName: data.versionName || "",
      versionCode: data.versionCode || 0,
      apkUrl: "https://rajmobile.shop/api/app/latest"
    });
  } catch {
    return NextResponse.json({ versionName: "", versionCode: 0, apkUrl: "https://rajmobile.shop/api/app/latest" });
  }
}
