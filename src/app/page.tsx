"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import catalog from "@/data/compatibility.json";

type ModelBrand = { name: string; models: string[] };
type ModelCategory = { name: string; brands: ModelBrand[] };
type Catalog = { categories: ModelCategory[] };
type Hit = { category: string; brand: string; model: string; score: number; prio?: number };

const SHOP = {
  name: "AJAY MOBILE SHOP",
  address: "Banduk Wali Gali, Ghanta Ghar, Raebareli, Uttar Pradesh - 229001",
  phone1: "9651198682",
  phone2: "7992173502",
  whatsapp: "https://chat.whatsapp.com/JtZi1mf9amRApWXluBZsTz?s=cl&p=a&iam=2",
  instagram: "https://instagram.com/unoworld_ofc",
};

function norm(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function tokenMatch(hay: string, q: string): boolean {
  if (!q) return false;
  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^a-z0-9])" + esc + "($|[^a-z0-9])", "i").test(hay);
}

function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

function fuzzyMatch(hay: string, q: string): boolean {
  const h = norm(hay);
  const t = norm(q);
  if (!t || t.length < 3) return false;
  if (h.includes(t)) return true;
  const maxD = t.length <= 5 ? 1 : 2;
  return h.split(" ").some(
    (w) => Math.abs(w.length - t.length) <= maxD && lev(w, t) <= maxD
  );
}

function scoreString(hay: string, q: string, terms: string[]): number {
  const h = hay.toLowerCase();
  const exact = h === q;
  if (exact) return 0;
  if (terms.every((t) => tokenMatch(h, t))) return 1;
  if (terms.every((t) => h.includes(t))) return 2;
  if (terms.every((t) => h.includes(t) || fuzzyMatch(h, t))) return 3;
  return -1;
}

function categoryPriority(catName: string, ql: string): number {
  const c = catName.toLowerCase();
  if ((ql.includes("folder") || ql.includes("combo") || ql.includes("display")) && c.includes("folder")) return 0;
  if ((ql.includes("tempered") || ql.includes("glass") || ql.includes("guard")) && c.includes("tempered")) return 0;
  if ((ql.includes("oca") || ql.includes("touch")) && (c.includes("oca") || c.includes("touch"))) return 0;
  if (ql.includes("battery") && c.includes("battery")) return 0;
  if (ql.includes("connector") && c.includes("connector")) return 0;
  if (ql.includes("frame") && c.includes("frame")) return 0;
  if (ql.includes("back") && c.includes("back")) return 0;
  if (ql.includes("flex") && c.includes("flex")) return 0;
  if (ql.includes("sub") && c.includes("sub")) return 0;
  if (ql.includes("sim") && c.includes("sim")) return 0;
  if (ql.includes("camera") && c.includes("camera")) return 0;
  if (c.includes("folder")) return 1;
  return 2;
}

function searchGlobal(cat: Catalog, query: string): Hit[] {
  const q = norm(query);
  if (!q) return [];
  const terms = q.split(" ").filter(Boolean);
  const hits: Hit[] = [];

  for (const c of cat.categories) {
    for (const b of c.brands) {
      for (const m of b.models) {
        const hay = `${c.name} ${b.name} ${m}`;
        const sc = scoreString(hay, q, terms);
        if (sc >= 0) hits.push({ category: c.name, brand: b.name, model: m, score: sc, prio: categoryPriority(c.name, q) });
      }
    }
  }

  hits.sort((a, b) => (a.prio ?? 2) - (b.prio ?? 2) || a.score - b.score || a.model.length - b.model.length);
  return hits.slice(0, 100);
}

