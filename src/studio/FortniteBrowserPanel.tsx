import { useEffect, useMemo, useState } from "react";
import { Button, Chip } from "@heroui/react";
import {
  AlertTriangle,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
} from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { FortniteCatalogOutfit, LocalHeroEntry } from "../types";

const RARITY_FILTERS = [
  "All",
  "Mythic/Series",
  "Legendary",
  "Epic",
  "Rare",
  "Uncommon",
] as const;

type RarityFilter = (typeof RARITY_FILTERS)[number];

const PAGE_SIZE = 60;

function OutfitIcon({ iconUrl, name }: { iconUrl?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  if (!iconUrl || failed) {
    const letter = name.trim().charAt(0).toUpperCase() || "?";
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-[11px] font-semibold text-zinc-400">
        {letter}
      </span>
    );
  }

  return (
    <img
      src={iconUrl}
      alt={name}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-8 w-8 shrink-0 rounded-lg bg-black/40 object-cover outline outline-1 -outline-offset-1 outline-white/10"
    />
  );
}

function matchesRarity(rarity: string, filter: RarityFilter): boolean {
  if (filter === "All") return true;
  const r = rarity.trim().toLowerCase();
  if (filter === "Mythic/Series") {
    return (
      r !== "legendary" &&
      r !== "epic" &&
      r !== "rare" &&
      r !== "uncommon" &&
      r !== "common"
    );
  }
  return r === filter.toLowerCase();
}

function rarityBadgeClass(rarity: string): string {
  const r = rarity.toLowerCase();
  if (r.includes("legendary")) return "border-amber-400/35 bg-amber-500/15 text-amber-200";
  if (r.includes("epic")) return "border-purple-400/35 bg-purple-500/15 text-purple-200";
  if (r.includes("rare")) return "border-sky-400/35 bg-sky-500/15 text-sky-200";
  if (r.includes("uncommon")) return "border-emerald-400/35 bg-emerald-500/15 text-emerald-200";
  return "border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200";
}

