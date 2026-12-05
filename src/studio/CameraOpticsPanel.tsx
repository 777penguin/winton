import { memo } from "react";
import { Bookmark, Camera, Crosshair, Move3D, RotateCcw, Trash2 } from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { AspectRatioPreset, FramingGuideMode } from "../types";
import { CollapsibleSection } from "./CollapsibleSection";

const PRIME_FOCALS = [24, 35, 50, 85, 135] as const;

const ASPECT_OPTIONS: Array<{ id: AspectRatioPreset; label: string }> = [
  { id: "free", label: "Free" },
  { id: "16:9", label: "16:9" },
  { id: "21:9", label: "21:9" },
  { id: "4:5", label: "4:5" },
  { id: "9:16", label: "9:16" },
  { id: "1:1", label: "1:1" },
  { id: "3:2", label: "3:2" },
];

const GUIDE_OPTIONS: Array<{ id: FramingGuideMode; label: string }> = [
  { id: "none", label: "Off" },
  { id: "thirds", label: "Thirds" },
  { id: "golden", label: "Golden" },
  { id: "crosshair", label: "Safe" },
  { id: "diagonal", label: "Diag" },
];

const FRAMING_PRESETS: Array<{ id: string; label: string }> = [
  { id: "full", label: "Full Body" },
  { id: "portrait", label: "3/4 Shot" },
  { id: "headshot", label: "Headshot" },
  { id: "low", label: "Low Hero" },
  { id: "front", label: "Front (1)" },
  { id: "side", label: "Side (3)" },
  { id: "back", label: "Back" },
  { id: "top", label: "Top (7)" },
];

function computeVerticalFovDeg(focalMm: number): number {
  return (2 * Math.atan(24 / (2 * Math.max(10, focalMm))) * 180) / Math.PI;
}

