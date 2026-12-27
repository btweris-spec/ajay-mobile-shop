import {normalizeText, partName, searchTokens} from "./catalog-search";

export type AdminCatalog = {
  categories: Array<{ name: string; brands: Array<{ name: string; models: string[] }> }>;
};

export type AdminCatalogEntry = {
  categoryIndex: number;
  brandIndex: number;
  modelIndex: number;
  category: string;
  brand: string;
  model: string;
};

export function searchAdminCatalog(catalog: AdminCatalog, query: string, limit = 200) {
  const terms = searchTokens(query);
  if (!terms.length) return [];
  const entries: AdminCatalogEntry[] = [];
  catalog.categories.forEach((category, categoryIndex) => {
    const name = partName(category.name);
    category.brands.forEach((brand, brandIndex) => {
      brand.models.forEach((model, modelIndex) => {
        if (!model.trim()) return;
        const searchable = normalizeText(`${name} ${brand.name} ${model}`);
        if (terms.every((term) => searchable.includes(term))) {
          entries.push({ categoryIndex, brandIndex, modelIndex, category: category.name, brand: brand.name, model });
        }
      });
    });
  });
  return entries.slice(0, limit);
}
