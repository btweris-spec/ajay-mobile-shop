import { recordDownload } from "./download-stats";
import { fromInstagram } from "./download-source";

// Count full server transfers, never clicks, manifests, previews or partial range requests.
// Preserve backpressure and cancellation. Analytics failures must not break the APK.
export function apkStream(request: Request, file: Response) {
  if (request.method !== "GET" || !file.body) return null;
  const agent = request.headers.get("user-agent") || "";
  const range = file.headers.get("content-range")?.match(/^bytes 0-(\d+)\/(\d+)$/);
  if ((file.status !== 200 && !(file.status === 206 && range && +range[1]+1 === +range[2])) ||
      /bot\b|crawler|spider|facebookexternalhit|meta-externalagent|preview/i.test(agent) ||
      /prefetch/i.test((request.headers.get("purpose") || "") + (request.headers.get("sec-purpose") || ""))) return file.body;
  const source = request.headers.get("x-combo-update") === "1" ? "update" :
    fromInstagram(request.url,request.headers.get("referer") || "",agent) ? "instagram" : "other";
  const expected = file.headers.has("content-encoding") ? null : file.headers.get("content-length");
  let bytes = 0;
  return file.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      controller.enqueue(chunk);
    },
    flush() {
      if (!bytes || request.signal.aborted || (expected !== null && bytes !== Number(expected))) return;
      try { recordDownload(source); }
      catch { console.warn("Could not record an APK transfer."); }
    }
  }));
}
