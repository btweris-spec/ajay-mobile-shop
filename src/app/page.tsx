"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BatteryMedium,
  Cable,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Layers3,
  MapPin,
  Phone,
  Search,
  Shield,
  Smartphone,
  Store,
  X,
} from "lucide-react";
import Image from "next/image";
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
type LiveCatalogStatus = {
  state: "checking" | "live" | "unavailable";
  revision: number | null;
  updatedAt: string | null;
  categories: number | null;
  brands: number | null;
  rows: number | null;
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

function catalogCounts(value: Catalog) {
  return {
    categories: value.categories.length,
    brands: value.categories.reduce((count, category) => count + category.brands.length, 0),
    rows: value.categories.reduce((count, category) => count + category.brands.reduce((sum, brand) => sum + brand.models.length, 0), 0),
  };
}

function displayCategoryOrder(categories: ModelCategory[]) {
  const priorities = [
    (name: string) => name.includes("battery"),
    (name: string) => name.includes("back cover"),
    (name: string) => name.includes("oca"),
    (name: string) => name.includes("connector"),
  ];
  const ordered: number[] = [];
  for (const matches of priorities) {
    const index = categories.findIndex((category, categoryIndex) => !ordered.includes(categoryIndex) && matches(normalizeText(category.name)));
    if (index >= 0) ordered.push(index);
  }
  categories.forEach((_, index) => { if (!ordered.includes(index)) ordered.push(index); });
  return ordered;
}

function formatUpdatedAt(value: string | null) {
  if (!value) return "Waiting for catalog server";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Timestamp unavailable";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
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
  const [featuredCollection, setFeaturedCollection] = useState<"folders" | "glass" | null>(null);
  const [liveCatalog, setLiveCatalog] = useState<LiveCatalogStatus>({
    state: "checking", revision: null, updatedAt: null, categories: null, brands: null, rows: null,
  });
  const revisionRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    let requestPending = false;
    async function refreshPublishedCatalog() {
      if (requestPending) return;
      requestPending = true;
      try {
        const revisionResponse = await fetch("/api/catalog/revision", { cache: "no-store" });
        if (!revisionResponse.ok) {
          setLiveCatalog((current) => ({ ...current, state: "unavailable" }));
          return;
        }
        const latest = await revisionResponse.json() as { revision: number; updatedAt: string };
        if (revisionRef.current !== latest.revision) {
          const catalogResponse = await fetch("/api/catalog", { cache: "no-store" });
          if (!catalogResponse.ok) {
            setLiveCatalog((current) => ({ ...current, state: "unavailable" }));
            return;
          }
          const snapshot = await catalogResponse.json() as { catalog: Catalog; revision: number };
          if (mounted) {
            setData(snapshot.catalog);
            setCategoryIndex((current) => current !== null && current < snapshot.catalog.categories.length ? current : null);
            revisionRef.current = snapshot.revision;
            setLiveCatalog({ state: "live", revision: snapshot.revision, updatedAt: latest.updatedAt, ...catalogCounts(snapshot.catalog) });
          }
        } else if (mounted) {
          setLiveCatalog((current) => ({ ...current, state: "live", revision: latest.revision, updatedAt: latest.updatedAt }));
        }
      } catch {
        // Keep the last catalog available if the admin database is temporarily unreachable.
        if (mounted) setLiveCatalog((current) => ({ ...current, state: "unavailable" }));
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
    setFeaturedCollection(null);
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
      if (featuredCollection) setFeaturedCollection(null);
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
  const featuredCategoryIndexes = featuredCollection === "folders"
    ? data.categories.map((category, index) => ({ category, index })).filter(({ category }) => /folder|combo/i.test(category.name)).map(({ index }) => index)
    : featuredCollection === "glass"
      ? data.categories.map((category, index) => ({ category, index })).filter(({ category }) => /tempered|oca/i.test(category.name)).map(({ index }) => index)
      : null;
  const visibleCategoryIndexes = featuredCategoryIndexes ?? displayCategoryOrder(data.categories);
  const popularBrands = useMemo(() => {
    const groups = data.categories.flatMap((category) => category.brands.map((brand) => brand.name));
    const priority = [/vivo|iqoo/i, /redmi|poco/i, /samsung/i, /realme|oppo/i];
    const selected: string[] = [];
    for (const matcher of priority) {
      const match = groups.find((name) => matcher.test(name) && !selected.includes(name));
      if (match) selected.push(match);
    }
    return selected;
  }, [data]);

  function runShortcut(value: string) {
    setCategoryIndex(null);
    setBrandIndex(null);
    setFeaturedCollection(null);
    setQuery(value);
    scrollToContent();
  }

  function openCollection(collection: "folders" | "glass") {
    setFeaturedCollection(collection);
    setCategoryIndex(null);
    setBrandIndex(null);
    setQuery("");
    scrollToContent();
  }

  return (
    
      

<main id="top" className="site-shell">
      <a
        href="https://chat.whatsapp.com/JtZi1mf9amRApWXluBZsTz?s=cl&p=a&iam=2"
        target="_blank"
        rel="noopener noreferrer"
        className="whatsapp-banner"
        aria-label="Join our WhatsApp community"
      >
        <span className="whatsapp-banner-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
        </span>
        <span className="whatsapp-banner-copy">
          <span className="whatsapp-banner-title">JOIN OUR WHATSAPP COMMUNITY</span>
          <span className="whatsapp-banner-sub">Get Latest Mobile Parts Updates, New Arrivals &amp; Important Announcements.</span>
        </span>
        <span className="whatsapp-banner-cta">JOIN NOW</span>
      </a>
      <header className="site-header">
        <a className="brand-lockup" href="#top" onClick={showHome} aria-label={`${shop.name} home`}>
          <span className="brand-mark" aria-hidden="true"><Smartphone size={22} strokeWidth={2.2} /></span>
          <span className="brand-name">{shop.name}</span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#catalog-search">Search</a>
          <a href="#catalog" onClick={showHome}>Compatibility</a>
          <a href="#unoworld">UNOWORLD</a>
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
          <p className="eyebrow"><span className="eyebrow-dot" /> WELCOME TO AJAY MOBILE SHOP · RAEBARELI</p>
          <p className="hero-collection-label">FEATURED COLLECTION</p>
          <h1 id="hero-title">UNOWORLD <span>Universal Support</span></h1>
          <p className="hero-description">
            Universal Folders <span className="hero-separator">·</span> Universal Glass. Browse the catalog to check recorded model compatibility.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href="#unoworld">
              Explore UNOWORLD <ArrowRight size={17} aria-hidden="true" />
            </a>
            <a className="button button-quiet" href={`tel:${shop.phone1}`}>
              <Phone size={16} aria-hidden="true" /> Call {shop.phone1}
            </a>
          </div>
          <div className="hero-note"><Store size={15} aria-hidden="true" /> Mobile spare parts · Raebareli, Uttar Pradesh</div>
        </div>
        <div className="hero-art">
          <div className="hero-product-card">
            <Image className="hero-product-image" src="/sites/combosupport/icon.png" alt="Mobile screen assembly" width={180} height={180} priority />
            <div className="hero-product-copy"><span>AJAY MOBILE SHOP</span><strong>Universal Support</strong><small>Universal Folders · Universal Glass</small></div>
          </div>
        </div>
      </section>

      <section id="unoworld" className="unoworld-section" aria-labelledby="unoworld-title">
        <div className="section-head">
          <p className="eyebrow"><span className="eyebrow-dot" /> FEATURED COLLECTION</p>
          <h2 id="unoworld-title">UNOWORLD <span>Universal Support</span></h2>
          <p className="section-sub">Universal Folders and Universal Glass — pick a collection to filter the catalog.</p>
        </div>
        <div className="collection-grid">
          <button type="button" className={"collection-card" + (featuredCollection === "folders" ? " is-active" : "")} onClick={() => { setFeaturedCollection("folders"); setCategoryIndex(null); setBrandIndex(null); setQuery(""); scrollToContent(); }}>
            <span className="collection-badge">UNOWORLD</span>
            <strong>Universal Folders</strong>
            <small>Folders & Combo folders for supported models</small>
          </button>
          <button type="button" className={"collection-card" + (featuredCollection === "glass" ? " is-active" : "")} onClick={() => { setFeaturedCollection("glass"); setCategoryIndex(null); setBrandIndex(null); setQuery(""); scrollToContent(); }}>
            <span className="collection-badge">UNOWORLD</span>
            <strong>Universal Glass</strong>
            <small>Tempered Glass & OCA Glass for supported models</small>
          </button>
        </div>
      </section>


      
      <section id="universal-hub" className="universal-hub" aria-labelledby="hub-title">
        <div className="section-head">
          <p className="eyebrow"><span className="eyebrow-dot" /> UNIVERSAL LIST 2027</p>
          <h2 id="hub-title">Universal Parts Categories</h2>
          <p className="section-sub">Fast category directory for Folders, Combo, Tempered Glass, OCA Glass, Batteries, Frames, Flex &amp; Sub Boards.</p>
        </div>
        <div className="hub-grid">
          {["FOLDER / DISPLAY / COMBO", "TEMPERED / GLASS GUARD", "TOUCH / OCA GLASS", "DISPLAY CONNECTOR", "BATTERY LIST", "FRAME / MIDDLE FRAME", "BACK COVER", "POWER VOLUME FLEX", "CHARGING SUB BOARD", "SIM TRAY / CAMERA GLASS"].map((label, idx) => (
            <a key={label} href="#catalog" className="hub-card" onClick={() => setQuery(label.split("/")[0].trim())}>
              <span className="hub-num">0{idx + 1}</span>
              <strong>{label}</strong>
              <span className="hub-arrow">Browse →</span>
            </a>
          ))}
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

      
      <section className="status-panel" aria-label="Live website status">
        <div className="status-item"><span className={"status-dot " + liveCatalog.state} /><span className="status-label">API</span><strong>{liveCatalog.state === "live" ? "Online" : liveCatalog.state === "checking" ? "Checking" : "Unavailable"}</strong></div>
        <div className="status-item"><span className="status-label">Categories</span><strong>{liveCatalog.categories ?? "—"}</strong></div>
        <div className="status-item"><span className="status-label">Brands</span><strong>{liveCatalog.brands ?? "—"}</strong></div>
        <div className="status-item"><span className="status-label">Rows</span><strong>{liveCatalog.rows ?? "—"}</strong></div>
        <div className="status-item"><span className="status-label">Last published</span><strong>{formatUpdatedAt(liveCatalog.updatedAt)}</strong></div>
      </section>


      <section className="community-feedback" aria-labelledby="feedback-title">
        <div className="section-head">
          <p className="eyebrow"><span className="eyebrow-dot" /> COMMUNITY VERIFIED CATALOG</p>
          <h2 id="feedback-title">Know a Universal Compatibility? <span>Share it with us.</span></h2>
          <p className="section-sub">Are you a shop owner or technician? Send us model updates with your name and shop details. Every verified entry is published directly to the live universal catalog.</p>
        </div>
        <div className="feedback-grid">
          <div className="feedback-card">
            <h3>Send Compatibility Update</h3>
            <form action="https://formsubmit.co/btweris@gmail.com" method="POST" className="feedback-form">
              <input type="hidden" name="_subject" value="AJAY MOBILE SHOP - New Universal Model Update" />
              <input type="text" name="Your Name" placeholder="Your Name (e.g. Rahul)" required />
              <input type="text" name="Shop Name & City" placeholder="Shop Name & City (e.g. Shyam Mobile, Raebareli)" required />
              <input type="text" name="Model / Category" placeholder="Category & Model (e.g. Folder - Vivo Y21 / Universal A10)" required />
              <input type="tel" name="WhatsApp Number" placeholder="Your WhatsApp Number" />
              <textarea name="Compatibility Details" rows={3} placeholder="Exact compatible models, notes, or corrections..." required></textarea>
              <button type="submit" className="button button-primary">Submit Model Update</button>
            </form>
          </div>
          <div className="feedback-card feedback-info-card">
            <div className="feedback-badge">FAST TRACK UPDATE</div>
            <h3>Direct WhatsApp / Call</h3>
            <p>Want instant listing in the next catalog publish? Send a photo or model list directly to our official support line.</p>
            <div className="feedback-actions">
              <a className="button button-primary" href="tel:9651198682">Call 9651198682</a>
              <a className="button button-quiet" href="tel:7992173502">Call 7992173502</a>
            </div>
            <div className="feedback-note">
              <strong>Verification included:</strong> Every submission is reviewed against supplier sheets before publishing to the live catalog.
            </div>
          </div>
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
