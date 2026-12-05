import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Button } from "@heroui/react";
import {
  Activity,
  ArrowRightToLine,
  Camera,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Download,
  FileText,
  FolderKanban,
  FolderOpen,
  Layers,
  Loader2,
  Maximize2,
  MousePointer,
  Move,
  RotateCw,
  Save,
  Settings,
  Sliders,
  Sparkles,
  Sun,
  User,
  X,
} from "lucide-react";
import { WintonLogo } from "../components/WintonLogo";
import { useWintonStore } from "../stores/useWintonStore";
import {
  makeSkinThumbKey,
  type ExportImageFormat,
  ExportResolutionPreset,
  ShadingMode,
  ToolWindowId,
  TransformMode,
} from "../types";
import { StudioViewport } from "../viewport/StudioViewport";
import { CameraOpticsPanel } from "./CameraOpticsPanel";
import { FloatingWindow } from "./FloatingWindow";
import { FortniteBrowserPanel } from "./FortniteBrowserPanel";
import { FramingOverlay } from "./FramingOverlay";
import { LightingStagePanel } from "./LightingStagePanel";
import { PerformancePanel } from "./PerformancePanel";
import { PostProcessingPanel } from "./PostProcessingPanel";
import { SceneObjectInspector } from "./SceneObjectInspector";
import { SceneObjectsPanel } from "./SceneObjectsPanel";
import {
  getCurrentScenePath,
  loadSceneFromFile,
  saveSceneToFile,
  sceneFileDisplayName,
} from "../viewport/sceneProject";
import { StudioPosingPanel } from "./StudioPosingPanel";

const WINDOW_BUTTONS: Array<{
  id: ToolWindowId;
  label: string;
  title?: string;
  icon: typeof User;
}> = [
  { id: "heroes", label: "Heroes", icon: User },
  { id: "outliner", label: "Scene", title: "Scene Objects", icon: Layers },
  { id: "posing", label: "Posing", icon: Sparkles },
  { id: "camera", label: "Camera", icon: Camera },
  { id: "lighting", label: "Lighting", icon: Sun },
  { id: "shaders", label: "Post-FX", title: "Post-Processing & Look", icon: Sliders },
  { id: "perf", label: "Perf", icon: Activity },
];

const SHADING_MODES: Array<{ id: ShadingMode; label: string }> = [
  { id: "rendered", label: "Rendered" },
  { id: "material", label: "Material" },
  { id: "clay", label: "Clay" },
  { id: "wireframe", label: "Wire" },
  { id: "normals", label: "Normals" },
  { id: "uv", label: "UV" },
];

function SkinThumb({
  assetServerUrl,
  libraryPath,
  thumbKey,
  thumbRevision,
  label,
}: {
  assetServerUrl: string | null;
  libraryPath: string;
  thumbKey: string;
  thumbRevision: number;
  label: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [thumbRevision, thumbKey]);

  const letter = label.trim().charAt(0).toUpperCase() || "?";
  if (!assetServerUrl || !libraryPath || !thumbKey || failed) {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.06] text-[10px] font-semibold text-zinc-400">
        {letter}
      </span>
    );
  }

  const src = `${assetServerUrl}/api/thumb?root=${encodeURIComponent(
    libraryPath
  )}&key=${encodeURIComponent(thumbKey)}&v=${thumbRevision}`;

  return (
    <img
      src={src}
      alt={label}
      onError={() => setFailed(true)}
      className="h-7 w-7 shrink-0 rounded-md bg-black/40 object-cover outline outline-1 -outline-offset-1 outline-white/10"
    />
  );
}

