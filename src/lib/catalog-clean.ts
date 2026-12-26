import type { AdminCatalog } from "./admin-catalog";

export const SOON = "Coming soon";
export const space = (s: string) => s.replace(/[\u200B-\u200D\uFEFF]/gu, "").replace(/\s+/gu, " ").trim();
export function isPending(text: string) {
  const key = space(text).replace(/^[\s\d.:)_\-–—#•]+/u,"").replace(/[✅✔️.!\s:_\-–—]+/gu,"");
  return !key || /^(?:(?:new|app|add)list|comingsoon(?:list)?|soon|list)$/i.test(key)
    || /^\([^()]+(?:mobile|telecom|spare|shop)[^()]*\)$/i.test(key);
}

// Names can occur at either end of a row or between two valid models.
// Match shop descriptions only. Keep technical notes like (OLED ONLY) and (2020).
const shopWord = /\b(?:mobiles?|mobail|tel[ei]com|shops?|spares?|agency|unique center|service cent(?:er|re)|communications?|enterprises?|itworld|folders)\b/i;
const looseShop = /^[*=\s]*(?:[a-z.]+\s+){1,5}(?:mobiles?|mobail|tel[ei]com|shop)\b(?:\s+service point)?(?:\s*\([^()]*\)|\s+[a-z]+\s*\)|\s+[a-z]+(?=\s+(?:vivo|iqoo|oppo|realme|oneplus|infinix|tecno|samsung|redmi|poco|moto)\b))?(?=\s|$)/i;
export function withoutShopLabels(input: string) {
  const row = space(input);
  if (!shopWord.test(row)) return row;
  const serial = row.match(/^(\d+)(?:\s*\.\s*|\s+)/);
  const raw = row.slice(serial?.[0].length ?? 0);
  const clean = raw.replace(/\[[^\]]+\]|\([^()]*\)/g, note => shopWord.test(note) ? " = " : note)
    .replace(looseShop,"");
  if (raw === clean) return row;
  const body = space(clean.replace(/^[\s=*.:–—-]+|[\s=]+$/gu, "")
    .replace(/(?:✅\s*)?=(?:\s*=)*/gu," = "));
  if (!body) return "";
  return serial ? serial[1]+". "+body : body;
}

function heading(row: string) {
  if (row.includes("=")) return false;
  const name = row.replace(/ðŸ”[Œ˜]/g, "").replace(/^[\d\s.📱]+|[📱✅\s]+$/gu, "").trim();
  return /^(?:universal (?:[a-z ]+ list|power volum[e]? flex)|fingerprint flex list|(?:redmi poco|itel tecno infinix) power flex list)$/i.test(name);
}

export function cleanCatalog(input: AdminCatalog & {updates?: string[]}) {
  // Preserve model order and serials. Group incomplete rows once at the end.
  const categories = input.categories.map(c => ({
    name: isPending(c.name) ? SOON : space(c.name),
    brands: c.brands.map(b => {
      let pending = false;
      const models: string[] = [];
      for (const raw of b.models) {
        const row = withoutShopLabels(raw);
        if (heading(row)) continue;
        if (isPending(row)) pending = true;
        else models.push(row);
      }
      if (pending || !models.length) models.push(SOON);
      return {name: isPending(b.name) ? SOON : space(b.name), models};
    })
  }));
  return {categories,updates: (input.updates ?? []).map(withoutShopLabels).filter(s => !isPending(s))};
}
