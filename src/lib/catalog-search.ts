export type SearchEntry = {
  category: { name: string };
  brand: { name: string };
  model: string;
};

export function normalizeText(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-IN")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Leave the source keys unchanged so future syncs can still match each part.
export function partName(name: string) {
  const key = " " + normalizeText(name) + " ";
  return key.includes(" charging flex ") && !key.includes(" pcb ") ? name + " / PCB" : name;
}

export function searchTokens(value: string) {
  return normalizeText(value)
    .replace(/\bp c b\b/g, "pcb")
    .replace(/\bcharging patta\b/g, "charging flex")
    .replace(/\b(?:subboard|charging board)\b/g, "sub board")
    .replace(/\bscreen guard\b/g, "glass guard")
    .replace(/\bfinger print\b/g, "fingerprint")
    .split(" ")
    .filter(Boolean)
    .map((token) => {
      if (["temple", "templer", "temper", "tempered"].includes(token)) return "tempered";
      if (["battrey", "batery", "batterie"].includes(token)) return "battery";
      if (["conector", "connecter"].includes(token)) return "connector";
      if (["foler", "foldar", "folders"].includes(token)) return "folder";
      if (token === "oc") return "oca";
      if (token === "glas") return "glass";
      return token;
    });
}

function compact(value: string) {
  return normalizeText(value).replace(/\s/g, "");
}

function categoryIntent(tokens: string[]) {
  const normalized = new Set(tokens);
  const intents = new Set<string>();
  if (["folder", "combo"].some((term) => normalized.has(term))) intents.add("folder");
  if (normalized.has("display") && !normalized.has("folder") && !normalized.has("combo")) intents.add("display");
  if (["tempered", "glass"].every((term) => normalized.has(term)) || normalized.has("tempered")) intents.add("tempered");
  if (normalized.has("oca") || (normalized.has("glass") && normalized.has("sheet"))) intents.add("oca");
  if (normalized.has("battery")) intents.add("battery");
  if (normalized.has("cover")) intents.add("cover");
  if (normalized.has("connector")) intents.add("connector");
  return intents;
}

function scoreEntry(entry: SearchEntry, tokens: string[], intents: Set<string>) {
  if (/^\s*(?:\d+[.\s]*)?(?:(?:app|new)\s*list|coming\s*soon(?:\s*list)?)?\s*$/i.test(entry.model)) return -1;
  const model = normalizeText(entry.model.replace(/^\d+[.\s]+/, "").replace(/^\([^)]*(?:mobile|shop|telecom|spare)[^)]*\)/i, ""));
  const brand = normalizeText(entry.brand.name);
  const category = normalizeText(partName(entry.category.name).replace(/^\d+\.\s*/, ""));
  const categoryText = compact(category);
  const intentMatches = [...intents].every((intent) => {
    if (intent === "folder") return categoryText.includes("folder") || categoryText.includes("combo");
    if (intent === "display") return categoryText.includes("display");
    if (intent === "tempered") return categoryText.includes("tempered") || categoryText.includes("glassguard");
    if (intent === "oca") return categoryText.includes("oca");
    if (intent === "battery") return categoryText.includes("battery");
    if (intent === "cover") return categoryText.includes("cover");
    return categoryText.includes("connector");
  });
  if (!intentMatches) return -1;

  const categoryTerms = new Set(["folder", "display", "combo", "tempered", "oca", "sheet", "battery", "cover", "connector"]);
  if (intents.has("tempered") || intents.has("oca")) categoryTerms.add("glass");
  if (intents.has("connector")) categoryTerms.add("charging");
  const termsToMatch = tokens.filter((token) => !categoryTerms.has(token));
  const combined = `${model} ${brand} ${category}`;
  const compactCode = model.replace(/\b([a-z]{1,3}) +(?=\d)/g, "$1");
  if (!termsToMatch.every((token) => combined.includes(token) || (/[a-z]/.test(token) && /\d/.test(token) && compactCode.includes(token)))) return -1;
  const exact = termsToMatch.filter(token => (" "+model+" ").includes(" "+token+" ")).length;

  const matchedInModel = termsToMatch.filter((token) => model.includes(token)).length;
  const matchedInBrand = termsToMatch.filter((token) => brand.includes(token)).length;
  return exact * 100 + intents.size * 50 + matchedInModel * 10 + matchedInBrand * 7 + (termsToMatch.length === 0 ? 1 : 0);
}

export function searchCatalogEntries<T extends SearchEntry>(entries: T[], query: string) {
  const tokens = searchTokens(query);
  if (!tokens.length) return [];
  const intents = categoryIntent(tokens);
  return entries
    .map((entry) => ({ entry, score: scoreEntry(entry, tokens, intents) }))
    .filter(({ score }) => score >= 0)
    .sort((left, right) => right.score - left.score)
    .map(({ entry }) => entry);
}
