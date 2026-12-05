import { useEffect, useMemo, useState } from "react";
import { Button, Chip, Input, Switch } from "@heroui/react";
import {
  AlertTriangle,
  Check,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { FortniteCatalogOutfit, LocalHeroEntry } from "../types";

export const FORTNITE_RARITIES = [
  "Mythic/Series",
  "Legendary",
  "Epic",
  "Rare",
  "Uncommon",
] as const;

export type FortniteRarityFilter = "All" | (typeof FORTNITE_RARITIES)[number];

const PAGE_SIZE = 60;

export function matchesFortniteRarity(rarity: string, filter: FortniteRarityFilter): boolean {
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

function OutfitThumb({ iconUrl, name }: { iconUrl?: string | null; name: string }) {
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

interface FortniteExtractorPaneProps {
  rarityFilter: FortniteRarityFilter;
  selectedIds: string[];
  onToggleSelect: (outfitId: string) => void;
  onSelectMany: (outfitIds: string[], select: boolean) => void;
  batchExtractingId: string | null;
}

export function FortniteExtractorPane({
  rarityFilter,
  selectedIds,
  onToggleSelect,
  onSelectMany,
  batchExtractingId,
}: FortniteExtractorPaneProps) {
  const localLibrary = useWintonStore((s) => s.localLibrary);
  const config = useWintonStore((s) => s.config);
  const fortniteStatus = useWintonStore((s) => s.fortniteStatus);
  const fortniteCatalog = useWintonStore((s) => s.fortniteCatalog);
  const fortniteCatalogLoading = useWintonStore((s) => s.fortniteCatalogLoading);
  const fortniteCatalogError = useWintonStore((s) => s.fortniteCatalogError);
  const extractingFortniteId = useWintonStore((s) => s.extractingFortniteId);

  const openSettings = useWintonStore((s) => s.openSettings);
  const loadFortniteCatalog = useWintonStore((s) => s.loadFortniteCatalog);

  const [search, setSearch] = useState("");
  const [extractedOnly, setExtractedOnly] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [search, rarityFilter, extractedOnly]);

  const localFortniteMap = useMemo(() => {
    const map = new Map<string, LocalHeroEntry>();
    for (const h of localLibrary?.heroes ?? []) {
      if (h.game !== "fortnite") continue;
      map.set(h.id.toLowerCase(), h);
      map.set(h.name.toLowerCase(), h);
    }
    return map;
  }, [localLibrary]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const q = search.trim().toLowerCase();

  const items: FortniteCatalogOutfit[] = useMemo(() => {
    const base =
      fortniteCatalog.length > 0
        ? fortniteCatalog.map((o) => {
            const localMatch =
              localFortniteMap.get(o.id.toLowerCase()) ??
              localFortniteMap.get(o.name.toLowerCase());
            return localMatch ? { ...o, extracted: true } : o;
          })
        : Array.from(new Set(localFortniteMap.values())).map((h) => ({
            id: h.id,
            name: h.name,
            description: "",
            rarity: h.skins[0]?.category ?? "Outfit",
            setName: null,
            iconUrl: null,
            styles: [],
            extracted: true,
            manifestPath: null,
          }));

    return base.filter((o) => {
      if (!matchesFortniteRarity(o.rarity, rarityFilter)) return false;
      if (extractedOnly && !o.extracted) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        (o.setName?.toLowerCase().includes(q) ?? false) ||
        o.id.toLowerCase().includes(q)
      );
    });
  }, [fortniteCatalog, localFortniteMap, rarityFilter, extractedOnly, q]);

  const visibleItems = useMemo(() => items.slice(0, page * PAGE_SIZE), [items, page]);

  const setupIncomplete =
    !config.fortniteEnabled || !fortniteStatus?.found || !fortniteStatus?.cliFound;
  const gameRunning = Boolean(fortniteStatus?.gameRunning);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Explorer Command Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-black/20 px-4 py-2">
        <div className="relative w-64 max-w-full">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter outfits..."
            className="w-full rounded-lg border border-white/10 bg-black/40 py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-zinc-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Switch size="sm" isSelected={extractedOnly} onChange={setExtractedOnly}>
            <Switch.Content className="flex items-center gap-2 text-xs text-zinc-300">
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              Extracted Only
            </Switch.Content>
          </Switch>

          <button
            type="button"
            onClick={() =>
              onSelectMany(
                visibleItems.map((o) => o.id),
                true
              )
            }
            className="winton-btn-glass px-2.5 py-1 text-xs font-medium"
          >
            Select Visible
          </button>
          <button
            type="button"
            onClick={() =>
              onSelectMany(
                items.map((o) => o.id),
                false
              )
            }
            className="winton-btn-glass px-2.5 py-1 text-xs font-medium"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={fortniteCatalogLoading}
            onClick={() => void loadFortniteCatalog(true)}
            className="winton-btn-glass px-2.5 py-1 text-xs font-medium"
          >
            <RefreshCw
              className={`h-3 w-3 ${fortniteCatalogLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Warning Banner when setup incomplete or game running */}
      {(setupIncomplete || gameRunning) && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-400/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-100">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            {gameRunning
              ? "Close Fortnite and EasyAntiCheat / BattlEye before extracting."
              : !config.fortniteEnabled
                ? "Enable Fortnite integration in Additional Tools to extract outfits."
                : "Configure Fortnite path and CUE4Parse CLI in Additional Tools."}
          </span>
          <button
            type="button"
            onClick={() => openSettings("tools")}
            className="winton-btn-glass px-2.5 py-1 text-[11px] font-medium"
          >
            <Settings className="h-3 w-3" aria-hidden="true" />
            <span>Additional Tools</span>
          </button>
        </div>
      )}

      {/* Outfit Grid */}
      <div className="flex-1 overflow-y-auto p-4 winton-scroll">
        {fortniteCatalogLoading && items.length === 0 ? (
          <div className="winton-glass flex h-64 flex-col items-center justify-center rounded-2xl p-8 text-center">
            <Sparkles className="mb-3 h-7 w-7 animate-pulse text-sky-300" aria-hidden="true" />
            <div className="text-sm font-medium text-white">Loading Fortnite outfit catalog...</div>
          </div>
        ) : fortniteCatalogError && items.length === 0 ? (
          <div className="winton-glass flex flex-col items-center justify-center rounded-2xl p-8 text-center">
            <div className="text-sm font-semibold text-rose-300">
              Failed to load Fortnite catalog
            </div>
            <div className="mt-1 max-w-xl text-xs text-zinc-400">{fortniteCatalogError}</div>
            <Button
              size="sm"
              className="mt-4 winton-press"
              onPress={() => void loadFortniteCatalog(true)}
            >
              Retry
            </Button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="winton-glass flex h-48 flex-col items-center justify-center rounded-2xl p-6 text-center text-xs text-zinc-400">
            No matching outfits found.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid items-start gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {visibleItems.map((outfit) => {
                const selected = selectedSet.has(outfit.id);
                const isExtracting =
                  batchExtractingId === outfit.id || extractingFortniteId === outfit.id;

                return (
                  <div
                    key={outfit.id}
                    className={`winton-glass rounded-xl p-3 transition-[box-shadow,opacity] duration-150 ease-out ${
                      selected ? "winton-fresnel-ring" : "opacity-90"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleSelect(outfit.id)}
                      className="flex w-full items-center justify-between gap-2.5 text-left transition-transform duration-150 ease-out active:scale-[0.96]"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            selected
                              ? "border-transparent text-zinc-950"
                              : "border-white/25 bg-black/40 text-transparent"
                          }`}
                          style={selected ? { backgroundColor: "var(--winton-accent)" } : undefined}
                        >
                          <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                        </div>

                        <OutfitThumb iconUrl={outfit.iconUrl} name={outfit.name} />

                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold text-white">
                            {outfit.name}
                          </div>
                          <div className="mt-0.5 text-[10px] tabular-nums text-zinc-400">
                            {outfit.styles.length > 0
                              ? `${outfit.styles.length} styles`
                              : outfit.setName || outfit.rarity}
                          </div>
                        </div>
                      </div>

                      {isExtracting ? (
                        <Chip size="sm" variant="soft" color="accent">
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" />
                          Extracting
                        </Chip>
                      ) : outfit.extracted ? (
                        <Chip size="sm" color="success" variant="soft">
                          Ready
                        </Chip>
                      ) : null}
                    </button>
                  </div>
                );
              })}
            </div>

            {visibleItems.length < items.length && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  className="winton-btn-glass px-4 py-1.5 text-xs font-medium tabular-nums"
                >
                  Show More ({items.length - visibleItems.length} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
