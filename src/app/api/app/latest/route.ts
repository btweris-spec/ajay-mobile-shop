import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const r = await fetch(
    "https://api.github.com/repos/btweris-spec/ajay-mobile-shop-app/releases/tags/latest",
    { cache: "no-store", headers: { "User-Agent": "unoworld" } }
  );
  const j = await r.json() as { assets?: { name: string; browser_download_url: string }[] };
  const apk = (j.assets || []).filter(a => a.name.endsWith(".apk"))
    .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))[0];
  if (!apk) return NextResponse.json({ error: "no apk" }, { status: 404 });
  return NextResponse.redirect(apk.browser_download_url, 302);
}
