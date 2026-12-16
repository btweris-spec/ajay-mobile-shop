"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import catalog from "@/data/compatibility.json";
import { searchCatalogEntries } from "@/lib/catalog-search";

type ModelBrand = { name: string; models: string[] };
type ModelCategory = { name: string; brands: ModelBrand[] };
type Catalog = { categories: ModelCategory[] };

const SHOP = {
  name: "AJAY MOBILE SHOP",
  address: "Banduk Wali Gali, Ghanta Ghar, Raebareli, Uttar Pradesh - 229001",
  phone1: "9651198682",
  phone2: "7992173502",
  whatsapp: "https://chat.whatsapp.com/JtZi1mf9amRApWXluBZsTz?s=cl&p=a&iam=2",
};

function scoreModel(m: string, q: string): number {
  const ml = m.toLowerCase().trim();
  const ql = q.toLowerCase().trim();
  if (ml === ql) return 0;
  if (ml.startsWith(ql)) return 1;
  if (ml.includes(ql)) return 2;
  return -1;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <span>{text}</span>;
  const lower = text.toLowerCase();
  const ql = q.toLowerCase();
  const idx = lower.indexOf(ql);
  if (idx < 0) return <span>{text}</span>;
  return (
    <span>
      {text.slice(0, idx)}
      <span className="match-hl">{text.slice(idx, idx + q.length)}</span>
      {text.slice(idx + q.length)}
    </span>
  );
}

