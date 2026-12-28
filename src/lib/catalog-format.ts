import type { AdminCatalog as Catalog } from "./admin-catalog";

export function isCatalog(value: unknown): value is Catalog {
  if (!value || typeof value !== "object" || !Array.isArray((value as Catalog).categories)) return false;
  const catalog = value as Catalog;
  if (catalog.categories.length > 100) return false;

  let brandCount = 0;
  let modelCount = 0;
  for (const category of catalog.categories) {
    if (!category || typeof category.name !== "string" || category.name.length > 160 || !Array.isArray(category.brands)) return false;
    brandCount += category.brands.length;
    if (brandCount > 1000) return false;
    for (const brand of category.brands) {
      if (!brand || typeof brand.name !== "string" || brand.name.length > 160 || !Array.isArray(brand.models)) return false;
      modelCount += brand.models.length;
      if (modelCount > 100_000) return false;
      if (brand.models.some((model) => typeof model !== "string" || model.length > 4000)) return false;
    }
  }
  return true;
}
