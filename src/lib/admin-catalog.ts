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

function searchableText(value: string) {
  return value.normalize("NFKD").toLocaleLowerCase("en-IN").replace(/[^a-z0-9]+/g, " ").trim();
}

export function searchAdminCatalog(catalog: AdminCatalog, query: string, limit = 200) {
  const needle = searchableText(query);
  if (!needle) return [];
  const terms = needle.split(" ");
  const entries: AdminCatalogEntry[] = [];
  catalog.categories.forEach((category, categoryIndex) => {
    category.brands.forEach((brand, brandIndex) => {
      brand.models.forEach((model, modelIndex) => {
        if (!model.trim()) return;
        const searchable = searchableText(`${category.name} ${brand.name} ${model}`);
        if (terms.every((term) => searchable.includes(term))) {
          entries.push({ categoryIndex, brandIndex, modelIndex, category: category.name, brand: brand.name, model });
        }
      });
    });
  });
  return entries.slice(0, limit);
}
