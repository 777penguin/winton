import { Button, Chip } from "@heroui/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Settings,
  Wrench,
} from "lucide-react";
import { WintonLogo } from "../components/WintonLogo";
import { openExternalLink } from "../host/desktopHost";
import { useWintonStore } from "../stores/useWintonStore";

export function OnboardingScreen() {
  const isDesktopRuntime = useWintonStore((s) => s.isDesktopRuntime);
  const config = useWintonStore((s) => s.config);
  const hardware = useWintonStore((s) => s.hardware);
  const deps = useWintonStore((s) => s.deps);
  const depsLoading = useWintonStore((s) => s.depsLoading);

  const browseAndApplyPath = useWintonStore((s) => s.browseAndApplyPath);
  const updateConfig = useWintonStore((s) => s.updateConfig);
  const rescanDependencies = useWintonStore((s) => s.rescanDependencies);
  const loadHeroCatalog = useWintonStore((s) => s.loadHeroCatalog);
  const setScreen = useWintonStore((s) => s.setScreen);
  const openSettings = useWintonStore((s) => s.openSettings);

  const ready = Boolean(deps?.allReady);

  const markSetupCompleteIfReady = () => {
    if (ready && !config.setupCompleted) {
      void updateConfig({ setupCompleted: true });
    }
  };

  const handleContinue = async () => {
    markSetupCompleteIfReady();
    setScreen("library");
    await loadHeroCatalog();
  };

  const handleOpenStudio = () => {
    markSetupCompleteIfReady();
    setScreen("studio");
  };

  return (
    <div className="relative z-10 flex h-full w-full flex-col justify-between overflow-y-auto px-6 py-5 winton-scroll">
      {/* Top Bar */}
      <header className="flex w-full items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <WintonLogo variant="minimal" className="h-[18px] w-auto shrink-0 text-white" />
          <div className="flex items-center gap-2">
            <h1 className="text-balance text-lg font-semibold tracking-tight text-white">Winton</h1>
            {!isDesktopRuntime && (
              <Chip size="sm" variant="soft" color="warning">
                Browser Preview
              </Chip>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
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

      {/* Main Onboarding Panel */}
      <main className="mx-auto my-4 w-full max-w-5xl">
        <section className="winton-glass-elevated winton-fresnel-ring rounded-3xl p-6 sm:p-7">
          <div className="flex flex-col gap-2 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-balance text-2xl font-semibold tracking-tight text-white">
              Do you have the local dependancies?
            </h2>

            <button
              type="button"
              onClick={() => void rescanDependencies()}
              disabled={depsLoading}
              className="winton-btn-glass shrink-0 px-2.5 py-1.5 text-xs font-medium"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${depsLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{depsLoading ? "Scanning..." : "Re-Scan"}</span>
            </button>
          </div>

          <div className="space-y-4">
            {/* Dependency Cards */}
            <div className="grid gap-4 md:grid-cols-2">
              {/* Overwatch 2 Install */}
              <div className="winton-glass flex flex-col justify-between rounded-2xl p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      Overwatch 2 Installation
                    </span>
                    {deps?.overwatch.found ? (
                      <Chip size="sm" color="success" variant="soft">
                        <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                        Detected
                      </Chip>
                    ) : (
                      <Chip size="sm" color="danger" variant="soft">
                        <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                        Not Found
                      </Chip>
                    )}
                  </div>

                  {!deps?.overwatch.found && (
                    <p className="mt-1.5 text-pretty text-xs text-zinc-300">
                      {deps?.overwatch.message ?? "Checking standard Battle.net and Steam paths..."}
                    </p>
                  )}

                  {deps?.overwatch.gameRunning && (
                    <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                      <AlertTriangle
                        className="h-8 w-8 shrink-0 text-amber-300"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-pretty">
                        Overwatch.exe is currently running. Close the game before extracting so
                        game archives aren&apos;t locked.
                      </span>
                    </div>
                  )}

                  <div className="mt-3 rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-[11px] text-zinc-300 break-all">
                    {deps?.overwatch.path || config.overwatchPath || "No folder selected"}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => void browseAndApplyPath("overwatch")}
                    className="winton-press"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Browse Overwatch Folder
                  </Button>
                </div>
              </div>

              {/* DataTool */}
              <div className="winton-glass flex flex-col justify-between rounded-2xl p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      OverTools DataTool CLI
                    </span>
                    {deps?.datatool.found ? (
                      <Chip size="sm" color="success" variant="soft">
                        <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                        Verified
                      </Chip>
                    ) : (
                      <Chip size="sm" color="warning" variant="soft">
                        <Wrench className="mr-1 h-3 w-3" aria-hidden="true" />
                        Required
                      </Chip>
                    )}
                  </div>

                  {!deps?.datatool.found && (
                    <p className="mt-1.5 text-pretty text-xs text-zinc-300">
                      {deps?.datatool.message ?? "Searching PATH and Downloads for DataTool.exe..."}
                    </p>
                  )}

                  <div className="mt-3 rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-[11px] text-zinc-300 break-all">
                    {deps?.datatool.path || config.datatoolPath || "DataTool.exe not located"}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => void browseAndApplyPath("datatool")}
                    className="winton-press"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Point to DataTool.exe
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => void openExternalLink(deps?.datatool.githubUrl)}
                    className="winton-press"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Official GitHub Releases
                  </Button>
                </div>
              </div>
            </div>

            {/* Local Library Directory */}
            <div className="winton-glass flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-semibold text-white">
                    Where should Winton assets go?
                  </span>
                  {hardware && (
                    <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-zinc-400">
                      <HardDrive className="h-3 w-3" aria-hidden="true" />
                      {hardware.libraryFreeGb} GB free
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                  {config.libraryPath}
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="winton-press shrink-0"
                onPress={() => void browseAndApplyPath("library")}
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Change Folder
              </Button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-4">
            <Button
              variant="ghost"
              size="md"
              onPress={handleOpenStudio}
              className="winton-press text-zinc-300"
            >
              Open Studio
            </Button>
            <button
              type="button"
              disabled={!ready}
              onClick={() => void handleContinue()}
              className="winton-btn-primary group rounded-xl pl-5 pr-4 py-2 text-sm font-medium winton-accent-glow"
              style={
                ready
                  ? {
                      backgroundColor: "var(--winton-accent)",
                      color: "#05070c",
                    }
                  : undefined
              }
            >
              <span>Select Characters</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>
      </main>

      {/* Disclaimer Footer */}
      <footer className="flex w-full items-center text-[11px] text-zinc-500">
        <span>
          Unofficial, non-commercial Overwatch 2 fan-project tool. All hero models, textures, and
          trademarks belong to Blizzard Entertainment, Inc.
        </span>
      </footer>
    </div>
  );
}
