import { NextResponse } from "next/server";
import { apkUrl, getAppRelease } from "@/lib/app-release";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const headers = {"Cache-Control":"no-store"};
  try {
    const {manifest} = await getAppRelease();
    return NextResponse.json(manifest, {headers});
  } catch {
    return NextResponse.json({
      versionName: "", versionCode: 0, apkUrl, releaseNotes: "", available: false,
    }, {headers});
  }
}
