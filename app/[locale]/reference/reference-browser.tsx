"use client";

import CodeBlock from "@/components/code-block";
import { Link } from "@/i18n/navigation";
import { ArrowUpRight, Hash, Network, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

type Locale = "en" | "fa";
type Localized = Record<Locale, string>;

type ReferenceItem = {
  name: string;
  kind: string;
  description: Localized;
  signature: string;
  parameters?: string[];
  returns?: string;
  example?: string;
};

type ReferenceModule = {
  id: string;
  path: string;
  description: Localized;
  items: ReferenceItem[];
};

type Reference = {
  source: string;
  modules: ReferenceModule[];
};

const scopes = ["all", "names", "parameters", "returns"] as const;
type Scope = (typeof scopes)[number];
const knownKinds = ["function", "struct", "interface", "constant"] as const;

function groupItems(items: ReferenceItem[]) {
  const groups = new Map<string, ReferenceItem[]>();
  for (const item of items) {
    const group = groups.get(item.kind);
    if (group) group.push(item);
    else groups.set(item.kind, [item]);
  }
  return [...groups];
}

function itemId(module: ReferenceModule, item: ReferenceItem) {
  return `${module.id}-${item.name}`;
}

function moduleSource(reference: Reference, module: ReferenceModule) {
  return `${reference.source}/${module.id}`;
}

export default function ReferenceBrowser({ reference, locale }: { reference: Reference; locale: Locale }) {
  const t = useTranslations("Reference");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [moduleFilter, setModuleFilter] = useState("");
  const [groupByKind, setGroupByKind] = useState(false);
  const [flashedId, setFlashedId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const searchResults = useRef<HTMLDivElement>(null);
  const flashTimer = useRef<number | null>(null);
  const term = query.trim().toLowerCase();

  useEffect(() => {
    function flashTarget() {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      const id = decodeURIComponent(window.location.hash.slice(1));
      setFlashedId(id || null);
      if (id) flashTimer.current = window.setTimeout(() => setFlashedId(null), 3400);
    }
    flashTarget();
    window.addEventListener("hashchange", flashTarget);
    return () => {
      window.removeEventListener("hashchange", flashTarget);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    };
  }, []);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [role='textbox']"))) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const modules = reference.modules.filter((module) => !moduleFilter || module.id === moduleFilter);
  const results = modules.flatMap((module) => module.items
    .filter((item) => {
      const name = `${module.path}::${item.name}`;
      const fields = {
        all: [name, item.description[locale], item.signature, ...(item.parameters ?? []), item.returns ?? ""],
        names: [name],
        parameters: item.parameters ?? [],
        returns: item.returns ? [item.returns] : [],
      };
      return fields[scope].some((field) => field.toLowerCase().includes(term));
    })
    .map((item) => ({ module, item })));

  function openResult(module: ReferenceModule, item: ReferenceItem) {
    resetSearch();
    const id = itemId(module, item);
    window.location.hash = id;
    const section = document.getElementById(id);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start" });
  }

  function resetSearch() {
    flushSync(() => {
      setQuery("");
      setModuleFilter("");
      setScope("all");
    });
  }

  function groupLabel(kind: string) {
    return knownKinds.some((known) => known === kind) ? t(`groups.${kind}`) : kind;
  }

  function visibleItems(items: ReferenceItem[]) {
    return groupByKind ? groupItems(items) : [["", items] as [string, ReferenceItem[]]];
  }

  return (
    <div className="min-h-screen">
      <div className="mx-auto grid max-w-[96rem] items-start gap-6 px-4 pt-12 pb-8 sm:px-8 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_19rem] xl:gap-x-10">
        <h1 className="min-w-0 self-center text-2xl font-bold tracking-tight sm:text-3xl lg:col-start-1 lg:row-start-1">{t("title")}</h1>
        <div className="flex w-full items-center gap-2 rounded-lg border border-input bg-background/60 px-3 shadow-xs backdrop-blur-xl focus-within:ring-2 focus-within:ring-primary/50 dark:bg-zinc-950/60 lg:col-start-2 lg:row-start-1">
            <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={input}
              type="search"
              aria-label={t("searchLabel")}
              placeholder={t("placeholder")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setQuery("");
                if (event.key === "Enter" && term) searchResults.current?.querySelector<HTMLButtonElement>("li button")?.focus();
              }}
              className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button type="button" className="p-1.5 text-muted-foreground hover:text-foreground" aria-label={t("clear")} onClick={() => { setQuery(""); input.current?.focus(); }}>
                <X size={16} aria-hidden="true" />
              </button>
            ) : (
              <kbd className="hidden rounded border bg-muted px-2 py-0.5 text-xs text-muted-foreground sm:block" aria-hidden="true">/</kbd>
            )}
        </div>
        <div className="order-2 min-w-0 lg:order-none lg:col-start-1 lg:row-start-2">
          {term && (
            <div ref={searchResults} className="mb-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{t("results")}</h2>
                <select
                  aria-label={t("filterModule")}
                  className="rounded-md border border-input bg-background/60 px-3 py-2 text-sm shadow-xs backdrop-blur-xl dark:bg-zinc-950/60"
                  value={moduleFilter}
                  onChange={(event) => setModuleFilter(event.target.value)}
                >
                  <option value="">{t("allModules")}</option>
                  {reference.modules.map((module) => <option key={module.id} value={module.id}>{module.path}</option>)}
                </select>
              </div>
              <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("filterScope")}>
                {scopes.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={scope === value}
                    onClick={() => setScope(value)}
                    className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                  >
                    {t(`scope.${value}`)}
                  </button>
                ))}
              </div>
              <p role="status" className="mb-3 text-sm text-muted-foreground">{t("count", { count: results.length })}</p>
              {results.length ? (
                <ul className="divide-y overflow-hidden rounded-xl border bg-background shadow-xs">
                  {results.map(({ module, item }) => (
                    <li key={itemId(module, item)}>
                      <button type="button" onClick={() => openResult(module, item)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                        <span className="min-w-0">
                          <code dir="ltr" className="block break-all text-start text-sm font-medium text-primary">{module.path}::{item.name}</code>
                          <span className="text-sm text-muted-foreground">{item.description[locale]}</span>
                        </span>
                        <ArrowUpRight size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed bg-background p-5 text-sm text-muted-foreground shadow-xs">{t("empty")}</p>
              )}
            </div>
          )}
          <div hidden={!!term} className="space-y-10">
            {reference.modules.map((module) => (
              <section key={module.id} id={module.id} className="scroll-mt-[calc(var(--header-height)+1rem)]">
                <div className="mb-5 border-b pb-4">
                  <h2 className="text-2xl font-semibold"><code dir="ltr">{module.path}</code></h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{module.description[locale]}</p>
                </div>

                <div className="space-y-8">
                  {visibleItems(module.items).map(([kind, items]) => (
                    <div key={kind || "all"}>
                      {kind ? <h3 className="text-lg font-semibold">{groupLabel(kind)}</h3> : null}
                      <ul className={kind ? "mt-3 divide-y" : "divide-y"}>
                        {items.map((item) => (
                          <li key={item.name}>
                            <article id={itemId(module, item)} tabIndex={-1} className={`-mx-3 scroll-mt-[calc(var(--header-height)+1rem)] px-3 py-5 transition-colors duration-700 ${flashedId === itemId(module, item) ? "bg-primary/8" : ""}`}>
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <h4>
                                  <a href={`#${itemId(module, item)}`} className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">
                                    <Hash size={15} aria-hidden="true" />
                                    <code dir="ltr">{item.name}</code>
                                  </a>
                                </h4>
                                <a href={moduleSource(reference, module)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
                                  {t("viewSource")}
                                  <ArrowUpRight size={14} className="shrink-0" aria-hidden="true" />
                                </a>
                              </div>
                              <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{item.description[locale]}</p>
                              <div className="mt-4">
                                <CodeBlock language="cyrus" title={item.name}>{item.signature}</CodeBlock>
                              </div>
                              {item.example && (
                                <div className="mt-4">
                                  <p className="mb-2 text-sm font-medium text-foreground">{t("example")}</p>
                                  <CodeBlock language="cyrus" title="example">{item.example}</CodeBlock>
                                </div>
                              )}
                            </article>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
        <nav aria-label={t("index")} className={`flex min-w-0 flex-col rounded-xl border border-border bg-background/60 p-4 shadow-xs backdrop-blur-xl dark:bg-zinc-950/60 lg:sticky lg:top-[calc(var(--header-height)+1rem)] lg:order-none lg:col-start-2 lg:row-start-2 lg:max-h-[calc(100dvh-var(--header-height)-2rem)] ${term ? "order-3" : "order-1"}`}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="shrink-0 text-sm font-semibold">{t("index")}</p>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={groupByKind} onChange={(event) => setGroupByKind(event.target.checked)} className="size-4 accent-[var(--color-primary)]" />
              <span>{t("groupByKind")}</span>
            </label>
          </div>
          <div className="min-h-0 max-h-56 overflow-auto lg:max-h-none">
            {reference.modules.map((module) => (
              <div key={module.id} className="mb-5 last:mb-0">
                <a href={`#${module.id}`} onClick={term ? resetSearch : undefined} className="block break-all text-sm font-semibold text-primary hover:underline"><code dir="ltr">{module.path}</code></a>
                {visibleItems(module.items).map(([kind, items]) => (
                  <div key={kind || "all"} className="mt-2 border-s ps-3">
                    {kind ? <p className="mb-1 text-xs font-medium text-muted-foreground">{groupLabel(kind)}</p> : null}
                    <ul className="space-y-1">
                      {items.map((item) => (
                        <li key={item.name}><a href={`#${itemId(module, item)}`} onClick={term ? resetSearch : undefined} className="block break-all py-0.5 text-sm text-muted-foreground hover:text-primary hover:underline"><code dir="ltr">{item.name}</code></a></li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="mt-4 shrink-0 space-y-3 border-t pt-4">
            <a href={reference.source} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 text-sm text-muted-foreground hover:text-primary">
              <ArrowUpRight size={18} className="shrink-0" aria-hidden="true" /> {t("source")}
            </a>
            <Link href="/reference/graph" className="flex items-center gap-2.5 text-sm text-muted-foreground hover:text-primary">
              <Network size={18} className="shrink-0" aria-hidden="true" /> {t("graph.title")}
            </Link>
          </div>
        </nav>
      </div>
    </div>
  );
}
