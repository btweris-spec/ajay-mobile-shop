"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { searchAdminCatalog, type AdminCatalogEntry } from "@/lib/admin-catalog";
import {
  ArrowDownToLine,
  Boxes,
  Check,
  ChevronRight,
  CircleAlert,
  LogOut,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Catalog, CatalogSnapshot } from "@/lib/catalog-db";

function countCatalog(catalog: Catalog) {
  const brands = catalog.categories.reduce((sum, category) => sum + category.brands.length, 0);
  const models = catalog.categories.reduce((sum, category) => sum + category.brands.reduce((brandSum, brand) => brandSum + brand.models.length, 0), 0);
  return { categories: catalog.categories.length, brands, models };
}

export default function AdminDashboard() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [categoryIndex, setCategoryIndex] = useState(0);
  const [brandIndex, setBrandIndex] = useState(0);
  const [bulkModels, setBulkModels] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [editingModel, setEditingModel] = useState<AdminCatalogEntry | null>(null);
  const [editingText, setEditingText] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const backupInputRef = useRef<HTMLInputElement>(null);

  const category = catalog?.categories[categoryIndex];
  const brand = category?.brands[brandIndex];
  const counts = catalog ? countCatalog(catalog) : { categories: 0, brands: 0, models: 0 };
  const filteredModels = useMemo(() => catalog ? searchAdminCatalog(catalog, search) : [], [catalog, search]);

  useEffect(() => {
    let mounted = true;
    fetch("/api/admin/catalog", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error("Admin service is unavailable.");
        return (await response.json()) as CatalogSnapshot;
      })
      .then((snapshot) => {
        if (!mounted) return;
        if (snapshot) {
          setCatalog(snapshot.catalog);
          setRevision(snapshot.revision);
          setAuthenticated(true);
        }
        setChecking(false);
      })
      .catch(() => {
        if (!mounted) return;
        setError("Admin service is unavailable. Check database and authentication setup.");
        setChecking(false);
      });
    return () => { mounted = false; };
  }, []);

  async function loadCatalog() {
    const response = await fetch("/api/admin/catalog", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load the catalog.");
    const snapshot = (await response.json()) as CatalogSnapshot;
    setCatalog(snapshot.catalog);
    setRevision(snapshot.revision);
    setAuthenticated(true);
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error || "Sign-in failed.");
      }
      setPassword("");
      await loadCatalog();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed.");
    } finally {
      setSaving(false);
    }
  }

  async function publish(nextCatalog: Catalog, successMessage = "Saved and published") {
    setCatalog(nextCatalog);
    setError("");
    setMessage("Saving changes…");
    setSaving(true);
    try {
      const response = await fetch("/api/admin/catalog", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalog: nextCatalog }),
      });
      if (response.status === 401) {
        setAuthenticated(false);
        throw new Error("Your admin session expired. Sign in again to publish.");
      }
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error || "Could not publish catalog changes.");
      }
      const snapshot = (await response.json()) as CatalogSnapshot;
      setCatalog(snapshot.catalog);
      setRevision(snapshot.revision);
      setMessage(successMessage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not publish catalog changes.");
      setMessage("Changes are not published");
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setCatalog(null);
  }

  async function restoreBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    if (file.size > 10 * 1024 * 1024) {
      setError("Backup file must be 10 MB or smaller.");
      return;
    }
    if (!window.confirm(`Restore “${file.name}”? This replaces the current catalog with the selected backup.`)) return;
    setError("");
    setMessage("Restoring backup…");
    setSaving(true);
    try {
      const response = await fetch("/api/admin/backup", {
        method: "POST",
        headers: { "Content-Type": "application/vnd.sqlite3" },
        body: file,
      });
      if (response.status === 401) {
        setAuthenticated(false);
        throw new Error("Your admin session expired. Sign in again to restore.");
      }
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error || "Could not restore this backup.");
      }
      const snapshot = await response.json() as CatalogSnapshot;
      setCatalog(snapshot.catalog);
      setRevision(snapshot.revision);
      setSearch("");
      setCategoryIndex(0);
      setBrandIndex(0);
      setMessage("Backup restored and published");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not restore this backup.");
      setMessage("");
    } finally {
      setSaving(false);
    }
  }

  function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newCategory.trim();
    if (!catalog || !name) return;
    const next = { ...catalog, categories: [...catalog.categories, { name, brands: [] }] };
    setCategoryIndex(next.categories.length - 1);
    setBrandIndex(0);
    setNewCategory("");
    void publish(next, "Category added and published");
  }

  function renameCategory() {
    if (!catalog || !category) return;
    const name = window.prompt("Rename category", category.name)?.trim();
    if (!name || name === category.name) return;
    const categories = [...catalog.categories];
    categories[categoryIndex] = { ...category, name };
    void publish({ ...catalog, categories }, "Category renamed and published");
  }

  function deleteCategory() {
    if (!catalog || !category || !window.confirm(`Delete “${category.name}” and all its brand groups and models?`)) return;
    const categories = catalog.categories.filter((_, index) => index !== categoryIndex);
    setCategoryIndex(Math.max(0, categoryIndex - 1));
    setBrandIndex(0);
    void publish({ ...catalog, categories }, "Category deleted and published");
  }

  function addBrand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newBrand.trim();
    if (!catalog || !category || !name) return;
    const categories = [...catalog.categories];
    const brands = [...category.brands, { name, models: [] }];
    categories[categoryIndex] = { ...category, brands };
    setBrandIndex(brands.length - 1);
    setNewBrand("");
    void publish({ ...catalog, categories }, "Brand group added and published");
  }

  function renameBrand() {
    if (!catalog || !category || !brand) return;
    const name = window.prompt("Rename brand group", brand.name)?.trim();
    if (!name || name === brand.name) return;
    const categories = [...catalog.categories];
    const brands = [...category.brands];
    brands[brandIndex] = { ...brand, name };
    categories[categoryIndex] = { ...category, brands };
    void publish({ ...catalog, categories }, "Brand group renamed and published");
  }

  function deleteBrand() {
    if (!catalog || !category || !brand || !window.confirm(`Delete “${brand.name}” and its ${brand.models.length} model rows?`)) return;
    const categories = [...catalog.categories];
    const brands = category.brands.filter((_, index) => index !== brandIndex);
    categories[categoryIndex] = { ...category, brands };
    setBrandIndex(Math.max(0, brandIndex - 1));
    void publish({ ...catalog, categories }, "Brand group deleted and published");
  }

  function addBulkModels(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog || !category || !brand) return;
    const models = bulkModels.split(/\r?\n/).filter((model) => model.trim().length > 0);
    if (!models.length) return;
    const categories = [...catalog.categories];
    const brands = [...category.brands];
    brands[brandIndex] = { ...brand, models: [...brand.models, ...models] };
    categories[categoryIndex] = { ...category, brands };
    setBulkModels("");
    void publish({ ...catalog, categories }, `${models.length} model${models.length === 1 ? "" : "s"} added and published`);
  }

  function saveModel(categoryPath: number, brandPath: number, modelPath: number, value: string) {
    if (!catalog) return;
    const categories = [...catalog.categories];
    const targetCategory = categories[categoryPath];
    const brands = [...targetCategory.brands];
    const targetBrand = brands[brandPath];
    const models = [...targetBrand.models];
    models[modelPath] = value;
    brands[brandPath] = { ...targetBrand, models };
    categories[categoryPath] = { ...targetCategory, brands };
    setEditingModel(null);
    void publish({ ...catalog, categories }, "Model updated and published");
  }

  function deleteModel(categoryPath: number, brandPath: number, modelPath: number) {
    if (!catalog || !window.confirm("Delete this catalog row?")) return;
    const categories = [...catalog.categories];
    const targetCategory = categories[categoryPath];
    const brands = [...targetCategory.brands];
    const targetBrand = brands[brandPath];
    const models = targetBrand.models.filter((_, index) => index !== modelPath);
    brands[brandPath] = { ...targetBrand, models };
    categories[categoryPath] = { ...targetCategory, brands };
    void publish({ ...catalog, categories }, "Model deleted and published");
  }

  function addBlankModelRow() {
    if (!catalog || !category || !brand) return;
    const categories = [...catalog.categories];
    const brands = [...category.brands];
    brands[brandIndex] = { ...brand, models: [...brand.models, ""] };
    categories[categoryIndex] = { ...category, brands };
    void publish({ ...catalog, categories }, "Blank numbered row added and published");
  }

  if (checking) return <main className="admin-screen"><div className="admin-loading">Loading secure admin…</div></main>;

  if (!authenticated) {
    return (
      <main className="admin-screen">
        <section className="admin-login-card" aria-labelledby="admin-login-title">
          <div className="admin-login-mark"><ShieldCheck size={24} aria-hidden="true" /></div>
          <p className="admin-kicker">AJAY MOBILE SHOP</p>
          <h1 id="admin-login-title">Secure admin sign in</h1>
          <p className="admin-muted">Sign in to manage and publish the compatibility catalog.</p>
          <form className="admin-login-form" onSubmit={handleLogin}>
            <label htmlFor="admin-password">Admin password</label>
            <input id="admin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
            {error && <p className="admin-error" role="alert">{error}</p>}
            <button type="submit" className="admin-primary-button" disabled={saving}>{saving ? "Signing in…" : "Sign in"}</button>
          </form>
          <Link className="admin-back-link" href="/">← Return to storefront</Link>
        </section>
      </main>
    );
  }

  if (!catalog) return <main className="admin-screen"><p className="admin-error">Could not load catalog data.</p></main>;

  const allModels = category && brand ? brand.models : [];

  return (
    <main className="admin-screen">
      <div className="admin-app">
        <header className="admin-topbar">
          <Link className="admin-brand" href="/" aria-label="AJAY MOBILE SHOP storefront"><span><Smartphone size={20} /></span><strong>AJAY MOBILE SHOP</strong><small>ADMIN</small></Link>
          <div className="admin-top-actions">
            <a className="admin-utility-button" href="/api/admin/backup"><ArrowDownToLine size={16} /> <span>Download backup</span></a>
            <button className="admin-utility-button" type="button" onClick={() => backupInputRef.current?.click()} disabled={saving}><Upload size={16} /> <span>Restore backup</span></button>
            <input ref={backupInputRef} type="file" accept=".sqlite,.db,application/vnd.sqlite3" onChange={restoreBackup} hidden aria-label="Choose catalog backup" />
            <button className="admin-utility-button" type="button" onClick={logout}><LogOut size={16} /> <span>Sign out</span></button>
          </div>
        </header>

        <section className="admin-heading-row">
          <div><p className="admin-kicker">CATALOG CONTROL</p><h1>Catalog administration</h1><p className="admin-muted">Edit the live parts catalog. Every save is stored and published immediately.</p></div>
          <button type="button" className="admin-publish-button" onClick={() => void publish(catalog)} disabled={saving}><Upload size={16} /> {saving ? "Publishing…" : "Publish changes"}</button>
        </section>

        <section className="admin-stats" aria-label="Catalog totals">
          <div><span>Categories</span><strong>{counts.categories}</strong></div>
          <div><span>Brand groups</span><strong>{counts.brands}</strong></div>
          <div><span>Model rows</span><strong>{counts.models.toLocaleString("en-IN")}</strong></div>
          <div className="admin-status"><span>Database revision</span><strong>#{revision}</strong><small>{message || "Saved catalog is live"}</small></div>
        </section>

        {error && <div className="admin-notice admin-notice-error" role="alert"><CircleAlert size={17} />{error}</div>}
        {message && !error && <div className="admin-notice" role="status"><Check size={17} />{message}</div>}

        <div className="admin-workspace">
          <aside className="admin-sidebar">
            <div className="admin-panel-heading"><div><p className="admin-kicker">STRUCTURE</p><h2>Categories</h2></div><Boxes size={18} /></div>
            <form className="admin-add-row" onSubmit={addCategory}><input aria-label="New category name" value={newCategory} onChange={(event) => setNewCategory(event.target.value)} placeholder="New category name" /><button type="submit" aria-label="Add category" disabled={!newCategory.trim() || saving}><Plus size={17} /></button></form>
            <div className="admin-category-list">
              {catalog.categories.map((item, index) => (
                <button className={`admin-category-item${index === categoryIndex && !search ? " selected" : ""}`} key={`${item.name}-${index}`} type="button" onClick={() => { setCategoryIndex(index); setBrandIndex(0); setSearch(""); setEditingModel(null); }}>
                  <span><strong>{item.name.replace(/^\s*\d+\.?\s*/, "")}</strong><small>{item.brands.length} brand groups</small></span><ChevronRight size={16} />
                </button>
              ))}
            </div>
            {category && <div className="admin-structure-actions"><button type="button" onClick={renameCategory}><Pencil size={14} /> Rename</button><button type="button" onClick={deleteCategory}><Trash2 size={14} /> Delete</button></div>}
          </aside>

          <section className="admin-main-panel">
            <div className="admin-toolbar">
              <label className="admin-search"><Search size={18} aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search categories, brands or models" /><button type="button" aria-label="Clear catalog search" onClick={() => setSearch("")} hidden={!search}><X size={16} /></button></label>
              <span className="admin-search-count">{search ? `${filteredModels.length}${filteredModels.length === 200 ? "+" : ""} matches` : "Search all catalog entries"}</span>
            </div>

            {search ? (
              <div className="admin-search-results">
                {filteredModels.length ? filteredModels.map((entry) => (
                  <article className="admin-search-result" key={`${entry.categoryIndex}-${entry.brandIndex}-${entry.modelIndex}`}>
                  <div><small>{entry.category} · {entry.brand}</small><p>{entry.model}</p></div>
                    <button type="button" onClick={() => { setCategoryIndex(entry.categoryIndex); setBrandIndex(entry.brandIndex); setSearch(""); setEditingModel({ ...entry }); setEditingText(entry.model); }} aria-label={`Edit ${entry.model}`}><Pencil size={16} /></button>
                  </article>
                )) : <div className="admin-empty"><Search size={23} /><strong>No catalog matches</strong><span>Try a shorter model or brand name.</span></div>}
              </div>
            ) : (
              <>
                {category && <div className="admin-content-heading"><div><p className="admin-kicker">SELECTED CATEGORY</p><h2>{category.name}</h2></div><span>{category.brands.length} groups</span></div>}
                {category && <div className="admin-brand-tools"><div className="admin-brand-tabs" role="tablist" aria-label="Brand groups">{category.brands.map((item, index) => <button key={`${item.name}-${index}`} role="tab" aria-selected={index === brandIndex} className={index === brandIndex ? "selected" : ""} type="button" onClick={() => { setBrandIndex(index); setEditingModel(null); }}>{item.name}</button>)}</div><form className="admin-add-brand" onSubmit={addBrand}><input aria-label="New brand group name" value={newBrand} onChange={(event) => setNewBrand(event.target.value)} placeholder="Add brand group" /><button type="submit" aria-label="Add brand group" disabled={!newBrand.trim() || saving}><Plus size={16} /></button></form></div>}
                {brand && <div className="admin-selected-brand"><div><span>BRAND GROUP</span><strong>{brand.name}</strong></div><div className="admin-structure-actions"><button type="button" onClick={renameBrand}><Pencil size={14} /> Rename</button><button type="button" onClick={deleteBrand}><Trash2 size={14} /> Delete</button></div></div>}

                {brand && <form className="admin-bulk-form" onSubmit={addBulkModels}><label htmlFor="bulk-models">Add model rows</label><p>Paste one catalog row per line. Empty pasted lines are skipped; existing blank catalog rows remain unchanged.</p><textarea id="bulk-models" value={bulkModels} onChange={(event) => setBulkModels(event.target.value)} rows={4} placeholder={'Model 24 compatibility…\nModel 25 compatibility…'} /><div><span>{bulkModels.split(/\r?\n/).filter((line) => line.trim()).length} rows ready</span><button type="submit" className="admin-primary-button" disabled={!bulkModels.trim() || saving}><Plus size={16} /> Add rows</button></div></form>}

                {brand && <div className="admin-model-heading"><h3>Model entries <span>{allModels.length}</span></h3><button type="button" onClick={addBlankModelRow} disabled={saving}><Plus size={15} /> Add blank row</button></div>}
                {brand && <div className="admin-model-list">
                  {brand.models.map((model, index) => {
                    const isEditing = editingModel?.categoryIndex === categoryIndex && editingModel.brandIndex === brandIndex && editingModel.modelIndex === index;
                    return <article className={`admin-model-row${!model.trim() ? " blank" : ""}`} key={`model-${index}`}>
                      <span className="admin-row-number">{index + 1}</span>
                      {isEditing ? <div className="admin-inline-editor"><textarea aria-label={`Edit row ${index + 1}`} value={editingText} onChange={(event) => setEditingText(event.target.value)} rows={3} /><div><button type="button" onClick={() => setEditingModel(null)}>Cancel</button><button type="button" className="admin-inline-save" onClick={() => saveModel(categoryIndex, brandIndex, index, editingText)} disabled={saving}><Check size={15} /> Save row</button></div></div> : <p>{model.trim() ? model : <span>Blank numbered entry</span>}</p>}
                      {!isEditing && <div className="admin-row-actions"><button type="button" aria-label={`Edit row ${index + 1}`} onClick={() => { setEditingModel({ categoryIndex, brandIndex, modelIndex: index, category: category.name, brand: brand.name, model }); setEditingText(model); }}><Pencil size={15} /></button><button type="button" aria-label={`Delete row ${index + 1}`} onClick={() => deleteModel(categoryIndex, brandIndex, index)}><Trash2 size={15} /></button></div>}
                    </article>;
                  })}
                  {!brand.models.length && <div className="admin-empty"><Smartphone size={23} /><strong>No model rows in this group</strong><span>Paste model rows above to begin.</span></div>}
                </div>}
              </>
            )}
          </section>
        </div>
        <footer className="admin-footer"><ShieldCheck size={15} /> Private admin session · Changes publish from the database without a redeploy.</footer>
      </div>
    </main>
  );
}
