import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Chip, Input, Switch } from "@heroui/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Folder,
  FolderOpen,
  HardDrive,
  Layers,
  Loader2,
  Search,
  Settings,
  Sparkles,
  Swords,
} from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { CatalogHero, HeroRole } from "../types";
import {
  FORTNITE_RARITIES,
  FortniteExtractorPane,
  matchesFortniteRarity,
  type FortniteRarityFilter,
} from "./FortniteExtractorPane";

const EXPLORER_ROLES: Array<{ id: HeroRole; label: string }> = [
  { id: "tank", label: "Tank" },
  { id: "damage", label: "Damage" },
  { id: "support", label: "Support" },
];

function formatEta(seconds: number): string {
  if (seconds <= 0) return "0s";
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

function formatDisk(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function HeroSelectorScreen() {
  const catalog = useWintonStore((s) => s.catalog);
  const catalogLoading = useWintonStore((s) => s.catalogLoading);
  const catalogError = useWintonStore((s) => s.catalogError);
  const selections = useWintonStore((s) => s.selections);
  const hardware = useWintonStore((s) => s.hardware);
  const config = useWintonStore((s) => s.config);
  const readyHeroCount = useWintonStore((s) => s.readyHeroCount);
  const localLibrary = useWintonStore((s) => s.localLibrary);
  const fortniteStatus = useWintonStore((s) => s.fortniteStatus);
  const fortniteStatusLoading = useWintonStore((s) => s.fortniteStatusLoading);
  const fortniteCatalog = useWintonStore((s) => s.fortniteCatalog);
  const fortniteCatalogLoading = useWintonStore((s) => s.fortniteCatalogLoading);

  const setScreen = useWintonStore((s) => s.setScreen);
  const openSettings = useWintonStore((s) => s.openSettings);
  const updateConfig = useWintonStore((s) => s.updateConfig);
  const loadHeroCatalog = useWintonStore((s) => s.loadHeroCatalog);
  const toggleHeroSelected = useWintonStore((s) => s.toggleHeroSelected);
  const setHeroSelectionConfig = useWintonStore((s) => s.setHeroSelectionConfig);
  const selectAllFiltered = useWintonStore((s) => s.selectAllFiltered);
  const beginExtraction = useWintonStore((s) => s.beginExtraction);
  const refreshFortniteStatus = useWintonStore((s) => s.refreshFortniteStatus);
  const loadFortniteCatalog = useWintonStore((s) => s.loadFortniteCatalog);
  const streamFortniteOutfit = useWintonStore((s) => s.streamFortniteOutfit);

  const [activeGame, setActiveGame] = useState<"ow2" | "fortnite">("ow2");
  const [roleFilter, setRoleFilter] = useState<"all" | HeroRole>("all");
  const [overwatchExpanded, setOverwatchExpanded] = useState(true);
  const [fortniteExpanded, setFortniteExpanded] = useState(true);
  const [fortniteRarity, setFortniteRarity] = useState<FortniteRarityFilter>("All");
  const [selectedFortniteIds, setSelectedFortniteIds] = useState<string[]>([]);
  const [batchStatus, setBatchStatus] = useState<{
    active: boolean;
    current: number;
    total: number;
    currentId: string | null;
  }>({ active: false, current: 0, total: 0, currentId: null });
  const batchCancelRef = useRef(false);

  const [search, setSearch] = useState("");
  const [expandedHeroId, setExpandedHeroId] = useState<string | null>(null);

  useEffect(() => {
    if (!fortniteStatus && !fortniteStatusLoading) {
      void refreshFortniteStatus(false);
    }
  }, [fortniteStatus, fortniteStatusLoading, refreshFortniteStatus]);

  const localFortniteCount = useMemo(
    () => (localLibrary?.heroes ?? []).filter((h) => h.game === "fortnite").length,
    [localLibrary]
  );

  const showFortniteExtension = Boolean(
    config.fortniteEnabled ||
      fortniteStatus?.found ||
      fortniteStatus?.cliFound ||
      localFortniteCount > 0
  );

  useEffect(() => {
    if (
      activeGame === "fortnite" &&
      fortniteCatalog.length === 0 &&
      !fortniteCatalogLoading
    ) {
      void loadFortniteCatalog();
    }
  }, [activeGame, fortniteCatalog.length, fortniteCatalogLoading, loadFortniteCatalog]);

  const roleCounts = useMemo(() => {
    const counts: Record<HeroRole, number> = { tank: 0, damage: 0, support: 0 };
    for (const h of catalog) {
      counts[h.role] += 1;
    }
    return counts;
  }, [catalog]);

  const fortniteCounts = useMemo(() => {
    const counts: Record<FortniteRarityFilter, number> = {
      All: fortniteCatalog.length > 0 ? fortniteCatalog.length : localFortniteCount,
      "Mythic/Series": 0,
      Legendary: 0,
      Epic: 0,
      Rare: 0,
      Uncommon: 0,
    };
    if (fortniteCatalog.length > 0) {
      for (const o of fortniteCatalog) {
        for (const r of FORTNITE_RARITIES) {
          if (matchesFortniteRarity(o.rarity, r)) {
            counts[r] += 1;
            break;
          }
        }
      }
    }
    return counts;
  }, [fortniteCatalog, localFortniteCount]);

  const filteredHeroes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((h) => {
      if (roleFilter !== "all" && h.role !== roleFilter) return false;
      if (q && !h.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, roleFilter, search]);

  const summary = useMemo(() => {
    const threads = hardware?.logicalThreads ?? 8;
    const speedFactor = Math.min(2.2, Math.max(0.75, threads / 11));
    const dedupFactor = config.deduplicateTextures ? 0.68 : 1.0;
    const ddsFactor = config.fastDdsTextures ? 0.35 : 1.0;

    let heroCount = 0;
    let skinCount = 0;
    let estimatedMb = 0;
    let estimatedSeconds = 0;

    for (const hero of catalog) {
      const sel = selections[hero.id];
      if (!sel?.selected) continue;
      heroCount += 1;
      const count = sel.skinIds && sel.skinIds.length > 0 ? sel.skinIds.length : hero.skins.length;
      skinCount += count;
      const mbPerSkin = hero.estimatedMbPerSkin * dedupFactor * ddsFactor;
      const animMb =
        (sel.includeVictoryPoses ? 14 : 0) +
        (sel.includeHighlightIntros ? 22 : 0) +
        (sel.includeEmotes ? 28 : 0);
      estimatedMb += count * mbPerSkin + animMb;
      estimatedSeconds += (count * (config.fastDdsTextures ? 0.45 : 1.45)) / speedFactor;
    }
    if (heroCount > 0) estimatedSeconds += 3.5;

    return {
      heroCount,
      skinCount,
      estimatedMb,
      estimatedSeconds: Math.round(estimatedSeconds),
    };
  }, [catalog, selections, hardware, config.deduplicateTextures, config.fastDdsTextures]);

  const toggleSkinInHero = (hero: CatalogHero, skinId: string) => {
    const prev = selections[hero.id];
    const currentIds =
      prev?.skinIds && prev.skinIds.length > 0 ? prev.skinIds : hero.skins.map((s) => s.id);

    const exists = currentIds.includes(skinId);
    const nextIds = exists ? currentIds.filter((id) => id !== skinId) : [...currentIds, skinId];

    setHeroSelectionConfig(hero.id, {
      selected: nextIds.length > 0,
      skinIds: nextIds.length === hero.skins.length ? null : nextIds,
    });
  };

  const toggleFortniteId = (outfitId: string) => {
    setSelectedFortniteIds((prev) =>
      prev.includes(outfitId) ? prev.filter((id) => id !== outfitId) : [...prev, outfitId]
    );
  };

  const selectManyFortnite = (outfitIds: string[], select: boolean) => {
    setSelectedFortniteIds((prev) => {
      const next = new Set(prev);
      for (const id of outfitIds) {
        if (select) next.add(id);
        else next.delete(id);
      }
      return Array.from(next);
    });
  };

  const beginFortniteExtraction = async () => {
    const chosen = selectedFortniteIds
      .map((id) => fortniteCatalog.find((o) => o.id === id))
      .filter((o): o is NonNullable<typeof o> => Boolean(o));
    if (chosen.length === 0) return;

    batchCancelRef.current = false;
    setBatchStatus({ active: true, current: 0, total: chosen.length, currentId: null });
    for (let i = 0; i < chosen.length; i++) {
      if (batchCancelRef.current) break;
      const outfit = chosen[i];
      setBatchStatus({ active: true, current: i + 1, total: chosen.length, currentId: outfit.id });
      await streamFortniteOutfit(outfit);
    }
    setBatchStatus({ active: false, current: 0, total: 0, currentId: null });
    setSelectedFortniteIds([]);
  };

  const canExtractFortnite =
    config.fortniteEnabled &&
    Boolean(fortniteStatus?.found) &&
    Boolean(fortniteStatus?.cliFound) &&
    !fortniteStatus?.gameRunning &&
    selectedFortniteIds.length > 0 &&
    !batchStatus.active;

  return (
    <div className="relative z-10 flex h-full w-full flex-col overflow-hidden">
      {/* Full-Width Top Header */}
      <header className="flex w-full shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black/30 px-4 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setScreen("onboarding")}
            className="winton-btn-glass px-2.5 py-1.5 text-xs font-medium"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Setup</span>
          </button>
          <h1 className="text-balance text-base font-semibold tracking-tight text-white">
            Select Characters to Extract
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setScreen("studio")}
            className="winton-btn-glass px-2.5 py-1.5 text-xs font-medium tabular-nums"
          >
            <Sparkles
              className="h-3.5 w-3.5"
              style={{ color: "var(--winton-accent)" }}
              aria-hidden="true"
            />
            <span>{readyHeroCount > 0 ? `Open Studio (${readyHeroCount})` : "Open Studio"}</span>
          </button>
          <button
            type="button"
            onClick={() => openSettings("appearance")}
            title="Settings (Ctrl+,)"
            aria-label="Settings (Ctrl+,)"
            className="winton-btn-glass px-2.5 py-1.5 text-xs font-medium"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* Windows File Explorer Split Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Navigation Tree */}
        <aside className="w-56 shrink-0 space-y-2 overflow-y-auto border-r border-white/10 bg-black/35 p-2.5 backdrop-blur-md winton-scroll">
          {/* Overwatch Tree */}
          <div>
            <div
              className={`flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs transition-[background-color,color] duration-150 ease-out ${
                activeGame === "ow2" && roleFilter === "all"
                  ? "bg-white/15 font-medium text-white"
                  : "text-zinc-300 hover:bg-white/[0.07] hover:text-white"
              }`}
            >
              <button
                type="button"
                aria-label={overwatchExpanded ? "Collapse Overwatch folder" : "Expand Overwatch folder"}
                onClick={() => setOverwatchExpanded((v) => !v)}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out hover:bg-white/10 hover:text-white active:scale-[0.96]"
              >
                {overwatchExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveGame("ow2");
                  setRoleFilter("all");
                }}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left transition-transform duration-150 ease-out active:scale-[0.96]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {overwatchExpanded ? (
                    <FolderOpen
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--winton-accent)" }}
                      aria-hidden="true"
                    />
                  ) : (
                    <Folder
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--winton-accent)" }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate font-medium">Overwatch</span>
                </span>
                <span className="text-[11px] tabular-nums text-zinc-400">{catalog.length}</span>
              </button>
            </div>

            {overwatchExpanded && (
              <div className="mt-1 ml-3.5 space-y-0.5 border-l border-white/15 pl-2">
                {EXPLORER_ROLES.map((r) => {
                  const active = activeGame === "ow2" && roleFilter === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setActiveGame("ow2");
                        setRoleFilter(r.id);
                      }}
                      className={`group relative flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                        active
                          ? "bg-white/15 font-medium text-white"
                          : "text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Folder
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? "text-white" : "text-zinc-400 group-hover:text-zinc-200"
                          }`}
                          style={active ? { color: "var(--winton-accent)" } : undefined}
                          aria-hidden="true"
                        />
                        <span className="truncate">{r.label}</span>
                      </span>
                      <span className="text-[11px] tabular-nums text-zinc-500">
                        {roleCounts[r.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Installed Game Extensions (Fortnite) */}
          {showFortniteExtension && (
            <div>
              <div
                className={`flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs transition-[background-color,color] duration-150 ease-out ${
                  activeGame === "fortnite" && fortniteRarity === "All"
                    ? "bg-white/15 font-medium text-white"
                    : "text-zinc-300 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                <button
                  type="button"
                  aria-label={fortniteExpanded ? "Collapse Fortnite folder" : "Expand Fortnite folder"}
                  onClick={() => setFortniteExpanded((v) => !v)}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out hover:bg-white/10 hover:text-white active:scale-[0.96]"
                >
                  {fortniteExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveGame("fortnite");
                    setFortniteRarity("All");
                  }}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left transition-transform duration-150 ease-out active:scale-[0.96]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {fortniteExpanded ? (
                      <FolderOpen
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: "var(--winton-accent)" }}
                        aria-hidden="true"
                      />
                    ) : (
                      <Folder
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: "var(--winton-accent)" }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate font-medium">Fortnite</span>
                  </span>
                  <span className="text-[11px] tabular-nums text-zinc-400">
                    {fortniteCounts.All}
                  </span>
                </button>
              </div>

              {fortniteExpanded && (
                <div className="mt-1 ml-3.5 space-y-0.5 border-l border-white/15 pl-2">
                  {FORTNITE_RARITIES.map((rarity) => {
                    const active = activeGame === "fortnite" && fortniteRarity === rarity;
                    return (
                      <button
                        key={rarity}
                        type="button"
                        onClick={() => {
                          setActiveGame("fortnite");
                          setFortniteRarity(rarity);
                        }}
                        className={`group relative flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                          active
                            ? "bg-white/15 font-medium text-white"
                            : "text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Folder
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? "text-white" : "text-zinc-400 group-hover:text-zinc-200"
                            }`}
                            style={active ? { color: "var(--winton-accent)" } : undefined}
                            aria-hidden="true"
                          />
                          <span className="truncate">{rarity}</span>
                        </span>
                        {fortniteCatalog.length > 0 && (
                          <span className="text-[11px] tabular-nums text-zinc-500">
                            {fortniteCounts[rarity]}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Right File List Pane */}
        {activeGame === "fortnite" ? (
          <FortniteExtractorPane
            rarityFilter={fortniteRarity}
            selectedIds={selectedFortniteIds}
            onToggleSelect={toggleFortniteId}
            onSelectMany={selectManyFortnite}
            batchExtractingId={batchStatus.currentId}
          />
        ) : (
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
                  placeholder="Filter heroes..."
                  className="w-full rounded-lg border border-white/10 bg-black/40 py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-zinc-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <Switch
                  size="sm"
                  isSelected={config.fastDdsTextures}
                  onChange={(val) => void updateConfig({ fastDdsTextures: val })}
                >
                  <Switch.Content className="flex items-center gap-2 text-xs text-sky-200">
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                    Fast GPU DDS
                  </Switch.Content>
                </Switch>

                <Switch
                  size="sm"
                  isSelected={config.deduplicateTextures}
                  onChange={(val) => void updateConfig({ deduplicateTextures: val })}
                >
                  <Switch.Content className="flex items-center gap-2 text-xs text-zinc-300">
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                    Deduplicate Textures
                  </Switch.Content>
                </Switch>

                <Switch
                  size="sm"
                  isSelected={config.trimAudio}
                  onChange={(val) => void updateConfig({ trimAudio: val })}
                >
                  <Switch.Content className="flex items-center gap-2 text-xs text-zinc-300">
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                    Trim Audio
                  </Switch.Content>
                </Switch>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      selectAllFiltered(
                        filteredHeroes.map((h) => h.id),
                        true
                      )
                    }
                    className="winton-btn-glass px-2.5 py-1 text-xs font-medium"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      selectAllFiltered(
                        filteredHeroes.map((h) => h.id),
                        false
                      )
                    }
                    className="winton-btn-glass px-2.5 py-1 text-xs font-medium"
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>

            {/* Compact Character Grid */}
            <div className="flex-1 overflow-y-auto p-4 winton-scroll">
              {catalogLoading ? (
                <div className="winton-glass flex h-64 flex-col items-center justify-center rounded-2xl p-8 text-center">
                  <Sparkles className="mb-3 h-7 w-7 animate-pulse text-sky-300" aria-hidden="true" />
                  <div className="text-sm font-medium text-white">
                    Querying Overwatch 2 hero &amp; skin manifest via DataTool...
                  </div>
                </div>
              ) : catalogError ? (
                <div className="winton-glass flex flex-col items-center justify-center rounded-2xl p-8 text-center">
                  <div className="text-sm font-semibold text-rose-300">Failed to query OW2 catalog</div>
                  <div className="mt-1 max-w-xl text-xs text-zinc-400">{catalogError}</div>
                  <Button
                    size="sm"
                    className="mt-4 winton-press"
                    onPress={() => void loadHeroCatalog()}
                  >
                    Retry Discovery
                  </Button>
                </div>
              ) : (
                <div className="grid items-start gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {filteredHeroes.map((hero) => {
                    const sel = selections[hero.id] ?? {
                      selected: false,
                      skinIds: null,
                      includeWeapons: true,
                      includeVictoryPoses: true,
                      includeEmotes: true,
                      includeHighlightIntros: true,
                    };
                    const selectedSkinCount =
                      sel.skinIds && sel.skinIds.length > 0 ? sel.skinIds.length : hero.skins.length;
                    const isExpanded = expandedHeroId === hero.id;

                    return (
                      <div
                        key={hero.id}
                        className={`winton-glass rounded-xl p-3 transition-[box-shadow,opacity] duration-150 ease-out ${
                          sel.selected ? "winton-fresnel-ring" : "opacity-90"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleHeroSelected(hero.id)}
                            className="flex flex-1 items-start gap-2.5 text-left transition-transform duration-150 ease-out active:scale-[0.96]"
                          >
                            <div
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                sel.selected
                                  ? "border-transparent text-zinc-950"
                                  : "border-white/25 bg-black/40 text-transparent"
                              }`}
                              style={
                                sel.selected ? { backgroundColor: "var(--winton-accent)" } : undefined
                              }
                            >
                              <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-white">
                                {hero.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums text-zinc-400">
                                <span>
                                  {sel.selected ? `${selectedSkinCount}/` : ""}
                                  {hero.skins.length} skins
                                </span>
                                <span>·</span>
                                <span>{hero.victoryPoseCount} poses</span>
                                <span>·</span>
                                <span>{hero.highlightIntroCount ?? 0} intros</span>
                                <span>·</span>
                                <span>{hero.emoteCount} emotes</span>
                              </div>
                            </div>
                          </button>

                          {hero.status === "ready" ? (
                            <Chip size="sm" color="success" variant="soft">
                              Ready
                            </Chip>
                          ) : hero.status === "partial" ? (
                            <Chip size="sm" color="warning" variant="soft" className="tabular-nums">
                              {hero.extractedSkins}/{hero.skins.length}
                            </Chip>
                          ) : null}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2">
                          <span className="text-[10px] tabular-nums text-zinc-400">
                            ~
                            {formatDisk(
                              selectedSkinCount *
                                hero.estimatedMbPerSkin *
                                (config.deduplicateTextures ? 0.68 : 1) *
                                (config.fastDdsTextures ? 0.35 : 1)
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedHeroId(isExpanded ? null : hero.id)}
                            className="flex items-center gap-1 text-[10px] font-medium text-zinc-300 transition-[transform,color] duration-150 ease-out hover:text-white active:scale-[0.96]"
                          >
                            <span>Customize</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3 w-3" aria-hidden="true" />
                            )}
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
                            <div className="flex flex-wrap gap-1.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroSelectionConfig(hero.id, {
                                    includeWeapons: !sel.includeWeapons,
                                  })
                                }
                                className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] ${
                                  sel.includeWeapons
                                    ? "border-white/25 bg-white/10 text-white"
                                    : "border-white/10 text-zinc-500"
                                }`}
                              >
                                <Swords className="h-2.5 w-2.5" aria-hidden="true" />
                                Weapons
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroSelectionConfig(hero.id, {
                                    includeVictoryPoses: !sel.includeVictoryPoses,
                                  })
                                }
                                className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] ${
                                  sel.includeVictoryPoses
                                    ? "border-white/25 bg-white/10 text-white"
                                    : "border-white/10 text-zinc-500"
                                }`}
                              >
                                <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                                Victory Poses
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroSelectionConfig(hero.id, {
                                    includeHighlightIntros: !sel.includeHighlightIntros,
                                  })
                                }
                                className={`rounded-md border px-1.5 py-0.5 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] ${
                                  sel.includeHighlightIntros
                                    ? "border-white/25 bg-white/10 text-white"
                                    : "border-white/10 text-zinc-500"
                                }`}
                              >
                                MVP Intros
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroSelectionConfig(hero.id, {
                                    includeEmotes: !sel.includeEmotes,
                                  })
                                }
                                className={`rounded-md border px-1.5 py-0.5 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] ${
                                  sel.includeEmotes
                                    ? "border-white/25 bg-white/10 text-white"
                                    : "border-white/10 text-zinc-500"
                                }`}
                              >
                                Emotes
                              </button>
                            </div>

                            <div className="max-h-32 space-y-0.5 overflow-y-auto pr-1 winton-scroll">
                              {hero.skins.map((skin) => {
                                const active =
                                  !sel.skinIds || sel.skinIds.length === 0
                                    ? true
                                    : sel.skinIds.includes(skin.id);
                                return (
                                  <button
                                    key={skin.id}
                                    type="button"
                                    onClick={() => toggleSkinInHero(hero, skin.id)}
                                    className="flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-[11px] transition-[transform,background-color] duration-150 ease-out hover:bg-white/5 active:scale-[0.96]"
                                  >
                                    <span className={active ? "text-zinc-100" : "text-zinc-500"}>
                                      {skin.name}
                                      {skin.isMythic ? " ★" : ""}
                                    </span>
                                    <span className="text-[10px] text-zinc-500">
                                      {skin.extracted ? "Local" : active ? "Queued" : "Skip"}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Full-Width Bottom Summary & Action Bar */}
      {activeGame === "fortnite" ? (
        <footer className="flex w-full shrink-0 flex-wrap items-center justify-between gap-4 border-t border-white/10 bg-black/45 px-5 py-2.5 backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="font-semibold tabular-nums text-white">
              {selectedFortniteIds.length} outfit(s) selected
            </div>
            {batchStatus.active && (
              <div className="flex items-center gap-2 text-sky-300 tabular-nums">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>
                  Extracting {batchStatus.current} / {batchStatus.total}...
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {batchStatus.active && (
              <button
                type="button"
                onClick={() => {
                  batchCancelRef.current = true;
                }}
                className="winton-btn-glass px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={!canExtractFortnite}
              onClick={() => void beginFortniteExtraction()}
              className="winton-btn-primary group rounded-xl pl-5 pr-4 py-2 text-xs font-semibold winton-accent-glow"
              style={
                canExtractFortnite
                  ? {
                      backgroundColor: "var(--winton-accent)",
                      color: "#05070c",
                    }
                  : undefined
              }
            >
              <span>{batchStatus.active ? "Extracting..." : "Extract Selected"}</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </div>
        </footer>
      ) : (
        <footer className="flex w-full shrink-0 flex-wrap items-center justify-between gap-4 border-t border-white/10 bg-black/45 px-5 py-2.5 backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <div className="font-semibold tabular-nums text-white">
              {summary.heroCount} hero(es) · {summary.skinCount} skin(s)
            </div>
            <div className="flex items-center gap-1.5 font-semibold tabular-nums text-white">
              <HardDrive className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              {formatDisk(summary.estimatedMb)}
            </div>
            <div
              className="flex items-center gap-1.5 font-semibold tabular-nums"
              style={{ color: "var(--winton-accent)" }}
            >
              <Clock className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              ~{formatEta(summary.estimatedSeconds)}
            </div>
          </div>

          <button
            type="button"
            disabled={summary.heroCount === 0}
            onClick={() => void beginExtraction()}
            className="winton-btn-primary group rounded-xl pl-5 pr-4 py-2 text-xs font-semibold winton-accent-glow"
            style={
              summary.heroCount > 0
                ? {
                    backgroundColor: "var(--winton-accent)",
                    color: "#05070c",
                  }
                : undefined
            }
          >
            <span>Extract Selected</span>
            <ArrowRight
              className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </footer>
      )}
    </div>
  );
}
