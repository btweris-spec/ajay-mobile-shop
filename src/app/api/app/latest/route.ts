import { apkStream } from "@/lib/apk-stream";
import { getAppRelease, getReleaseUrl } from "@/lib/app-release";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Keep the public link stable and give browsers, WebViews and Android the same APK filename.
async function download(request: Request) {
  try {
    const release = await getAppRelease();
    const url = await getReleaseUrl(release);
    const range = request.headers.get("range");
    const headers = new Headers({"Accept-Encoding":"identity","User-Agent":"ComboSolution"});
    if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
      headers.set("Range", range);
      const condition = request.headers.get("if-range");
      if (condition) headers.set("If-Range",condition);
    }
    const file = await fetch(url, {
      method: request.method, redirect:"follow", cache:"no-store", headers, signal:request.signal,
    });
    const out = new Headers({"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"});
    for (const key of ["content-range","accept-ranges","etag","last-modified"]) {
      const value = file.headers.get(key);
      if (value) out.set(key,value);
    }
    if (file.status === 416) {
      await file.body?.cancel();
      return new Response(null,{status:416,headers:out});
    }
    if (![200,206].includes(file.status) || file.headers.get("content-type")?.includes("text/html")) {
      await file.body?.cancel();
      throw new Error("Asset unavailable");
    }
    const length = file.headers.get("content-length");
    if (length && !file.headers.has("content-encoding")) out.set("Content-Length",length);
    const name = release.manifest.fileName;
    out.set("Content-Type","application/vnd.android.package-archive");
    out.set("Content-Disposition",'attachment; filename="' + name + '"; filename*=UTF-8\'\'' + encodeURIComponent(name));
    return new Response(apkStream(request,file), {status:file.status,headers:out});
  } catch {
    return Response.json({error:"Combo Solution update temporarily unavailable. Please retry."},
      {status:503,headers:{"Cache-Control":"no-store","Retry-After":"30"}});
  }
}

export const GET = download;
export const HEAD = download;
