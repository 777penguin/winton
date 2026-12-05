import { memo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Disc,
  Eye,
  Image,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import {
  cloneStageLighting,
  useCustomBackdropPresetsStore,
} from "../stores/useCustomBackdropPresetsStore";
import { useWintonStore } from "../stores/useWintonStore";
import {
  BACKDROP_PRESETS,
  HDRI_PRESETS,
  LIGHT_RIG_PRESETS,
  STAGE_FLOOR_OPTIONS,
} from "../theme/stagePresets";
import type { LightSlotId } from "../types";
import { CollapsibleSection } from "./CollapsibleSection";

type StageTabId = "backdrops" | "lights" | "stage";

const STAGE_TABS: Array<{ id: StageTabId; label: string; icon: typeof Image }> = [
  { id: "backdrops", label: "Backdrops", icon: Image },
  { id: "lights", label: "Lights", icon: Sun },
  { id: "stage", label: "Stage", icon: Disc },
];

const LIGHT_SLOTS: Array<{ id: LightSlotId; label: string }> = [
  { id: "key", label: "Key" },
  { id: "fill", label: "Fill" },
  { id: "rim", label: "Rim" },
  { id: "accent", label: "Accent" },
];

const RIG_QUICK_ANGLES = [0, 90, 180, 270] as const;

function CompactSlider({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-300">{label}</span>
        <span className="font-medium tabular-nums text-sky-200">{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-sky-400"
      />
    </label>
  );
}

function ColorSwatchInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/35 px-2 py-1.5 transition-colors hover:border-white/20">
      <div className="min-w-0">
        <div className="truncate text-[10px] font-medium text-zinc-300">{label}</div>
        <div className="font-mono text-[10px] uppercase tabular-nums text-zinc-500">
          {value}
        </div>
      </div>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-6 w-6 shrink-0 cursor-pointer rounded border border-white/15 bg-transparent p-0"
      />
    </label>
  );
}

