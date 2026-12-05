import { memo } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { POST_LOOK_PRESETS, usePostFxStore } from "../stores/usePostFxStore";
import type { PostLookPresetId } from "../types";
import { CollapsibleSection } from "./CollapsibleSection";

const LOOK_PRESET_IDS: PostLookPresetId[] = [
  "neutral",
  "hero-gallery",
  "editorial",
  "cyber-neon",
  "golden",
  "noir",
];

function FxSlider({
  label,
  value,
  min,
  max,
  step,
  decimals = 2,
  suffix = "",
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  suffix?: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-300">{label}</span>
        <span className="font-medium tabular-nums text-sky-200">
          {value.toFixed(decimals)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-sky-400 disabled:opacity-45"
      />
    </label>
  );
}

function FxSwitch({
  checked,
  disabled = false,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className="flex shrink-0 items-center py-0.5 transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-45 disabled:active:scale-100"
    >
      <span
        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors duration-150 ${
          checked ? "bg-sky-500/80" : "bg-white/15"
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform duration-150 ${
            checked ? "translate-x-3.5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

function FxToggleRow({
  label,
  checked,
  disabled = false,
  onToggle,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-medium text-zinc-200 transition-[color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100"
    >
      <span>{label}</span>
      <span
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-150 ${
          checked ? "bg-sky-500/80" : "bg-white/15"
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform duration-150 ${
            checked ? "translate-x-3.5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export const PostProcessingPanel = memo(function PostProcessingPanel() {
  const fx = usePostFxStore((s) => s.settings);
  const updatePostFx = usePostFxStore((s) => s.updatePostFx);
  const applyLookPreset = usePostFxStore((s) => s.applyLookPreset);
  const resetPostFx = usePostFxStore((s) => s.resetPostFx);

  const disabled = !fx.enabled;
  const opticalActiveCount = [
    fx.vignetteEnabled,
    fx.chromaticEnabled,
    fx.grainEnabled,
    fx.sharpenEnabled,
  ].filter(Boolean).length;

  return (
    <div className="space-y-2.5 text-xs">
      {/* Master Enable + Reset */}
      <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/30 px-2.5 py-2">
        <button
          type="button"
          role="switch"
          aria-checked={fx.enabled}
          onClick={() => updatePostFx({ enabled: !fx.enabled })}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-[11px] font-medium transition-[color,transform] duration-150 ease-out active:scale-[0.98]"
        >
          <span className="flex items-center gap-1.5 text-zinc-100">
            <Sparkles
              className={`h-3.5 w-3.5 ${fx.enabled ? "text-sky-300" : "text-zinc-500"}`}
              aria-hidden="true"
            />
            <span>Post-Processing Active</span>
          </span>
          <span
            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-150 ${
              fx.enabled ? "bg-sky-500/80" : "bg-white/15"
            }`}
          >
            <span
              className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform duration-150 ${
                fx.enabled ? "translate-x-3.5" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>
        <button
          type="button"
          title="Reset Post-Processing"
          aria-label="Reset Post-Processing"
          onClick={resetPostFx}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {/* Look Presets */}
      <CollapsibleSection
        title="Look Preset"
        badge={POST_LOOK_PRESETS[fx.lookPreset].label}
        defaultOpen={false}
        bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
      >
        <div className="grid grid-cols-3 gap-1">
          {LOOK_PRESET_IDS.map((id) => {
            const preset = POST_LOOK_PRESETS[id];
            const active = fx.lookPreset === id;
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => applyLookPreset(id)}
                className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] disabled:opacity-45 disabled:active:scale-100 ${
                  active
                    ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
                    : "border-white/10 bg-black/35 text-zinc-400 hover:text-white"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </CollapsibleSection>

      {/* Bloom (HDR Glow) */}
      <CollapsibleSection
        title="Bloom (HDR Glow)"
        defaultOpen={false}
        headerRight={
          <FxSwitch
            checked={fx.bloomEnabled}
            disabled={disabled}
            label="Toggle Bloom (HDR Glow)"
            onToggle={() => updatePostFx({ bloomEnabled: !fx.bloomEnabled })}
          />
        }
        bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
      >
        <FxSlider
          label="Strength"
          value={fx.bloomStrength}
          min={0}
          max={1.5}
          step={0.02}
          disabled={disabled || !fx.bloomEnabled}
          onChange={(bloomStrength) => updatePostFx({ bloomStrength })}
        />
        <FxSlider
          label="Threshold"
          value={fx.bloomThreshold}
          min={0.1}
          max={2.0}
          step={0.02}
          disabled={disabled || !fx.bloomEnabled}
          onChange={(bloomThreshold) => updatePostFx({ bloomThreshold })}
        />
        <FxSlider
          label="Radius"
          value={fx.bloomRadius}
          min={0.05}
          max={1.0}
          step={0.02}
          disabled={disabled || !fx.bloomEnabled}
          onChange={(bloomRadius) => updatePostFx({ bloomRadius })}
        />
      </CollapsibleSection>

      {/* Depth of Field (Bokeh Blur) */}
      <CollapsibleSection
        title="Depth of Field (Bokeh)"
        defaultOpen={false}
        headerRight={
          <FxSwitch
            checked={fx.dofEnabled}
            disabled={disabled}
            label="Toggle Depth of Field (Bokeh)"
            onToggle={() => updatePostFx({ dofEnabled: !fx.dofEnabled })}
          />
        }
        bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
      >
        <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-300">
          <span>Auto-Focus on Target</span>
          <input
            type="checkbox"
            checked={fx.dofAutoFocus}
            disabled={disabled || !fx.dofEnabled}
            onChange={(e) => updatePostFx({ dofAutoFocus: e.target.checked })}
          />
        </label>
        {!fx.dofAutoFocus && (
          <FxSlider
            label="Focus Distance"
            value={fx.dofFocusDistance}
            min={0.3}
            max={12.0}
            step={0.05}
            suffix="m"
            disabled={disabled || !fx.dofEnabled}
            onChange={(dofFocusDistance) => updatePostFx({ dofFocusDistance })}
          />
        )}
        <FxSlider
          label="Focus Range"
          value={fx.dofFocalRange}
          min={0.1}
          max={6.0}
          step={0.05}
          suffix="m"
          disabled={disabled || !fx.dofEnabled}
          onChange={(dofFocalRange) => updatePostFx({ dofFocalRange })}
        />
        <FxSlider
          label="Bokeh Scale"
          value={fx.dofBokehScale}
          min={0.2}
          max={8.0}
          step={0.1}
          decimals={1}
          disabled={disabled || !fx.dofEnabled}
          onChange={(dofBokehScale) => updatePostFx({ dofBokehScale })}
        />
      </CollapsibleSection>

      {/* Soft Focus / Gaussian Blur */}
      <CollapsibleSection
        title="Gaussian Blur"
        defaultOpen={false}
        headerRight={
          <FxSwitch
            checked={fx.blurEnabled}
            disabled={disabled}
            label="Toggle Gaussian Blur"
            onToggle={() => updatePostFx({ blurEnabled: !fx.blurEnabled })}
          />
        }
      >
        <FxSlider
          label="Blur Radius"
          value={fx.blurStrength}
          min={0.1}
          max={4.0}
          step={0.05}
          disabled={disabled || !fx.blurEnabled}
          onChange={(blurStrength) => updatePostFx({ blurStrength })}
        />
      </CollapsibleSection>

      {/* Optical & Film FX */}
      <CollapsibleSection
        title="Optical & Film"
        badge={opticalActiveCount > 0 ? `${opticalActiveCount} on` : "Off"}
        defaultOpen={false}
      >
        <FxToggleRow
          label="Lens Vignette"
          checked={fx.vignetteEnabled}
          disabled={disabled}
          onToggle={() => updatePostFx({ vignetteEnabled: !fx.vignetteEnabled })}
        />
        {fx.vignetteEnabled && (
          <FxSlider
            label="Vignette Strength"
            value={fx.vignetteStrength}
            min={0.05}
            max={0.85}
            step={0.02}
            disabled={disabled}
            onChange={(vignetteStrength) => updatePostFx({ vignetteStrength })}
          />
        )}

        <FxToggleRow
          label="Chromatic Aberration"
          checked={fx.chromaticEnabled}
          disabled={disabled}
          onToggle={() => updatePostFx({ chromaticEnabled: !fx.chromaticEnabled })}
        />
        {fx.chromaticEnabled && (
          <FxSlider
            label="Fringe Strength"
            value={fx.chromaticStrength}
            min={0.05}
            max={1.5}
            step={0.05}
            disabled={disabled}
            onChange={(chromaticStrength) => updatePostFx({ chromaticStrength })}
          />
        )}

        <FxToggleRow
          label="Film Grain"
          checked={fx.grainEnabled}
          disabled={disabled}
          onToggle={() => updatePostFx({ grainEnabled: !fx.grainEnabled })}
        />
        {fx.grainEnabled && (
          <FxSlider
            label="Grain Amount"
            value={fx.grainStrength}
            min={0.005}
            max={0.15}
            step={0.005}
            decimals={3}
            disabled={disabled}
            onChange={(grainStrength) => updatePostFx({ grainStrength })}
          />
        )}

        <FxToggleRow
          label="Crisp Sharpen"
          checked={fx.sharpenEnabled}
          disabled={disabled}
          onToggle={() => updatePostFx({ sharpenEnabled: !fx.sharpenEnabled })}
        />
        {fx.sharpenEnabled && (
          <FxSlider
            label="Sharpness"
            value={fx.sharpenStrength}
            min={0.05}
            max={1.0}
            step={0.05}
            disabled={disabled}
            onChange={(sharpenStrength) => updatePostFx({ sharpenStrength })}
          />
        )}
      </CollapsibleSection>

      {/* Color Grading */}
      <CollapsibleSection
        title="Color Grade"
        defaultOpen={false}
        bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
      >
        <FxSlider
          label="Exposure Trim"
          value={fx.exposureOffset}
          min={-1.0}
          max={1.0}
          step={0.02}
          suffix=" EV"
          disabled={disabled}
          onChange={(exposureOffset) => updatePostFx({ exposureOffset })}
        />
        <FxSlider
          label="Contrast"
          value={fx.contrast}
          min={-0.5}
          max={0.6}
          step={0.02}
          disabled={disabled}
          onChange={(contrast) => updatePostFx({ contrast })}
        />
        <FxSlider
          label="Saturation"
          value={fx.saturation}
          min={-1.0}
          max={0.8}
          step={0.02}
          disabled={disabled}
          onChange={(saturation) => updatePostFx({ saturation })}
        />
        <FxSlider
          label="Temperature"
          value={fx.temperature}
          min={-1.0}
          max={1.0}
          step={0.02}
          disabled={disabled}
          onChange={(temperature) => updatePostFx({ temperature })}
        />
      </CollapsibleSection>
    </div>
  );
});
