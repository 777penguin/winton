import { memo, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { perfTelemetry, type PerfSnapshot } from "../viewport/perfTelemetry";
import { useWintonStore } from "../stores/useWintonStore";
import type { PerfMetricKey } from "../types";

const METRIC_TOGGLES: Array<{ key: PerfMetricKey; label: string }> = [
  { key: "fps", label: "FPS" },
  { key: "fpsGraph", label: "FPS Graph" },
  { key: "frameTime", label: "Frame Time" },
  { key: "gpuGraph", label: "GPU Timing" },
  { key: "geometry", label: "Draw / Tris" },
  { key: "resources", label: "VRAM" },
  { key: "memory", label: "Heap & API" },
];

interface SparklineProps {
  values: number[];
  maxVal?: number;
  unit: string;
  title: string;
  subtitle?: string;
  accentColor?: string;
}

function Sparkline({
  values,
  maxVal,
  unit,
  title,
  subtitle,
  accentColor = "var(--winton-accent)",
}: SparklineProps) {
  const w = 260;
  const h = 58;
  const safeVals = values.length > 1 ? values : [0, 0];
  const peak = Math.max(maxVal ?? 1, ...safeVals, 0.001);

  const points = safeVals
    .map((v, i) => {
      const x = (i / Math.max(1, safeVals.length - 1)) * w;
      const y = h - Math.max(0, Math.min(1, v / peak)) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const areaPoints = `0,${h} ${points} ${w},${h}`;
  const latest = safeVals[safeVals.length - 1] ?? 0;
  const avg = safeVals.reduce((a, b) => a + b, 0) / safeVals.length;

  return (
    <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <div>
          <div className="text-[11px] font-medium text-zinc-200">{title}</div>
          {subtitle && <div className="text-[10px] text-zinc-500 tabular-nums">{subtitle}</div>}
        </div>
        <div className="text-right tabular-nums">
          <span className="text-xs font-semibold text-white">
            {latest.toFixed(unit === "FPS" ? 0 : 2)} {unit}
          </span>
          <div className="text-[10px] text-zinc-400">
            avg {avg.toFixed(unit === "FPS" ? 0 : 2)}
          </div>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="h-14 w-full overflow-visible">
        <line x1={0} y1={h * 0.5} x2={w} y2={h * 0.5} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
        <polygon points={areaPoints} fill={accentColor} fillOpacity={0.14} />
        <polyline
          points={points}
          fill="none"
          stroke={accentColor}
          strokeWidth={1.75}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export const PerformancePanel = memo(function PerformancePanel() {
  const [snap, setSnap] = useState<PerfSnapshot>(() => perfTelemetry.getSnapshot());
  const [showCustomize, setShowCustomize] = useState(false);

  const perfVisible = useWintonStore((s) => s.perfVisible);
  const togglePerfMetric = useWintonStore((s) => s.togglePerfMetric);
  const rendererBackend = useWintonStore((s) => s.rendererBackend);

  useEffect(() => {
    return perfTelemetry.subscribe(setSnap);
  }, []);

  const visibleCount = Object.values(perfVisible).filter(Boolean).length;

  return (
    <div className="space-y-3">
      {/* Metric Visibility Customizer */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 tabular-nums">
          Telemetry ({visibleCount}/{METRIC_TOGGLES.length} shown)
        </span>
        <button
          type="button"
          onClick={() => setShowCustomize((v) => !v)}
          className="rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
        >
          {showCustomize ? "Done" : "Hide / Show"}
        </button>
      </div>

      {showCustomize && (
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-2">
          {METRIC_TOGGLES.map((item) => {
            const on = perfVisible[item.key];
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={on}
                onClick={() => togglePerfMetric(item.key)}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                  on
                    ? "border-white/25 bg-white/15 text-white"
                    : "border-white/10 bg-black/30 text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {on ? (
                  <Eye className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                )}
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* FPS Summary */}
      {perfVisible.fps && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-zinc-400">Framerate</div>
            <div
              className="mt-0.5 text-xl font-bold tabular-nums"
              style={{ color: "var(--winton-accent)" }}
            >
              {Math.round(snap.fps)} <span className="text-xs font-medium text-zinc-300">FPS</span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-zinc-400">2% Low</div>
            <div className="mt-0.5 text-xl font-bold tabular-nums text-white">
              {Math.round(snap.fps1PctLow)}{" "}
              <span className="text-xs font-medium text-zinc-400">FPS</span>
            </div>
          </div>
        </div>
      )}

      {/* FPS Graph */}
      {perfVisible.fpsGraph && (
        <Sparkline
          values={snap.fpsHistory}
          maxVal={Math.max(120, ...snap.fpsHistory)}
          unit="FPS"
          title="FPS History"
        />
      )}

      {/* Frame Time */}
      {perfVisible.frameTime && (
        <div className="rounded-xl border border-white/10 bg-black/35 px-3 py-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Frame Time</span>
            <span className="font-semibold tabular-nums text-white">
              {snap.frameMs.toFixed(2)} ms
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500 tabular-nums">
            <span>Avg {snap.frameMsAvg.toFixed(2)} ms</span>
            <span>Peak {snap.frameMsMax.toFixed(2)} ms</span>
          </div>
        </div>
      )}

      {/* GPU / Render Timing Graph */}
      {perfVisible.gpuGraph && (
        <Sparkline
          values={snap.renderMsHistory}
          maxVal={Math.max(16.6, ...snap.renderMsHistory)}
          unit="ms"
          title="GPU / Render Pass Timing"
          subtitle={`CPU submit + pass (${snap.renderMsAvg.toFixed(2)} ms avg)`}
          accentColor="#34d399"
        />
      )}

      {/* Geometry / Draw Calls */}
      {perfVisible.geometry && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-white/10 bg-black/35 px-3 py-2">
            <div className="text-[10px] text-zinc-400">Draw Calls</div>
            <div className="text-sm font-semibold tabular-nums text-white">{snap.drawCalls}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/35 px-3 py-2">
            <div className="text-[10px] text-zinc-400">Triangles</div>
            <div className="text-sm font-semibold tabular-nums text-white">
              {snap.triangles.toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* GPU Resources */}
      {perfVisible.resources && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-white/10 bg-black/35 px-2.5 py-2">
            <div className="text-[10px] text-zinc-400">Meshes</div>
            <div className="text-xs font-semibold tabular-nums text-white">{snap.geometries}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/35 px-2.5 py-2">
            <div className="text-[10px] text-zinc-400">Textures</div>
            <div className="text-xs font-semibold tabular-nums text-white">{snap.textures}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/35 px-2.5 py-2">
            <div className="text-[10px] text-zinc-400">GPU Buffers</div>
            <div className="text-xs font-semibold tabular-nums text-white">
              {snap.gpuMemoryMb.toFixed(1)} MB
            </div>
          </div>
        </div>
      )}

      {/* Memory & API */}
      {perfVisible.memory && (
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-[11px]">
          <span className="text-zinc-400">{rendererBackend}</span>
          <span className="tabular-nums text-zinc-200">
            {snap.jsHeapMb !== null ? `JS Heap: ${snap.jsHeapMb.toFixed(1)} MB` : "WebGPU Active"}
          </span>
        </div>
      )}

      {visibleCount === 0 && (
        <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-center text-[11px] text-zinc-400">
          All metrics hidden. Click &quot;Hide / Show&quot; above to re-enable any readout.
        </div>
      )}
    </div>
  );
});