export function StudioWorkspace() {
  const localLibrary = useWintonStore((s) => s.localLibrary);
  const localLibraryLoading = useWintonStore((s) => s.localLibraryLoading);
  const catalog = useWintonStore((s) => s.catalog);
  const catalogLoading = useWintonStore((s) => s.catalogLoading);
  const deps = useWintonStore((s) => s.deps);
  const assetServerUrl = useWintonStore((s) => s.assetServerUrl);
  const thumbRevision = useWintonStore((s) => s.thumbRevision);
  const config = useWintonStore((s) => s.config);
  const windows = useWintonStore((s) => s.windows);
  const actors = useWintonStore((s) => s.actors);
  const activeActorId = useWintonStore((s) => s.activeActorId);
  const shadingMode = useWintonStore((s) => s.shadingMode);
  const transformMode = useWintonStore((s) => s.transformMode);
  const uiHidden = useWintonStore((s) => s.uiHidden);
  const poseMode = useWintonStore((s) => s.poseMode);
  const streamingUnlockKey = useWintonStore((s) => s.streamingUnlockKey);
  const streamingError = useWintonStore((s) => s.streamingError);
  const activeGameTab = useWintonStore((s) => s.activeGameTab);
  const captureBusy = useWintonStore((s) => s.captureBusy);
  const lastCaptureMsg = useWintonStore((s) => s.lastCaptureMsg);

  const [heroDrawerTab, setHeroDrawerTab] = useState<"extracted" | "all">("extracted");
  const [heroSearch, setHeroSearch] = useState("");
  const [expandedCatalogHeroId, setExpandedCatalogHeroId] = useState<string | null>(null);
  const [expandedLocalHeroIds, setExpandedLocalHeroIds] = useState<Record<string, boolean>>({});
  const [captureToastVisible, setCaptureToastVisible] = useState(false);
  const [sceneToast, setSceneToast] = useState<{ msg: string; isError: boolean } | null>(null);
  const [fileMenuPos, setFileMenuPos] = useState<{ x: number; y: number } | null>(null);
  const fileBtnRef = useRef<HTMLButtonElement | null>(null);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);

  const setScreen = useWintonStore((s) => s.setScreen);
  const openSettings = useWintonStore((s) => s.openSettings);
  const setUiHidden = useWintonStore((s) => s.setUiHidden);
  const setShadingMode = useWintonStore((s) => s.setShadingMode);
  const setTransformMode = useWintonStore((s) => s.setTransformMode);
  const toggleWindow = useWintonStore((s) => s.toggleWindow);
  const updateExportSettings = useWintonStore((s) => s.updateExportSettings);
  const spawnActor = useWintonStore((s) => s.spawnActor);
  const loadSkinOnActiveActor = useWintonStore((s) => s.loadSkinOnActiveActor);
  const setPoseMode = useWintonStore((s) => s.setPoseMode);
  const loadHeroCatalog = useWintonStore((s) => s.loadHeroCatalog);
  const streamSingleUnlock = useWintonStore((s) => s.streamSingleUnlock);
  const browseAndApplyPath = useWintonStore((s) => s.browseAndApplyPath);
  const setActiveGameTab = useWintonStore((s) => s.setActiveGameTab);

  useEffect(() => {
    if (
      heroDrawerTab === "all" &&
      catalog.length === 0 &&
      !catalogLoading &&
      (config.overwatchPath || deps?.overwatch.found)
    ) {
      void loadHeroCatalog();
    }
  }, [heroDrawerTab, catalog.length, catalogLoading, config.overwatchPath, deps, loadHeroCatalog]);

  useEffect(() => {
    if (captureBusy) {
      setCaptureToastVisible(true);
      return;
    }
    if (!lastCaptureMsg) {
      setCaptureToastVisible(false);
      return;
    }
    setCaptureToastVisible(true);
    const t = window.setTimeout(() => setCaptureToastVisible(false), 6000);
    return () => window.clearTimeout(t);
  }, [captureBusy, lastCaptureMsg]);

  const handleSaveScene = useCallback(async (forceSaveAs = false) => {
    setFileMenuPos(null);
    const res = await saveSceneToFile(forceSaveAs);
    if (!res.cancelled) {
      setSceneToast({ msg: res.message, isError: !res.ok });
    }
  }, []);

  const handleLoadScene = useCallback(async () => {
    setFileMenuPos(null);
    const res = await loadSceneFromFile();
    if (!res.cancelled) {
      setSceneToast({ msg: res.message, isError: !res.ok });
    }
  }, []);

  useEffect(() => {
    if (!sceneToast) return;
    const t = window.setTimeout(() => setSceneToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [sceneToast]);

  useEffect(() => {
    if (!fileMenuPos) return;
    const onDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (fileMenuRef.current?.contains(target) || fileBtnRef.current?.contains(target)) return;
      setFileMenuPos(null);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setFileMenuPos(null);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [fileMenuPos]);

  const triggerCapture = () => {
    window.dispatchEvent(
      new CustomEvent("winton:capture-photo", {
        detail: useWintonStore.getState().config.export,
      })
    );
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveScene(e.shiftKey);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void handleLoadScene();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        if (poseMode) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("winton:rig-undo"));
        }
        return;
      }
      if (e.altKey && e.key >= "1" && e.key <= "6") {
        e.preventDefault();
        const slot = Number(e.key) - 1;
        window.dispatchEvent(new CustomEvent("winton:camera-goto-bookmark", { detail: { slot } }));
        return;
      }
      if (e.key === "F12") {
        e.preventDefault();
        triggerCapture();
        return;
      }
      const freecamOn = useWintonStore.getState().cameraOptics.freecamEnabled;
      const lower = e.key.toLowerCase();
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (freecamOn && (lower === "w" || lower === "a" || lower === "s" || lower === "d" || lower === "q" || lower === "e")) {
        return;
      }
      if (lower === "h") setUiHidden(!uiHidden);
      else if (lower === "q") setTransformMode("select");
      else if (lower === "g") setTransformMode("translate");
      else if (lower === "r" && e.shiftKey)
        window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: "reset" }));
      else if (lower === "r") setTransformMode("rotate");
      else if (lower === "s") setTransformMode("scale");
      else if (lower === "p") {
        const nextPose = !poseMode;
        setPoseMode(nextPose);
        if (nextPose && !windows.posing.open) {
          toggleWindow("posing");
        }
      } else if (e.key === "0")
        window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: "reset" }));
      else if (e.key === "1")
        window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: "front" }));
      else if (e.key === "3")
        window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: "side" }));
      else if (e.key === "7")
        window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: "top" }));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    uiHidden,
    poseMode,
    windows.posing.open,
    setUiHidden,
    setTransformMode,
    setPoseMode,
    toggleWindow,
    handleSaveScene,
    handleLoadScene,
  ]);

  const activeActor = actors.find((a) => a.id === activeActorId) ?? actors[0];
  const allWindows = Object.values(windows);
  const leftDocked = allWindows.filter((w) => w.open && w.pinned === "left");
  const rightDocked = allWindows.filter((w) => w.open && w.pinned === "right");
  const floatingWins = allWindows.filter(
    (w) => w.open && w.pinned !== "left" && w.pinned !== "right"
  );

  const triggerAxisPreset = (preset: "front" | "side" | "top" | "reset") => {
    window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: preset }));
  };

  const renderWindowBody = (id: ToolWindowId) => {
    if (id === "heroes") {
      const heroes = (localLibrary?.heroes ?? []).filter((h) => h.game !== "fortnite");
      const q = heroSearch.trim().toLowerCase();
      const filteredLocal = q
        ? heroes.filter(
            (h) =>
              h.name.toLowerCase().includes(q) ||
              h.skins.some((s) => s.name.toLowerCase().includes(q))
          )
        : heroes;
      const filteredCatalog = q
        ? catalog.filter(
            (h) =>
              h.name.toLowerCase().includes(q) ||
              h.skins.some((s) => s.name.toLowerCase().includes(q))
          )
        : catalog;

      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-black/45 p-1 text-[10px]">
            {(["ow2", "fortnite"] as const).map((gid) => (
              <button
                key={gid}
                type="button"
                onClick={() => setActiveGameTab(gid)}
                className={`rounded-lg px-2 py-1 font-semibold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  activeGameTab === gid ? "bg-white/15 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                {gid === "ow2" ? "Overwatch 2" : "Fortnite"}
              </button>
            ))}
          </div>

          {activeGameTab === "fortnite" ? (
            <FortniteBrowserPanel />
          ) : (
            <>
              <div className="flex items-center justify-between gap-1.5">
            <div className="flex h-7 items-center rounded-xl border border-white/10 bg-black/40 p-1 text-[10px]">
              <button
                type="button"
                onClick={() => setHeroDrawerTab("extracted")}
                className={`rounded-lg px-2 py-0.5 font-medium tabular-nums transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  heroDrawerTab === "extracted"
                    ? "bg-white/15 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Extracted ({heroes.length})
              </button>
              <button
                type="button"
                onClick={() => setHeroDrawerTab("all")}
                className={`rounded-lg px-2 py-0.5 font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  heroDrawerTab === "all"
                    ? "bg-white/15 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                All OW2
              </button>
            </div>
            <button
              type="button"
              onClick={() => setScreen("library")}
              className="text-[11px] font-medium transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:underline"
              style={{ color: "var(--winton-accent)" }}
            >
              Batch
            </button>
          </div>

          <input
            type="text"
            value={heroSearch}
            onChange={(e) => setHeroSearch(e.target.value)}
            placeholder="Filter heroes or skins..."
            className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] text-white outline-none focus:border-white/30"
          />

          {streamingUnlockKey && (
            <div className="flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span className="truncate">
                Streaming {streamingUnlockKey.replace(/\|/g, " · ")}...
              </span>
            </div>
          )}

          {streamingError && (
            <div className="rounded-xl border border-rose-400/30 bg-rose-950/60 px-2.5 py-1.5 text-[10px] text-rose-200">
              {streamingError}
            </div>
          )}

          {heroDrawerTab === "all" ? (
            catalogLoading ? (
              <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center text-zinc-400">
                Loading OW2 catalog...
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-3 text-center text-zinc-400">
                <div>No catalog loaded yet.</div>
                <Button size="sm" variant="secondary" onPress={() => void loadHeroCatalog()}>
                  Load OW2 Catalog
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredCatalog.map((ch) => {
                  const localHero = heroes.find(
                    (lh) => lh.name.toLowerCase() === ch.name.toLowerCase()
                  );
                  const defaultPose =
                    localHero?.poses.find((p) => p.name.toLowerCase() === "heroic") ?? null;
                  const isOpen =
                    expandedCatalogHeroId === ch.id ||
                    (q.length > 0 && filteredCatalog.length <= 3);

                  return (
                    <div
                      key={ch.id}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCatalogHeroId(isOpen ? null : ch.id)
                        }
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-2 text-left transition-[opacity,transform] duration-150 ease-out active:scale-[0.96]"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                          )}
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-white">{ch.name}</div>
                            <div className="text-[10px] capitalize tabular-nums text-zinc-400">
                              {ch.role} · {ch.extractedSkins}/{ch.skins.length} ready
                            </div>
                          </div>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="mt-2 space-y-1">
                          {ch.skins.map((cSkin) => {
                            const localSkin = localHero?.skins.find(
                              (ls) => ls.name.toLowerCase() === cSkin.name.toLowerCase()
                            );
                            const streamKey = `${ch.name}|Skin|${cSkin.name}`;
                            const isThisStreaming = streamingUnlockKey === streamKey;

                            if (localSkin) {
                              const thumbKey = makeSkinThumbKey(
                                ch.name,
                                localSkin.name,
                                localSkin.variants?.[0]?.id ?? null
                              );
                              return (
                                <div
                                  key={cSkin.id}
                                  className="group relative flex items-center rounded-lg transition-colors hover:bg-white/10"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      loadSkinOnActiveActor(
                                        ch.name,
                                        localSkin,
                                        defaultPose,
                                        localSkin.variants?.[0]
                                      )
                                    }
                                    className="flex min-w-0 flex-1 items-center justify-between px-2 py-1 text-left text-[11px] text-zinc-200 transition-[color,transform] duration-150 ease-out active:scale-[0.96]"
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <SkinThumb
                                        assetServerUrl={assetServerUrl}
                                        libraryPath={config.libraryPath}
                                        thumbKey={thumbKey}
                                        thumbRevision={thumbRevision}
                                        label={localSkin.name}
                                      />
                                      <span className="truncate">{localSkin.name}</span>
                                    </span>
                                    <span className="ml-2 shrink-0 text-[10px] text-emerald-400 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0">
                                      Ready
                                    </span>
                                  </button>
                                  <div className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center">
                                    <button
                                      type="button"
                                      title={`Insert ${ch.name} (${localSkin.name}) into scene`}
                                      aria-label={`Insert ${ch.name} ${localSkin.name} into scene`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        spawnActor(
                                          ch.name,
                                          localSkin,
                                          defaultPose,
                                          localSkin.variants?.[0]
                                        );
                                      }}
                                      className="pointer-events-none flex h-6 w-6 items-center justify-center rounded-md text-white/40 opacity-0 transition-[opacity,color,transform] duration-150 ease-out group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:text-white hover:text-white active:scale-[0.96]"
                                    >
                                      <ArrowRightToLine className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <button
                                key={cSkin.id}
                                type="button"
                                disabled={Boolean(streamingUnlockKey)}
                                onClick={() =>
                                  void streamSingleUnlock(ch.name, "Skin", cSkin.name).then(
                                    (manifest) => {
                                      if (!manifest) return;
                                      const mh = manifest.heroes.find(
                                        (h) => h.name.toLowerCase() === ch.name.toLowerCase()
                                      );
                                      const ms = mh?.skins.find(
                                        (s) => s.name.toLowerCase() === cSkin.name.toLowerCase()
                                      );
                                      if (mh && ms) {
                                        const mp =
                                          mh.poses.find(
                                            (p) => p.name.toLowerCase() === "heroic"
                                          ) ?? null;
                                        loadSkinOnActiveActor(mh.name, ms, mp, ms.variants?.[0]);
                                      }
                                    }
                                  )
                                }
                                className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-[11px] text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white disabled:opacity-50 disabled:active:scale-100"
                              >
                                <span className="truncate">
                                  {cSkin.name}
                                  {cSkin.isMythic ? " ★" : ""}
                                </span>
                                <span className="ml-2 flex shrink-0 items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                                  {isThisStreaming ? (
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Download className="h-2.5 w-2.5" aria-hidden="true" />
                                  )}
                                  Stream
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : localLibraryLoading ? (
            <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center text-zinc-400">
              Scanning local OW2 extracts...
            </div>
          ) : filteredLocal.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-3 text-zinc-400">
              <div>No matching extracted heroes found.</div>
              <div className="text-[11px] text-zinc-500">
                Switch to <span className="text-sky-300">All OW2</span> above to stream any skin on
                demand, or configure your library folder in Settings.
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredLocal.map((hero) => {
                const defaultPose =
                  hero.poses.find((p) => p.name.toLowerCase() === "heroic") ?? null;
                const isExpanded = q.length > 0 || Boolean(expandedLocalHeroIds[hero.id]);
                const isActiveHero =
                  activeActor?.heroName.toLowerCase() === hero.name.toLowerCase();
                return (
                  <div
                    key={hero.id}
                    className={`rounded-xl border transition-[border-color,background-color] duration-150 ${
                      isActiveHero
                        ? "border-white/20 bg-white/[0.05]"
                        : "border-white/10 bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 p-2">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedLocalHeroIds((prev) => ({
                            ...prev,
                            [hero.id]: !isExpanded,
                          }))
                        }
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left transition-[opacity,transform] duration-150 ease-out active:scale-[0.96]"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">
                            {hero.name}
                          </div>
                          <div className="text-[10px] tabular-nums text-zinc-400">
                            {hero.skins.length} {hero.skins.length === 1 ? "skin" : "skins"} ·{" "}
                            {hero.poses.length} {hero.poses.length === 1 ? "pose" : "poses"}
                          </div>
                        </div>
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="space-y-1 border-t border-white/10 p-1.5">
                        {hero.skins.map((skin) => {
                          const variants = skin.variants && skin.variants.length > 0 ? skin.variants : null;
                          const activeVariant =
                            variants?.find(
                              (v) =>
                                activeActor?.entityPath === v.entityPath &&
                                (activeActor?.omitCockpit ?? false) === v.omitCockpit
                            ) ?? null;
                          const isLoaded = variants
                            ? Boolean(activeVariant)
                            : activeActor?.entityPath === skin.entityPath;
                          const thumbKey = makeSkinThumbKey(
                            hero.name,
                            skin.name,
                            variants?.[0]?.id ?? null
                          );
                          const showCategory =
                            skin.category &&
                            skin.category.toLowerCase() !== skin.name.toLowerCase();
                          return (
                            <div
                              key={skin.id}
                              className={`rounded-lg transition-colors ${
                                isLoaded ? "bg-white/12" : "hover:bg-white/[0.06]"
                              }`}
                            >
                              <div className="group relative flex items-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    loadSkinOnActiveActor(hero.name, skin, defaultPose, variants?.[0])
                                  }
                                  className={`flex min-w-0 flex-1 items-center justify-between px-2 py-1 text-left text-[11px] transition-[color,transform] duration-150 ease-out active:scale-[0.96] ${
                                    isLoaded ? "font-medium text-white" : "text-zinc-300"
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <SkinThumb
                                      assetServerUrl={assetServerUrl}
                                      libraryPath={config.libraryPath}
                                      thumbKey={thumbKey}
                                      thumbRevision={thumbRevision}
                                      label={skin.name}
                                    />
                                    <span className="truncate">
                                      {skin.name}
                                      {skin.isMythic ? " ★" : ""}
                                    </span>
                                  </span>
                                  {showCategory && (
                                    <span className="ml-2 shrink-0 text-[10px] text-zinc-500 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0">
                                      {skin.category}
                                    </span>
                                  )}
                                </button>
                                <div className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center">
                                  <button
                                    type="button"
                                    title={`Insert ${hero.name} (${skin.name}) into scene`}
                                    aria-label={`Insert ${hero.name} ${skin.name} into scene`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      spawnActor(hero.name, skin, defaultPose, variants?.[0]);
                                    }}
                                    className="pointer-events-none flex h-6 w-6 items-center justify-center rounded-md text-white/40 opacity-0 transition-[opacity,color,transform] duration-150 ease-out group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:text-white hover:text-white active:scale-[0.96]"
                                  >
                                    <ArrowRightToLine className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>

                              {variants && variants.length > 1 && (
                                <div className="flex flex-wrap gap-1 px-2 pb-1.5 pl-11">
                                  {variants.map((variant) => {
                                    const variantActive =
                                      activeActor?.entityPath === variant.entityPath &&
                                      (activeActor?.omitCockpit ?? false) === variant.omitCockpit;
                                    return (
                                      <div
                                        key={variant.id}
                                        className={`inline-flex items-center overflow-hidden rounded border text-[10px] ${
                                          variantActive
                                            ? "border-sky-400/50 bg-sky-400/20 text-white"
                                            : "border-white/10 bg-black/30 text-zinc-400"
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            loadSkinOnActiveActor(
                                              hero.name,
                                              skin,
                                              defaultPose,
                                              variant
                                            )
                                          }
                                          className="px-1.5 py-0.5 transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:text-white"
                                        >
                                          {variant.label}
                                        </button>
                                        <button
                                          type="button"
                                          title={`Stage ${variant.label} as separate actor`}
                                          aria-label={`Stage ${variant.label} as separate actor`}
                                          onClick={() =>
                                            spawnActor(hero.name, skin, defaultPose, variant)
                                          }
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
                    )}
                  </div>
                );
              })}
            </div>
          )}
            </>
          )}
        </div>
      );
    }

    if (id === "outliner") {
      return <SceneObjectsPanel />;
    }

    if (id === "posing") {
      return <StudioPosingPanel />;
    }

    if (id === "capture") {
      const exp = config.export;
      const resolutions: Array<{ id: ExportResolutionPreset; label: string }> = [
        { id: "viewport", label: "Viewport" },
        { id: "1080p", label: "1080p" },
        { id: "1440p", label: "1440p" },
        { id: "4k", label: "4K" },
      ];
      const formats: Array<{ id: ExportImageFormat; label: string }> = [
        { id: "png", label: "PNG" },
        { id: "webp", label: "WebP" },
        { id: "jpg", label: "JPG" },
      ];

      return (
        <div className="space-y-2.5 text-xs">
          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Resolution
            </div>
            <div className="grid grid-cols-4 gap-1">
              {resolutions.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => void updateExportSettings({ resolution: r.id })}
                  className={`rounded-lg border py-1 text-[11px] font-medium tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                    exp.resolution === r.id
                      ? "border-white/30 bg-white/15 text-white"
                      : "border-white/10 bg-black/30 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Format
              </div>
              <div className="grid grid-cols-3 gap-1">
                {formats.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => void updateExportSettings({ format: f.id })}
                    className={`rounded-lg border py-1 text-[10px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      exp.format === f.id
                        ? "border-white/30 bg-white/15 text-white"
                        : "border-white/10 bg-black/30 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {exp.format !== "png" && (
              <label className="space-y-1">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Quality</span>
                  <span className="tabular-nums text-zinc-200">{exp.quality}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={exp.quality}
                  onChange={(e) =>
                    void updateExportSettings({ quality: Number(e.target.value) })
                  }
                  className="w-full accent-sky-400"
                />
              </label>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5 text-[11px] text-zinc-200">
            <span>Transparent Cutout Background</span>
            <input
              type="checkbox"
              checked={exp.transparentBg}
              disabled={exp.format === "jpg"}
              onChange={(e) =>
                void updateExportSettings({ transparentBg: e.target.checked })
              }
            />
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-zinc-400">
              <span>Output Folder (blank = Save As dialog)</span>
              <button
                type="button"
                onClick={() => void browseAndApplyPath("captures")}
                className="text-sky-300 transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:underline"
              >
                Browse
              </button>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1 font-mono text-[10px] text-zinc-300">
              <span className="min-w-0 flex-1 truncate">
                {exp.outputDir || "Prompt every capture"}
              </span>
              {exp.outputDir && (
                <button
                  type="button"
                  onClick={() => void updateExportSettings({ outputDir: "" })}
                  className="text-zinc-500 transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {lastCaptureMsg && (
            <div className="break-all rounded-xl border border-white/10 bg-black/40 p-2 text-[10px] text-zinc-300">
              {lastCaptureMsg}
            </div>
          )}
        </div>
      );
    }

    if (id === "camera") {
      return <CameraOpticsPanel />;
    }

    if (id === "lighting") {
      return <LightingStagePanel />;
    }

    if (id === "shaders") {
      return <PostProcessingPanel />;
    }

    if (id === "perf") {
      return <PerformancePanel />;
    }

    return null;
  };

  const renderWindowFooter = (id: ToolWindowId) => {
    if (id !== "capture") return null;
    return (
      <Button
        size="sm"
        variant="primary"
        isDisabled={captureBusy}
        onPress={triggerCapture}
        className="w-full transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
      >
        {captureBusy ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Rendering...
          </>
        ) : (
          <>
            <Camera className="h-3.5 w-3.5" aria-hidden="true" /> Capture Studio Photo (F12)
          </>
        )}
      </Button>
    );
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#07090f]">
      {/* Live WebGPU 3D Viewport */}
      <StudioViewport />
      <FramingOverlay />

      {/* Non-overlapping Flex Chrome Layer */}
      {!uiHidden && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between gap-2.5 p-2.5">
          {/* Top Blender-Style Slim Command Bar */}
          <header className="pointer-events-auto relative z-10 winton-glass winton-glass-topbar flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-1 min-[1860px]:grid min-[1860px]:grid-cols-[1fr_auto_1fr] min-[1860px]:items-center">
            <div className="flex items-center gap-2 min-[1860px]:justify-self-start">
              <span className="flex items-center gap-1.5 px-1.5 text-sm font-semibold text-white">
                <WintonLogo variant="minimal" className="h-[15px] w-auto shrink-0 text-white" />
                Winton
              </span>

              <button
                ref={fileBtnRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={Boolean(fileMenuPos)}
                onClick={() => {
                  if (fileMenuPos) {
                    setFileMenuPos(null);
                    return;
                  }
                  const rect = fileBtnRef.current?.getBoundingClientRect();
                  setFileMenuPos({
                    x: rect ? Math.max(8, Math.min(window.innerWidth - 220, rect.left)) : 120,
                    y: rect ? rect.bottom + 6 : 48,
                  });
                }}
                className={`winton-btn-glass h-7 px-2.5 text-[11px] font-medium ${
                  fileMenuPos ? "border-white/25 bg-white/15 text-white" : ""
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>File</span>
                <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setScreen("library")}
                className="winton-btn-glass h-7 px-2.5 text-[11px] font-medium"
              >
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Library</span>
              </button>
            </div>

            {/* Center: Transform Tools + Shading Modes */}
            <div className="flex flex-wrap items-center justify-center gap-2 min-[1860px]:justify-self-center">
              <div className="flex items-center rounded-xl border border-white/10 bg-black/40 p-1">
                {(
                  [
                    { id: "select", icon: MousePointer, title: "Select (Q)" },
                    { id: "translate", icon: Move, title: "Move (G)" },
                    { id: "rotate", icon: RotateCw, title: "Rotate (R)" },
                    { id: "scale", icon: Maximize2, title: "Scale (S)" },
                  ] as Array<{ id: TransformMode; icon: typeof Move; title: string }>
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      title={t.title}
                      aria-label={t.title}
                      onClick={() => setTransformMode(t.id)}
                      className={`rounded-lg p-1.5 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                        transformMode === t.id
                          ? "bg-white/15 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  );
                })}
                <button
                  type="button"
                  title="Pose Skeleton Rig (P)"
                  aria-label="Pose Skeleton Rig (P)"
                  aria-pressed={poseMode}
                  onClick={() => {
                    const nextPose = !poseMode;
                    setPoseMode(nextPose);
                    if (nextPose && !windows.posing.open) {
                      toggleWindow("posing");
                    }
                  }}
                  className={`ml-0.5 flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-[background-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.96] ${
                    poseMode
                      ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                  Pose
                </button>
              </div>

              <div className="flex items-center rounded-xl border border-white/10 bg-black/40 p-1">
                {SHADING_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setShadingMode(m.id)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      shadingMode === m.id
                        ? "bg-white/15 text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right: Draggable Window Launchers + Capture + Theme */}
            <div className="flex flex-wrap items-center justify-end gap-1 min-[1860px]:flex-nowrap min-[1860px]:justify-self-end">
              {WINDOW_BUTTONS.map((btn) => {
                const Icon = btn.icon;
                const isOpen = windows[btn.id].open;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    title={btn.title ?? btn.label}
                    aria-label={btn.title ?? btn.label}
                    aria-pressed={isOpen}
                    onClick={() => toggleWindow(btn.id)}
                    className={`flex items-center gap-1 rounded-xl border px-1.5 py-1 text-[11px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      isOpen
                        ? "border-white/25 bg-white/15 text-white"
                        : "border-white/10 bg-black/30 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="hidden min-[1860px]:inline">{btn.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => toggleWindow("capture")}
                title="Studio Capture & Presets"
                aria-label="Studio Capture & Presets"
                aria-pressed={windows.capture.open}
                className={`flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  windows.capture.open
                    ? "border-sky-400/60 bg-sky-500/25 text-white"
                    : "border-sky-400/30 bg-sky-500/15 text-sky-200 hover:border-sky-400/60 hover:bg-sky-500/25"
                }`}
              >
                <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden min-[1860px]:inline">Capture</span>
              </button>

              <button
                type="button"
                onClick={() => openSettings("appearance")}
                title="Preferences (Ctrl+,)"
                aria-label="Preferences (Ctrl+,)"
                className="winton-btn-glass px-2 py-1 text-[11px] font-medium"
              >
                <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden min-[1860px]:inline">Settings</span>
              </button>
            </div>
          </header>

          {/* Middle Row: Left Dock | Open 3D Canvas | Right Dock + Axis Gizmo */}
          <div className="flex min-h-0 flex-1 items-start justify-between gap-2.5">
            {/* Left Docked Rail */}
            <div className="pointer-events-none -m-12 flex max-h-[calc(100%+6rem)] flex-col gap-2.5 overflow-y-auto p-12 winton-scroll">
              {leftDocked.map((w) => (
                <FloatingWindow key={w.id} win={w} footer={renderWindowFooter(w.id)}>
                  {renderWindowBody(w.id)}
                </FloatingWindow>
              ))}
            </div>

            {/* Right Side: Axis Gizmo + Right Docked Rail */}
            <div className="pointer-events-none -m-12 flex max-h-[calc(100%+6rem)] flex-col items-end gap-2.5 overflow-y-auto p-12 winton-scroll">
              <div
                style={{
                  "--winton-grad-angle": "218deg",
                  "--winton-grad-s1": "12%",
                  "--winton-grad-s2": "58%",
                  "--winton-grad-s3": "108%",
                } as CSSProperties}
                className="winton-glass pointer-events-auto flex shrink-0 flex-col items-center gap-1.5 rounded-2xl px-2.5 py-2"
              >
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => triggerAxisPreset("side")}
                    className="h-6 w-6 rounded-full bg-rose-500/80 text-[10px] font-bold text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-400"
                    title="Side View (3)"
                    aria-label="Side View (3)"
                  >
                    X
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerAxisPreset("top")}
                    className="h-6 w-6 rounded-full bg-emerald-500/80 text-[10px] font-bold text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-emerald-400"
                    title="Top View (7)"
                    aria-label="Top View (7)"
                  >
                    Y
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerAxisPreset("front")}
                    className="h-6 w-6 rounded-full bg-sky-500/80 text-[10px] font-bold text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-sky-400"
                    title="Front View (1)"
                    aria-label="Front View (1)"
                  >
                    Z
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => triggerAxisPreset("reset")}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10"
                >
                  Reset (R)
                </button>
              </div>

              {rightDocked.map((w) => (
                <FloatingWindow key={w.id} win={w} footer={renderWindowFooter(w.id)}>
                  {renderWindowBody(w.id)}
                </FloatingWindow>
              ))}
            </div>
          </div>

          {/* Footer Disclaimer */}
          <footer className="flex shrink-0 items-center text-[10px] text-zinc-500">
            <span>
              Winton · Non-commercial fan-project studio · Overwatch 2 assets belong to Blizzard
              Entertainment
            </span>
          </footer>
        </div>
      )}

      {/* Unpinned / Floating Windows */}
      {!uiHidden &&
        floatingWins.map((w) => (
          <FloatingWindow key={w.id} win={w} footer={renderWindowFooter(w.id)}>
            {renderWindowBody(w.id)}
          </FloatingWindow>
        ))}

      {!uiHidden && <SceneObjectInspector />}

      {fileMenuPos &&
        createPortal(
          <div
            ref={fileMenuRef}
            role="menu"
            aria-label="Scene file actions"
            style={{
              left: fileMenuPos.x,
              top: fileMenuPos.y,
              "--winton-grad-angle": "132deg",
              "--winton-grad-s1": "8%",
              "--winton-grad-s2": "52%",
              "--winton-grad-s3": "104%",
            } as CSSProperties}
            className="winton-glass-elevated winton-fresnel-ring fixed z-[9999] w-56 rounded-xl"
          >
            <div className="overflow-hidden rounded-[inherit] p-1 space-y-0.5 text-[11px] text-zinc-200">
              <div className="truncate px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-zinc-400">
                {sceneFileDisplayName(getCurrentScenePath()) ?? "Scene File"}
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSaveScene(false)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Save className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  <span>Save Scene</span>
                </span>
                <span className="text-[10px] text-zinc-500">Ctrl+S</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSaveScene(true)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
                  <span>Save Scene As...</span>
                </span>
                <span className="text-[10px] text-zinc-500">Ctrl+Shift+S</span>
              </button>
              <div className="my-0.5 border-t border-white/10" />
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleLoadScene()}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Load Scene...</span>
                </span>
                <span className="text-[10px] text-zinc-500">Ctrl+O</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      {sceneToast && !captureToastVisible && (
        <div
          role="status"
          aria-live="polite"
          style={{
            "--winton-grad-angle": "105deg",
            "--winton-grad-s1": "10%",
            "--winton-grad-s2": "54%",
            "--winton-grad-s3": "104%",
          } as CSSProperties}
          className={`winton-glass-elevated winton-fresnel-ring fixed bottom-10 left-1/2 z-[120] flex max-w-[min(92vw,34rem)] -translate-x-1/2 items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs shadow-2xl ${
            sceneToast.isError ? "text-rose-200" : "text-zinc-100"
          }`}
        >
          <FileText
            className={`h-3.5 w-3.5 shrink-0 ${
              sceneToast.isError ? "text-rose-300" : "text-sky-300"
            }`}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate">{sceneToast.msg}</span>
          <button
            type="button"
            aria-label="Dismiss scene notification"
            onClick={() => setSceneToast(null)}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}

      {captureToastVisible && lastCaptureMsg && (
        <div
          role="status"
          aria-live="polite"
          style={{
            "--winton-grad-angle": "105deg",
            "--winton-grad-s1": "10%",
            "--winton-grad-s2": "54%",
            "--winton-grad-s3": "104%",
          } as CSSProperties}
          className={`winton-glass-elevated winton-fresnel-ring fixed bottom-10 left-1/2 z-[120] flex max-w-[min(92vw,34rem)] -translate-x-1/2 items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs shadow-2xl ${
            lastCaptureMsg.startsWith("Save error:") || lastCaptureMsg.startsWith("Capture failed:")
              ? "text-rose-200"
              : "text-zinc-100"
          }`}
        >
          {captureBusy ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" aria-hidden="true" />
          ) : (
            <Camera
              className={`h-3.5 w-3.5 shrink-0 ${
                lastCaptureMsg.startsWith("Save error:") ||
                lastCaptureMsg.startsWith("Capture failed:")
                  ? "text-rose-300"
                  : "text-emerald-300"
              }`}
              aria-hidden="true"
            />
          )}
          <span className="min-w-0 flex-1 truncate">{lastCaptureMsg}</span>
          {!windows.capture.open && (
            <button
              type="button"
              onClick={() => toggleWindow("capture")}
              className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-sky-200 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/20 hover:text-white"
            >
              Settings
            </button>
          )}
          {!captureBusy && (
            <button
              type="button"
              aria-label="Dismiss capture notification"
              onClick={() => setCaptureToastVisible(false)}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {uiHidden && (
        <div className="pointer-events-none fixed right-3 bottom-2 z-30 text-[10px] text-zinc-500">
          Press H to show UI
        </div>
      )}
    </div>
  );
}