export function FortniteBrowserPanel() {
  const localLibrary = useWintonStore((s) => s.localLibrary);
  const localLibraryLoading = useWintonStore((s) => s.localLibraryLoading);
  const config = useWintonStore((s) => s.config);
  const actors = useWintonStore((s) => s.actors);
  const activeActorId = useWintonStore((s) => s.activeActorId);
  const fortniteStatus = useWintonStore((s) => s.fortniteStatus);
  const fortniteStatusLoading = useWintonStore((s) => s.fortniteStatusLoading);
  const fortniteCatalog = useWintonStore((s) => s.fortniteCatalog);
  const fortniteCatalogLoading = useWintonStore((s) => s.fortniteCatalogLoading);
  const fortniteCatalogError = useWintonStore((s) => s.fortniteCatalogError);
  const extractingFortniteId = useWintonStore((s) => s.extractingFortniteId);

  const openSettings = useWintonStore((s) => s.openSettings);
  const refreshFortniteStatus = useWintonStore((s) => s.refreshFortniteStatus);
  const loadFortniteCatalog = useWintonStore((s) => s.loadFortniteCatalog);
  const streamFortniteOutfit = useWintonStore((s) => s.streamFortniteOutfit);
  const refreshLocalLibrary = useWintonStore((s) => s.refreshLocalLibrary);
  const loadSkinOnActiveActor = useWintonStore((s) => s.loadSkinOnActiveActor);
  const spawnActor = useWintonStore((s) => s.spawnActor);

  const [subTab, setSubTab] = useState<"extracted" | "catalog">("extracted");
  const [search, setSearch] = useState("");
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>("All");
  const [page, setPage] = useState(1);

  const activeActor = actors.find((a) => a.id === activeActorId) ?? actors[0];

  useEffect(() => {
    if (!fortniteStatus && !fortniteStatusLoading) {
      void refreshFortniteStatus();
    }
  }, [fortniteStatus, fortniteStatusLoading, refreshFortniteStatus]);

  useEffect(() => {
    if (
      subTab === "catalog" &&
      fortniteCatalog.length === 0 &&
      !fortniteCatalogLoading &&
      !fortniteCatalogError
    ) {
      void loadFortniteCatalog();
    }
  }, [
    subTab,
    fortniteCatalog.length,
    fortniteCatalogLoading,
    fortniteCatalogError,
    loadFortniteCatalog,
  ]);

  useEffect(() => {
    setPage(1);
  }, [search, rarityFilter, subTab]);

  const extractedOutfits = useMemo(
    () => (localLibrary?.heroes ?? []).filter((h) => h.game === "fortnite"),
    [localLibrary]
  );

  const extractedByKey = useMemo(() => {
    const map = new Map<string, LocalHeroEntry>();
    for (const h of extractedOutfits) {
      map.set(h.id.toLowerCase(), h);
      map.set(h.name.toLowerCase(), h);
    }
    return map;
  }, [extractedOutfits]);

  const q = search.trim().toLowerCase();

  const filteredExtracted = useMemo(() => {
    return extractedOutfits.filter((hero) => {
      const skin = hero.skins[0];
      if (!skin) return false;
      if (!matchesRarity(skin.category, rarityFilter)) return false;
      if (!q) return true;
      return (
        hero.name.toLowerCase().includes(q) ||
        skin.name.toLowerCase().includes(q) ||
        skin.category.toLowerCase().includes(q)
      );
    });
  }, [extractedOutfits, rarityFilter, q]);

  const filteredCatalog = useMemo(() => {
    return fortniteCatalog.filter((outfit) => {
      if (!matchesRarity(outfit.rarity, rarityFilter)) return false;
      if (!q) return true;
      return (
        outfit.name.toLowerCase().includes(q) ||
        (outfit.setName?.toLowerCase().includes(q) ?? false) ||
        outfit.id.toLowerCase().includes(q)
      );
    });
  }, [fortniteCatalog, rarityFilter, q]);

  const visibleCatalog = useMemo(
    () => filteredCatalog.slice(0, page * PAGE_SIZE),
    [filteredCatalog, page]
  );

  const setupIncomplete =
    !config.fortniteEnabled || !fortniteStatus?.found || !fortniteStatus?.cliFound;
  const gameRunning = Boolean(fortniteStatus?.gameRunning);
  const canExtract =
    config.fortniteEnabled &&
    Boolean(fortniteStatus?.found) &&
    Boolean(fortniteStatus?.cliFound) &&
    !gameRunning;

  const handleLoadLocal = (hero: LocalHeroEntry) => {
    const skin = hero.skins[0];
    if (!skin) return;
    loadSkinOnActiveActor(hero.name, skin, null, skin.variants?.[0] ?? null);
  };

  const handleExtractAndLoad = async (outfit: FortniteCatalogOutfit) => {
    const extracted = await streamFortniteOutfit(outfit);
    if (extracted?.skins[0]) {
      handleLoadLocal(extracted);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Sub-tabs + Refresh */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex rounded-xl border border-white/10 bg-black/40 p-1 text-[10px]">
          <button
            type="button"
            onClick={() => setSubTab("extracted")}
            className={`rounded-lg px-2 py-0.5 font-medium tabular-nums transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
              subTab === "extracted"
                ? "bg-white/15 text-white"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Extracted ({extractedOutfits.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("catalog")}
            className={`rounded-lg px-2 py-0.5 font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
              subTab === "catalog"
                ? "bg-white/15 text-white"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            All Outfits
          </button>
        </div>

        <Button
          size="sm"
          variant="ghost"
          isDisabled={subTab === "catalog" ? fortniteCatalogLoading : localLibraryLoading}
          onPress={() =>
            subTab === "catalog"
              ? void loadFortniteCatalog(true)
              : void refreshLocalLibrary()
          }
          className="transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-3 w-3 ${
              (subTab === "catalog" ? fortniteCatalogLoading : localLibraryLoading)
                ? "animate-spin"
                : ""
            }`}
          />
          Refresh
        </Button>
      </div>

      {/* Setup / Anti-Cheat Banners */}
      {setupIncomplete && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-2.5 text-[11px] text-amber-100 space-y-2">
          <div className="font-medium text-pretty">
            {!config.fortniteEnabled
              ? "Fortnite UE5 integration is disabled."
              : "Fortnite path & CUE4Parse UE5 CLI setup needed to extract outfits."}
          </div>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => openSettings("tools")}
            className="transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96]"
          >
            <Settings className="h-3 w-3" aria-hidden="true" />
            Configure in Additional Tools
          </Button>
        </div>
      )}

      {gameRunning && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-950/60 px-2.5 py-2 text-[10px] text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
          <span className="text-pretty">
            Fortnite or EasyAntiCheat / BattlEye is running. Close the game before extracting
            outfits.
          </span>
        </div>
      )}

      {/* Search + Rarity Filter Chips */}
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filter outfits by name or set..."
        className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] text-white outline-none focus:border-white/30"
      />

      <div className="flex flex-wrap gap-1">
        {RARITY_FILTERS.map((rarity) => {
          const active = rarityFilter === rarity;
          return (
            <button
              key={rarity}
              type="button"
              onClick={() => setRarityFilter(rarity)}
              className={`rounded-md border px-1.5 py-0.5 text-[10px] transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                active
                  ? "border-white/30 bg-white/15 font-medium text-white"
                  : "border-white/10 bg-black/30 text-zinc-400 hover:text-white"
              }`}
            >
              {rarity}
            </button>
          );
        })}
      </div>

      {fortniteCatalogError && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-950/60 px-2.5 py-1.5 text-[10px] text-rose-200">
          {fortniteCatalogError}
        </div>
      )}

      {extractingFortniteId && (
        <div className="flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span className="truncate">Extracting {extractingFortniteId} via CUE4Parse...</span>
        </div>
      )}

      {/* Content */}
      {subTab === "extracted" ? (
        localLibraryLoading ? (
          <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center text-[11px] text-zinc-400">
            Scanning extracted Fortnite outfits...
          </div>
        ) : filteredExtracted.length === 0 ? (
          <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-3 text-[11px] text-zinc-400">
            <div>No extracted Fortnite outfits found.</div>
            <div className="text-zinc-500">
              Switch to <span className="text-sky-300">All Outfits</span> to extract any character
              outfit and its Edit Styles on demand.
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredExtracted.map((hero) => {
              const skin = hero.skins[0];
              if (!skin) return null;
              const variants =
                skin.variants && skin.variants.length > 0 ? skin.variants : null;
              const isLoaded = variants
                ? variants.some((v) => activeActor?.entityPath === v.entityPath)
                : activeActor?.entityPath === skin.entityPath;

              return (
                <div
                  key={hero.id}
                  className={`rounded-2xl border p-2 transition-[background-color,border-color] duration-150 ease-out ${
                    isLoaded
                      ? "border-white/25 bg-white/10"
                      : "border-white/10 bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <OutfitIcon iconUrl={skin.iconUrl} name={hero.name} />
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-semibold text-white">
                          {hero.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className={`rounded border px-1 py-0 text-[9px] ${rarityBadgeClass(
                              skin.category
                            )}`}
                          >
                            {skin.category}
                          </span>
                          {variants && variants.length > 1 && (
                            <span className="text-[9px] text-zinc-500 tabular-nums">
                              {variants.length} styles
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => handleLoadLocal(hero)}
                        className="transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96]"
                      >
                        Load
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() =>
                          spawnActor(hero.name, skin, null, variants?.[0] ?? null)
                        }
                        className="transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Stage
                      </Button>
                    </div>
                  </div>

                  {variants && variants.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-1 pl-10">
                      {variants.map((variant) => {
                        const variantActive = activeActor?.entityPath === variant.entityPath;
                        return (
                          <div
                            key={variant.id}
                            className={`inline-flex items-center overflow-hidden rounded-md border text-[10px] ${
                              variantActive
                                ? "border-sky-400/50 bg-sky-400/20 text-white"
                                : "border-white/10 bg-black/30 text-zinc-400"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                loadSkinOnActiveActor(hero.name, skin, null, variant)
                              }
                              className="px-1.5 py-0.5 transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:text-white"
                            >
                              {variant.label}
                            </button>
                            <button
                              type="button"
                              title={`Stage ${variant.label} as separate actor`}
                              aria-label={`Stage ${variant.label} as separate actor`}
                              onClick={() => spawnActor(hero.name, skin, null, variant)}
                              className="border-l border-white/10 px-1 py-0.5 text-zinc-500 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                            >
                              +
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : fortniteCatalogLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/30 p-4 text-[11px] text-zinc-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Loading Fortnite outfit catalog...
        </div>
      ) : filteredCatalog.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-3 text-center text-[11px] text-zinc-400">
          <div>No matching outfits found.</div>
          {fortniteCatalog.length === 0 && (
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void loadFortniteCatalog(true)}
              className="transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96]"
            >
              Load Outfit Catalog
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5 text-[10px] text-zinc-500">
            <span className="tabular-nums">
              Showing {visibleCatalog.length} of {filteredCatalog.length} outfits
            </span>
          </div>

          {visibleCatalog.map((outfit) => {
            const localHero =
              extractedByKey.get(outfit.id.toLowerCase()) ??
              extractedByKey.get(outfit.name.toLowerCase()) ??
              null;
            const isExtracting = extractingFortniteId === outfit.id;

            return (
              <div
                key={outfit.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2 transition-[background-color] duration-150 ease-out hover:bg-white/[0.05]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <OutfitIcon iconUrl={outfit.iconUrl} name={outfit.name} />
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-white">
                      {outfit.name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <Chip size="sm" variant="soft" className="h-4 px-1.5 text-[9px]">
                        {outfit.rarity}
                      </Chip>
                      {outfit.setName && (
                        <span className="truncate text-[10px] text-zinc-400">
                          {outfit.setName}
                        </span>
                      )}
                      {outfit.styles.length > 1 && (
                        <span className="text-[9px] text-zinc-500 tabular-nums">
                          · {outfit.styles.length} styles
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {localHero ? (
                  <button
                    type="button"
                    onClick={() => handleLoadLocal(localHero)}
                    className="shrink-0 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 py-1 text-[10px] font-medium text-emerald-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-emerald-500/25"
                  >
                    Ready · Load
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canExtract || Boolean(extractingFortniteId)}
                    onClick={() => void handleExtractAndLoad(outfit)}
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/15 px-2 py-1 text-[10px] font-medium text-sky-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-sky-500/25 disabled:opacity-45"
                  >
                    {isExtracting ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-3 w-3" aria-hidden="true" />
                    )}
                    Extract &amp; Load
                  </button>
                )}
              </div>
            );
          })}

          {visibleCatalog.length < filteredCatalog.length && (
            <Button
              size="sm"
              variant="secondary"
              onPress={() => setPage((p) => p + 1)}
              className="w-full tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96]"
            >
              Show More ({filteredCatalog.length - visibleCatalog.length} remaining)
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