function HighlightMatch({
  text,
  query,
  exact,
}: {
  text: string;
  query: string;
  exact?: boolean;
}) {
  const q = query.trim();
  if (!q) return <span>{text}</span>;

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const pattern = terms
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");

  if (!pattern) return <span>{text}</span>;

  const re = new RegExp(pattern, "gi");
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
          <span key={i} className={exact ? "match-hl exact" : "match-hl"}>
            {p.hit}
          </span>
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
    (async () => {
      try {
        const r = await fetch("/api/catalog/revision", { cache: "no-store" });
        if (!r.ok) return;
        const rev = (await r.json()) as { revision: number };
        if (revisionRef.current !== rev.revision) {
          const c = await fetch("/api/catalog", { cache: "no-store" });
          if (!c.ok) return;
          const snap = (await c.json()) as { catalog: Catalog; revision: number };
          if (mounted) {
            setData(snap.catalog);
            revisionRef.current = snap.revision;
            setLiveOnline(true);
          }
        }
      } catch {}
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const activeCategory = categoryIndex !== null ? data.categories[categoryIndex] : null;
  const activeBrand =
    activeCategory && brandIndex !== null ? activeCategory.brands[brandIndex] : null;

  const brandModels = useMemo(() => {
    if (!activeBrand) return [];
    const q = norm(query);
    if (!q) return activeBrand.models;
    const terms = q.split(" ").filter(Boolean);

    return activeBrand.models
      .map((m, idx) => {
        const hay = `${activeCategory?.name ?? ""} ${activeBrand.name} ${m}`;
        const score = scoreString(hay, q, terms);
        return { m, idx, score };
      })
      .filter((x) => x.score >= 0)
      .sort((a, b) => a.score - b.score || a.idx - b.idx)
      .map((x) => x.m);
  }, [activeBrand, activeCategory, query]);

  const globalHits = useMemo(() => {
    if (activeCategory || !query.trim()) return [];
    return searchGlobal(data, query);
  }, [data, query, activeCategory]);

  const top = activeBrand
    ? brandModels[0]
      ? {
          model: brandModels[0],
          category: activeCategory?.name ?? "",
          brand: activeBrand.name,
        }
      : null
    : globalHits[0] ?? null;

  const goHome = () => {
    setCategoryIndex(null);
    setBrandIndex(null);
    setQuery("");
  };

  return (
    <main className="site-shell white-ui">
      <header className="site-header">
        <a className="brand-lockup" href="#top" onClick={goHome}>
          <span className="brand-mark">
            <strong>A</strong>
          </span>
          <span className="brand-name">AJAY MOBILE SHOP</span>
        </a>
        <nav className="main-nav">
          <a href="#top" onClick={goHome}>
            Home
          </a>
          <a href="/admin">Admin</a>
          <a href="#support">Support</a>
        </nav>
      </header>

      <section className="app-hero">
        <div className="live-pill">
          <span className={liveOnline ? "dot live" : "dot"} />{" "}
          {liveOnline ? "LIVE CATALOG" : "OFFLINE CACHE"}
        </div>
        <h1>AJAY MOBILE SHOP</h1>
        <p className="hero-sub">RAEBARELI · UNOWORLD UNIVERSAL SUPPORT</p>

        <div className="search-shell">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. y20 folder · y20 glass · sam tray"
            aria-label="Search catalog"
          />
          {query && <button onClick={() => setQuery("")}>Clear</button>}
        </div>

        {query.trim() && (
          <div className="top-result-preview">
            {!top ? (
              <div className="top-empty">No verified match for &quot;{query}&quot;</div>
            ) : (
              <>
                <div className="top-result-label">TOP MATCH</div>
                <div className="top-result-card">
                  <HighlightMatch
                    text={top.model}
                    query={query}
                    exact={top.model.toLowerCase() === query.trim().toLowerCase()}
                  />
                  <small>
                    {top.category} · {top.brand}
                  </small>
                </div>
              </>
            )}
          </div>
        )}

        <div className="hero-actions-row">
          <a
            className="pill green"
            href={SHOP.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp Channel
          </a>
          <a className="pill soft" href="/api/app/latest" download>
            Download APK
          </a>
        </div>
        <div className="hero-actions-row" style={{marginTop:"10px"}}>
          <a className="pill insta" href={SHOP.instagram} target="_blank" rel="noopener noreferrer">Instagram · @unoworld_ofc</a>
        </div>
      </section>

      {!activeCategory && !query.trim() && (
        <section className="categories-section">
          <p className="eyebrow">
            <span className="eyebrow-dot" /> UNIVERSAL LIST 2027
          </p>
          <h2>Categories</h2>
          <p className="section-sub">
            {data.categories.length} categories ·{" "}
            {data.categories.reduce((a, c) => a + c.brands.length, 0)} brands live
          </p>
          <div className="category-grid">
            {data.categories.map((cat, i) => (
              <button
                key={cat.name}
                className="category-card"
                onClick={() => {
                  setCategoryIndex(i);
                  setBrandIndex(null);
                  setQuery("");
                }}
              >
                <span className="cat-badge">{i + 1}.</span>
                <span className="cat-body">
                  <strong>{cat.name}</strong>
                  <small>
                    {cat.brands.length} brands ·{" "}
                    {cat.brands.reduce((a, b) => a + b.models.length, 0)} models
                  </small>
                </span>
                <span className="cat-arrow">→</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {activeCategory && !activeBrand && (
        <section className="categories-section">
          <button className="back-btn" onClick={goHome}>
            ← Back
          </button>
          <h2>{activeCategory.name}</h2>
          <p className="section-sub">{activeCategory.brands.length} brand groups</p>

          <div className="search-shell" style={{ marginTop: "10px" }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search brand — e.g. vivo, redmi, samsung"
              aria-label="Search brand"
            />
            {query && <button onClick={() => setQuery("")}>Clear</button>}
          </div>

          <div className="brand-grid">
            {activeCategory.brands
              .filter((b) => {
                if (!query.trim()) return true;
                const q = norm(query);
                const terms = q.split(" ").filter(Boolean);
                return scoreString(`${activeCategory.name} ${b.name}`, q, terms) >= 0;
              })
              .map((b) => {
                const realIdx = activeCategory.brands.findIndex((x) => x.name === b.name);
                return (
                  <button
                    key={b.name}
                    className="category-card"
                    onClick={() => {
                      setBrandIndex(realIdx);
                      setQuery("");
                    }}
                  >
                    <span className="cat-body">
                      <strong>{b.name}</strong>
                      <small>{b.models.length} entries</small>
                    </span>
                    <span className="cat-arrow">→</span>
                  </button>
                );
              })}
          </div>
        </section>
      )}

      {activeBrand && (
        <section className="categories-section">
          <button
            className="back-btn"
            onClick={() => {
              setBrandIndex(null);
              setQuery("");
            }}
          >
            ← Back
          </button>
          <h2>{activeBrand.name}</h2>
          <p className="section-sub">
            {activeCategory?.name} · {brandModels.length} entries
          </p>

          <div className="search-shell" style={{ marginTop: "10px" }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search model — e.g. y20 folder, y20 glass"
              aria-label="Search model"
            />
            {query && <button onClick={() => setQuery("")}>Clear</button>}
          </div>

          <div className="model-list">
            {brandModels.length === 0 && (
              <p className="empty">No verified match for &quot;{query}&quot;</p>
            )}
            {brandModels.map((m, i) => {
              const isExact = m.toLowerCase() === query.trim().toLowerCase();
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
          <p className="section-sub">
            {globalHits.length} matches for &quot;{query}&quot;
          </p>
          <div className="model-list">
            {globalHits.length === 0 && (
              <p className="empty">No verified match for &quot;{query}&quot;</p>
            )}
            {globalHits.map((h, i) => {
              const isExact = h.model.toLowerCase() === query.trim().toLowerCase();
              return (
                <div key={i} className={isExact ? "model-card exact" : "model-card"}>
                  {isExact && <span className="exact-tag">EXACT MATCH</span>}
                  <HighlightMatch text={h.model} query={query} exact={isExact} />
                  <small>
                    {h.category} · {h.brand}
                  </small>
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
          <a className="pill blue" href={`tel:${SHOP.phone1}`}>
            {SHOP.phone1}
          </a>
          <a className="pill blue" href={`tel:${SHOP.phone2}`}>
            {SHOP.phone2}
          </a>
        </div>
        <div className="support-row" style={{marginTop:"10px"}}>
          <a className="pill insta" href={SHOP.instagram} target="_blank" rel="noopener noreferrer">Follow @unoworld_ofc</a>
        </div>
      </section>
    </main>
  );
}
