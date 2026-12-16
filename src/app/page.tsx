"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import catalog from "@/data/compatibility.json";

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

function tokenMatch(hay: string, q: string): boolean {
  if (!q) return false;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("(^|[^a-z0-9])" + escaped + "($|[^a-z0-9])", "i");
  return re.test(hay);
}

function scoreModel(model: string, q: string): number {
  const ml = model.toLowerCase().trim();
  const ql = q.toLowerCase().trim();
  if (!ql) return -1;
  if (ml === ql) return 0;
  if (tokenMatch(ml, ql)) return 1;
  if (ml.includes(ql)) return 2;
  return -1;
}

function HighlightMatch({ text, query, exact }: { text: string; query: string; exact?: boolean }) {
  const q = query.trim();
  if (!q) return <span>{text}</span>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(escaped, "gi");
  const parts: (string | { hit: string })[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ hit: m[0] });
    last = m.index + m[0].length;
    if (m.index === re.lastIndex) re.lastIndex++;
  }
  if (last < text.length) parts.push(text.slice(last));
  return (
    <span>
      {parts.map((p, i) =>
        typeof p === "string" ? (
          <span key={i}>{p}</span>
        ) : (
          <span key={i} className={exact ? "match-hl exact" : "match-hl"}>{p.hit}</span>
        )
      )}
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
    return activeBrand.models
      .map((m, idx) => ({ m, idx, score: scoreModel(m, q) }))
      .filter(x => x.score >= 0)
      .sort((a, b) => a.score - b.score || a.idx - b.idx)
      .map(x => x.m);
  }, [activeBrand, query]);

  const globalHits = useMemo(() => {
    if (!query.trim() || activeCategory) return [];
    const flat: { category: string; brand: string; model: string }[] = [];
    for (const c of data.categories) {
      for (const b of c.brands) {
        for (const m of b.models) flat.push({ category: c.name, brand: b.name, model: m });
      }
    }
    const q = query.trim().toLowerCase();
    return flat
      .map((e, idx) => {
        const sc = scoreModel(e.model, q);
        const brandHit = e.brand.toLowerCase().includes(q) ? 3 : -1;
        const catHit = e.category.toLowerCase().includes(q) ? 4 : -1;
        const best = Math.min(...[sc, brandHit, catHit].filter(x => x >= 0));
        return { e, idx, score: Number.isFinite(best) ? best : -1 };
      })
      .filter(x => x.score >= 0)
      .sort((a, b) => a.score - b.score || a.idx - b.idx)
      .map(x => x.e)
      .slice(0, 60);
  }, [data, query, activeCategory]);

  const topModel = activeBrand ? filteredModels[0] : globalHits[0]?.model;
  const topMeta = activeBrand ? null : globalHits[0];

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
          <a href="/admin">Admin</a>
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
            {!topModel ? (
              <div className="top-empty">No verified match for &quot;{query}&quot;</div>
            ) : (
              <>
                <div className="top-result-label">TOP MATCH</div>
                <div className="top-result-card">
                  <HighlightMatch
                    text={topModel}
                    query={query}
                    exact={topModel.trim().toLowerCase() === query.trim().toLowerCase()}
                  />
                  {topMeta && <small>{topMeta.category} · {topMeta.brand}</small>}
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
                <span className="cat-badge">{String(i + 1)}.</span>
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
                  <HighlightMatch text={m} query={query} exact={isExact} />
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
            {globalHits.map((h, i) => {
              const isExact = h.model.trim().toLowerCase() === query.trim().toLowerCase();
              return (
                <div key={i} className={isExact ? "model-card exact" : "model-card"}>
                  {isExact && <span className="exact-tag">EXACT MATCH</span>}
                  <HighlightMatch text={h.model} query={query} exact={isExact} />
                  <small>{h.category} · {h.brand}</small>
                </div>
              );
            })}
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
