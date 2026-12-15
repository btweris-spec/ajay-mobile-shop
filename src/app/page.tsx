"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  MapPin,
  Phone,
  Search,
  Smartphone,
  Store,
  X,
} from "lucide-react";
import catalog from "@/data/compatibility.json";
import { normalizeText, searchCatalogEntries, searchTokens } from "@/lib/catalog-search";

type ModelBrand = { name: string; models: string[] };
type ModelCategory = { name: string; brands: ModelBrand[] };
type Catalog = { categories: ModelCategory[] };
type CatalogEntry = {
  category: ModelCategory;
  categoryIndex: number;
  brand: ModelBrand;
  brandIndex: number;
  model: string;
  modelIndex: number;
};

const initialCatalog = catalog as Catalog;
const shop = {
  name: "AJAY MOBILE SHOP",
  phone1: "9651198682",
  phone2: "7992173502",
  address: "Banduk Wali Gali, Ghanta Ghar, Raebareli, Uttar Pradesh - 229001.",
};
const MAX_RESULTS = 80;

function compact(value: string) {
  return normalizeText(value).replace(/\s/g, "");
}

function isComingSoonEntry(value: string) {
  return compact(value) === "comingsoon";
}

function isCatalogHeading(value: string) {
  const normalized = normalizeText(value);
  return normalized.includes("universal") && normalized.includes("list") && !value.includes("=");
}

function isNewList(value: string) {
  return normalizeText(value) === "new list";
}

function hasVisibleModel(value: string) {
  return value.trim().length > 0 && !isCatalogHeading(value);
}

function categoryDescription(categoryName: string) {
  const name = normalizeText(categoryName);
  if (name.includes("folder")) return "Screens, displays and combo compatibility.";
  if (name.includes("tempered")) return "Protective glass options organized by brand.";
  if (name.includes("oca")) return "Touch and OCA glass compatibility references.";
  if (name.includes("connector")) return "Connector references for supported devices.";
  if (name.includes("battery")) return "Battery models and equivalent references.";
  if (name.includes("cover") || name.includes("panel")) return "Back covers and panel compatibility.";
  return "Browse compatible parts by brand and model.";
}

function Highlight({ text, query }: { text: string; query: string }) {
  const terms = searchTokens(query);
  if (terms.length === 0) return <>{text}</>;

  const words = /([\p{L}\p{N}]+)/gu;
  const chunks: React.ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = words.exec(text)) !== null) {
    const word = normalizeText(match[0]);
    const start = match.index;
    if (start > cursor) chunks.push(text.slice(cursor, start));
    chunks.push(
      terms.some((term) => word.includes(term)) ? (
        <mark className="search-highlight" key={`${start}-${word}`}>
          {match[0]}
        </mark>
      ) : (
        match[0]
      ),
    );
    cursor = start + match[0].length;
  }
  if (cursor < text.length) chunks.push(text.slice(cursor));
  return <>{chunks}</>;
}