function TogglePill({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 text-[11px] transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.96] hover:border-white/20"
    >
      <span className="text-zinc-200">{label}</span>
      <span
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-sky-500/80" : "bg-white/15"
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-3.5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export const LightingStagePanel = memo(function LightingStagePanel() {
  const [activeTab, setActiveTab] = useState<StageTabId>("backdrops");
  const [presetNameInput, setPresetNameInput] = useState("");
  const [presetFeedback, setPresetFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const stageLighting = useWintonStore((s) => s.stageLighting);
  const selectedLightSlot = useWintonStore((s) => s.selectedLightSlot);
  const video = useWintonStore((s) => s.config.video);

  const updateStageLighting = useWintonStore((s) => s.updateStageLighting);
  const applyBackdropPreset = useWintonStore((s) => s.applyBackdropPreset);
  const applyLightRigPreset = useWintonStore((s) => s.applyLightRigPreset);
  const updateStudioLight = useWintonStore((s) => s.updateStudioLight);
  const setSelectedLightSlot = useWintonStore((s) => s.setSelectedLightSlot);
  const resetStageLighting = useWintonStore((s) => s.resetStageLighting);
  const updateConfig = useWintonStore((s) => s.updateConfig);

  const customPresets = useCustomBackdropPresetsStore((s) => s.customPresets);
  const activeCustomPresetId = useCustomBackdropPresetsStore(
    (s) => s.activeCustomPresetId
  );
  const saveCustomPreset = useCustomBackdropPresetsStore(
    (s) => s.saveCustomPreset
  );
  const deleteCustomPreset = useCustomBackdropPresetsStore(
    (s) => s.deleteCustomPreset
  );
  const setActiveCustomPresetId = useCustomBackdropPresetsStore(
    (s) => s.setActiveCustomPresetId
  );

  const activeLight = stageLighting.lights[selectedLightSlot];
  const activeCustomPreset = customPresets.find(
    (p) => p.id === activeCustomPresetId
  );
  const activeBackdropLabel =
    activeCustomPreset?.name ??
    BACKDROP_PRESETS.find((p) => p.id === stageLighting.backdropPreset)?.name ??
    "Custom";
  const activeRigName =
    LIGHT_RIG_PRESETS.find((r) => r.id === stageLighting.lightRigPreset)?.name;
  const activeHdriName =
    HDRI_PRESETS.find((h) => h.id === stageLighting.hdriPreset)?.name;
  const activeFloorName =
    STAGE_FLOOR_OPTIONS.find((f) => f.id === stageLighting.floorStyle)?.name;

  const updateVideo = (patch: Partial<typeof video>) => {
    void updateConfig({ video: { ...video, ...patch } });
  };

  const showPresetFeedback = (msg: string) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setPresetFeedback(msg);
    feedbackTimerRef.current = window.setTimeout(() => {
      setPresetFeedback(null);
      feedbackTimerRef.current = null;
    }, 2200);
  };

  const handleSaveCustomPreset = () => {
    const saved = saveCustomPreset(
      presetNameInput,
      stageLighting,
      video.envIntensity,
      video.exposure
    );
    setPresetNameInput("");
    showPresetFeedback(`Saved "${saved.name}"`);
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Top Utility Bar */}
      <div className="flex items-center gap-1.5">
        <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl border border-white/10 bg-black/35 p-1">
          {STAGE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  active
                    ? "bg-white/15 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-3 w-3" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          title="Toggle 3D Light Gizmos"
          aria-label="Toggle 3D Light Gizmos"
          aria-pressed={stageLighting.showLightGizmos}
          onClick={() =>
            updateStageLighting({ showLightGizmos: !stageLighting.showLightGizmos })
          }
          className={`rounded-xl border p-1.5 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
            stageLighting.showLightGizmos
              ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
              : "border-white/10 bg-black/35 text-zinc-400 hover:border-white/25 hover:text-white"
          }`}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          title="Reset Stage & Lighting"
          aria-label="Reset Stage & Lighting"
          onClick={() => {
            setActiveCustomPresetId(null);
            resetStageLighting();
          }}
          className="rounded-xl border border-white/10 bg-black/35 p-1.5 text-zinc-400 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:border-white/25 hover:bg-white/10 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Backdrops Tab */}
      {activeTab === "backdrops" && (
        <div className="space-y-2.5">
          <CollapsibleSection
            title="Backdrop Presets"
            badge={activeBackdropLabel}
            defaultOpen={false}
          >
            <div className="grid grid-cols-2 gap-1.5">
              {BACKDROP_PRESETS.map((p) => {
                const isActive =
                  activeCustomPresetId === null &&
                  stageLighting.backdropPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.name}
                    aria-label={p.name}
                    aria-pressed={isActive}
                    onClick={() => {
                      setActiveCustomPresetId(null);
                      applyBackdropPreset(p.id);
                    }}
                    className={`relative overflow-hidden rounded-xl border transition-[border-color,box-shadow,transform] duration-150 ease-out active:scale-[0.96] ${
                      isActive
                        ? "border-sky-400/80 ring-1 ring-sky-400/40"
                        : "border-white/10 hover:border-white/30"
                    }`}
                  >
                    <div
                      className="h-11 w-full"
                      style={{
                        background: `radial-gradient(circle at 50% 42%, ${p.centerColor} 0%, ${p.midColor} 52%, ${p.outerColor} 100%)`,
                      }}
                    />
                    <span className="pointer-events-none absolute bottom-1 left-1.5 max-w-[calc(100%-0.75rem)] truncate rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white/95">
                      {p.name}
                    </span>
                    {isActive && (
                      <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]" />
                    )}
                  </button>
                );
              })}
            </div>

            {customPresets.length > 0 && (
              <div className="space-y-1.5 border-t border-white/10 pt-2">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400 tabular-nums">
                  <span>Saved Presets ({customPresets.length})</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {customPresets.map((cp) => {
                    const isActive = activeCustomPresetId === cp.id;
                    return (
                      <div
                        key={cp.id}
                        className={`group relative overflow-hidden rounded-xl border transition-[border-color,box-shadow] duration-150 ${
                          isActive
                            ? "border-sky-400/80 ring-1 ring-sky-400/40"
                            : "border-white/10 hover:border-white/30"
                        }`}
                      >
                        <button
                          type="button"
                          title={cp.name}
                          aria-label={`Apply custom preset ${cp.name}`}
                          aria-pressed={isActive}
                          onClick={() => {
                            updateStageLighting(cloneStageLighting(cp.stageLighting));
                            updateVideo({
                              envIntensity: cp.envIntensity,
                              exposure: cp.exposure,
                            });
                            setActiveCustomPresetId(cp.id);
                          }}
                          className="block w-full text-left transition-transform duration-150 ease-out active:scale-[0.96]"
                        >
                          <div
                            className="h-11 w-full"
                            style={{
                              background: `radial-gradient(circle at 50% 42%, ${cp.stageLighting.backdropCenterColor} 0%, ${cp.stageLighting.backdropMidColor} 52%, ${cp.stageLighting.backdropOuterColor} 100%)`,
                            }}
                          />
                          <span className="pointer-events-none absolute bottom-1 left-1.5 max-w-[calc(100%-2rem)] truncate rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-medium text-white">
                            {cp.name}
                          </span>
                        </button>
                        {isActive && (
                          <span className="pointer-events-none absolute top-1.5 left-1.5 h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]" />
                        )}
                        <button
                          type="button"
                          title={`Delete ${cp.name}`}
                          aria-label={`Delete preset ${cp.name}`}
                          onClick={() => deleteCustomPreset(cp.id)}
                          className="absolute top-1 right-1 rounded-md bg-black/65 p-1 text-zinc-400 opacity-85 transition-[background-color,color,opacity,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/80 hover:text-white group-hover:opacity-100"
                        >
                          <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="text-[10px] font-medium text-zinc-400">
                Save Current Setup as Preset
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => {
                    setPresetNameInput(e.target.value);
                    if (presetFeedback) setPresetFeedback(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveCustomPreset();
                  }}
                  placeholder="Preset name..."
                  aria-label="New backdrop preset name"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/45 px-2.5 py-1 text-[11px] text-white outline-none focus:border-white/30"
                />
                <button
                  type="button"
                  onClick={handleSaveCustomPreset}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-[11px] font-medium text-sky-100 transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.96] hover:border-sky-400/60 hover:bg-sky-500/30"
                >
                  <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
                  Save
                </button>
              </div>
              {presetFeedback && (
                <div className="rounded-lg bg-sky-500/15 px-2 py-1 text-[10px] text-sky-200">
                  {presetFeedback}
                </div>
              )}
            </div>
          </CollapsibleSection>

          <CollapsibleSection
            title="TSL Backdrop Tuning"
            icon={<Sparkles className="h-3 w-3" aria-hidden="true" />}
            defaultOpen={false}
          >
            <div className="grid grid-cols-3 gap-1.5">
              <ColorSwatchInput
                label="Center Halo"
                value={stageLighting.backdropCenterColor}
                onChange={(hex) => updateStageLighting({ backdropCenterColor: hex })}
              />
              <ColorSwatchInput
                label="Horizon Mid"
                value={stageLighting.backdropMidColor}
                onChange={(hex) => updateStageLighting({ backdropMidColor: hex })}
              />
              <ColorSwatchInput
                label="Outer Sky"
                value={stageLighting.backdropOuterColor}
                onChange={(hex) => updateStageLighting({ backdropOuterColor: hex })}
              />
            </div>

            <div className="space-y-2 border-t border-white/10 pt-2">
              <CompactSlider
                label="Center Halo"
                valueText={stageLighting.backdropHaloStrength.toFixed(2)}
                min={0}
                max={1.5}
                step={0.02}
                value={stageLighting.backdropHaloStrength}
                onChange={(v) => updateStageLighting({ backdropHaloStrength: v })}
              />
              <CompactSlider
                label="Light Beams"
                valueText={stageLighting.backdropBeamStrength.toFixed(2)}
                min={0}
                max={1.5}
                step={0.02}
                value={stageLighting.backdropBeamStrength}
                onChange={(v) => updateStageLighting({ backdropBeamStrength: v })}
              />
              <CompactSlider
                label="Gallery Accents"
                valueText={stageLighting.backdropStripeStrength.toFixed(2)}
                min={0}
                max={1.5}
                step={0.02}
                value={stageLighting.backdropStripeStrength}
                onChange={(v) => updateStageLighting({ backdropStripeStrength: v })}
              />
              <CompactSlider
                label="Edge Vignette"
                valueText={stageLighting.backdropVignette.toFixed(2)}
                min={0}
                max={0.8}
                step={0.01}
                value={stageLighting.backdropVignette}
                onChange={(v) => updateStageLighting({ backdropVignette: v })}
              />
            </div>

            <TogglePill
              label="Atmospheric Drift"
              checked={stageLighting.animatedBackdrop}
              onChange={(next) => updateStageLighting({ animatedBackdrop: next })}
            />
          </CollapsibleSection>
        </div>
      )}

      {/* Lights Tab */}
      {activeTab === "lights" && (
        <div className="space-y-2.5">
          <CollapsibleSection
            title="Light Rig Presets"
            badge={activeRigName}
            defaultOpen={false}
          >
            <div className="grid grid-cols-3 gap-1">
              {LIGHT_RIG_PRESETS.map((rig) => {
                const isActive = stageLighting.lightRigPreset === rig.id;
                return (
                  <button
                    key={rig.id}
                    type="button"
                    title={rig.subtitle}
                    onClick={() => applyLightRigPreset(rig.id)}
                    className={`rounded-lg border px-1.5 py-1.5 text-left transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      isActive
                        ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
                        : "border-white/10 bg-black/35 text-zinc-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <div className="truncate text-[10px] font-medium">{rig.name}</div>
                  </button>
                );
              })}
            </div>
          </CollapsibleSection>

          <CollapsibleSection
            title="Global Rig Rotation"
            badge={`${Math.round(stageLighting.rigRotationDeg)}°`}
            defaultOpen={false}
          >
            <CompactSlider
              label="Global Rig Rotation"
              valueText={`${Math.round(stageLighting.rigRotationDeg)}°`}
              min={0}
              max={360}
              step={1}
              value={stageLighting.rigRotationDeg}
              onChange={(v) => updateStageLighting({ rigRotationDeg: v })}
            />
            <div className="grid grid-cols-4 gap-1">
              {RIG_QUICK_ANGLES.map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => updateStageLighting({ rigRotationDeg: deg })}
                  className={`rounded-lg border py-1 text-[10px] font-medium tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                    Math.round(stageLighting.rigRotationDeg) === deg
                      ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                      : "border-white/10 bg-black/35 text-zinc-400 hover:text-white"
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>
            <TogglePill
              label="Show 3D Light Gizmos"
              checked={stageLighting.showLightGizmos}
              onChange={(next) => updateStageLighting({ showLightGizmos: next })}
            />
          </CollapsibleSection>

          <CollapsibleSection
            title="Active Light Slot"
            badge={activeLight.label}
            defaultOpen={false}
          >
            <div className="grid grid-cols-4 gap-1">
              {LIGHT_SLOTS.map((slot) => {
                const cfg = stageLighting.lights[slot.id];
                const isSelected = selectedLightSlot === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setSelectedLightSlot(slot.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border py-1 text-[10px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      isSelected
                        ? "border-white/30 bg-white/15 text-white"
                        : "border-white/10 bg-black/35 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full border border-white/25"
                      style={{
                        backgroundColor: cfg.enabled ? cfg.color : "#3f3f46",
                        opacity: cfg.enabled ? 1 : 0.45,
                      }}
                    />
                    {slot.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <TogglePill
                label={`${activeLight.label} On`}
                checked={activeLight.enabled}
                onChange={(enabled) => updateStudioLight(selectedLightSlot, { enabled })}
              />
              <ColorSwatchInput
                label="Gel Color"
                value={activeLight.color}
                onChange={(color) => updateStudioLight(selectedLightSlot, { color })}
              />
            </div>

            <div className="space-y-2 border-t border-white/10 pt-2">
              <CompactSlider
                label="Intensity"
                valueText={activeLight.intensity.toFixed(2)}
                min={0}
                max={8}
                step={0.05}
                value={activeLight.intensity}
                onChange={(intensity) =>
                  updateStudioLight(selectedLightSlot, { intensity })
                }
              />
              <CompactSlider
                label="Azimuth"
                valueText={`${Math.round(activeLight.azimuthDeg)}°`}
                min={-180}
                max={180}
                step={1}
                value={activeLight.azimuthDeg}
                onChange={(azimuthDeg) =>
                  updateStudioLight(selectedLightSlot, { azimuthDeg })
                }
              />
              <CompactSlider
                label="Elevation"
                valueText={`${Math.round(activeLight.elevationDeg)}°`}
                min={-15}
                max={85}
                step={1}
                value={activeLight.elevationDeg}
                onChange={(elevationDeg) =>
                  updateStudioLight(selectedLightSlot, { elevationDeg })
                }
              />
              <CompactSlider
                label="Distance"
                valueText={`${activeLight.distance.toFixed(1)} m`}
                min={2.5}
                max={12}
                step={0.1}
                value={activeLight.distance}
                onChange={(distance) =>
                  updateStudioLight(selectedLightSlot, { distance })
                }
              />
            </div>
          </CollapsibleSection>

          <CollapsibleSection
            title="HDRI Environment Dome & Base Fill"
            badge={activeHdriName}
            defaultOpen={false}
          >
            <div className="grid grid-cols-3 gap-1">
              {HDRI_PRESETS.map((hdri) => {
                const isActive = stageLighting.hdriPreset === hdri.id;
                return (
                  <button
                    key={hdri.id}
                    type="button"
                    title={hdri.subtitle}
                    onClick={() => updateStageLighting({ hdriPreset: hdri.id })}
                    className={`rounded-lg border px-1.5 py-1.5 text-left transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      isActive
                        ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
                        : "border-white/10 bg-black/35 text-zinc-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <div className="truncate text-[10px] font-medium">{hdri.name}</div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-white/10 pt-2">
              <CompactSlider
                label="HDRI Reflections"
                valueText={video.envIntensity.toFixed(2)}
                min={0}
                max={2.5}
                step={0.05}
                value={video.envIntensity}
                onChange={(envIntensity) => updateVideo({ envIntensity })}
              />
              <CompactSlider
                label="Exposure"
                valueText={video.exposure.toFixed(2)}
                min={0.3}
                max={2.2}
                step={0.05}
                value={video.exposure}
                onChange={(exposure) => updateVideo({ exposure })}
              />
            </div>

            <div className="space-y-2 border-t border-white/10 pt-2">
              <CompactSlider
                label="Ambient Fill"
                valueText={stageLighting.ambientIntensity.toFixed(2)}
                min={0}
                max={2.5}
                step={0.05}
                value={stageLighting.ambientIntensity}
                onChange={(ambientIntensity) =>
                  updateStageLighting({ ambientIntensity })
                }
              />
              <ColorSwatchInput
                label="Ambient Color"
                value={stageLighting.ambientColor}
                onChange={(ambientColor) => updateStageLighting({ ambientColor })}
              />
            </div>

            <div className="space-y-2 border-t border-white/10 pt-2">
              <CompactSlider
                label="Hemisphere Fill"
                valueText={stageLighting.hemiIntensity.toFixed(2)}
                min={0}
                max={2.5}
                step={0.05}
                value={stageLighting.hemiIntensity}
                onChange={(hemiIntensity) => updateStageLighting({ hemiIntensity })}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <ColorSwatchInput
                  label="Hemi Sky"
                  value={stageLighting.hemiSkyColor}
                  onChange={(hemiSkyColor) => updateStageLighting({ hemiSkyColor })}
                />
                <ColorSwatchInput
                  label="Hemi Ground"
                  value={stageLighting.hemiGroundColor}
                  onChange={(hemiGroundColor) =>
                    updateStageLighting({ hemiGroundColor })
                  }
                />
              </div>
            </div>
          </CollapsibleSection>
        </div>
      )}

      {/* Stage Tab */}
      {activeTab === "stage" && (
        <div className="space-y-2.5">
          <CollapsibleSection
            title="Stage Floor Surface"
            badge={activeFloorName}
            defaultOpen={false}
          >
            <div className="grid grid-cols-2 gap-1.5">
              {STAGE_FLOOR_OPTIONS.map((opt) => {
                const isActive = stageLighting.floorStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.subtitle}
                    onClick={() => updateStageLighting({ floorStyle: opt.id })}
                    className={`rounded-xl border px-2.5 py-2 text-left transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      isActive
                        ? "border-sky-400/60 bg-sky-500/15 text-white"
                        : "border-white/10 bg-black/35 text-zinc-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <div className="text-[11px] font-medium">{opt.name}</div>
                  </button>
                );
              })}
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Stage Visibility" defaultOpen={false}>
            <div className="space-y-1.5">
              <TogglePill
                label="Show Stage Deck"
                checked={video.showPedestal}
                onChange={(showPedestal) => updateVideo({ showPedestal })}
              />
              <TogglePill
                label="Show Reference Grid"
                checked={video.showGrid}
                onChange={(showGrid) => updateVideo({ showGrid })}
              />
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Deck Finish & Scale" defaultOpen={false}>
            <div className="grid grid-cols-2 gap-1.5">
              <ColorSwatchInput
                label="Deck Base"
                value={stageLighting.floorBaseColor}
                onChange={(floorBaseColor) => updateStageLighting({ floorBaseColor })}
              />
              <ColorSwatchInput
                label="Rim Glow"
                value={stageLighting.floorAccentColor}
                onChange={(floorAccentColor) =>
                  updateStageLighting({ floorAccentColor })
                }
              />
            </div>

            <div className="space-y-2 border-t border-white/10 pt-2">
              <CompactSlider
                label="Rim Glow"
                valueText={stageLighting.floorGlowIntensity.toFixed(2)}
                min={0}
                max={3}
                step={0.05}
                value={stageLighting.floorGlowIntensity}
                onChange={(floorGlowIntensity) =>
                  updateStageLighting({ floorGlowIntensity })
                }
              />
              <CompactSlider
                label="Surface Roughness"
                valueText={stageLighting.floorRoughness.toFixed(2)}
                min={0.05}
                max={0.95}
                step={0.01}
                value={stageLighting.floorRoughness}
                onChange={(floorRoughness) => updateStageLighting({ floorRoughness })}
              />
              <CompactSlider
                label="Contact Shadow"
                valueText={stageLighting.contactShadowStrength.toFixed(2)}
                min={0}
                max={1}
                step={0.02}
                value={stageLighting.contactShadowStrength}
                onChange={(contactShadowStrength) =>
                  updateStageLighting({ contactShadowStrength })
                }
              />
              <CompactSlider
                label="Deck Scale"
                valueText={`${stageLighting.floorScale.toFixed(2)}x`}
                min={0.6}
                max={1.6}
                step={0.02}
                value={stageLighting.floorScale}
                onChange={(floorScale) => updateStageLighting({ floorScale })}
              />
            </div>
          </CollapsibleSection>
        </div>
      )}
    </div>
  );
});
