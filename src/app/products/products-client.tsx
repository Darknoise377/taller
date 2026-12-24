"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDebounce } from "use-debounce";
import {
  MagnifyingGlassIcon,
  ChevronDownIcon,
  ArrowPathIcon,
  FunnelIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

import type { Product as ProductType } from "@/types/product";
import {
  catalogHref,
  getProductCategoryDescription,
  getProductCategoryLabel,
} from "@/constants/productCategories";
import { useStoreCategories } from "@/hooks/useStoreCategories";
import { ProductCard } from "../../components/ProductCard";

// --- Constants ---
const PAGE_SIZE = 20;
const PREFETCH_MARGIN = "400px";

type ProductsClientProps = {
  initialProducts: ProductType[];
  totalCount?: number;
  initialCategory?: string;
};

// --- Pillar 3: Shimmer skeleton card ---
function ProductSkeleton() {
  return (
    <div
      className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
      aria-hidden="true"
    >
      <div className="aspect-square bg-slate-200 dark:bg-slate-800 relative overflow-hidden">
        <div className="skeleton-shimmer" />
      </div>
      <div className="p-3 space-y-2.5">
        <div className="skeleton-line w-4/5 relative overflow-hidden">
          <div className="skeleton-shimmer" />
        </div>
        <div className="skeleton-line w-3/5 relative overflow-hidden">
          <div className="skeleton-shimmer" />
        </div>
        <div className="h-8 rounded-xl bg-slate-200 dark:bg-slate-800 mt-1 relative overflow-hidden">
          <div className="skeleton-shimmer" />
        </div>
      </div>
    </div>
  );
}

function SkeletonGrid({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <ProductSkeleton key={i} />
      ))}
    </div>
  );
}

// Dynamic-width progress bar via data attribute + CSS variable
function ProgressBar({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div
      className="h-full rounded-full bg-gradient-to-r from-[#0A2A66] to-[#2E5FA7] transition-all duration-500"
      data-pct={pct}
      ref={(el) => { if (el) el.style.width = `${pct}%`; }}
    />
  );
}

