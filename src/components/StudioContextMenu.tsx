import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookmarkPlus,
  Camera,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  FolderKanban,
  Layers,
  Maximize2,
  MousePointer,
  Move,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { ShadingMode, TransformMode } from "../types";

interface MenuPos {
  x: number;
  y: number;
}

const EDITABLE_INPUT_TYPES = new Set([
  "text",
  "search",
  "url",
  "email",
  "password",
  "tel",
  "number",
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled;
  if (target instanceof HTMLInputElement) {
    return EDITABLE_INPUT_TYPES.has((target.type || "text").toLowerCase()) && !target.readOnly;
  }
  return false;
}

const SHADING_CHOICES: Array<{ id: ShadingMode; label: string }> = [
  { id: "rendered", label: "Render" },
  { id: "material", label: "Mat" },
  { id: "clay", label: "Clay" },
  { id: "wireframe", label: "Wire" },
  { id: "normals", label: "Norm" },
  { id: "uv", label: "UV" },
];

const MENU_ITEM_MOTION =
  "transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.96]";

export function StudioContextMenu() {
  const [menuPos, setMenuPos] = useState<MenuPos | null>(null);
  const [renderPos, setRenderPos] = useState<MenuPos>({ x: 0, y: 0 });
  const menuRef = useRef<HTMLDivElement | null>(null);
  const rightDownRef = useRef<MenuPos | null>(null);

  const screen = useWintonStore((s) => s.screen);
  const actors = useWintonStore((s) => s.actors);
  const activeActorId = useWintonStore((s) => s.activeActorId);
  const shadingMode = useWintonStore((s) => s.shadingMode);
  const transformMode = useWintonStore((s) => s.transformMode);
  const poseMode = useWintonStore((s) => s.poseMode);
  const rigDensity = useWintonStore((s) => s.rigDensity);
  const showRigOverlay = useWintonStore((s) => s.showRigOverlay);
  const pinFeet = useWintonStore((s) => s.pinFeet);
  const pinHands = useWintonStore((s) => s.pinHands);
  const selectedRigHandleId = useWintonStore((s) => s.selectedRigHandleId);
  const selectedBoneName = useWintonStore((s) => s.selectedBoneName);
  const actorRigHandles = useWintonStore((s) => s.actorRigHandles);
  const uiHidden = useWintonStore((s) => s.uiHidden);
  const video = useWintonStore((s) => s.config.video);
  const windows = useWintonStore((s) => s.windows);
  const contextPickedPart = useWintonStore((s) => s.contextPickedPart);

  const setScreen = useWintonStore((s) => s.setScreen);
  const setShadingMode = useWintonStore((s) => s.setShadingMode);
  const setTransformMode = useWintonStore((s) => s.setTransformMode);
  const setPoseMode = useWintonStore((s) => s.setPoseMode);
  const setRigDensity = useWintonStore((s) => s.setRigDensity);
  const setShowRigOverlay = useWintonStore((s) => s.setShowRigOverlay);
  const setPinFeet = useWintonStore((s) => s.setPinFeet);
  const setPinHands = useWintonStore((s) => s.setPinHands);
  const setPosingTab = useWintonStore((s) => s.setPosingTab);
  const setUiHidden = useWintonStore((s) => s.setUiHidden);
  const toggleWindow = useWintonStore((s) => s.toggleWindow);
  const openSettings = useWintonStore((s) => s.openSettings);
  const updateVideoSettings = useWintonStore((s) => s.updateVideoSettings);
  const toggleActorPosePlay = useWintonStore((s) => s.toggleActorPosePlay);
  const setActorPose = useWintonStore((s) => s.setActorPose);
  const resetActorTransform = useWintonStore((s) => s.resetActorTransform);
  const toggleActorPart = useWintonStore((s) => s.toggleActorPart);
  const setActorPartsVisibility = useWintonStore((s) => s.setActorPartsVisibility);
  const soloActorPart = useWintonStore((s) => s.soloActorPart);
  const showAllActorParts = useWintonStore((s) => s.showAllActorParts);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2) {
        rightDownRef.current = { x: e.clientX, y: e.clientY };
        return;
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuPos(null);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.target instanceof Element && e.target.closest("[data-winton-floating-window]")) {
        setMenuPos(null);
        return;
      }
      e.preventDefault();
      e.stopPropagation();

      const down = rightDownRef.current;
      rightDownRef.current = null;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) {
        setMenuPos(null);
        return;
      }
      setRenderPos({ x: e.clientX, y: e.clientY });
      setMenuPos({ x: e.clientX, y: e.clientY });
    };

    const close = () => setMenuPos(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuPos(null);
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, []);

  useLayoutEffect(() => {
    if (!menuPos || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const pad = 10;
    const clampedX = Math.max(pad, Math.min(menuPos.x, window.innerWidth - rect.width - pad));
    const clampedY = Math.max(pad, Math.min(menuPos.y, window.innerHeight - rect.height - pad));
    setRenderPos({ x: clampedX, y: clampedY });
  }, [menuPos, poseMode, rigDensity, screen]);

  if (!menuPos) return null;

  const activeActor = actors.find((a) => a.id === activeActorId) ?? actors[0];
  const handles = activeActor ? actorRigHandles[activeActor.id] ?? [] : [];
  const selectedHandle = handles.find((h) => h.id === selectedRigHandleId);
  const poseTargetLabel = selectedHandle?.label ?? selectedBoneName ?? "Skeleton";
  const hiddenPartsCount = activeActor
    ? activeActor.parts.filter((p) => !p.visible).length
    : 0;

  const closeAnd = (fn: () => void) => {
    setMenuPos(null);
    fn();
  };

  return createPortal(
    <div
      ref={menuRef}
      style={{
        position: "fixed",
        left: renderPos.x,
        top: renderPos.y,
        "--winton-grad-angle": "142deg",
        "--winton-grad-s1": "12%",
        "--winton-grad-s2": "54%",
        "--winton-grad-s3": "104%",
      } as React.CSSProperties}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="winton-glass-elevated winton-fresnel-ring fixed z-[9999] w-64 select-none rounded-xl p-1 text-xs text-zinc-200 shadow-2xl"
    >
      {screen === "studio" ? (
        <>
          <div className="mb-1 flex items-center justify-between border-b border-white/10 px-2 py-1">
            <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {poseMode
                ? `Pose Rig · ${poseTargetLabel}`
                : activeActor
                  ? `${activeActor.heroName} · ${activeActor.skinName}${
                      activeActor.variantLabel ? ` (${activeActor.variantLabel})` : ""
                    }`
                  : "Winton Studio"}
            </span>
          </div>

          <div className="mb-1.5 grid grid-cols-5 gap-1 rounded-lg border border-white/10 bg-black/35 p-0.5">
            {(
              [
                { id: "select", icon: MousePointer, label: "Select (Q)" },
                { id: "translate", icon: Move, label: "Move (G)" },
                { id: "rotate", icon: RotateCw, label: "Rotate (R)" },
                { id: "scale", icon: Maximize2, label: "Scale (S)" },
              ] as Array<{ id: TransformMode; icon: typeof Move; label: string }>
            ).map((t) => {
              const Icon = t.icon;
              const active = transformMode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  title={t.label}
                  aria-label={t.label}
                  onClick={() => closeAnd(() => setTransformMode(t.id))}
                  className={`flex items-center justify-center rounded-md py-1.5 ${MENU_ITEM_MOTION} ${
                    active
                      ? "bg-white/15 text-white"
                      : "text-zinc-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              );
            })}
            <button
              type="button"
              title="Toggle Pose Rig (P)"
              aria-label="Toggle Pose Rig (P)"
              onClick={() =>
                closeAnd(() => {
                  const next = !poseMode;
                  setPoseMode(next);
                  if (next && !windows.posing.open) toggleWindow("posing");
                })
              }
              className={`flex items-center justify-center rounded-md py-1.5 ${MENU_ITEM_MOTION} ${
                poseMode
                  ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50"
                  : "text-zinc-400 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {poseMode ? (
            <div className="mb-1.5 space-y-0.5 border-b border-white/10 pb-1.5">
              <button
                type="button"
                onClick={() =>
                  closeAnd(() =>
                    setRigDensity(rigDensity === "essential" ? "full" : "essential")
                  )
                }
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span>Rig Detail</span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] capitalize text-sky-200">
                  {rigDensity === "essential" ? "Essential" : "Full Rig"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => closeAnd(() => setPinFeet(!pinFeet))}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span>Pin Feet to Ground</span>
                {pinFeet && <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => closeAnd(() => setPinHands(!pinHands))}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span>Pin Hands</span>
                {pinHands && <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => closeAnd(() => setShowRigOverlay(!showRigOverlay))}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span>Show Joint Handles</span>
                {showRigOverlay && <Check className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() =>
                  closeAnd(() => {
                    setPosingTab("saved");
                    if (!windows.posing.open) toggleWindow("posing");
                  })
                }
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sky-200 hover:bg-sky-500/15 ${MENU_ITEM_MOTION}`}
              >
                <span className="flex items-center gap-2">
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Current Pose...
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  closeAnd(() => window.dispatchEvent(new CustomEvent("winton:rig-undo")))
                }
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span className="flex items-center gap-2">
                  <Undo2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Undo Bone Move
                </span>
                <span className="text-[10px] text-zinc-500">Ctrl+Z</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  closeAnd(() => window.dispatchEvent(new CustomEvent("winton:rig-reset")))
                }
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span className="flex items-center gap-2">
                  <RotateCcw className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Reset Bone Tweaks
                </span>
              </button>
              <button
                type="button"
                onClick={() => closeAnd(() => setPoseMode(false))}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span className="flex items-center gap-2">
                  <Crosshair className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Exit Pose Rig
                </span>
                <span className="text-[10px] text-zinc-500">P</span>
              </button>
            </div>
          ) : (
            <div className="mb-1.5 space-y-0.5 border-b border-white/10 pb-1.5">
              {contextPickedPart && (
                <div className="mb-1 space-y-0.5 rounded-lg border border-sky-400/20 bg-sky-500/10 p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      closeAnd(() => {
                        toggleActorPart(contextPickedPart.actorId, contextPickedPart.partId);
                        window.dispatchEvent(
                          new CustomEvent("winton:highlight-submesh", {
                            detail: { actorId: contextPickedPart.actorId, partId: null },
                          })
                        );
                      })
                    }
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sky-100 hover:bg-sky-500/20 ${MENU_ITEM_MOTION}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <EyeOff className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                      <span className="truncate">Hide Mesh: {contextPickedPart.label}</span>
                    </span>
                  </button>
                  {contextPickedPart.attachmentGroup &&
                    (contextPickedPart.attachmentGroupIds?.length ?? 0) > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          closeAnd(() => {
                            setActorPartsVisibility(
                              contextPickedPart.actorId,
                              contextPickedPart.attachmentGroupIds!,
                              false
                            );
                            window.dispatchEvent(
                              new CustomEvent("winton:highlight-submesh", {
                                detail: { actorId: contextPickedPart.actorId, partId: null },
                              })
                            );
                          })
                        }
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-amber-200 hover:bg-amber-500/15 ${MENU_ITEM_MOTION}`}
                      >
                        <EyeOff className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                        <span className="truncate">
                          Hide Group: {contextPickedPart.attachmentGroup} (
                          <span className="tabular-nums">
                            {contextPickedPart.attachmentGroupIds!.length}
                          </span>{" "}
                          meshes)
                        </span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() =>
                      closeAnd(() =>
                        soloActorPart(contextPickedPart.actorId, contextPickedPart.partId)
                      )
                    }
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-zinc-200 hover:bg-white/10 ${MENU_ITEM_MOTION}`}
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                    <span className="truncate">Solo Mesh</span>
                  </button>
                </div>
              )}
              {activeActor && hiddenPartsCount > 0 && (
                <button
                  type="button"
                  onClick={() => closeAnd(() => showAllActorParts(activeActor.id))}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sky-200 hover:bg-sky-500/15 ${MENU_ITEM_MOTION}`}
                >
                  <span className="flex items-center gap-2">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="tabular-nums">
                      Show All Meshes ({hiddenPartsCount} hidden)
                    </span>
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  closeAnd(() => {
                    setPoseMode(true);
                    if (!windows.posing.open) toggleWindow("posing");
                  })
                }
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span className="flex items-center gap-2">
                  <Crosshair className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  Pose Skeleton / Drag Limbs
                </span>
                <span className="text-[10px] text-zinc-500">P</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  closeAnd(() => {
                    setPosingTab("saved");
                    if (!windows.posing.open) toggleWindow("posing");
                  })
                }
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
              >
                <span className="flex items-center gap-2">
                  <BookmarkPlus className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Saved Poses Menu...
                </span>
              </button>
              {activeActor?.poseClipPath && (
                <>
                  <button
                    type="button"
                    onClick={() => closeAnd(() => toggleActorPosePlay(activeActor.id))}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
                  >
                    <span className="flex items-center gap-2">
                      {activeActor.posePlaying ? (
                        <Pause className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                      ) : (
                        <Play
                          className="h-3.5 w-3.5 translate-x-[0.5px] text-zinc-400"
                          aria-hidden="true"
                        />
                      )}
                      {activeActor.posePlaying ? "Pause Pose Animation" : "Resume Pose Animation"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      closeAnd(() => setActorPose(activeActor.id, "A-Pose", null))
                    }
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                      Reset to A-Pose
                    </span>
                  </button>
                </>
              )}
              {activeActor && (
                <button
                  type="button"
                  onClick={() => closeAnd(() => resetActorTransform(activeActor.id))}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
                >
                  <span className="flex items-center gap-2">
                    <RotateCcw className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                    Reset Stage Transform
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="mb-1.5 space-y-1.5 border-b border-white/10 pb-1.5">
            <div className="grid grid-cols-6 gap-0.5 px-1">
              {SHADING_CHOICES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => closeAnd(() => setShadingMode(s.id))}
                  className={`rounded-lg py-1 text-[10px] font-medium ${MENU_ITEM_MOTION} ${
                    shadingMode === s.id
                      ? "bg-white/15 text-white"
                      : "text-zinc-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1 px-1">
              {(
                [
                  { id: "front", label: "Front (1)" },
                  { id: "side", label: "Side (3)" },
                  { id: "top", label: "Top (7)" },
                  { id: "reset", label: "Reset (0)" },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() =>
                    closeAnd(() =>
                      window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: cam.id }))
                    )
                  }
                  className={`rounded-lg border border-white/10 bg-black/30 py-1 text-[10px] text-zinc-300 hover:bg-white/10 hover:text-white ${MENU_ITEM_MOTION}`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() =>
                closeAnd(() =>
                  window.dispatchEvent(
                    new CustomEvent("winton:capture-photo", {
                      detail: useWintonStore.getState().config.export,
                    })
                  )
                )
              }
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sky-200 hover:bg-sky-500/15 ${MENU_ITEM_MOTION}`}
            >
              <span className="flex items-center gap-2">
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Capture Studio Photo
              </span>
              <span className="text-[10px] text-zinc-500">F12</span>
            </button>
            <button
              type="button"
              onClick={() =>
                closeAnd(() => void updateVideoSettings({ showGrid: !video.showGrid }))
              }
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
            >
              <span className="flex items-center gap-2">
                <Layers className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                Floor Grid
              </span>
              {video.showGrid && <Check className="h-3.5 w-3.5 text-zinc-200" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() =>
                closeAnd(() => void updateVideoSettings({ showPedestal: !video.showPedestal }))
              }
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
            >
              <span className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                Stage Pedestal
              </span>
              {video.showPedestal && (
                <Check className="h-3.5 w-3.5 text-zinc-200" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => closeAnd(() => setUiHidden(!uiHidden))}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
            >
              <span className="flex items-center gap-2">
                {uiHidden ? (
                  <Eye className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                )}
                {uiHidden ? "Show Studio UI" : "Hide Studio UI"}
              </span>
              <span className="text-[10px] text-zinc-500">H</span>
            </button>
            <button
              type="button"
              onClick={() => closeAnd(() => openSettings("appearance"))}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
            >
              <span className="flex items-center gap-2">
                <Settings className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                Preferences
              </span>
              <span className="text-[10px] text-zinc-500">Ctrl+,</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="mb-1 border-b border-white/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Winton
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => closeAnd(() => setScreen("studio"))}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              Open 3D Studio
            </button>
            <button
              type="button"
              onClick={() => closeAnd(() => setScreen("library"))}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
            >
              <FolderKanban className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              Hero Library
            </button>
            <button
              type="button"
              onClick={() => closeAnd(() => openSettings("appearance"))}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${MENU_ITEM_MOTION}`}
            >
              <span className="flex items-center gap-2">
                <Settings className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                Preferences
              </span>
              <span className="text-[10px] text-zinc-500">Ctrl+,</span>
            </button>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
