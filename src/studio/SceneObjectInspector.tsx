import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Box,
  Camera,
  Eye,
  EyeOff,
  Folder,
  Lightbulb,
  Move,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useSceneObjectsStore } from "../stores/useSceneObjectsStore";
import { useWintonStore } from "../stores/useWintonStore";
import type { CameraProjection, SceneLightType } from "../types";
import { CollapsibleSection } from "./CollapsibleSection";

const LIGHT_TYPES: Array<{ id: SceneLightType; label: string }> = [
  { id: "point", label: "Point" },
  { id: "spot", label: "Spot" },
  { id: "sun", label: "Sun" },
  { id: "area", label: "Area" },
];

const TEMP_SWATCHES = [
  { label: "Warm", hex: "#ffd4a3" },
  { label: "Neutral", hex: "#ffffff" },
  { label: "Cool", hex: "#cfe4ff" },
];

const CAMERA_PRIMES = [24, 35, 50, 85, 135] as const;

function Vec3Row({
  label,
  value,
  step = 0.05,
  onChange,
}: {
  label: string;
  value: [number, number, number];
  step?: number;
  onChange: (next: [number, number, number]) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
        {label}
      </div>
      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
        {(["X", "Y", "Z"] as const).map((axis, idx) => (
          <label
            key={axis}
            className="flex items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2 py-1"
          >
            <span className="text-zinc-500">{axis}</span>
            <input
              type="number"
              step={step}
              value={Number(value[idx].toFixed(2))}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                const next: [number, number, number] = [...value] as [number, number, number];
                next[idx] = v;
                onChange(next);
              }}
              className="w-12 bg-transparent text-right tabular-nums text-zinc-200 outline-none"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

/** Contextual floating inspector showing type-specific settings for the clicked scene object. */
export function SceneObjectInspector() {
  const outlinerWin = useWintonStore((s) => s.windows.outliner);
  const actors = useWintonStore((s) => s.actors);
  const localLibrary = useWintonStore((s) => s.localLibrary);
  const loadSkinOnActiveActor = useWintonStore((s) => s.loadSkinOnActiveActor);
  const updateActorMaterial = useWintonStore((s) => s.updateActorMaterial);
  const updateActorTransform = useWintonStore((s) => s.updateActorTransform);
  const resetActorTransform = useWintonStore((s) => s.resetActorTransform);
  const toggleActorPart = useWintonStore((s) => s.toggleActorPart);
  const soloActorPart = useWintonStore((s) => s.soloActorPart);
  const setPoseMode = useWintonStore((s) => s.setPoseMode);
  const setTransformMode = useWintonStore((s) => s.setTransformMode);

  const groups = useSceneObjectsStore((s) => s.groups);
  const lights = useSceneObjectsStore((s) => s.lights);
  const cameras = useSceneObjectsStore((s) => s.cameras);
  const actorGroupMap = useSceneObjectsStore((s) => s.actorGroupMap);
  const selectedObject = useSceneObjectsStore((s) => s.selectedObject);
  const inspectorOpen = useSceneObjectsStore((s) => s.inspectorOpen);
  const closeInspector = useSceneObjectsStore((s) => s.closeInspector);
  const assignActorToGroup = useSceneObjectsStore((s) => s.assignActorToGroup);
  const renameGroup = useSceneObjectsStore((s) => s.renameGroup);
  const toggleGroupVisible = useSceneObjectsStore((s) => s.toggleGroupVisible);
  const deleteGroup = useSceneObjectsStore((s) => s.deleteGroup);
  const addLight = useSceneObjectsStore((s) => s.addLight);
  const updateLight = useSceneObjectsStore((s) => s.updateLight);
  const removeLight = useSceneObjectsStore((s) => s.removeLight);
  const addCamera = useSceneObjectsStore((s) => s.addCamera);
  const updateCamera = useSceneObjectsStore((s) => s.updateCamera);
  const removeCamera = useSceneObjectsStore((s) => s.removeCamera);

  const asideRef = useRef<HTMLElement | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [panelSize, setPanelSize] = useState<{ width: number; height: number | null }>({
    width: 312,
    height: null,
  });
  const dragStartRef = useRef<{ px: number; py: number; sx: number; sy: number } | null>(null);
  const resizeStartRef = useRef<{ px: number; py: number; w: number; h: number } | null>(null);

  useEffect(() => {
    if (!inspectorOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") closeInspector();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectorOpen, closeInspector]);

  useEffect(() => {
    setDragOffset(null);
  }, [outlinerWin.pinned, outlinerWin.x, outlinerWin.y, outlinerWin.width]);

  if (!inspectorOpen || !selectedObject) return null;

  const actor =
    selectedObject.kind === "actor"
      ? actors.find((a) => a.id === selectedObject.id) ?? null
      : null;
  const light =
    selectedObject.kind === "light"
      ? lights.find((l) => l.id === selectedObject.id) ?? null
      : null;
  const cameraObj =
    selectedObject.kind === "camera"
      ? cameras.find((c) => c.id === selectedObject.id) ?? null
      : null;
  const groupObj =
    selectedObject.kind === "group"
      ? groups.find((g) => g.id === selectedObject.id) ?? null
      : null;

  if (!actor && !light && !cameraObj && !groupObj) return null;

  const panelW = panelSize.width;
  const defaultAnchor = (() => {
    const winW = typeof window !== "undefined" ? window.innerWidth : 1440;
    const winH = typeof window !== "undefined" ? window.innerHeight : 900;
    const margin = 16;
    if (outlinerWin.pinned === "right") {
      return {
        x: Math.max(margin, winW - outlinerWin.width - panelW - 28),
        y: Math.min(winH - 440, 72),
      };
    }
    if (outlinerWin.pinned === "left") {
      return {
        x: Math.min(winW - panelW - margin, outlinerWin.width + 28),
        y: Math.min(winH - 440, 72),
      };
    }
    const rightSpace = winW - (outlinerWin.x + outlinerWin.width + 14);
    const x =
      rightSpace >= panelW
        ? outlinerWin.x + outlinerWin.width + 14
        : Math.max(margin, outlinerWin.x - panelW - 14);
    return {
      x: Math.max(margin, Math.min(winW - panelW - margin, x)),
      y: Math.max(60, Math.min(winH - 360, outlinerWin.y)),
    };
  })();

  const posX = dragOffset?.x ?? defaultAnchor.x;
  const posY = dragOffset?.y ?? defaultAnchor.y;

  const onHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    dragStartRef.current = { px: e.clientX, py: e.clientY, sx: posX, sy: posY };
    const onMove = (moveEv: PointerEvent) => {
      if (!dragStartRef.current) return;
      const nx = Math.max(
        8,
        Math.min(window.innerWidth - panelW - 8, dragStartRef.current.sx + (moveEv.clientX - dragStartRef.current.px))
      );
      const ny = Math.max(
        58,
        Math.min(window.innerHeight - 120, dragStartRef.current.sy + (moveEv.clientY - dragStartRef.current.py))
      );
      setDragOffset({ x: nx, y: ny });
    };
    const onUp = () => {
      dragStartRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = asideRef.current?.getBoundingClientRect();
    resizeStartRef.current = {
      px: e.clientX,
      py: e.clientY,
      w: rect ? Math.round(rect.width) : panelSize.width,
      h: rect ? Math.round(rect.height) : panelSize.height ?? 460,
    };
    const onMove = (moveEv: PointerEvent) => {
      if (!resizeStartRef.current) return;
      const dw = moveEv.clientX - resizeStartRef.current.px;
      const dh = moveEv.clientY - resizeStartRef.current.py;
      setPanelSize({
        width: Math.max(270, Math.min(540, resizeStartRef.current.w + dw)),
        height: Math.max(220, Math.min(window.innerHeight - 100, resizeStartRef.current.h + dh)),
      });
    };
    const onUp = () => {
      resizeStartRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const activeActorObj = actor ?? actors[0];
  const heroEntry = actor
    ? localLibrary?.heroes.find((h) => h.name.toLowerCase() === actor.heroName.toLowerCase())
    : undefined;
  const skinEntry = heroEntry?.skins.find(
    (s) => s.name.toLowerCase() === actor?.skinName.toLowerCase()
  );
  const skinVariants = skinEntry?.variants;
  const selectedPart =
    actor && selectedObject.kind === "actor" && selectedObject.partId
      ? actor.parts.find((p) => p.id === selectedObject.partId) ?? null
      : null;

  return (
    <aside
      ref={asideRef}
      aria-label="Object Properties"
      style={{
        left: posX,
        top: posY,
        width: panelW,
        height: panelSize.height ?? undefined,
        "--winton-grad-angle": "138deg",
        "--winton-grad-s1": "24%",
        "--winton-grad-s2": "68%",
        "--winton-grad-s3": "118%",
      } as CSSProperties}
      className="winton-glass-elevated winton-fresnel-ring fixed z-40 flex max-h-[calc(100vh-7rem)] flex-col rounded-2xl"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[inherit]">
        {/* Header */}
        <div
          onPointerDown={onHeaderPointerDown}
          className="flex cursor-grab items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2 active:cursor-grabbing select-none"
        >
          <div className="flex min-w-0 items-center gap-2">
            {actor && <Box className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />}
            {light && (
              <Lightbulb
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: light.color }}
                aria-hidden="true"
              />
            )}
            {cameraObj && (
              <Camera className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
            )}
            {groupObj && <Folder className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />}
            <h3 className="truncate text-xs font-semibold text-zinc-100 text-balance">
              {actor
                ? `${actor.heroName} · Material & Object`
                : light
                  ? `${light.name} · Light Settings`
                  : cameraObj
                    ? `${cameraObj.name} · Camera Settings`
                    : `${groupObj?.name ?? "Collection"} · Group`}
            </h3>
          </div>

          <button
            type="button"
            title="Close Object Properties (Esc)"
            aria-label="Close Object Properties"
            onClick={closeInspector}
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-200"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs text-zinc-200 winton-scroll">
          {/* TYPE A: ACTOR / MESH + MATERIAL TWEAKS */}
          {actor && (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-white">
                      {actor.heroName} · {actor.skinName}
                    </div>
                    <div className="truncate text-[10px] text-zinc-400">{actor.poseName}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPoseMode(false);
                      setTransformMode("translate");
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-zinc-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/12"
                  >
                    <Move className="h-3 w-3" aria-hidden="true" />
                    Move (G)
                  </button>
                </div>

                {selectedPart && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-[10px]">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-sky-100">{selectedPart.label}</div>
                      {selectedPart.shaderKind && (
                        <div className="text-[9px] text-sky-300/80">{selectedPart.shaderKind}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => soloActorPart(actor.id, selectedPart.id)}
                        className="rounded border border-sky-300/30 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-sky-400/20"
                      >
                        Solo
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActorPart(actor.id, selectedPart.id)}
                        className="rounded p-1 text-sky-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10"
                        aria-label={selectedPart.visible ? "Hide part" : "Show part"}
                      >
                        {selectedPart.visible ? (
                          <Eye className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {groups.length > 0 && (
                  <label className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-zinc-400">Collection</span>
                    <select
                      value={actorGroupMap[actor.id] ?? ""}
                      onChange={(e) => assignActorToGroup(actor.id, e.target.value || null)}
                      className="rounded-lg border border-white/15 bg-black/50 px-2 py-1 text-[11px] text-zinc-200 outline-none"
                    >
                      <option value="">Scene Collection</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {/* Material Tweaks */}
              <CollapsibleSection
                title="Material Tweaks"
                defaultOpen={false}
                headerRight={
                  <button
                    type="button"
                    onClick={() =>
                      updateActorMaterial(actor.id, {
                        roughnessScale: 1,
                        metalnessBias: 0,
                        skinSss: 1,
                        hairSheen: 0.7,
                        emissiveBoost: 1,
                        detailNormal: 1,
                        hairDyeOverride: false,
                      })
                    }
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                    Reset
                  </button>
                }
                bodyClassName="space-y-2.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
              >
                {[
                  { label: "Roughness Scale", key: "roughnessScale" as const, min: 0.2, max: 2, step: 0.05, val: actor.materialTweaks.roughnessScale, fmt: (v: number) => `${v.toFixed(2)}×` },
                  { label: "Metalness Bias", key: "metalnessBias" as const, min: -0.5, max: 0.8, step: 0.05, val: actor.materialTweaks.metalnessBias, fmt: (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}` },
                  { label: "Skin SSS Scatter", key: "skinSss" as const, min: 0, max: 2, step: 0.05, val: actor.materialTweaks.skinSss, fmt: (v: number) => `${Math.round(v * 100)}%` },
                  { label: "Hair Sheen", key: "hairSheen" as const, min: 0, max: 1.5, step: 0.05, val: actor.materialTweaks.hairSheen, fmt: (v: number) => `${Math.round(v * 100)}%` },
                  { label: "Emissive / Glow", key: "emissiveBoost" as const, min: 0, max: 3, step: 0.05, val: actor.materialTweaks.emissiveBoost, fmt: (v: number) => `${v.toFixed(2)}×` },
                  { label: "Detail Normal", key: "detailNormal" as const, min: 0, max: 2.5, step: 0.05, val: actor.materialTweaks.detailNormal, fmt: (v: number) => `${v.toFixed(2)}×` },
                ].map((s) => (
                  <label key={s.key} className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>{s.label}</span>
                      <span className="tabular-nums text-zinc-400">{s.fmt(s.val)}</span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={s.val}
                      onChange={(e) =>
                        updateActorMaterial(actor.id, { [s.key]: Number(e.target.value) })
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                ))}

                <div className="flex items-center justify-between pt-0.5 text-[11px]">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={actor.materialTweaks.hairDyeOverride}
                      onChange={(e) =>
                        updateActorMaterial(actor.id, { hairDyeOverride: e.target.checked })
                      }
                    />
                    <span>Override Hair Dye</span>
                  </label>
                  <input
                    type="color"
                    value={actor.materialTweaks.hairDyePrimary}
                    onChange={(e) =>
                      updateActorMaterial(actor.id, {
                        hairDyePrimary: e.target.value,
                        hairDyeOverride: true,
                      })
                    }
                    className="h-6 w-10 cursor-pointer rounded border border-white/20 bg-transparent"
                  />
                </div>
              </CollapsibleSection>

              {/* Variants */}
              {heroEntry && skinEntry && skinVariants && skinVariants.length > 1 && (
                <CollapsibleSection
                  title="Edit Styles / Variants"
                  badge={skinVariants.length}
                  defaultOpen={false}
                  bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
                >
                  <div className="flex flex-wrap gap-1">
                    {skinVariants.map((variant) => {
                      const isSel =
                        actor.entityPath === variant.entityPath &&
                        (actor.omitCockpit ?? false) === variant.omitCockpit;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() =>
                            loadSkinOnActiveActor(heroEntry.name, skinEntry, undefined, variant)
                          }
                          className={`rounded-md border px-2 py-0.5 text-[10px] transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                            isSel
                              ? "border-sky-400/50 bg-sky-400/20 font-medium text-white"
                              : "border-white/10 bg-black/30 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {variant.label}
                        </button>
                      );
                    })}
                  </div>
                </CollapsibleSection>
              )}

              {/* Stage Transform */}
              <CollapsibleSection
                title="Stage Transform"
                defaultOpen={false}
                headerRight={
                  <button
                    type="button"
                    onClick={() => resetActorTransform(actor.id)}
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                    Reset
                  </button>
                }
              >
                <Vec3Row
                  label="Location"
                  value={actor.position}
                  onChange={(next) => updateActorTransform(actor.id, { position: next })}
                />

                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <label className="flex items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2 py-1">
                    <span className="text-zinc-500">Rot Y°</span>
                    <input
                      type="number"
                      step={5}
                      value={Math.round((actor.rotationY * 180) / Math.PI)}
                      onChange={(e) => {
                        const deg = Number(e.target.value) || 0;
                        updateActorTransform(actor.id, { rotationY: (deg * Math.PI) / 180 });
                      }}
                      className="w-12 bg-transparent text-right tabular-nums text-zinc-200 outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2 py-1">
                    <span className="text-zinc-500">Scale</span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.1}
                      max={4}
                      value={Number(actor.scale.toFixed(2))}
                      onChange={(e) => {
                        const s = Math.max(0.1, Math.min(4, Number(e.target.value) || 1));
                        updateActorTransform(actor.id, { scale: s });
                      }}
                      className="w-12 bg-transparent text-right tabular-nums text-zinc-200 outline-none"
                    />
                  </label>
                </div>
              </CollapsibleSection>
            </>
          )}

          {/* TYPE B: LIGHT SETTINGS */}
          {light && (
            <>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={light.name}
                  onChange={(e) => updateLight(light.id, { name: e.target.value })}
                  aria-label="Light name"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1 text-[11px] font-medium text-white outline-none focus:border-sky-400/50"
                />
                <button
                  type="button"
                  onClick={() => updateLight(light.id, { visible: !light.visible })}
                  aria-label={light.visible ? "Turn off light" : "Turn on light"}
                  className={`rounded-lg border px-2 py-1 text-[10px] transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                    light.visible
                      ? "border-sky-400/35 bg-sky-500/15 text-sky-200"
                      : "border-white/10 bg-black/30 text-zinc-400"
                  }`}
                >
                  {light.visible ? "On" : "Off"}
                </button>
                <button
                  type="button"
                  onClick={() => removeLight(light.id)}
                  aria-label="Delete light"
                  className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {groups.length > 0 && (
                <label className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-400">Collection</span>
                  <select
                    value={light.groupId ?? ""}
                    onChange={(e) => updateLight(light.id, { groupId: e.target.value || null })}
                    className="rounded-lg border border-white/15 bg-black/50 px-2 py-1 text-[11px] text-zinc-200 outline-none"
                  >
                    <option value="">Scene Collection</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Light Type Switcher */}
              <CollapsibleSection
                title="Light Type"
                badge={light.lightType}
                defaultOpen={false}
                bodyClassName="space-y-1 border-t border-white/10 px-2.5 pb-2.5 pt-2"
              >
                <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-black/35 p-1">
                  {LIGHT_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => updateLight(light.id, { lightType: t.id })}
                      className={`rounded-lg py-1 text-[10px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                        light.lightType === t.id
                          ? "bg-white/15 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </CollapsibleSection>

              {/* Color & Intensity */}
              <CollapsibleSection
                title="Color & Intensity"
                badge={light.intensity.toFixed(1)}
                defaultOpen={false}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-300">Color</span>
                  <div className="flex items-center gap-1.5">
                    {TEMP_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        title={sw.label}
                        aria-label={`${sw.label} light temperature`}
                        onClick={() => updateLight(light.id, { color: sw.hex })}
                        style={{ backgroundColor: sw.hex }}
                        className="h-4 w-4 rounded-full border border-white/25 transition-transform duration-150 ease-out active:scale-[0.96] hover:scale-110"
                      />
                    ))}
                    <input
                      type="color"
                      value={light.color}
                      onChange={(e) => updateLight(light.id, { color: e.target.value })}
                      className="h-6 w-9 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                  </div>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span>Intensity</span>
                    <span className="tabular-nums text-zinc-400">
                      {light.intensity.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={15}
                    step={0.1}
                    value={light.intensity}
                    onChange={(e) => updateLight(light.id, { intensity: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>

                {light.lightType === "spot" && (
                  <>
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span>Cone Angle</span>
                        <span className="tabular-nums text-zinc-400">{Math.round(light.angleDeg)}°</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={85}
                        step={1}
                        value={light.angleDeg}
                        onChange={(e) =>
                          updateLight(light.id, { angleDeg: Number(e.target.value) })
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span>Softness (Penumbra)</span>
                        <span className="tabular-nums text-zinc-400">
                          {Math.round(light.penumbra * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={light.penumbra}
                        onChange={(e) =>
                          updateLight(light.id, { penumbra: Number(e.target.value) })
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                  </>
                )}

                {light.lightType === "area" && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span>Width</span>
                        <span className="tabular-nums text-zinc-400">{light.width.toFixed(1)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={6}
                        step={0.1}
                        value={light.width}
                        onChange={(e) => updateLight(light.id, { width: Number(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </label>
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span>Height</span>
                        <span className="tabular-nums text-zinc-400">{light.height.toFixed(1)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={6}
                        step={0.1}
                        value={light.height}
                        onChange={(e) => updateLight(light.id, { height: Number(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </label>
                  </div>
                )}

                {light.lightType !== "sun" && (
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>Range / Distance</span>
                      <span className="tabular-nums text-zinc-400">{light.distance.toFixed(1)}m</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={40}
                      step={0.5}
                      value={light.distance}
                      onChange={(e) => updateLight(light.id, { distance: Number(e.target.value) })}
                      className="w-full accent-sky-400"
                    />
                  </label>
                )}

                {light.lightType === "point" && (
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>Falloff Decay</span>
                      <span className="tabular-nums text-zinc-400">{light.decay.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={0.1}
                      value={light.decay}
                      onChange={(e) => updateLight(light.id, { decay: Number(e.target.value) })}
                      className="w-full accent-sky-400"
                    />
                  </label>
                )}

                <div className="flex items-center justify-between pt-0.5 text-[11px]">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={light.castShadow}
                      onChange={(e) => updateLight(light.id, { castShadow: e.target.checked })}
                    />
                    <span>Cast Shadows</span>
                  </label>
                  <label className="flex items-center gap-2 text-zinc-400">
                    <input
                      type="checkbox"
                      checked={light.showGizmo}
                      onChange={(e) => updateLight(light.id, { showGizmo: e.target.checked })}
                    />
                    <span>3D Gizmo</span>
                  </label>
                </div>
              </CollapsibleSection>

              {/* Transform & Aim */}
              <CollapsibleSection title="Transform & Aim" defaultOpen={false}>
                <Vec3Row
                  label="Position"
                  value={light.position}
                  step={0.1}
                  onChange={(next) => updateLight(light.id, { position: next })}
                />
                {light.lightType !== "point" && (
                  <Vec3Row
                    label="Aim Target"
                    value={light.target}
                    step={0.1}
                    onChange={(next) => updateLight(light.id, { target: next })}
                  />
                )}
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPoseMode(false);
                      setTransformMode("translate");
                    }}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] py-1 text-[10px] font-medium text-zinc-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/12"
                  >
                    <Move className="h-3 w-3" aria-hidden="true" />
                    Move in 3D (G)
                  </button>
                  {light.lightType !== "point" && activeActorObj && (
                    <button
                      type="button"
                      onClick={() =>
                        updateLight(light.id, {
                          target: [
                            activeActorObj.position[0],
                            activeActorObj.position[1] + 1.1,
                            activeActorObj.position[2],
                          ],
                        })
                      }
                      className="rounded-lg border border-white/15 bg-black/35 px-2.5 py-1 text-[10px] text-zinc-300 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                    >
                      Aim at Hero
                    </button>
                  )}
                </div>
              </CollapsibleSection>
            </>
          )}

          {/* TYPE C: CAMERA SETTINGS */}
          {cameraObj && (
            <>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={cameraObj.name}
                  onChange={(e) => updateCamera(cameraObj.id, { name: e.target.value })}
                  aria-label="Camera name"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1 text-[11px] font-medium text-white outline-none focus:border-sky-400/50"
                />
                <button
                  type="button"
                  onClick={() => updateCamera(cameraObj.id, { showGizmo: !cameraObj.showGizmo })}
                  aria-label={cameraObj.showGizmo ? "Hide camera gizmo" : "Show camera gizmo"}
                  className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-zinc-300 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10"
                >
                  {cameraObj.showGizmo ? (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => removeCamera(cameraObj.id)}
                  aria-label="Delete camera"
                  className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("winton:scene-camera-look-through", {
                        detail: { cameraId: cameraObj.id },
                      })
                    )
                  }
                  className="winton-btn-primary justify-center py-1 text-[10px]"
                >
                  Look Through
                </button>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("winton:scene-camera-match-view", {
                        detail: { cameraId: cameraObj.id },
                      })
                    )
                  }
                  className="winton-btn-glass justify-center py-1 text-[10px]"
                >
                  Match View
                </button>
              </div>

              {groups.length > 0 && (
                <label className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-400">Collection</span>
                  <select
                    value={cameraObj.groupId ?? ""}
                    onChange={(e) =>
                      updateCamera(cameraObj.id, { groupId: e.target.value || null })
                    }
                    className="rounded-lg border border-white/15 bg-black/50 px-2 py-1 text-[11px] text-zinc-200 outline-none"
                  >
                    <option value="">Scene Collection</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Optics */}
              <CollapsibleSection
                title="Camera Optics"
                badge={
                  cameraObj.projection === "ortho"
                    ? "Ortho"
                    : `${Math.round(cameraObj.focalLengthMm)}mm`
                }
                defaultOpen={false}
              >
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/35 p-1">
                  {(
                    [
                      { id: "perspective", label: "Perspective" },
                      { id: "ortho", label: "Orthographic" },
                    ] as Array<{ id: CameraProjection; label: string }>
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => updateCamera(cameraObj.id, { projection: p.id })}
                      className={`rounded-lg py-1 text-[10px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                        cameraObj.projection === p.id
                          ? "bg-white/15 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span>Focal Length</span>
                    <span className="tabular-nums text-zinc-400">
                      {Math.round(cameraObj.focalLengthMm)}mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={18}
                    max={200}
                    step={1}
                    value={cameraObj.focalLengthMm}
                    onChange={(e) =>
                      updateCamera(cameraObj.id, { focalLengthMm: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>

                <div className="grid grid-cols-5 gap-1">
                  {CAMERA_PRIMES.map((mm) => (
                    <button
                      key={mm}
                      type="button"
                      onClick={() => updateCamera(cameraObj.id, { focalLengthMm: mm })}
                      className={`rounded-md border py-0.5 text-[10px] tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                        Math.round(cameraObj.focalLengthMm) === mm
                          ? "border-sky-400/50 bg-sky-500/20 text-white"
                          : "border-white/10 bg-black/30 text-zinc-400 hover:text-white"
                      }`}
                    >
                      {mm}
                    </button>
                  ))}
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span>Dutch Roll</span>
                    <span className="tabular-nums text-zinc-400">
                      {cameraObj.dutchRollDeg.toFixed(0)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={1}
                    value={cameraObj.dutchRollDeg}
                    onChange={(e) =>
                      updateCamera(cameraObj.id, { dutchRollDeg: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>
              </CollapsibleSection>

              {/* Transform */}
              <CollapsibleSection title="Transform & Aim" defaultOpen={false}>
                <Vec3Row
                  label="Camera Position"
                  value={cameraObj.position}
                  step={0.1}
                  onChange={(next) => updateCamera(cameraObj.id, { position: next })}
                />
                <Vec3Row
                  label="Look-At Target"
                  value={cameraObj.target}
                  step={0.1}
                  onChange={(next) => updateCamera(cameraObj.id, { target: next })}
                />
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPoseMode(false);
                      setTransformMode("translate");
                    }}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] py-1 text-[10px] font-medium text-zinc-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/12"
                  >
                    <Move className="h-3 w-3" aria-hidden="true" />
                    Move in 3D (G)
                  </button>
                  {activeActorObj && (
                    <button
                      type="button"
                      onClick={() =>
                        updateCamera(cameraObj.id, {
                          target: [
                            activeActorObj.position[0],
                            activeActorObj.position[1] + 1.15,
                            activeActorObj.position[2],
                          ],
                        })
                      }
                      className="rounded-lg border border-white/15 bg-black/35 px-2.5 py-1 text-[10px] text-zinc-300 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                    >
                      Aim at Hero
                    </button>
                  )}
                </div>
              </CollapsibleSection>
            </>
          )}

          {/* TYPE D: COLLECTION / GROUP SETTINGS */}
          {groupObj && (
            <>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={groupObj.name}
                  onChange={(e) => renameGroup(groupObj.id, e.target.value)}
                  aria-label="Collection name"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1 text-[11px] font-medium text-white outline-none focus:border-sky-400/50"
                />
                <button
                  type="button"
                  onClick={() => toggleGroupVisible(groupObj.id)}
                  className={`rounded-lg border px-2 py-1 text-[10px] transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                    groupObj.visible
                      ? "border-sky-400/35 bg-sky-500/15 text-sky-200"
                      : "border-white/10 bg-black/30 text-zinc-400"
                  }`}
                >
                  {groupObj.visible ? "Visible" : "Hidden"}
                </button>
              </div>

              <div className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-2 text-[11px] text-zinc-300 tabular-nums">
                {actors.filter((a) => actorGroupMap[a.id] === groupObj.id).length} Characters ·{" "}
                {cameras.filter((c) => c.groupId === groupObj.id).length} Cameras ·{" "}
                {lights.filter((l) => l.groupId === groupObj.id).length} Lights
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => addCamera(groupObj.id)}
                  className="winton-btn-glass justify-center py-1 text-[10px]"
                >
                  + Camera
                </button>
                <button
                  type="button"
                  onClick={() => addLight(groupObj.id)}
                  className="winton-btn-glass justify-center py-1 text-[10px]"
                >
                  + Light
                </button>
              </div>

              <button
                type="button"
                onClick={() => deleteGroup(groupObj.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 py-1.5 text-[11px] text-rose-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete Collection (Keep Objects)
              </button>
            </>
          )}
        </div>
      </div>

      {/* Default Resize Handle */}
      <div
        onPointerDown={onResizePointerDown}
        title="Drag to resize"
        aria-label="Resize Object Properties"
        className="absolute right-0.5 bottom-0.5 z-10 h-3.5 w-3.5 cursor-nwse-resize rounded-br-[14px]"
        style={{
          background:
            "linear-gradient(135deg, transparent 50%, rgba(255,255,255,0.28) 50%, transparent 62%)",
        }}
      />
    </aside>
  );
}