// --- Main component ---
export default function ProductsClient({
  initialProducts,
  totalCount: initialTotal,
  initialCategory,
}: ProductsClientProps) {
  const router = useRouter();
  const [leaving, startLeaving] = useTransition();
  const [products, setProducts] = useState<ProductType[]>(initialProducts ?? []);
  const [totalCount, setTotalCount] = useState<number>(initialTotal ?? initialProducts?.length ?? 0);
  const [onlyAlike, setOnlyAlike] = useState(false);
  const categories = useStoreCategories();
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [pathname, setPathname] = useState<string>("");
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory ?? "all");
  const [selectedSize, setSelectedSize] = useState<string>("all");
  const [selectedColor, setSelectedColor] = useState<string>("all");
  const [selectedModel, setSelectedModel] = useState<string>("all");
  const [inStock, setInStock] = useState(false);
  const lastLoggedSearch = useRef('');
  const pendingRequest = useRef<AbortController | null>(null);
  const [sortBy, setSortBy] = useState<string>("relevance");
  const [minPrice, setMinPrice] = useState<string>("");
  const [maxPrice, setMaxPrice] = useState<string>("");

  const [debouncedModel] = useDebounce(selectedModel, 400);
  const [debouncedSearchTerm] = useDebounce(searchTerm, 400);

  // Skip initial double-fetch when SSR provided fresh products
  const isFirstMount = useRef(true);
  const [urlReady, setUrlReady] = useState(false);
  // Sentinel element for IntersectionObserver
  const sentinelRef = useRef<HTMLDivElement>(null);
  // Stable ref to avoid stale closures in IO callback
  const loadingMoreRef = useRef(false);
  loadingMoreRef.current = loadingMore;

  const hasMore = products.length < totalCount;

  const applyParams = useCallback((params: URLSearchParams) => {
    const q = params.get("q") || params.get("search") || "";
    setSearchTerm(q);
    setSelectedCategory(params.get("category") || initialCategory || "all");
    setSelectedSize(params.get("size") || "all");
    setSelectedColor(params.get("color") || "all");
    setSelectedModel(params.get("model") || "all");
    setInStock(params.get("inStock") === "1");
    setSortBy(params.get("sort") || "relevance");
    setMinPrice(params.get("minPrice") || "");
    setMaxPrice(params.get("maxPrice") || "");
  }, [initialCategory]);

  useEffect(() => {
    const syncFromLocation = () => {
      setPathname(window.location.pathname);
      applyParams(new URLSearchParams(window.location.search));
      setUrlReady(true);
    };
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, [applyParams]);

  // --- Pillar 1: DB pagination fetch ---
  const fetchProductsFromServer = useCallback(
    async (p = 1, append = false) => {
      pendingRequest.current?.abort();
      const controller = new AbortController();
      pendingRequest.current = controller;
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams();
        if (debouncedSearchTerm) params.set("q", debouncedSearchTerm);
        if (debouncedModel !== "all") params.set("model", debouncedModel);
        if (inStock) params.set("inStock", "1");
        if (selectedCategory && selectedCategory !== "all") params.set("category", selectedCategory);
        if (selectedSize && selectedSize !== "all") params.set("size", selectedSize);
        if (selectedColor && selectedColor !== "all") params.set("color", selectedColor);
        const searching = Boolean(debouncedSearchTerm) || debouncedModel !== "all";
        params.set("sort", sortBy === "relevance" && !searching ? "newest" : sortBy);
        if (minPrice) params.set("minPrice", minPrice);
        if (maxPrice) params.set("maxPrice", maxPrice);
        params.set("page", String(p));
        params.set("limit", String(PAGE_SIZE));

        const res = await fetch(`/api/products?${params.toString()}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Error al cargar productos");
        const data = await res.json();

        if (controller.signal.aborted) return;
        const items: ProductType[] = (Array.isArray(data?.items) ? data.items : []).map((raw: unknown) => {
          const it = raw as ProductType & Record<string, unknown>;
          return {
            ...it,
            createdAt: typeof it.createdAt === "string" ? it.createdAt : undefined,
            updatedAt: typeof it.updatedAt === "string" ? it.updatedAt : undefined,
          };
        });

        if (append) {
          setProducts((prev) => [...prev, ...items]);
          setPage(p);
        } else {
          setProducts(items);
          setPage(1);
        }

        if (typeof data.total === "number") {
          setTotalCount(data.total);
          const alike = data.exact === false && data.total > 0;
          setOnlyAlike(alike);
          const query = (debouncedSearchTerm || (debouncedModel === "all" ? "" : debouncedModel)).trim();
          const key = query.length >= 2 ? params.toString() : '';
          if (!append && lastLoggedSearch.current !== key) {
            lastLoggedSearch.current = key;
            if (key) void fetch('/api/analytics/search', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              // The panel counts as «sin resultados» what they look for and the store does not have.
              body: JSON.stringify({ query, results: alike ? 0 : data.total }),
            }).catch(() => {});
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) console.error(err);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedSearchTerm, inStock, selectedCategory, selectedSize, selectedColor, debouncedModel, sortBy, minPrice, maxPrice]
  );

  // Trigger fetch when filters change; skip very first mount if SSR data is fresh
  useEffect(() => {
    if (!urlReady || searchTerm !== debouncedSearchTerm || selectedModel !== debouncedModel) return;
    if (isFirstMount.current) {
      isFirstMount.current = false;
      const matchesServerPage = !searchTerm && selectedModel === "all" && !inStock
        && selectedCategory === (initialCategory || "all") && selectedSize === "all"
        && selectedColor === "all" && sortBy === "relevance" && !minPrice && !maxPrice;
      if (initialProducts.length > 0 && matchesServerPage) return;
    }
    fetchProductsFromServer(1, false);
    return () => pendingRequest.current?.abort();
  }, [urlReady, searchTerm, debouncedSearchTerm, selectedModel, debouncedModel, inStock,
    selectedCategory, initialCategory, selectedSize, selectedColor, sortBy, minPrice, maxPrice,
    fetchProductsFromServer, initialProducts.length]);

  // --- Pillar 2: IntersectionObserver sentinel ---
  useEffect(() => {
    if (!hasMore || loading || loadingMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loadingMoreRef.current) {
          setPage((prev) => prev + 1);
        }
      },
      { rootMargin: PREFETCH_MARGIN, threshold: 0 }
    );
    const sentinel = sentinelRef.current;
    if (sentinel) observer.observe(sentinel);
    return () => {
      if (sentinel) observer.unobserve(sentinel);
      observer.disconnect();
    };
  }, [hasMore, loading, loadingMore, products.length]);

  // When page increments (via IO), fetch and append
  useEffect(() => {
    if (page <= 1) return;
    fetchProductsFromServer(page, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const updateURLParams = useCallback(
    (paramsToUpdate: Record<string, string>) => {
      if (typeof window === "undefined") return;
      const currentParams = new URLSearchParams(window.location.search);
      Object.entries(paramsToUpdate).forEach(([key, value]) => {
        if (value === "" || value === "all") currentParams.delete(key);
        else currentParams.set(key, value);
      });
      // A category page only shows its own: another one, or all of them, is another page.
      const { category } = paramsToUpdate;
      if (initialCategory && category) {
        currentParams.delete("category");
        if (category !== initialCategory) {
          startLeaving(() => router.push(catalogHref(category, currentParams)));
          return;
        }
      }
      applyParams(currentParams);
      const newPath = currentParams.toString()
        ? `${pathname}?${currentParams.toString()}`
        : pathname;
      window.history.pushState({ path: newPath }, "", newPath);
    },
    [pathname, applyParams, initialCategory, router]
  );

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => updateURLParams({ q: e.target.value });
  const handleFilterChange = (type: "category" | "size" | "color" | "model", value: string) => updateURLParams({ [type]: value });
  const handleSortChange = (value: string) => updateURLParams({ sort: value });
  const handlePriceChange = (min: string, max: string) => updateURLParams({ minPrice: min, maxPrice: max });

  const visibleProducts = products;
  const wanted = [searchTerm, selectedModel === "all" ? "" : selectedModel].join(" ").trim();

  const uniqueSizes = useMemo(
    () => Array.from(new Set(products.flatMap((p) => p.sizes ?? []))).filter(Boolean),
    [products]
  );
  const uniqueColors = useMemo(
    () => Array.from(new Set(products.flatMap((p) => p.colors ?? []))).filter(Boolean),
    [products]
  );
  const areFiltersActive = useMemo(
    () => inStock || !!searchTerm || selectedCategory !== "all" || selectedSize !== "all" || selectedColor !== "all" || selectedModel !== "all" || !!minPrice || !!maxPrice || sortBy !== "relevance",
    [inStock, searchTerm, selectedCategory, selectedSize, selectedColor, selectedModel, minPrice, maxPrice, sortBy]
  );

  const activeFilterCount = useMemo(() => {
    let c = inStock ? 1 : 0;
    if (selectedCategory !== "all") c++;
    if (selectedSize !== "all") c++;
    if (selectedColor !== "all") c++;
    if (selectedModel !== "all") c++;
    if (minPrice || maxPrice) c++;
    if (sortBy !== "relevance") c++;
    return c;
  }, [inStock, selectedCategory, selectedSize, selectedColor, selectedModel, minPrice, maxPrice, sortBy]);

  const selectedCategoryLabel = useMemo(
    () => (selectedCategory !== "all" ? getProductCategoryLabel(selectedCategory) : null),
    [selectedCategory]
  );
  const missing = wanted || selectedCategoryLabel;
  const selectedCategoryDescription = useMemo(
    () => (selectedCategory !== "all" ? getProductCategoryDescription(selectedCategory) : null),
    [selectedCategory]
  );

  const handleResetFilters = useCallback(() => {
    updateURLParams({ inStock: "", q: "", category: "all", size: "all", color: "all", model: "all", minPrice: "", maxPrice: "", sort: "relevance" });
    setShowMobileFilters(false);
  }, [updateURLParams]);

  useEffect(() => {
    if (!showMobileFilters) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [showMobileFilters]);

  return (
    <div className="bg-gray-50 dark:bg-[#070617] min-h-screen">
      {/* Sticky search + category bar */}
      <div className="sticky top-[var(--menu-height,68px)] z-30 bg-white/95 dark:bg-[#070617]/98 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 py-3">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
              <input
                aria-label="Buscar productos"
                placeholder="Buscar repuesto, marca o modelo..."
                value={searchTerm}
                onChange={handleSearchChange}
                className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-transparent focus:border-[#0A2A66] dark:focus:border-[#2E5FA7] focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-800 dark:text-slate-200 outline-none transition-all placeholder-slate-400"
              />
            </div>
            <div className="relative hidden md:block">
              <select
                aria-label="Ordenar productos"
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
                className="pl-3 pr-8 py-2.5 text-sm rounded-xl bg-slate-100 dark:bg-slate-800 border border-transparent text-slate-700 dark:text-slate-300 appearance-none cursor-pointer outline-none hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                <option value="relevance">Relevancia</option>
                <option value="price-asc">Precio: menor a mayor</option>
                <option value="price-desc">Precio: mayor a menor</option>
                <option value="newest">Más recientes</option>
              </select>
              <ChevronDownIcon className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            </div>
            <button
              type="button"
              aria-label={areFiltersActive ? `Filtros activos: ${activeFilterCount}` : "Abrir filtros"}
              onClick={() => setShowMobileFilters(true)}
              className={`md:hidden flex items-center gap-1.5 pl-3 pr-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${areFiltersActive ? "bg-[#0A2A66] text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"}`}
            >
              <FunnelIcon className="w-4 h-4" />
              {areFiltersActive ? `Filtros (${activeFilterCount})` : "Filtros"}
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-3 no-scrollbar">
            <button
              type="button"
              onClick={() => handleFilterChange("category", "all")}
              className={`flex-none px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all duration-200 ${selectedCategory === "all" ? "bg-[#0A2A66] text-white shadow-md" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"}`}
            >
              Todos
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleFilterChange("category", cat)}
                className={`flex-none px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all duration-200 ${selectedCategory === cat ? "bg-[#0A2A66] text-white shadow-md" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"}`}
              >
                {getProductCategoryLabel(cat)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
        {/* Desktop: advanced filters */}
        <div className="hidden md:flex flex-wrap items-center gap-2 mb-5">
          <FilterSelect label="Medida" value={selectedSize} onChange={(e) => handleFilterChange("size", e.target.value)} options={uniqueSizes} />
          <FilterSelect label="Compatibilidad" value={selectedColor} onChange={(e) => handleFilterChange("color", e.target.value)} options={uniqueColors} />
          <input aria-label="Modelo de moto" placeholder="Modelo, p. ej. Boxer" className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:bg-slate-800" value={selectedModel === "all" ? "" : selectedModel} onChange={(event) => handleFilterChange("model", event.target.value)} />
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 border border-transparent text-sm">
            <span className="text-slate-400 text-xs mr-1">$</span>
            <input type="number" aria-label="Precio mínimo" placeholder="Mín" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} onBlur={() => handlePriceChange(minPrice, maxPrice)} className="w-16 text-xs bg-transparent outline-none text-slate-700 dark:text-slate-300 placeholder-slate-400" />
            <span className="text-slate-400 mx-1">–</span>
            <input type="number" aria-label="Precio máximo" placeholder="Máx" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} onBlur={() => handlePriceChange(minPrice, maxPrice)} className="w-16 text-xs bg-transparent outline-none text-slate-700 dark:text-slate-300 placeholder-slate-400" />
          </div>
          {areFiltersActive && (
            <button onClick={handleResetFilters} className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-500 hover:bg-red-500 hover:text-white transition-all">
              <XMarkIcon className="w-3.5 h-3.5" />
              Limpiar filtros
            </button>
          )}
        </div>

        {/* Category banner */}
        {selectedCategoryLabel && (
          <div className="mb-5 rounded-2xl bg-gradient-to-r from-[#0A2A66]/8 to-[#2E5FA7]/5 dark:from-[#0A2A66]/25 dark:to-[#2E5FA7]/10 border border-[#0A2A66]/15 dark:border-[#2E5FA7]/20 px-5 py-4">
            <h2 className="font-bold text-base text-[#0A2A66] dark:text-slate-100">{selectedCategoryLabel}</h2>
            {selectedCategoryDescription && <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">{selectedCategoryDescription}</p>}
          </div>
        )}

        {/* Results count + chips */}
        {!loading && (
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              <span className="font-black text-slate-900 dark:text-slate-100">{visibleProducts.length}</span>
              {" de "}
              <span className="font-bold">{totalCount}</span>
              {" productos"}
            </p>
            {inStock && <button type="button" onClick={() => updateURLParams({ inStock: "" })} className="rounded-full border px-2 py-1 text-xs" aria-label="Quitar filtro en stock">En stock ×</button>}
            {searchTerm && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0A2A66]/10 dark:bg-[#2E5FA7]/20 text-[#0A2A66] dark:text-[#5B9BD5] text-xs font-semibold border border-[#0A2A66]/15 dark:border-[#2E5FA7]/25">
                &ldquo;{searchTerm}&rdquo;
                <button type="button" aria-label="Quitar búsqueda" onClick={() => updateURLParams({ q: "" })}><XMarkIcon className="w-3 h-3 hover:text-red-500" /></button>
              </span>
            )}
            {selectedSize !== "all" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0A2A66]/10 dark:bg-[#2E5FA7]/20 text-[#0A2A66] dark:text-[#5B9BD5] text-xs font-semibold border border-[#0A2A66]/15 dark:border-[#2E5FA7]/25">
                Medida: {selectedSize}
                <button type="button" aria-label="Quitar medida" onClick={() => updateURLParams({ size: "all" })}><XMarkIcon className="w-3 h-3 hover:text-red-500" /></button>
              </span>
            )}
            {selectedColor !== "all" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0A2A66]/10 dark:bg-[#2E5FA7]/20 text-[#0A2A66] dark:text-[#5B9BD5] text-xs font-semibold border border-[#0A2A66]/15 dark:border-[#2E5FA7]/25">
                Comp.: {selectedColor}
                <button type="button" aria-label="Quitar compatibilidad" onClick={() => updateURLParams({ color: "all" })}><XMarkIcon className="w-3 h-3 hover:text-red-500" /></button>
              </span>
            )}
            {sortBy !== "relevance" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 text-xs font-semibold border border-amber-200 dark:border-amber-800">
                {({ "price-asc": "Menor precio", "price-desc": "Mayor precio", newest: "Más recientes" } as Record<string, string>)[sortBy] ?? sortBy}
                <button type="button" aria-label="Quitar orden" onClick={() => updateURLParams({ sort: "relevance" })}><XMarkIcon className="w-3 h-3 hover:text-red-500" /></button>
              </span>
            )}
            {(minPrice || maxPrice) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0A2A66]/10 dark:bg-[#2E5FA7]/20 text-[#0A2A66] dark:text-[#5B9BD5] text-xs font-semibold border border-[#0A2A66]/15 dark:border-[#2E5FA7]/25">
                ${minPrice || "0"} – ${maxPrice || "..."}
                <button type="button" aria-label="Quitar precio" onClick={() => handlePriceChange("", "")}><XMarkIcon className="w-3 h-3 hover:text-red-500" /></button>
              </span>
            )}
            {areFiltersActive && (
              <button onClick={handleResetFilters} className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-red-50 dark:bg-red-900/20 text-red-500 hover:bg-red-500 hover:text-white transition-all border border-red-100 dark:border-red-900/30">
                <ArrowPathIcon className="w-3 h-3" />
                Limpiar todo
              </button>
            )}
          </div>
        )}

        {!loading && onlyAlike && (
          <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-100">
            <p>Nada coincide con todo lo que escribiste. Esto es lo más parecido: revisa que sirva para tu moto.</p>
            <AskByWhatsApp wanted={wanted} />
          </div>
        )}

        {/* Pillar 3: Initial skeleton */}
        {loading && products.length === 0 && <SkeletonGrid count={8} />}

        {/* Re-fetch spinner */}
        {(loading || leaving) && products.length > 0 && (
          <div className="flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400 py-3 mb-4">
            <span className="w-4 h-4 border-2 border-[#0A2A66] border-t-transparent rounded-full animate-spin" />
            Actualizando resultados...
          </div>
        )}

          {visibleProducts.length > 0 ? (
            <div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {visibleProducts.map((p, idx) => (
                  <ProductCard key={p.id} product={p} priorityImage={idx === 0} />
                ))}
              </div>

              {/* Pillar 2: Infinite scroll - skeleton row while loading more */}
              {loadingMore && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <ProductSkeleton key={i} />
                  ))}
                </div>
              )}

              {/* Pillar 2: Invisible sentinel watched by IntersectionObserver */}
              {hasMore && (
                <>
                  <div ref={sentinelRef} className="w-full h-1 mt-4" aria-hidden="true" />
                  <div className="mt-4 flex flex-col items-center gap-1.5">
                    <div className="w-48 h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <ProgressBar value={products.length} total={totalCount} />
                    </div>
                    <p className="text-xs text-slate-400 dark:text-slate-600">
                      {products.length} de {totalCount} productos cargados
                    </p>
                  </div>
                </>
              )}

              {/* End of catalog */}
              {!hasMore && products.length > 0 && !loading && (
                <div className="mt-10 flex flex-col items-center gap-2 text-center pb-8">
                  <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Has visto los {products.length} productos del catálogo
                  </p>
                </div>
              )}
            </div>
          ) : !loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-5">
                <MagnifyingGlassIcon className="w-9 h-9 text-slate-400 dark:text-slate-600" />
              </div>
              <p className="text-xl font-black text-slate-800 dark:text-slate-200">Sin resultados</p>
              <p className="text-slate-500 dark:text-slate-400 mt-2 max-w-sm text-sm leading-relaxed">
                {missing ? "Escríbenos por WhatsApp y te ayudamos a encontrarlo." : "Prueba cambiando los filtros."}
              </p>
              {missing && <div className="mt-6"><AskByWhatsApp wanted={missing} /></div>}
              {areFiltersActive && (
                <button
                  onClick={handleResetFilters}
                  className="mt-6 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#0A2A66] to-[#2E5FA7] text-white font-bold text-sm flex items-center gap-2 hover:opacity-90 transition-opacity"
                >
                  <ArrowPathIcon className="w-4 h-4" />
                  Limpiar filtros
                </button>
              )}
            </div>
          ) : null}
      </div>

      {/* Mobile filter drawer */}
        {showMobileFilters && (
          <>
            <button
              type="button"
              aria-label="Cerrar filtros"
              className="fade-in md:hidden fixed inset-0 z-[60] bg-black/50"
              onClick={() => setShowMobileFilters(false)}
            />
            <div
              className="sheet-in md:hidden fixed inset-x-0 bottom-0 z-[60] rounded-t-3xl bg-white dark:bg-[#0b0a1f] shadow-2xl border-t border-slate-200 dark:border-slate-800"
            >
              <div className="flex justify-center pt-3">
                <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
              </div>
              <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Filtrar y ordenar</h3>
                <button type="button" aria-label="Cerrar filtros" onClick={() => setShowMobileFilters(false)} className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                  <XMarkIcon className="w-5 h-5" />
                </button>
              </div>
              <div className="max-h-[62vh] overflow-y-auto px-5 py-4 space-y-4">
                <FilterSelect label="Medida" value={selectedSize} onChange={(e) => handleFilterChange("size", e.target.value)} options={uniqueSizes} isMobile />
                <FilterSelect label="Compatibilidad" value={selectedColor} onChange={(e) => handleFilterChange("color", e.target.value)} options={uniqueColors} isMobile />
                <input aria-label="Modelo de moto" placeholder="Modelo, p. ej. Boxer" className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:bg-slate-800" value={selectedModel === "all" ? "" : selectedModel} onChange={(event) => handleFilterChange("model", event.target.value)} />
                <FilterSelect
                  label="Ordenar por"
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value)}
                  options={["relevance", "price-asc", "price-desc", "newest"]}
                  isMobile
                  formatOptionLabel={(v) => ({ relevance: "Relevancia", "price-asc": "Menor precio", "price-desc": "Mayor precio", newest: "Más recientes" } as Record<string, string>)[v] ?? v}
                />
                <div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Rango de precio</p>
                  <div className="flex gap-2">
                    <input type="number" aria-label="Precio mínimo" placeholder="Mínimo" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} onBlur={() => handlePriceChange(minPrice, maxPrice)} className="min-w-0 flex-1 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#0A2A66] dark:focus:border-[#2E5FA7]" />
                    <input type="number" aria-label="Precio máximo" placeholder="Máximo" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} onBlur={() => handlePriceChange(minPrice, maxPrice)} className="min-w-0 flex-1 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#0A2A66] dark:focus:border-[#2E5FA7]" />
                  </div>
                </div>
              </div>
              <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex gap-3">
                {areFiltersActive && (
                  <button onClick={handleResetFilters} className="flex-1 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                    Limpiar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowMobileFilters(false)}
                  className={`${areFiltersActive ? "flex-1" : "w-full"} py-3 rounded-xl bg-gradient-to-r from-[#0A2A66] to-[#2E5FA7] text-white text-sm font-bold shadow-lg`}
                >
                  Ver {visibleProducts.length} productos
                </button>
              </div>
            </div>
          </>
        )}
    </div>
  );
}

