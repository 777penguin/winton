import { memo } from "react";
import { Pause, Play, RotateCcw, ShieldCheck, Sparkles, Wind } from "lucide-react";
import { CLOTH_SIM_PRESETS, useWintonStore } from "../stores/useWintonStore";
import { CollapsibleSection } from "./CollapsibleSection";

const WIND_QUICK_ANGLES = [0, 90, 180, 270] as const;

function ClothSlider({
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

function ClothToggleChip({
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
      className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] disabled:opacity-45 disabled:active:scale-100 ${
        checked
          ? "border-sky-400/50 bg-sky-500/15 text-sky-100"
          : "border-white/10 bg-black/35 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
      }`}
    >
      <span className="truncate">{label}</span>
      <span
        className={`h-2 w-2 shrink-0 rounded-full transition-colors ${
          checked ? "bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.7)]" : "bg-white/20"
        }`}
      />
    </button>
  );
}

export const ClothSimPanel = memo(function ClothSimPanel() {
  const clothSim = useWintonStore((s) => s.clothSim);
  const activeActorId = useWintonStore((s) => s.activeActorId);
  const actorClothStats = useWintonStore((s) => s.actorClothStats);
  const updateClothSim = useWintonStore((s) => s.updateClothSim);
  const applyClothPreset = useWintonStore((s) => s.applyClothPreset);
  const resetClothSim = useWintonStore((s) => s.resetClothSim);

  const stats = actorClothStats[activeActorId] ?? null;

  const handleSolveNow = () => {
    window.dispatchEvent(new CustomEvent("winton:cloth-settle"));
  };

  const handleReset = () => {
    window.dispatchEvent(new CustomEvent("winton:cloth-reset"));
    resetClothSim();
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Top Action Bar */}
      <div className="space-y-1.5 rounded-2xl border border-white/10 bg-black/30 p-2">
        <button
          type="button"
          role="switch"
          aria-checked={clothSim.enabled}
          onClick={() => updateClothSim({ enabled: !clothSim.enabled })}
          className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 text-[11px] font-medium transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.96] hover:border-white/20"
        >
          <span className="flex items-center gap-1.5 text-zinc-100">
            <ShieldCheck
              aria-hidden="true"
              className={`h-3.5 w-3.5 ${
                clothSim.enabled ? "text-sky-300" : "text-zinc-500"
              }`}
            />
            Cloth Solver Active
          </span>
          <span
            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
              clothSim.enabled ? "bg-sky-500/80" : "bg-white/15"
            }`}
          >
            <span
              className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                clothSim.enabled ? "translate-x-3.5" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>

        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            disabled={!clothSim.enabled}
            onClick={handleSolveNow}
            className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-200 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:border-sky-400/40 hover:bg-sky-500/15 hover:text-white disabled:opacity-45 disabled:active:scale-100"
          >
            <Play className="h-3 w-3 translate-x-[0.5px]" aria-hidden="true" />
            Solve Now
          </button>

          <button
            type="button"
            disabled={!clothSim.enabled}
            onClick={() => updateClothSim({ frozen: !clothSim.frozen })}
            className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] disabled:opacity-45 disabled:active:scale-100 ${
              clothSim.frozen
                ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-200"
                : "border-white/10 bg-white/[0.04] text-zinc-200 hover:border-white/25 hover:bg-white/10"
            }`}
          >
            <span className="winton-icon-swap h-3 w-3" aria-hidden="true">
              <Play className="h-3 w-3 translate-x-[0.5px]" data-active={clothSim.frozen} />
              <Pause className="h-3 w-3" data-active={!clothSim.frozen} />
            </span>
            {clothSim.frozen ? "Unfreeze" : "Freeze"}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-300 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* Live Actor Diagnostics Card */}
      <CollapsibleSection
        title="Actor Cloth Diagnostics"
        badge={
          stats && stats.simBones > 0
            ? `${stats.clothChains + stats.hairChains} chains · ${stats.lastSolveMs.toFixed(1)}ms`
            : "Idle"
        }
        defaultOpen={false}
      >
        {stats && stats.simBones > 0 ? (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { label: "Cloth Chains", value: stats.clothChains },
                  { label: "Hair Chains", value: stats.hairChains },
                  { label: "Sim Bones", value: stats.simBones },
                  { label: "Collider Tris", value: stats.colliderTris },
                ] as const
              ).map((metric) => (
                <div
                  key={metric.label}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2 py-1"
                >
                  <span className="text-[10px] text-zinc-400">{metric.label}</span>
                  <span className="font-semibold tabular-nums text-zinc-100">
                    {metric.value.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2 py-1 text-[11px]">
              <span className="text-zinc-400">Collision Resolution</span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                  stats.penetrationsAfter === 0
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                    : "border-amber-400/35 bg-amber-500/15 text-amber-300"
                }`}
              >
                Clips: {stats.penetrationsBefore} → {stats.penetrationsAfter}
              </span>
            </div>
          </>
        ) : (
          <div className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-2 text-[11px] text-zinc-500 text-pretty">
            No unrigged cloth/hair chains detected on this model (or still loading).
          </div>
        )}
      </CollapsibleSection>

      {/* Presets Grid */}
      <CollapsibleSection
        title="Simulation Presets"
        icon={<Sparkles className="h-3 w-3" aria-hidden="true" />}
        badge={CLOTH_SIM_PRESETS.find((p) => p.id === clothSim.preset)?.name}
        defaultOpen={false}
      >
        <div className="grid grid-cols-2 gap-1.5">
          {CLOTH_SIM_PRESETS.map((preset) => {
            const active = clothSim.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.subtitle}
                onClick={() => applyClothPreset(preset.id)}
                className={`rounded-xl border px-2.5 py-2 text-left transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  active
                    ? "border-sky-400/60 bg-sky-500/15 ring-1 ring-sky-400/25"
                    : "border-white/10 bg-black/35 hover:border-white/25 hover:bg-white/[0.06]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[11px] font-medium text-zinc-100">
                    {preset.name}
                  </span>
                  {active && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </CollapsibleSection>

      {/* Targets & Simulation Mode */}
      <CollapsibleSection
        title="Targets & Simulation Mode"
        badge={clothSim.livePhysics ? "Live" : "Static"}
        defaultOpen={false}
      >
        <div className="grid grid-cols-2 gap-1.5">
          <ClothToggleChip
            label="Cloth & Skirts"
            checked={clothSim.solveCloth}
            disabled={!clothSim.enabled}
            onToggle={() => updateClothSim({ solveCloth: !clothSim.solveCloth })}
          />
          <ClothToggleChip
            label="Hair Strands"
            checked={clothSim.solveHair}
            disabled={!clothSim.enabled}
            onToggle={() => updateClothSim({ solveHair: !clothSim.solveHair })}
          />
          <ClothToggleChip
            label="Live Physics"
            checked={clothSim.livePhysics}
            disabled={!clothSim.enabled}
            onToggle={() => updateClothSim({ livePhysics: !clothSim.livePhysics })}
          />
          <ClothToggleChip
            label="Override Clip Cloth"
            checked={clothSim.overrideClipCloth}
            disabled={!clothSim.enabled}
            onToggle={() =>
              updateClothSim({ overrideClipCloth: !clothSim.overrideClipCloth })
            }
          />
        </div>
      </CollapsibleSection>

      {/* Drape & Collision Sliders */}
      <CollapsibleSection
        title="Drape & Collision"
        badge={`${clothSim.collisionMargin.toFixed(2)}x`}
        defaultOpen={false}
      >
        <ClothSlider
          label="Collision Margin"
          value={clothSim.collisionMargin}
          min={0.4}
          max={2.2}
          step={0.05}
          suffix="x"
          disabled={!clothSim.enabled}
          onChange={(v) => updateClothSim({ collisionMargin: v })}
        />
        <ClothSlider
          label="Gravity Drape"
          value={clothSim.gravity}
          min={0.0}
          max={2.0}
          step={0.05}
          disabled={!clothSim.enabled}
          onChange={(v) => updateClothSim({ gravity: v })}
        />
        <ClothSlider
          label="Rest Stiffness"
          value={clothSim.stiffness}
          min={0.05}
          max={0.95}
          step={0.02}
          disabled={!clothSim.enabled}
          onChange={(v) => updateClothSim({ stiffness: v })}
        />
        <ClothSlider
          label="Air Damping"
          value={clothSim.damping}
          min={0.15}
          max={0.98}
          step={0.02}
          disabled={!clothSim.enabled}
          onChange={(v) => updateClothSim({ damping: v })}
        />
      </CollapsibleSection>

      {/* Studio Wind Rig */}
      <CollapsibleSection
        title="Studio Wind Rig"
        icon={<Wind className="h-3 w-3" aria-hidden="true" />}
        badge={clothSim.windStrength > 0.01 ? `${clothSim.windStrength.toFixed(2)}` : "Off"}
        defaultOpen={false}
      >
        <ClothSlider
          label="Wind Strength"
          value={clothSim.windStrength}
          min={0.0}
          max={2.0}
          step={0.05}
          disabled={!clothSim.enabled}
          onChange={(v) => updateClothSim({ windStrength: v })}
        />
        <div className="space-y-1.5">
          <ClothSlider
            label="Wind Direction"
            value={clothSim.windDirectionDeg}
            min={0}
            max={360}
            step={5}
            decimals={0}
            suffix="°"
            disabled={!clothSim.enabled}
            onChange={(v) => updateClothSim({ windDirectionDeg: v })}
          />
          <div className="grid grid-cols-4 gap-1">
            {WIND_QUICK_ANGLES.map((deg) => (
              <button
                key={deg}
                type="button"
                disabled={!clothSim.enabled}
                onClick={() => updateClothSim({ windDirectionDeg: deg })}
                className={`rounded-lg border py-1 text-[10px] font-medium tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] disabled:opacity-45 disabled:active:scale-100 ${
                  Math.round(clothSim.windDirectionDeg) === deg
                    ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                    : "border-white/10 bg-black/35 text-zinc-400 hover:text-white"
                }`}
              >
                {deg}°
              </button>
            ))}
          </div>
        </div>
        <ClothSlider
          label="Turbulence"
          value={clothSim.windTurbulence}
          min={0.0}
          max={1.0}
          step={0.05}
          disabled={!clothSim.enabled}
          onChange={(v) => updateClothSim({ windTurbulence: v })}
        />
      </CollapsibleSection>
    </div>
  );
});
