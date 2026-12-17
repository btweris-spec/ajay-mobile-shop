import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const res = await fetch(
      "https://github.com/btweris-spec/ajay-mobile-shop-app/releases/download/latest/latest.json",
      { cache: "no-store", redirect: "follow" }
    );
    if (!res.ok) {
      return NextResponse.json({
        versionName: "", versionCode: 0, apkUrl: "https://rajmobile.shop/api/app/latest",
        releaseNotes: "", available: false,
      });
    }
    const data = await res.json() as { versionName?: string; versionCode?: number; releaseNotes?: string };
    return NextResponse.json({
      versionName: data.versionName || "",
      versionCode: data.versionCode || 0,
      apkUrl: "https://rajmobile.shop/api/app/latest",
      releaseNotes: data.releaseNotes || `Updates in ${data.versionName || "new version"}.`,
      available: true,
    });
  } catch {
    return NextResponse.json({
      versionName: "", versionCode: 0, apkUrl: "https://rajmobile.shop/api/app/latest",
      releaseNotes: "", available: false,
    });
  }
}
