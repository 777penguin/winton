import { Button, Chip, ProgressBar } from "@heroui/react";
import { ArrowRight, CheckCircle2, Loader2, Square, Terminal } from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";

function formatEta(seconds: number | null): string {
  if (seconds === null) return "Calibrating...";
  if (seconds <= 0) return "Complete";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s remaining` : `${s}s remaining`;
}

export function ConversionQueueScreen() {
  const queueRunning = useWintonStore((s) => s.queueRunning);
  const overallPercent = useWintonStore((s) => s.queueOverallPercent);
  const statusLabel = useWintonStore((s) => s.queueStatusLabel);
  const etaSeconds = useWintonStore((s) => s.queueEtaSeconds);
  const queueItems = useWintonStore((s) => s.queueItems);
  const queueLogs = useWintonStore((s) => s.queueLogs);
  const readyHeroCount = useWintonStore((s) => s.readyHeroCount);

  const abortExtraction = useWintonStore((s) => s.abortExtraction);
  const setScreen = useWintonStore((s) => s.setScreen);

  const items = Object.values(queueItems);
  const pct = Math.min(100, Math.max(0, Math.round(overallPercent)));

  return (
    <div className="relative z-10 flex h-full w-full flex-col items-center justify-center overflow-y-auto p-6 winton-scroll">
      <section className="winton-glass-elevated winton-fresnel-ring w-full max-w-4xl rounded-3xl p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
          <h1 className="text-balance text-2xl font-semibold text-white">
            {queueRunning ? "Extracting & Indexing Heroes..." : "Extraction Queue Complete"}
          </h1>

          <Chip size="sm" variant="soft" className="tabular-nums">
            {formatEta(etaSeconds)}
          </Chip>
        </div>

        <div className="space-y-5">
          {/* Overall Progress Bar */}
          <div className="winton-glass rounded-2xl p-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-200">{statusLabel}</span>
              <span className="font-semibold tabular-nums text-white">{pct}%</span>
            </div>
            <ProgressBar aria-label="Overall extraction progress" value={pct}>
              <ProgressBar.Track className="h-2.5 overflow-hidden rounded-full bg-white/10">
                <ProgressBar.Fill
                  className="h-full rounded-full transition-[width] duration-300 ease-out"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: "var(--winton-accent)",
                  }}
                />
              </ProgressBar.Track>
            </ProgressBar>
          </div>

          {/* Per-Hero Status Cards */}
          <div className="grid max-h-60 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 winton-scroll">
            {items.map((item) => {
              const isReady = item.stage === "ready";
              const isActive =
                item.stage === "extracting" ||
                item.stage === "cleaning" ||
                item.stage === "indexing";
              const heroPct = Math.min(100, Math.max(0, Math.round(item.heroPercent)));
              return (
                <div
                  key={item.heroId}
                  className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-white">{item.heroName}</div>
                      <div className="truncate text-[11px] text-zinc-400">{item.statusLabel}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[11px] font-medium tabular-nums text-zinc-300">
                        {heroPct}%
                      </span>
                      <Chip
                        size="sm"
                        variant="soft"
                        color={isReady ? "success" : item.stage === "error" ? "danger" : "default"}
                      >
                        {isReady ? (
                          <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                        ) : isActive ? (
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : null}
                        {item.stage}
                      </Chip>
                    </div>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-[width] duration-300 ease-out"
                      style={{
                        width: `${heroPct}%`,
                        backgroundColor: isReady ? "#34d399" : "var(--winton-accent)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live DataTool Log Stream */}
          <div className="rounded-2xl border border-white/10 bg-black/55 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              Live Pipeline Log
            </div>
            <div className="h-28 overflow-y-auto font-mono text-[11px] leading-relaxed text-zinc-300 winton-scroll">
              {queueLogs.map((line, i) => (
                <div key={`${i}-${line.slice(0, 12)}`} className="truncate">
                  {line}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2">
            {queueRunning ? (
              <Button
                size="sm"
                variant="danger-soft"
                onPress={() => void abortExtraction()}
                className="winton-press"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel Queue
              </Button>
            ) : (
              <button
                type="button"
                onClick={() => setScreen("library")}
                className="winton-btn-glass px-3 py-1.5 text-xs font-medium"
              >
                Back to Hero Selector
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={readyHeroCount === 0}
            onClick={() => setScreen("studio")}
            className="winton-btn-primary group rounded-xl pl-5 pr-4 py-2 text-xs font-semibold tabular-nums winton-accent-glow"
            style={
              readyHeroCount > 0
                ? {
                    backgroundColor: "var(--winton-accent)",
                    color: "#05070c",
                  }
                : undefined
            }
          >
            <span>Enter Studio {readyHeroCount > 0 ? `(${readyHeroCount} Ready)` : ""}</span>
            <ArrowRight
              className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </div>
      </section>
    </div>
  );
}
