import type { AdminCatalog } from "./admin-catalog";

export const SOON = "Coming soon";
export const space = (s: string) => s.replace(/[\u200B-\u200D\uFEFF]/gu, "").replace(/\s+/gu, " ").trim();
export function isPending(text: string) {
  const key = space(text).replace(/^[\s\d.:)_\-–—#•]+/u,"").replace(/[✅✔️.!\s:_\-–—]+/gu,"");
  return !key || /^(?:(?:new|app|add)list|comingsoon(?:list)?|soon|list)$/i.test(key)
    || /^\([^()]+(?:mobile|telecom|spare|shop)[^()]*\)$/i.test(key);
}

function heading(row: string) {
  if (row.includes("=")) return false;
  const name = row.replace(/ðŸ”[Œ˜]/g, "").replace(/^[\d\s.📱]+|[📱✅\s]+$/gu, "").trim();
  return /^(?:universal (?:[a-z ]+ list|power volum[e]? flex)|fingerprint flex list|(?:redmi poco|itel tecno infinix) power flex list)$/i.test(name);
}

export function cleanCatalog(input: AdminCatalog & {updates?: string[]}) {
  // Preserve every real line in its original order, including its source serial and credits.
  const categories = input.categories.map(c => ({
    name: isPending(c.name) ? SOON : space(c.name),
    brands: c.brands.map(b => {
      let pending = false;
      const models: string[] = [];
      for (const raw of b.models) {
        const row = space(raw);
        if (heading(row)) continue;
        if (isPending(row)) pending = true;
        else models.push(row);
      }
      if (pending || !models.length) models.push(SOON);
      return {name: isPending(b.name) ? SOON : space(b.name), models};
    })
  }));
  return {categories,updates: (input.updates ?? []).filter(s => !isPending(s))};
}