export default function Home() {
  const [data, setData] = useState<Catalog>(catalog as Catalog);
  const [categoryIndex, setCategoryIndex] = useState<number | null>(null);
  const [brandIndex, setBrandIndex] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [liveOnline, setLiveOnline] = useState(false);
  const revisionRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const revRes = await fetch("/api/catalog/revision", { cache: "no-store" });
        if (!revRes.ok) return;
        const rev = await revRes.json() as { revision: number };
        if (revisionRef.current !== rev.revision) {
          const catRes = await fetch("/api/catalog", { cache: "no-store" });
          if (!catRes.ok) return;
          const snap = await catRes.json() as { catalog: Catalog; revision: number };
          if (mounted) {
            setData(snap.catalog);
            revisionRef.current = snap.revision;
            setLiveOnline(true);
          }
        }
      } catch { /* keep cached */ }
    };
    load();
    return () => { mounted = false; };
  }, []);

  const activeCategory = categoryIndex !== null ? data.categories[categoryIndex] : null;
  const activeBrand = activeCategory && brandIndex !== null ? activeCategory.brands[brandIndex] : null;

  const filteredModels = useMemo(() => {
    if (!activeBrand) return [];
    const q = query.trim();
    if (!q) return activeBrand.models;
    const scored = activeBrand.models
      .map((m, idx) => ({ m, idx, score: scoreModel(m, q) }))
      .filter(x => x.score >= 0)
      .sort((a, b) => a.score - b.score || a.idx - b.idx);
    return scored.map(x => x.m);
  }, [activeBrand, query]);

  const globalHits = useMemo(() => {
    if (!query.trim() || activeCategory) return [];
    const flat: { category: string; brand: string; model: string }[] = [];
    for (const c of data.categories) {
      for (const b of c.brands) {
        for (const m of b.models) {
          flat.push({ category: c.name, brand: b.name, model: m });
        }
      }
    }
    const q = query.trim().toLowerCase();
    const exact: typeof flat = [];
    const partial: typeof flat = [];
    for (const e of flat) {
      const ml = e.model.toLowerCase();
      if (ml === q || ml.startsWith(q + " ") || ml.startsWith(q + "-")) exact.push(e);
      else if (ml.includes(q) || e.brand.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)) partial.push(e);
    }
    return [...exact, ...partial].slice(0, 60);
  }, [data, query, activeCategory]);

  const goHome = () => { setCategoryIndex(null); setBrandIndex(null); setQuery(""); };
  const openCategory = (i: number) => { setCategoryIndex(i); setBrandIndex(null); setQuery(""); };
  const openBrand = (i: number) => { setBrandIndex(i); setQuery(""); };

  return (
    <main className="site-shell white-ui">
      <header className="site-header">
        <a className="brand-lockup" href="#top" onClick={goHome}>
          <span className="brand-mark"><strong>A</strong></span>
          <span className="brand-name">AJAY MOBILE SHOP</span>
        </a>
        <nav className="main-nav">
          <a href="#top" onClick={goHome}>Home</a>
          <a href="#support">Support</a>
        </nav>
      </header>

      <section className="app-hero">
        <div className="app-hero-row">
          <div>
            <div className="live-pill"><span className={liveOnline ? "dot live" : "dot"} /> {liveOnline ? "LIVE CATALOG" : "OFFLINE CACHE"}</div>
            <h1>AJAY MOBILE SHOP</h1>
            <p className="hero-sub">RAEBARELI · UNOWORLD UNIVERSAL SUPPORT</p>
          </div>
        </div>
        <div className="search-shell">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={activeCategory ? "Search model — e.g. Y20" : "Model / Brand — e.g. 24 Folder, Vivo Y20"}
            aria-label="Search catalog"
          />
          {query && <button onClick={() => setQuery("")}>Clear</button>}
        </div>
        {query.trim() && (
          <div className="top-result-preview">
            {(activeBrand ? filteredModels : globalHits.map(h => h.model)).length === 0 ? (
              <div className="top-empty">No verified match for &quot;{query}&quot;</div>
            ) : (
              <>
                <div className="top-result-label">TOP MATCH</div>
                <div className="top-result-card">
                  <HighlightMatch text={activeBrand ? filteredModels[0] : globalHits[0].model} query={query} />
                  {!activeBrand && globalHits[0] && (
                    <small>{globalHits[0].category} · {globalHits[0].brand}</small>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        <div className="hero-actions-row">
          <a className="pill green" href={SHOP.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp Channel</a>
          <a className="pill soft" href="/api/app/latest" download>Download APK</a>
        </div>
      </section>

      {!activeCategory && (
        <section className="categories-section">
          <p className="eyebrow"><span className="eyebrow-dot" /> UNIVERSAL LIST 2027</p>
          <h2>Categories</h2>
          <p className="section-sub">{data.categories.length} categories · {data.categories.reduce((a, c) => a + c.brands.length, 0)} brands live</p>
          <div className="category-grid">
            {data.categories.map((cat, i) => (
              <button key={cat.name} className="category-card" onClick={() => openCategory(i)}>
                <span className="cat-badge">{cat.name.slice(0, 2).toUpperCase()}</span>
                <span className="cat-body">
                  <strong>{cat.name}</strong>
                  <small>{cat.brands.length} brands · {cat.brands.reduce((a, b) => a + b.models.length, 0)} models</small>
                </span>
                <span className="cat-arrow">→</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {activeCategory && !activeBrand && (
        <section className="categories-section">
          <button className="back-btn" onClick={goHome}>← Back</button>
          <h2>{activeCategory.name}</h2>
          <p className="section-sub">{activeCategory.brands.length} brand groups</p>
          <div className="brand-grid">
            {activeCategory.brands.map((b, i) => (
              <button key={b.name} className="category-card" onClick={() => openBrand(i)}>
                <span className="cat-body">
                  <strong>{b.name}</strong>
                  <small>{b.models.length} entries</small>
                </span>
                <span className="cat-arrow">→</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {activeBrand && (
        <section className="categories-section">
          <button className="back-btn" onClick={() => { setBrandIndex(null); setQuery(""); }}>← Back</button>
          <h2>{activeBrand.name}</h2>
          <p className="section-sub">{activeCategory?.name} · {filteredModels.length} entries</p>
          <div className="model-list">
            {filteredModels.length === 0 && <p className="empty">No verified match for &quot;{query}&quot;</p>}
            {filteredModels.map((m, i) => {
              const isExact = query.trim() && m.trim().toLowerCase() === query.trim().toLowerCase();
              return (
                <div key={i} className={isExact ? "model-card exact" : "model-card"}>
                  {isExact && <span className="exact-tag">EXACT MATCH</span>}
                  <HighlightMatch text={m} query={query} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!activeCategory && query.trim() && (
        <section className="categories-section">
          <h2>Search Results</h2>
          <p className="section-sub">{globalHits.length} matches for &quot;{query}&quot;</p>
          <div className="model-list">
            {globalHits.length === 0 && <p className="empty">No verified match for &quot;{query}&quot;</p>}
            {globalHits.map((h, i) => (
              <div key={i} className="model-card">
                <strong>{h.model}</strong>
                <small>{h.category} · {h.brand}</small>
              </div>
            ))}
          </div>
        </section>
      )}

      <section id="support" className="support-section">
        <h2>CONTACT &amp; SUPPORT</h2>
        <strong>AJAY MOBILE SHOP</strong>
        <p>{SHOP.address}</p>
        <div className="support-row">
          <a className="pill blue" href={`tel:${SHOP.phone1}`}>{SHOP.phone1}</a>
          <a className="pill blue" href={`tel:${SHOP.phone2}`}>{SHOP.phone2}</a>
        </div>
      </section>
    </main>
  );
}