export const CameraOpticsPanel = memo(function CameraOpticsPanel() {
  const optics = useWintonStore((s) => s.cameraOptics);
  const bookmarks = useWintonStore((s) => s.cameraBookmarks);
  const updateCameraOptics = useWintonStore((s) => s.updateCameraOptics);
  const resetCameraOptics = useWintonStore((s) => s.resetCameraOptics);
  const clearCameraBookmark = useWintonStore((s) => s.clearCameraBookmark);

  const fovDeg = computeVerticalFovDeg(optics.focalLengthMm);

  const bookmarkCount = bookmarks.filter(Boolean).length;

  return (
    <div className="space-y-2.5 text-xs">
      {/* Projection Mode + Focal Length */}
      <CollapsibleSection
        title="Projection & Lens"
        badge={
          optics.projection === "ortho"
            ? "Orthographic"
            : `${Math.round(optics.focalLengthMm)}mm · ${fovDeg.toFixed(1)}°`
        }
        defaultOpen={false}
      >
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/35 p-1">
          {(
            [
              { id: "perspective", label: "Perspective" },
              { id: "ortho", label: "Orthographic" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => updateCameraOptics({ projection: mode.id })}
              className={`rounded-lg py-1 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                optics.projection === mode.id
                  ? "bg-white/15 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {optics.projection === "perspective" && (
          <div className="space-y-2 border-t border-white/10 pt-2">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span>Full-Frame Focal Length</span>
                <span className="font-semibold tabular-nums text-sky-200">
                  {Math.round(optics.focalLengthMm)} mm
                </span>
              </div>
              <input
                type="range"
                min={18}
                max={200}
                step={1}
                value={optics.focalLengthMm}
                onChange={(e) =>
                  updateCameraOptics({ focalLengthMm: Number(e.target.value) })
                }
                className="w-full accent-sky-400"
              />
            </label>

            <div className="grid grid-cols-5 gap-1">
              {PRIME_FOCALS.map((mm) => (
                <button
                  key={mm}
                  type="button"
                  onClick={() => updateCameraOptics({ focalLengthMm: mm })}
                  className={`rounded-lg border py-1 text-[10px] font-medium tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                    Math.round(optics.focalLengthMm) === mm
                      ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                      : "border-white/10 bg-black/35 text-zinc-400 hover:text-white"
                  }`}
                >
                  {mm}mm
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center justify-between pt-0.5 text-[11px] text-zinc-300">
              <span>Dolly Comp. (Keep Framing)</span>
              <input
                type="checkbox"
                checked={optics.dollyCompensate}
                onChange={(e) =>
                  updateCameraOptics({ dollyCompensate: e.target.checked })
                }
              />
            </label>
          </div>
        )}
      </CollapsibleSection>

      {/* Dutch Tilt */}
      <CollapsibleSection
        title="Dutch Tilt (Roll)"
        badge={`${optics.dutchTiltDeg >= 0 ? "+" : ""}${optics.dutchTiltDeg.toFixed(1)}°`}
        defaultOpen={false}
        headerRight={
          Math.abs(optics.dutchTiltDeg) > 0.05 ? (
            <button
              type="button"
              onClick={() => updateCameraOptics({ dutchTiltDeg: 0 })}
              className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
            >
              Level
            </button>
          ) : undefined
        }
      >
        <input
          type="range"
          min={-45}
          max={45}
          step={0.5}
          value={optics.dutchTiltDeg}
          onChange={(e) =>
            updateCameraOptics({ dutchTiltDeg: Number(e.target.value) })
          }
          className="w-full accent-sky-400"
        />
      </CollapsibleSection>

      {/* Auto-Framing Shots */}
      <CollapsibleSection
        title="Smart Framing Shots"
        icon={<Crosshair className="h-3 w-3" aria-hidden="true" />}
        defaultOpen={false}
      >
        <div className="grid grid-cols-4 gap-1">
          {FRAMING_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: p.id }))
              }
              className="rounded-lg border border-white/10 bg-black/35 px-1.5 py-1 text-[10px] font-medium tabular-nums text-zinc-300 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:border-white/25 hover:bg-white/10 hover:text-white"
            >
              {p.label}
            </button>
          ))}
        </div>
      </CollapsibleSection>

      {/* Aspect Mask & Framing Guides */}
      <CollapsibleSection
        title="Aspect Mask & Guides"
        badge={optics.aspectRatio === "free" ? "Free" : optics.aspectRatio}
        defaultOpen={false}
      >
        <div className="grid grid-cols-4 gap-1">
          {ASPECT_OPTIONS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => updateCameraOptics({ aspectRatio: a.id })}
              className={`rounded-lg border py-1 text-[10px] font-medium tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                optics.aspectRatio === a.id
                  ? "border-white/30 bg-white/15 text-white"
                  : "border-white/10 bg-black/35 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        {optics.aspectRatio !== "free" && (
          <div className="space-y-1.5 border-t border-white/10 pt-2">
            <label className="block space-y-1">
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Matte Opacity</span>
                <span className="tabular-nums text-zinc-200">
                  {Math.round(optics.maskOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={optics.maskOpacity}
                onChange={(e) =>
                  updateCameraOptics({ maskOpacity: Number(e.target.value) })
                }
                className="w-full accent-sky-400"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-300">
              <span>Match F12 Capture Aspect</span>
              <input
                type="checkbox"
                checked={optics.matchCaptureAspect}
                onChange={(e) =>
                  updateCameraOptics({ matchCaptureAspect: e.target.checked })
                }
              />
            </label>
          </div>
        )}

        <div className="space-y-1 border-t border-white/10 pt-2">
          <div className="text-[10px] text-zinc-400">Composition Guide</div>
          <div className="grid grid-cols-5 gap-1">
            {GUIDE_OPTIONS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => updateCameraOptics({ framingGuide: g.id })}
                className={`rounded-lg border py-1 text-[10px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  optics.framingGuide === g.id
                    ? "border-white/30 bg-white/15 text-white"
                    : "border-white/10 bg-black/35 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* WASD / Q-E Freecam */}
      <CollapsibleSection
        title="WASD / Q-E Freecam"
        icon={<Move3D className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />}
        badge={optics.freecamEnabled ? `${optics.freecamSpeed.toFixed(1)} m/s` : "Off"}
        defaultOpen={false}
      >
        <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-200">
          <span>Enable Freecam</span>
          <input
            type="checkbox"
            checked={optics.freecamEnabled}
            onChange={(e) =>
              updateCameraOptics({ freecamEnabled: e.target.checked })
            }
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[10px] text-zinc-400">
            <span>Fly Speed</span>
            <span className="tabular-nums text-zinc-200">
              {optics.freecamSpeed.toFixed(1)} m/s
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={6}
            step={0.1}
            value={optics.freecamSpeed}
            disabled={!optics.freecamEnabled}
            onChange={(e) =>
              updateCameraOptics({ freecamSpeed: Number(e.target.value) })
            }
            className="w-full accent-sky-400 disabled:opacity-45"
          />
        </label>
        <div className="text-[10px] text-zinc-500 text-pretty">
          W/A/S/D move · Q/E down/up · Shift fast · Ctrl slow
        </div>
      </CollapsibleSection>

      {/* Camera Bookmarks */}
      <CollapsibleSection
        title="Camera Bookmarks"
        icon={<Bookmark className="h-3 w-3" aria-hidden="true" />}
        badge={`${bookmarkCount}/${bookmarks.length}`}
        defaultOpen={false}
      >
        <div className="grid grid-cols-3 gap-1.5">
          {bookmarks.map((bm, slot) => (
            <div
              key={slot}
              className={`flex items-center justify-between rounded-lg border px-1.5 py-1 ${
                bm
                  ? "border-sky-400/35 bg-sky-500/10 text-zinc-100"
                  : "border-white/10 bg-black/35 text-zinc-500"
              }`}
            >
              <button
                type="button"
                disabled={!bm}
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("winton:camera-goto-bookmark", { detail: { slot } })
                  )
                }
                className="min-w-0 flex-1 truncate text-left text-[10px] font-medium tabular-nums transition-[color,transform] duration-150 ease-out active:scale-[0.96] disabled:cursor-default disabled:active:scale-100"
                title={
                  bm
                    ? `${bm.label} (${Math.round(bm.focalLengthMm)}mm) — Click or Alt+${slot + 1}`
                    : `Slot ${slot + 1} empty`
                }
              >
                {bm ? `${slot + 1} · ${Math.round(bm.focalLengthMm)}mm` : `Slot ${slot + 1}`}
              </button>
              <div className="ml-1 flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  title={`Save current view to Slot ${slot + 1}`}
                  aria-label={`Save current view to Slot ${slot + 1}`}
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("winton:camera-save-bookmark", { detail: { slot } })
                    )
                  }
                  className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-sky-200"
                >
                  <Camera className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
                {bm && (
                  <button
                    type="button"
                    title={`Clear Slot ${slot + 1}`}
                    aria-label={`Clear Slot ${slot + 1}`}
                    onClick={() => clearCameraBookmark(slot)}
                    className="rounded p-0.5 text-zinc-500 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
                  >
                    <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <button
        type="button"
        onClick={() => {
          resetCameraOptics();
          window.dispatchEvent(new CustomEvent("winton:camera-preset", { detail: "reset" }));
        }}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] py-1.5 text-[11px] font-medium text-zinc-300 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
      >
        <RotateCcw className="h-3 w-3" aria-hidden="true" />
        Reset Camera & Optics (Shift+R)
      </button>
    </div>
  );
});
