import { recordOpen } from "@/lib/download-stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const receiptFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const requests = new Map<string, number>();
let reset = 0;

function reply(status: number) {
  return new Response(null, {status, headers:{"Cache-Control":"no-store"}});
}

export async function POST(request: Request) {
  const headers = request.headers;
  if (headers.get("x-combo-app") !== "android" || headers.has("origin") ||
      headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(400);
  const size = Number(headers.get("content-length"));
  if (!Number.isInteger(size) || size < 1 || size > 128) return reply(400);

  // Bound anonymous writes. Never store addresses in the analytics database.
  const now = Date.now();
  if (now >= reset) { requests.clear(); reset = now + 60000; }
  const key = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim().slice(0,64) || "unknown";
  const count = requests.get(key) || 0;
  if (count >= 60 || (!count && requests.size >= 4096)) return reply(429);
  requests.set(key, count + 1);

  let receipt: string;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) !== size) return reply(400);
    const body = JSON.parse(raw);
    if (!body || typeof body.receipt !== "string" || !receiptFormat.test(body.receipt) ||
        Object.keys(body).length !== 1) return reply(400);
    receipt = body.receipt;
  } catch { return reply(400); }
  try {
    recordOpen(receipt);
    return reply(204);
  } catch { return reply(503); }
}
