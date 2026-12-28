export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.CATALOG_DB_PATH &&
     (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.CATALOG_AUTO_SYNC === "1")) {
    const {getCatalogRepository}=await import("./lib/catalog-db");
    await getCatalogRepository();
    try {
      const {openStats} = await import("./lib/download-stats");
      openStats();
    } catch { console.warn("App counters unavailable. Catalog service continues."); }
  }
}