function AskByWhatsApp({ wanted }: { wanted: string }) {
  return (
    <a
      href={`https://wa.me/573015271104?text=${encodeURIComponent(`Hola, busco «${wanted}» y no lo encuentro en la página. ¿Lo tienen?`)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-[44px] items-center rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-800"
    >
      Preguntar por WhatsApp
    </a>
  );
}

function FilterSelect({
  label, value, onChange, options, isMobile = false, formatOptionLabel,
}: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  options: string[];
  isMobile?: boolean;
  formatOptionLabel?: (value: string) => string;
}) {
  const base = "w-full text-sm border focus:ring-2 focus:ring-[#0A2A66] outline-none";
  const desktop = "sm:w-auto pl-4 pr-10 py-3 rounded-xl bg-white/50 dark:bg-slate-800/50 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 appearance-none";
  const mobile = "p-3 rounded-lg bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700";

  return (
    <div className="relative">
      <select aria-label={label} value={value} onChange={onChange} className={`${base} ${isMobile ? mobile : desktop}`}>
        <option value="all">{label}</option>
        {options.map((o) => (
          <option key={o} value={o}>{formatOptionLabel ? formatOptionLabel(o) : o}</option>
        ))}
      </select>
      {!isMobile && <ChevronDownIcon className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />}
    </div>
  );
}
