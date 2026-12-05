import { useEffect } from "react";
import { Button, Chip, Input, Switch } from "@heroui/react";
import {
  AlertTriangle,
  Blocks,
  Camera,
  Check,
  ExternalLink,
  FolderCog,
  FolderOpen,
  Gamepad2,
  Monitor,
  Palette,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import { openExternalLink } from "../host/desktopHost";
import { WINTON_THEMES } from "../theme/themes";
import { useWintonStore } from "../stores/useWintonStore";
import type {
  ExportImageFormat,
  ExportResolutionPreset,
  NavigationPreset,
  SettingsTabId,
  StartupScreen,
  ToneMappingMode,
} from "../types";

const SETTINGS_NAV: Array<{
  id: SettingsTabId;
  label: string;
  icon: typeof Palette;
}> = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "video", label: "Video", icon: Monitor },
  { id: "controls", label: "Controls", icon: Gamepad2 },
  { id: "export", label: "Export", icon: Camera },
  { id: "paths", label: "Paths & Pipeline", icon: FolderCog },
  { id: "tools", label: "Additional Tools", icon: Blocks },
];

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-white">{title}</div>
        {description && <p className="mt-0.5 text-[11px] text-zinc-400">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const settingsOpen = useWintonStore((s) => s.settingsOpen);
  const settingsTab = useWintonStore((s) => s.settingsTab);
  const config = useWintonStore((s) => s.config);
  const deps = useWintonStore((s) => s.deps);
  const depsLoading = useWintonStore((s) => s.depsLoading);
  const fortniteStatus = useWintonStore((s) => s.fortniteStatus);
  const fortniteStatusLoading = useWintonStore((s) => s.fortniteStatusLoading);

  const closeSettings = useWintonStore((s) => s.closeSettings);
  const setScreen = useWintonStore((s) => s.setScreen);
  const setSettingsTab = useWintonStore((s) => s.setSettingsTab);
  const setTheme = useWintonStore((s) => s.setTheme);
  const updateConfig = useWintonStore((s) => s.updateConfig);
  const updateVideoSettings = useWintonStore((s) => s.updateVideoSettings);
  const updateControlSettings = useWintonStore((s) => s.updateControlSettings);
  const updateExportSettings = useWintonStore((s) => s.updateExportSettings);
  const resetSettingsSection = useWintonStore((s) => s.resetSettingsSection);
  const browseAndApplyPath = useWintonStore((s) => s.browseAndApplyPath);
  const rescanDependencies = useWintonStore((s) => s.rescanDependencies);
  const refreshFortniteStatus = useWintonStore((s) => s.refreshFortniteStatus);

  useEffect(() => {
    if (settingsOpen && settingsTab === "tools" && !fortniteStatus && !fortniteStatusLoading) {
      void refreshFortniteStatus();
    }
  }, [settingsOpen, settingsTab, fortniteStatus, fortniteStatusLoading, refreshFortniteStatus]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeSettings();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen, closeSettings]);

  if (!settingsOpen) return null;

  const { video, controls, export: exp } = config;
  const activeNav = SETTINGS_NAV.find((n) => n.id === settingsTab) ?? SETTINGS_NAV[0];

  const previewFilename = `${exp.filenameTemplate
    .replace("{hero}", "juno")
    .replace("{skin}", "overwatch")
    .replace("{pose}", "heroic")
    .replace("{timestamp}", "20261128_1055")}.${exp.format}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSettings();
      }}
    >
      <div className="winton-glass-elevated winton-fresnel-ring h-[min(86vh,740px)] w-full max-w-5xl rounded-3xl">
        <div className="flex h-full w-full overflow-hidden rounded-[inherit]">
          {/* Left Sidebar */}
          <aside className="flex w-52 shrink-0 flex-col border-r border-white/10 bg-black/35 p-4 sm:w-56">
            <nav className="space-y-1">
              {SETTINGS_NAV.map((item) => {
                const Icon = item.icon;
                const active = settingsTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSettingsTab(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      active
                        ? "border border-white/15 bg-white/12 text-white shadow-sm"
                        : "border border-transparent text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                    }`}
                  >
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={active ? { color: "var(--winton-accent)" } : undefined}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-medium">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Right Content */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Header */}
            <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-4">
              <h2 className="text-balance text-base font-semibold text-white">{activeNav.label}</h2>
              <button
                type="button"
                onClick={closeSettings}
                className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-zinc-300 transition-[transform,background-color,color] duration-150 ease-out hover:bg-white/15 hover:text-white active:scale-[0.96]"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>

          {/* Scrollable Tab Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 winton-scroll">
            {settingsTab === "appearance" && (
              <>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="mb-3 text-xs font-semibold text-white">Theme Presets</div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {WINTON_THEMES.map((theme) => {
                      const active = config.themeId === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => void setTheme(theme.id)}
                          className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                            active
                              ? "border-white/35 bg-white/12 text-white"
                              : "border-white/10 bg-black/30 text-zinc-300 hover:bg-white/[0.07]"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-4 w-4 rounded-full border border-white/25"
                              style={{ backgroundColor: theme.accent }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-medium">{theme.name}</span>
                          </div>
                          {active && <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" />}
                        </button>
                      );
                    })}

                    <label
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                        config.themeId === "custom"
                          ? "border-white/35 bg-white/12 text-white"
                          : "border-white/10 bg-black/30 text-zinc-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-4 w-4 rounded-full border border-white/30"
                          style={{
                            background:
                              config.themeId === "custom"
                                ? config.customAccent
                                : "conic-gradient(from 0deg, #38bdf8, #818cf8, #fb7185, #f59e0b, #34d399, #38bdf8)",
                          }}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-medium tabular-nums">
                          Custom ({config.customAccent})
                        </span>
                      </div>
                      <input
                        type="color"
                        value={config.customAccent}
                        onChange={(e) => void setTheme("custom", e.target.value)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                <SettingRow
                  title="Animated Liquid Caustics Backdrop"
                  description="Disable for a static obsidian gradient on setup & library screens to save GPU idle power."
                >
                  <Switch
                    size="sm"
                    isSelected={video.animatedBackground}
                    onChange={(val) => void updateVideoSettings({ animatedBackground: val })}
                  >
                    <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                      {video.animatedBackground ? "Enabled" : "Static"}
                    </Switch.Content>
                  </Switch>
                </SettingRow>
              </>
            )}

            {settingsTab === "video" && (
              <>
                <SettingRow title="Fullscreen" description="Alt + Enter">
                  <Switch
                    size="sm"
                    isSelected={video.fullscreen}
                    onChange={(val) => void updateVideoSettings({ fullscreen: val })}
                  >
                    <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                      {video.fullscreen ? "Fullscreen" : "Windowed"}
                    </Switch.Content>
                  </Switch>
                </SettingRow>

                <SettingRow
                  title="Viewport Resolution Scale"
                  description="Multiplies native display DPR inside the 3D WebGPU stage."
                >
                  <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
                    {[0.5, 0.75, 1.0, 1.5, 2.0].map((scale) => {
                      const active = Math.abs(video.resolutionScale - scale) < 0.01;
                      return (
                        <button
                          key={scale}
                          type="button"
                          onClick={() => void updateVideoSettings({ resolutionScale: scale })}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                            active ? "text-zinc-950" : "text-zinc-300 hover:bg-white/10"
                          }`}
                          style={active ? { backgroundColor: "var(--winton-accent)" } : undefined}
                        >
                          {scale}×
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>

                <SettingRow
                  title="Tone Mapping"
                  description="Filmic curve applied to studio lighting and HDR hair/visor bloom."
                >
                  <select
                    value={video.toneMapping}
                    onChange={(e) =>
                      void updateVideoSettings({ toneMapping: e.target.value as ToneMappingMode })
                    }
                    className="rounded-xl border border-white/15 bg-black/55 px-3 py-1.5 text-xs text-white outline-none"
                  >
                    <option value="aces">ACES Filmic (Default)</option>
                    <option value="agx">AgX Studio</option>
                    <option value="neutral">Khronos Neutral</option>
                    <option value="reinhard">Reinhard</option>
                  </select>
                </SettingRow>

                <SettingRow
                  title="Viewport Exposure"
                  description={`Global renderer exposure (${video.exposure.toFixed(2)} EV)`}
                >
                  <div className="flex w-52 items-center gap-3">
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={video.exposure}
                      onChange={(e) =>
                        void updateVideoSettings({ exposure: Number(e.target.value) })
                      }
                      className="w-full accent-zinc-200"
                    />
                    <span className="w-10 text-right text-xs tabular-nums text-zinc-200">
                      {video.exposure.toFixed(2)}
                    </span>
                  </div>
                </SettingRow>

                <SettingRow
                  title="Environment IBL Intensity"
                  description="Strength of softbox HDRI reflections across armor, visors, and eyes."
                >
                  <div className="flex w-52 items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={2.0}
                      step={0.05}
                      value={video.envIntensity}
                      onChange={(e) =>
                        void updateVideoSettings({ envIntensity: Number(e.target.value) })
                      }
                      className="w-full accent-zinc-200"
                    />
                    <span className="w-10 text-right text-xs tabular-nums text-zinc-200">
                      {video.envIntensity.toFixed(2)}
                    </span>
                  </div>
                </SettingRow>

                <SettingRow
                  title="MSAA Antialiasing"
                  description="Hardware edge smoothing (applies next time the 3D viewport initializes)."
                >
                  <Switch
                    size="sm"
                    isSelected={video.antialias}
                    onChange={(val) => void updateVideoSettings({ antialias: val })}
                  >
                    <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                      {video.antialias ? "Enabled" : "Off"}
                    </Switch.Content>
                  </Switch>
                </SettingRow>

                <SettingRow
                  title="Stage Helpers"
                  description="Toggle floor measurement grid and obsidian turntable pedestal."
                >
                  <div className="flex items-center gap-4">
                    <Switch
                      size="sm"
                      isSelected={video.showGrid}
                      onChange={(val) => void updateVideoSettings({ showGrid: val })}
                    >
                      <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        Floor Grid
                      </Switch.Content>
                    </Switch>

                    <Switch
                      size="sm"
                      isSelected={video.showPedestal}
                      onChange={(val) => void updateVideoSettings({ showPedestal: val })}
                    >
                      <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        Pedestal
                      </Switch.Content>
                    </Switch>
                  </div>
                </SettingRow>
              </>
            )}

            {settingsTab === "controls" && (
              <>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="mb-3 text-xs font-semibold text-white">Viewport Navigation Preset</div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        { id: "winton", label: "Winton Default", hint: "LMB Orbit · MMB Zoom · RMB Pan" },
                        { id: "blender", label: "Blender", hint: "LMB/MMB Orbit · RMB Pan" },
                        { id: "maya", label: "Maya / Substance", hint: "LMB Orbit · MMB Pan · RMB Zoom" },
                      ] as Array<{ id: NavigationPreset; label: string; hint: string }>
                    ).map((preset) => {
                      const active = controls.navigationPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            void updateControlSettings({ navigationPreset: preset.id })
                          }
                          className={`rounded-lg border p-3 text-left transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                            active
                              ? "border-white/35 bg-white/12 text-white"
                              : "border-white/10 bg-black/30 text-zinc-300 hover:bg-white/[0.07]"
                          }`}
                        >
                          <div className="text-xs font-semibold">{preset.label}</div>
                          <div className="mt-0.5 text-[10px] text-zinc-400">{preset.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {[
                  {
                    label: "Orbit Sensitivity",
                    key: "orbitSpeed" as const,
                    val: controls.orbitSpeed,
                  },
                  {
                    label: "Zoom Speed",
                    key: "zoomSpeed" as const,
                    val: controls.zoomSpeed,
                  },
                  {
                    label: "Pan Speed",
                    key: "panSpeed" as const,
                    val: controls.panSpeed,
                  },
                ].map((s) => (
                  <SettingRow key={s.key} title={s.label}>
                    <div className="flex w-52 items-center gap-3">
                      <input
                        type="range"
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        value={s.val}
                        onChange={(e) =>
                          void updateControlSettings({ [s.key]: Number(e.target.value) })
                        }
                        className="w-full accent-zinc-200"
                      />
                      <span className="w-10 text-right text-xs tabular-nums text-zinc-200">
                        {s.val.toFixed(2)}×
                      </span>
                    </div>
                  </SettingRow>
                ))}

                <SettingRow
                  title="Smooth Camera Damping"
                  description="Inertia smoothing when orbiting or panning."
                >
                  <div className="flex items-center gap-4">
                    <Switch
                      size="sm"
                      isSelected={controls.enableDamping}
                      onChange={(val) => void updateControlSettings({ enableDamping: val })}
                    >
                      <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        {controls.enableDamping ? "Enabled" : "Off"}
                      </Switch.Content>
                    </Switch>
                    {controls.enableDamping && (
                      <div className="flex w-32 items-center gap-2">
                        <input
                          type="range"
                          min={0.02}
                          max={0.2}
                          step={0.01}
                          value={controls.dampingFactor}
                          onChange={(e) =>
                            void updateControlSettings({ dampingFactor: Number(e.target.value) })
                          }
                          className="w-full accent-zinc-200"
                        />
                        <span className="text-[11px] tabular-nums text-zinc-300">
                          {controls.dampingFactor.toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>
                </SettingRow>

                <SettingRow
                  title="Invert Scroll Zoom"
                  description="Reverse mouse-wheel zoom direction."
                >
                  <Switch
                    size="sm"
                    isSelected={controls.invertZoom}
                    onChange={(val) => void updateControlSettings({ invertZoom: val })}
                  >
                    <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                      {controls.invertZoom ? "Inverted" : "Standard"}
                    </Switch.Content>
                  </Switch>
                </SettingRow>

                <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Keyboard Shortcuts
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs tabular-nums sm:grid-cols-3">
                    <div>
                      <span className="font-mono text-white">1 / 3 / 7</span>{" "}
                      <span className="text-zinc-400">Front / Side / Top</span>
                    </div>
                    <div>
                      <span className="font-mono text-white">R</span>{" "}
                      <span className="text-zinc-400">Reset Camera / Rotate</span>
                    </div>
                    <div>
                      <span className="font-mono text-white">Q / G / S</span>{" "}
                      <span className="text-zinc-400">Select / Move / Scale</span>
                    </div>
                    <div>
                      <span className="font-mono text-white">H</span>{" "}
                      <span className="text-zinc-400">Toggle Studio UI</span>
                    </div>
                    <div>
                      <span className="font-mono text-white">Ctrl + ,</span>{" "}
                      <span className="text-zinc-400">Preferences</span>
                    </div>
                    <div>
                      <span className="font-mono text-white">Alt + Enter</span>{" "}
                      <span className="text-zinc-400">Toggle Fullscreen</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {settingsTab === "export" && (
              <>
                <SettingRow
                  title="Rendered Photo Format"
                  description="View-only studio photo capture format (raw meshes/textures are never exported)."
                >
                  <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
                    {(["png", "webp", "jpg"] as ExportImageFormat[]).map((fmt) => {
                      const active = exp.format === fmt;
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() =>
                            void updateExportSettings({
                              format: fmt,
                              transparentBg: fmt === "jpg" ? false : exp.transparentBg,
                            })
                          }
                          className={`rounded-lg px-3 py-1 text-xs font-medium uppercase transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                            active ? "text-zinc-950" : "text-zinc-300 hover:bg-white/10"
                          }`}
                          style={active ? { backgroundColor: "var(--winton-accent)" } : undefined}
                        >
                          {fmt}
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>

                <SettingRow
                  title="Capture Resolution"
                  description="Target render resolution for Studio Photo exports."
                >
                  <select
                    value={exp.resolution}
                    onChange={(e) =>
                      void updateExportSettings({
                        resolution: e.target.value as ExportResolutionPreset,
                      })
                    }
                    className="rounded-xl border border-white/15 bg-black/55 px-3 py-1.5 text-xs tabular-nums text-white outline-none"
                  >
                    <option value="viewport">Match Viewport</option>
                    <option value="1080p">1080p Full HD (1920×1080)</option>
                    <option value="1440p">1440p QHD (2560×1440)</option>
                    <option value="4k">4K UHD (3840×2160)</option>
                    <option value="8k">8K Studio Master (7680×4320)</option>
                  </select>
                </SettingRow>

                {exp.format !== "png" && (
                  <SettingRow
                    title="Compression Quality"
                    description={`Output quality (${exp.quality}%)`}
                  >
                    <div className="flex w-52 items-center gap-3">
                      <input
                        type="range"
                        min={70}
                        max={100}
                        step={1}
                        value={exp.quality}
                        onChange={(e) =>
                          void updateExportSettings({ quality: Number(e.target.value) })
                        }
                        className="w-full accent-zinc-200"
                      />
                      <span className="w-10 text-right text-xs tabular-nums text-zinc-200">
                        {exp.quality}%
                      </span>
                    </div>
                  </SettingRow>
                )}

                <SettingRow
                  title="Transparent Background Cutout"
                  description={
                    exp.format === "jpg"
                      ? "Available when PNG or WebP is selected."
                      : "Omit studio backdrop so renders composite cleanly over other artwork."
                  }
                >
                  <Switch
                    size="sm"
                    isDisabled={exp.format === "jpg"}
                    isSelected={exp.transparentBg && exp.format !== "jpg"}
                    onChange={(val) => void updateExportSettings({ transparentBg: val })}
                  >
                    <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                      {exp.transparentBg && exp.format !== "jpg" ? "Alpha Cutout" : "Opaque"}
                    </Switch.Content>
                  </Switch>
                </SettingRow>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-xs font-semibold text-white">Default Capture Folder</div>
                      <div className="mt-0.5 font-mono text-[11px] text-zinc-400">
                        {exp.outputDir || "Ask where to save on every capture"}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="winton-press"
                      onPress={() => void browseAndApplyPath("captures")}
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Choose Folder
                    </Button>
                  </div>

                  <div className="border-t border-white/10 pt-3">
                    <div className="mb-1.5 text-xs font-semibold text-white">Filename Template</div>
                    <Input
                      value={exp.filenameTemplate}
                      onChange={(e) =>
                        void updateExportSettings({ filenameTemplate: e.target.value })
                      }
                      className="w-full rounded-lg border border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-white"
                    />
                    <div className="mt-1.5 text-[11px] text-zinc-400">
                      Preview:{" "}
                      <span className="font-mono tabular-nums text-zinc-200">
                        {previewFilename}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {settingsTab === "paths" && (
              <>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-white">Overwatch 2 &amp; DataTool</div>
                    <Button
                      size="sm"
                      variant="secondary"
                      isDisabled={depsLoading}
                      onPress={() => void rescanDependencies()}
                      className="winton-press"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${depsLoading ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      Re-Scan
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-white/10 bg-black/35 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-white">Overwatch 2 Folder</span>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={deps?.overwatch.found ? "success" : "danger"}
                        >
                          {deps?.overwatch.found ? "Detected" : "Missing"}
                        </Chip>
                      </div>
                      <div className="truncate font-mono text-[11px] text-zinc-400">
                        {deps?.overwatch.path || config.overwatchPath || "Not set"}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="winton-press"
                        onPress={() => void browseAndApplyPath("overwatch")}
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        Browse
                      </Button>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-black/35 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-white">DataTool.exe</span>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={deps?.datatool.found ? "success" : "warning"}
                        >
                          {deps?.datatool.found ? "Verified" : "Required"}
                        </Chip>
                      </div>
                      <div className="truncate font-mono text-[11px] text-zinc-400">
                        {deps?.datatool.path || config.datatoolPath || "Not set"}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          className="winton-press"
                          onPress={() => void browseAndApplyPath("datatool")}
                        >
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          Browse
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="winton-press"
                          onPress={() => void openExternalLink(deps?.datatool.githubUrl)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Releases
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                <SettingRow
                  title="Startup Screen"
                  description="Choose where Winton launches automatically once first-time setup is complete."
                >
                  <div className="flex items-center rounded-xl border border-white/10 bg-black/40 p-1 text-xs">
                    {(
                      [
                        { id: "studio", label: "Studio" },
                        { id: "library", label: "Character Extraction" },
                      ] as Array<{ id: StartupScreen; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void updateConfig({ startupScreen: opt.id })}
                        className={`rounded-lg px-2.5 py-1 font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                          config.startupScreen === opt.id
                            ? "bg-white/15 text-white"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </SettingRow>

                <SettingRow
                  title="Dependency Setup Screen"
                  description="Re-open the first-time local dependencies check screen at any time."
                >
                  <Button
                    size="sm"
                    variant="secondary"
                    className="winton-press"
                    onPress={() => {
                      closeSettings();
                      setScreen("onboarding");
                    }}
                  >
                    Open Setup Screen
                  </Button>
                </SettingRow>

                <SettingRow
                  title="Local Winton Asset Library"
                  description={config.libraryPath || "Not configured"}
                >
                  <Button
                    size="sm"
                    variant="secondary"
                    className="winton-press"
                    onPress={() => void browseAndApplyPath("library")}
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Change Folder
                  </Button>
                </SettingRow>

                <SettingRow
                  title="Extraction Pipeline Defaults"
                  description="Default deduplication & audio cleanup options when extracting heroes."
                >
                  <div className="flex items-center gap-4">
                    <Switch
                      size="sm"
                      isSelected={config.deduplicateTextures}
                      onChange={(val) => void updateConfig({ deduplicateTextures: val })}
                    >
                      <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        Deduplicate Textures
                      </Switch.Content>
                    </Switch>

                    <Switch
                      size="sm"
                      isSelected={config.trimAudio}
                      onChange={(val) => void updateConfig({ trimAudio: val })}
                    >
                      <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        Trim Audio
                      </Switch.Content>
                    </Switch>
                  </div>
                </SettingRow>
              </>
            )}

            {settingsTab === "tools" && (
              <>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Overwatch 2 (Core Built-In Pipeline)
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        Native Rust `.owentity` / `.owmdl` / `.owmat` / `.owanimclip` parser works
                        out of the box with no extra game modules required.
                      </div>
                    </div>
                    <Chip size="sm" color="success" variant="soft">
                      Ready Out of the Box
                    </Chip>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Unreal Engine 5 Game Integrations
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        Optional UE5 asset pipelines that reuse Winton&apos;s WebGPU studio and
                        local library without bundling any proprietary game files.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      isDisabled={fortniteStatusLoading}
                      onPress={() => void refreshFortniteStatus(false)}
                      className="winton-press"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${fortniteStatusLoading ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      Re-Scan
                    </Button>
                  </div>

                  {/* Fortnite (UE5) Integration Card */}
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-4 space-y-3">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">
                            Fortnite (Unreal Engine 5)
                          </span>
                          <Chip
                            size="sm"
                            variant="soft"
                            color={
                              fortniteStatus?.gameRunning
                                ? "danger"
                                : fortniteStatus?.found &&
                                    fortniteStatus?.cliFound &&
                                    config.fortniteEnabled
                                  ? "success"
                                  : "warning"
                            }
                          >
                            {fortniteStatus?.gameRunning
                              ? "Game Running"
                              : fortniteStatus?.found &&
                                  fortniteStatus?.cliFound &&
                                  config.fortniteEnabled
                                ? "Ready"
                                : "Setup Needed"}
                          </Chip>
                        </div>
                        <div className="mt-0.5 text-[11px] font-medium text-zinc-300">
                          Modular CustomCharacterParts + SRM PBR &amp; DirectX normal TSL shaders
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          Extracts Characters &amp; Outfits (with Edit Styles) directly from your
                          local Fortnite Paks on demand. Only Characters &amp; Outfits (+ Edit
                          Styles) are extracted in this release.
                        </p>
                      </div>

                      <Switch
                        size="sm"
                        isSelected={config.fortniteEnabled}
                        onChange={(val) =>
                          void updateConfig({ fortniteEnabled: val }).then(() =>
                            void refreshFortniteStatus(false)
                          )
                        }
                        className="shrink-0"
                      >
                        <Switch.Content className="flex items-center gap-2 text-xs text-zinc-200">
                          <Switch.Control>
                            <Switch.Thumb />
                          </Switch.Control>
                          {config.fortniteEnabled ? "Enabled in Studio" : "Disabled"}
                        </Switch.Content>
                      </Switch>
                    </div>

                    {fortniteStatus?.gameRunning && (
                      <div className="flex items-start gap-2 rounded-lg border border-rose-400/35 bg-rose-950/60 px-3 py-2 text-[11px] text-rose-200">
                        <AlertTriangle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300"
                          aria-hidden="true"
                        />
                        <span>
                          Fortnite or EasyAntiCheat / BattlEye is currently running. Asset reading
                          is locked until closed.
                        </span>
                      </div>
                    )}

                    <div className="flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-black/35 p-3 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-white">
                            Fortnite Installation Folder
                          </span>
                          <Chip
                            size="sm"
                            variant="soft"
                            color={fortniteStatus?.found ? "success" : "warning"}
                          >
                            {fortniteStatus?.found ? "Detected" : "Missing"}
                          </Chip>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                          {fortniteStatus?.path || config.fortnitePath || "Not set"}
                        </div>
                        {fortniteStatus?.buildInfo && (
                          <div className="mt-0.5 truncate text-[10px] tabular-nums text-zinc-500">
                            Build: {fortniteStatus.buildInfo}
                          </div>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => void browseAndApplyPath("fortnite")}
                        className="winton-press shrink-0"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        Browse
                      </Button>
                    </div>
                  </div>

                  {/* CUE4Parse UE5 Extractor Toolkit & Mappings Card */}
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-4 space-y-3">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">
                            CUE4Parse UE5 Extractor Toolkit
                          </span>
                          <Chip
                            size="sm"
                            variant="soft"
                            color={
                              fortniteStatus?.cliFound &&
                              fortniteStatus?.usmapFound &&
                              fortniteStatus?.aesReady
                                ? "success"
                                : "warning"
                            }
                          >
                            {fortniteStatus?.cliFound &&
                            fortniteStatus?.usmapFound &&
                            fortniteStatus?.aesReady
                              ? "Toolkit Ready"
                              : "Configuration"}
                          </Chip>
                        </div>
                        <div className="mt-0.5 text-[11px] font-medium text-zinc-300">
                          IoStore (.utoc/.ucas) + Oodle + .usmap mappings &amp; AES key sync
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          {fortniteStatus?.message ||
                            "Local CUE4Parse sidecar for Characters & Outfits (+ Edit Styles) extraction."}
                        </p>
                      </div>

                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={fortniteStatusLoading}
                        onPress={() => void refreshFortniteStatus(true)}
                        className="winton-press shrink-0"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${fortniteStatusLoading ? "animate-spin" : ""}`}
                          aria-hidden="true"
                        />
                        Sync Keys &amp; Mappings
                      </Button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/10 bg-black/35 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-white">UE CLI Executable</span>
                          <Chip
                            size="sm"
                            variant="soft"
                            color={fortniteStatus?.cliFound ? "success" : "warning"}
                          >
                            {fortniteStatus?.cliFound ? "Verified" : "Missing"}
                          </Chip>
                        </div>
                        <div className="truncate font-mono text-[11px] text-zinc-400">
                          {fortniteStatus?.cliPath || config.ueCliPath || "Not set"}
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="winton-press"
                          onPress={() => void browseAndApplyPath("ue_cli")}
                        >
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          Browse
                        </Button>
                      </div>

                      <div className="rounded-lg border border-white/10 bg-black/35 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-white">.usmap &amp; AES Keys</span>
                          <div className="flex items-center gap-1">
                            <Chip
                              size="sm"
                              variant="soft"
                              color={fortniteStatus?.usmapFound ? "success" : "warning"}
                            >
                              {fortniteStatus?.usmapFound ? ".usmap OK" : "No .usmap"}
                            </Chip>
                            <Chip
                              size="sm"
                              variant="soft"
                              color={fortniteStatus?.aesReady ? "success" : "warning"}
                              className="tabular-nums"
                            >
                              {fortniteStatus?.aesReady
                                ? `${fortniteStatus.aesKeyCount} AES`
                                : "No AES"}
                            </Chip>
                          </div>
                        </div>
                        <div className="truncate font-mono text-[11px] text-zinc-400">
                          {fortniteStatus?.usmapPath || config.fortniteUsmapPath || "Not set"}
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="winton-press"
                          onPress={() => void browseAndApplyPath("usmap")}
                        >
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          Browse .usmap
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Planned: Marvel Rivals */}
                  <div className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-black/30 p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white">
                          Marvel Rivals (Unreal Engine 5)
                        </span>
                        <Chip size="sm" variant="soft">
                          Planned
                        </Chip>
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-zinc-300">
                        Hero skins, multi-rig outfits + stylized cel/halftone TSL shaders
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        Downloads Marvel Rivals asset discovery rules and comic-book halftone +
                        rim shader nodes.
                      </p>
                    </div>

                    <Button size="sm" variant="secondary" isDisabled className="shrink-0">
                      Coming Soon
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <footer className="flex shrink-0 items-center justify-between border-t border-white/10 px-6 py-3.5">
            <div>
              {settingsTab !== "tools" && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="winton-press"
                  onPress={() => void resetSettingsSection(settingsTab)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset Section
                </Button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Button
                size="sm"
                variant="primary"
                onPress={closeSettings}
                style={{ backgroundColor: "var(--winton-accent)", color: "#05070c" }}
                className="winton-press font-medium"
              >
                Done
              </Button>
            </div>
          </footer>
        </div>
        </div>
      </div>
    </div>
  );
}