export default function Home() {
  const [data, setData] = useState<Catalog>(initialCatalog);
  const [categoryIndex, setCategoryIndex] = useState<number | null>(null);
  const [brandIndex, setBrandIndex] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const revisionRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    let requestPending = false;
    async function refreshPublishedCatalog() {
      if (requestPending) return;
      requestPending = true;
      try {
        const revisionResponse = await fetch("/api/catalog/revision", { cache: "no-store" });
        if (!revisionResponse.ok) return;
        const latest = await revisionResponse.json() as { revision: number };
        if (revisionRef.current !== latest.revision) {
          const catalogResponse = await fetch("/api/catalog", { cache: "no-store" });
          if (!catalogResponse.ok) return;
          const snapshot = await catalogResponse.json() as { catalog: Catalog; revision: number };
          if (mounted) {
            setData(snapshot.catalog);
            setCategoryIndex((current) => current !== null && current < snapshot.catalog.categories.length ? current : null);
            revisionRef.current = snapshot.revision;
          }
        }
      } catch {
        // Keep the last catalog available if the admin database is temporarily unreachable.
      } finally {
        requestPending = false;
      }
    }
    void refreshPublishedCatalog();
    const intervalId = window.setInterval(() => void refreshPublishedCatalog(), 15000);
    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const allEntries: CatalogEntry[] = useMemo(() => data.categories.flatMap((category, categoryIndex) =>
    category.brands.flatMap((brand, brandIndex) =>
      brand.models.map((model, modelIndex) => ({ category, categoryIndex, brand, brandIndex, model, modelIndex })),
    ),
  ), [data]);
  const searchableEntries = useMemo(() => allEntries.filter(
    ({ model }) => model.trim().length > 0 && !isComingSoonEntry(model) && !isCatalogHeading(model) && !isNewList(model),
  ), [allEntries]);

  const activeCategory = categoryIndex === null ? null : data.categories[categoryIndex];
  const activeBrand =
    activeCategory && brandIndex !== null ? activeCategory.brands[brandIndex] : null;
  const trimmedQuery = query.trim();
  const results = useMemo(() => {
    if (trimmedQuery.length < 2) return [];
    return searchCatalogEntries(searchableEntries, trimmedQuery);
  }, [trimmedQuery, searchableEntries]);

  function scrollToContent() {
    window.requestAnimationFrame(() => {
      document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function showHome() {
    setCategoryIndex(null);
    setBrandIndex(null);
    setQuery("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openCategory(index: number) {
    setCategoryIndex(index);
    setBrandIndex(null);
    setQuery("");
    scrollToContent();
  }

  function openBrand(nextCategoryIndex: number, nextBrandIndex: number) {
    setCategoryIndex(nextCategoryIndex);
    setBrandIndex(nextBrandIndex);
    setQuery("");
    scrollToContent();
  }

  function goBack() {
    if (brandIndex !== null) {
      setBrandIndex(null);
    } else {
      setCategoryIndex(null);
    }
    setQuery("");
    scrollToContent();
  }

  function clearSearch() {
    setQuery("");
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    scrollToContent();
  }

  const visibleBrands = activeCategory?.brands
    .map((brand, index) => ({ brand, index }))
    .filter(({ brand }) => brand.models.some(hasVisibleModel));
  const visibleModels = activeBrand?.models.filter((model) => !isCatalogHeading(model));

  function runShortcut(value: string) {
    setCategoryIndex(null);
    setBrandIndex(null);
    setQuery(value);
    scrollToContent();
  }

  return (
    <main id="top" className="site-shell">
      <header className="site-header">
        <a className="brand-lockup" href="#top" onClick={showHome} aria-label={`${shop.name} home`}>
          <span className="brand-mark" aria-hidden="true"><Smartphone size={22} strokeWidth={2.2} /></span>
          <span className="brand-name">{shop.name}</span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#catalog-search">Search</a>
          <a href="#catalog" onClick={showHome}>Compatibility</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
        </nav>
        <a className="header-call" href={`tel:${shop.phone1}`}>
          <Phone size={16} aria-hidden="true" />
          <span>Support</span>
        </a>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> MOBILE PARTS COMPATIBILITY · RAEBARELI</p>
          <h1 id="hero-title">
            Find compatible parts <span>with confidence.</span>
          </h1>
          <p className="hero-description">
            Search across categories, brands, and equivalent mobile models in one clear catalog.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href="#catalog" onClick={showHome}>
              Explore catalog <ArrowRight size={17} aria-hidden="true" />
            </a>
            <a className="button button-quiet" href={`tel:${shop.phone1}`}>
              <Phone size={16} aria-hidden="true" /> Call {shop.phone1}
            </a>
          </div>
          <div className="hero-note"><Store size={15} aria-hidden="true" /> Local mobile shop · Raebareli, Uttar Pradesh</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="device-card device-card-back"><span /><span /><span /></div>
          <div className="device-card device-card-front">
            <div className="device-camera" />
            <div className="device-screen"><Smartphone size={44} strokeWidth={1.2} /></div>
            <span className="device-caption">DEVICE COMPATIBILITY</span>
          </div>
          <div className="compatibility-badge"><span className="badge-check">✓</span><span><strong>Better fit</strong><small>Search by model</small></span></div>
        </div>
      </section>

      <section className="search-section" aria-label="Search compatibility catalog">
        <div className="search-intro">
          <div>
            <p className="section-kicker">SMART CATALOG SEARCH</p>
            <h2>What model are you looking for?</h2>
          </div>
          <p>Try a model, brand, or one of its equivalent names.</p>
        </div>
        <form className="search-form" onSubmit={handleSearchSubmit} role="search">
          <Search size={21} aria-hidden="true" />
          <label className="sr-only" htmlFor="catalog-search">Search by model, brand, or category</label>
          <input
            id="catalog-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") clearSearch(); }}
            placeholder="For example, Vivo Y12, Redmi Note 10, Samsung…"
            autoComplete="off"
            enterKeyHint="search"
          />
          {query && <button className="search-clear" type="button" onClick={clearSearch} aria-label="Clear search"><X size={18} /></button>}
          <button className="search-submit" type="submit">Search</button>
        </form>
        <div className="search-hint"><span>INSTANT SEARCH</span><span>Equivalent models included</span><span>Case-insensitive</span></div>
        <div className="popular-searches" aria-label="Popular searches">
          <span>POPULAR</span>
          {["Folder", "Tempered Glass", "OCA Glass", "Battery", "Back Cover", "Display Connector"].map((item) => (
            <button key={item} type="button" onClick={() => runShortcut(item)}>{item}</button>
          ))}
        </div>
      </section>

      <section id="catalog" className="catalog-section" aria-label="Compatibility catalog">
        <div className="catalog-heading">
          <div>
            <p className="section-kicker">BROWSE THE CATALOG</p>
            <h2>{trimmedQuery.length >= 2 ? "Search results" : activeBrand ? activeBrand.name : activeCategory ? activeCategory.name : "Parts & compatibility"}</h2>
            <p className="catalog-subtitle">
              {trimmedQuery.length >= 2
                ? `${results.length} ${results.length === 1 ? "match" : "matches"} found${results.length > MAX_RESULTS ? ` · showing the first ${MAX_RESULTS}` : ""}`
                : activeBrand
                  ? `Compatibility references in ${activeCategory?.name ?? "this category"}`
                  : activeCategory
                    ? "Choose a brand to view its compatible models."
                    : "Choose a category or search the complete catalog above."}
            </p>
          </div>
          {(activeCategory || trimmedQuery) && (
            <button className="back-link" type="button" onClick={trimmedQuery ? clearSearch : goBack}>
              <ArrowLeft size={16} aria-hidden="true" /> {trimmedQuery ? "Clear search" : "Back"}
            </button>
          )}
        </div>

        {trimmedQuery.length === 1 && (
          <div className="search-empty"><Search size={22} /><div><strong>Keep typing to search</strong><p>Enter at least two characters for better matches.</p></div></div>
        )}

        {trimmedQuery.length >= 2 && results.length === 0 && (
          <div className="search-empty"><Search size={22} /><div><strong>No matches for “{trimmedQuery}”</strong><p>Check the spelling or try a shorter model or brand name.</p><button type="button" className="text-button" onClick={clearSearch}>Clear search</button></div></div>
        )}

        {trimmedQuery.length >= 2 && results.length > 0 && (
          <div className="result-grid">
            {results.slice(0, MAX_RESULTS).map((entry) => (
              <article className="result-card" key={`${entry.categoryIndex}-${entry.brandIndex}-${entry.modelIndex}`}>
                <div className="result-meta"><span><Highlight text={entry.category.name} query={trimmedQuery} /></span><span className="meta-divider">·</span><span><Highlight text={entry.brand.name} query={trimmedQuery} /></span></div>
                <p className="result-model"><Highlight text={entry.model} query={trimmedQuery} /></p>
                <button type="button" className="result-action" onClick={() => openBrand(entry.categoryIndex, entry.brandIndex)}>
                  Open brand <ChevronRight size={16} aria-hidden="true" />
                </button>
              </article>
            ))}
          </div>
        )}

        {!trimmedQuery && !activeCategory && (
          <div className="category-grid">
            {data.categories.map((category, index) => (
              <button className="category-card" key={category.name} type="button" onClick={() => openCategory(index)}>
                <span className="category-icon"><Smartphone size={20} aria-hidden="true" /></span>
                <span className="category-copy"><span className="category-index">CATEGORY {String(index + 1).padStart(2, "0")}</span><strong>{category.name.replace(/^\s*\d+\.?\s*/, "")}</strong><small>{categoryDescription(category.name)}</small><small className="category-count">{category.brands.filter((brand) => brand.models.some(hasVisibleModel)).length} brand groups · {category.brands.reduce((count, brand) => count + brand.models.filter(hasVisibleModel).length, 0)} entries</small></span>
                <ChevronRight className="category-arrow" size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        {!trimmedQuery && activeCategory && !activeBrand && visibleBrands && (
          <div className="brand-grid">
            {visibleBrands.map(({ brand, index }) => (
              <button className="brand-card" key={brand.name} type="button" onClick={() => openBrand(categoryIndex as number, index)}>
                <span className="brand-card-icon"><Smartphone size={19} aria-hidden="true" /></span>
                <span>{brand.name}</span><ChevronRight size={17} aria-hidden="true" />
              </button>
            ))}
            {visibleBrands.length === 0 && <div className="search-empty"><div><strong>No catalog entries in this category yet.</strong><p>Go back to choose another category.</p></div></div>}
          </div>
        )}

        {!trimmedQuery && activeBrand && visibleModels && (
          <div className="model-list">
            {visibleModels.map((model, index) => (
              model.length === 0 ? (
                <div className="model-card model-card-empty" key={`blank-${index}`} aria-hidden="true" />
              ) : (
                <article className={`model-card${isNewList(model) ? " model-card-placeholder" : ""}`} key={`${model}-${index}`}>
                  <span className="model-marker" aria-hidden="true">{isNewList(model) ? "＋" : "✓"}</span>
                  <p><Highlight text={model} query="" /></p>
                </article>
              )
            ))}
            {visibleModels.length === 0 && <div className="search-empty"><div><strong>No model entries in this brand section.</strong><p>Go back to choose another brand.</p></div></div>}
          </div>
        )}
      </section>

      <section id="about" className="about-section">
          <div className="about-mark"><Store size={22} aria-hidden="true" /></div>
          <div className="about-copy">
            <p className="section-kicker">ABOUT THE SHOP</p>
            <h2>Local service. Clear compatibility references.</h2>
            <p>AJAY MOBILE SHOP is based in Raebareli, Uttar Pradesh. Use this catalog to browse mobile parts by category and brand, or search for a model and its equivalent devices.</p>
            <a className="about-link" href="#contact">Visit or call the shop <ArrowRight size={16} aria-hidden="true" /></a>
          </div>
      </section>

      <section id="contact" className="contact-section">
        <div className="contact-heading">
          <p className="section-kicker">GET IN TOUCH</p>
          <h2>Visit AJAY MOBILE SHOP</h2>
          <p>Call for shop enquiries or open the address in your maps app.</p>
        </div>
        <div className="contact-grid">
          <a className="contact-card" href={`tel:${shop.phone1}`}>
            <span className="contact-icon"><Phone size={20} aria-hidden="true" /></span>
            <span className="contact-detail"><small>PRIMARY SUPPORT</small><strong>{shop.phone1}</strong><span className="call-now">Call Now <ArrowRight size={14} aria-hidden="true" /></span></span>
          </a>
          <a className="contact-card" href={`tel:${shop.phone2}`}>
            <span className="contact-icon"><Phone size={20} aria-hidden="true" /></span>
            <span className="contact-detail"><small>ADDITIONAL SUPPORT</small><strong>{shop.phone2}</strong><span className="call-now">Call Now <ArrowRight size={14} aria-hidden="true" /></span></span>
          </a>
          <a className="contact-card contact-address" href="https://www.google.com/maps/search/?api=1&query=Banduk%20Wali%20Gali%2C%20Ghanta%20Ghar%2C%20Raebareli%2C%20Uttar%20Pradesh%2C%20229001" target="_blank" rel="noreferrer">
            <span className="contact-icon"><MapPin size={20} aria-hidden="true" /></span>
            <span><small>SHOP ADDRESS</small><strong>{shop.address}</strong></span><ArrowRight className="contact-arrow" size={17} aria-hidden="true" />
          </a>
        </div>
      </section>

      <footer className="site-footer">
        <a className="footer-brand" href="#top" onClick={showHome}>{shop.name}</a>
        <p>{shop.address}</p>
        <p className="footer-phones"><a href={`tel:${shop.phone1}`}>Primary Support · {shop.phone1}</a><a href={`tel:${shop.phone2}`}>Additional Support · {shop.phone2}</a></p>
        <p className="copyright">© 2026 AJAY MOBILE SHOP · Raebareli, Uttar Pradesh</p>
        <a className="footer-top" href="#top" onClick={showHome}>Back to top <ArrowRight size={15} aria-hidden="true" /></a>
      </footer>
    </main>
  );
}
