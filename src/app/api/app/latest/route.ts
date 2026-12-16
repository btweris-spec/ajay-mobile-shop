import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET() {
  const r = await fetch("https://api.github.com/repos/btweris-spec/ajay-mobile-shop-app/releases/tags/latest", { cache: "no-store" });
  const j = await r.json();
  const apk = j.assets.find((a: { name: string }) => a.name.endsWith(".apk"));
  if (!apk) return NextResponse.json({ error: "no apk" }, { status: 404 });
  return NextResponse.redirect(apk.browser_download_url, 302);
}
