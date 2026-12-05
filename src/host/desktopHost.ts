import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { open as openShellUrl } from "@tauri-apps/plugin-shell";
import type {
  DataToolCheckResult,
  DependencyStatus,
  HardwareInfo,
  HostEnvironment,
  HostPathTarget,
  OverwatchCheckResult,
  WintonConfig,
} from "../types";

const DATATOOL_GITHUB_RELEASES = "https://github.com/overtools/OWLib/releases";

const DEFAULT_BROWSER_CONFIG: WintonConfig = {
  overwatchPath: "C:\\Program Files (x86)\\Overwatch",
  datatoolPath: "C:\\Users\\Penguin\\Downloads\\toolchain-release\\DataTool.exe",
  libraryPath: "C:\\Users\\Penguin\\AppData\\Local\\Winton\\Library",
  setupCompleted: false,
  startupScreen: "studio",
  fortnitePath: null,
  ueCliPath: null,
  fortniteUsmapPath: null,
  fortniteEnabled: false,
  themeId: "obsidian-silver",
  customAccent: "#e4e4e7",
  deduplicateTextures: true,
  trimAudio: true,
  fastDdsTextures: true,
  video: {
    fullscreen: false,
    resolutionScale: 1.0,
    antialias: true,
    toneMapping: "aces",
    exposure: 1.05,
    envIntensity: 0.85,
    showGrid: true,
    showPedestal: true,
    animatedBackground: true,
  },
  controls: {
    orbitSpeed: 1.0,
    zoomSpeed: 1.0,
    panSpeed: 1.0,
    enableDamping: true,
    dampingFactor: 0.06,
    invertZoom: false,
    navigationPreset: "winton",
  },
  export: {
    format: "png",
    quality: 95,
    resolution: "4k",
    transparentBg: false,
    outputDir: "",
    filenameTemplate: "{hero}_{skin}_{pose}_{timestamp}",
  },
};

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function getHardwareInfo(libraryPath?: string): Promise<HardwareInfo> {
  if (isTauriRuntime()) {
    return invoke<HardwareInfo>("get_hardware_info", { libraryPath: libraryPath ?? null });
  }
  const cores =
    typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 16;
  return {
    cpuName: "AMD Ryzen 7 9800X3D 8-Core Processor (Preview)",
    physicalCores: Math.max(4, Math.floor(cores / 2)),
    logicalThreads: cores,
    totalRamGb: 64,
    availableRamGb: 48.4,
    gpuName: "NVIDIA GeForce RTX 5080 (WebGPU Preview)",
    libraryFreeGb: 742.5,
    recommendedConcurrency: Math.min(16, Math.max(2, Math.floor(cores / 2))),
  };
}

async function detectDependencies(
  overwatchPath: string | null,
  datatoolPath: string | null
): Promise<DependencyStatus> {
  if (isTauriRuntime()) {
    return invoke<DependencyStatus>("detect_dependencies", { overwatchPath, datatoolPath });
  }
  return {
    overwatch: {
      found: true,
      path: overwatchPath || "C:\\Program Files (x86)\\Overwatch",
      buildInfo: "2.15.x (Browser Preview)",
      gameRunning: false,
      message: "Valid Overwatch 2 installation detected (Browser Preview).",
    },
    datatool: {
      found: true,
      path: datatoolPath || "C:\\Users\\Penguin\\Downloads\\toolchain-release\\DataTool.exe",
      version: "DataTool v2.25.1.0 (Browser Preview)",
      githubUrl: DATATOOL_GITHUB_RELEASES,
      message: "DataTool verified and ready.",
    },
    allReady: true,
  };
}

async function getAssetServerUrl(): Promise<string | null> {
  if (isTauriRuntime()) {
    return invoke<string>("get_asset_server_url");
  }
  return null;
}

async function validateOverwatchPath(path: string): Promise<OverwatchCheckResult> {
  if (isTauriRuntime()) {
    return invoke<OverwatchCheckResult>("validate_overwatch_path", { path });
  }
  return {
    found: Boolean(path.trim()),
    path,
    buildInfo: "2.15.x (Preview)",
    gameRunning: false,
    message: path.trim() ? "Valid Overwatch 2 installation detected." : "Select an Overwatch folder.",
  };
}

async function validateDataToolPath(path: string): Promise<DataToolCheckResult> {
  if (isTauriRuntime()) {
    return invoke<DataToolCheckResult>("validate_datatool_path", { path });
  }
  return {
    found: Boolean(path.trim()),
    path,
    version: "DataTool v2.25.1.0",
    githubUrl: DATATOOL_GITHUB_RELEASES,
    message: path.trim() ? "DataTool verified and ready." : "Select DataTool.exe.",
  };
}

async function pickFolder(
  title: string,
  previewDefault = "C:\\Program Files (x86)\\Overwatch"
): Promise<string | null> {
  if (isTauriRuntime()) {
    const picked = await openDialog({ directory: true, multiple: false, title });
    return typeof picked === "string" ? picked : null;
  }
  return window.prompt(`${title} (Browser Preview — enter folder path):`, previewDefault);
}

async function pickFile(
  title: string,
  filterName: string,
  extensions: string[],
  previewDefault: string
): Promise<string | null> {
  if (isTauriRuntime()) {
    const picked = await openDialog({
      directory: false,
      multiple: false,
      title,
      filters: [{ name: filterName, extensions }],
    });
    return typeof picked === "string" ? picked : null;
  }
  return window.prompt(`${title} (Browser Preview — enter path):`, previewDefault);
}

async function getDefaultCapturesDir(): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>("default_captures_dir");
  }
  return "Pictures\\Winton";
}

function triggerBrowserDownload(bytes: Uint8Array, filename: string, mime: string): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return filename;
}

export async function loadHostConfig(): Promise<WintonConfig> {
  if (isTauriRuntime()) {
    return invoke<WintonConfig>("load_config");
  }
  const saved = localStorage.getItem("winton.preview.config");
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as Partial<WintonConfig>;
      return {
        ...DEFAULT_BROWSER_CONFIG,
        ...parsed,
        video: { ...DEFAULT_BROWSER_CONFIG.video, ...(parsed.video ?? {}) },
        controls: { ...DEFAULT_BROWSER_CONFIG.controls, ...(parsed.controls ?? {}) },
        export: { ...DEFAULT_BROWSER_CONFIG.export, ...(parsed.export ?? {}) },
      };
    } catch {
      return DEFAULT_BROWSER_CONFIG;
    }
  }
  return DEFAULT_BROWSER_CONFIG;
}

export async function saveHostConfig(config: WintonConfig): Promise<void> {
  if (isTauriRuntime()) {
    return invoke("save_config", { config });
  }
  localStorage.setItem("winton.preview.config", JSON.stringify(config));
}

export async function probeHostEnvironment(paths: {
  overwatchPath: string | null;
  datatoolPath: string | null;
  libraryPath: string;
}): Promise<HostEnvironment> {
  const [hardware, deps, assetServerUrl] = await Promise.all([
    getHardwareInfo(paths.libraryPath),
    detectDependencies(paths.overwatchPath, paths.datatoolPath),
    getAssetServerUrl(),
  ]);
  return {
    hardware,
    deps,
    assetServerUrl,
    isDesktop: isTauriRuntime(),
  };
}

export async function browseHostPath(target: HostPathTarget): Promise<string | null> {
  if (target === "overwatch") {
    const picked = await pickFolder("Select Overwatch 2 Installation Folder");
    if (!picked) return null;
    const check = await validateOverwatchPath(picked);
    return check.path || picked;
  }
  if (target === "datatool") {
    const picked = await pickFile(
      "Locate DataTool.exe",
      "Executable",
      ["exe"],
      "C:\\Users\\Penguin\\Downloads\\toolchain-release\\DataTool.exe"
    );
    if (!picked) return null;
    const check = await validateDataToolPath(picked);
    return check.path || picked;
  }
  if (target === "library") {
    return pickFolder("Select Local OW2 Extracts / Library Folder (contains Heroes/)");
  }
  if (target === "fortnite") {
    return pickFolder(
      "Select Fortnite Installation Folder",
      "C:\\Program Files\\Epic Games\\Fortnite"
    );
  }
  if (target === "ue_cli") {
    return pickFile(
      "Locate CUE4Parse UE5 Extractor CLI (.exe)",
      "Executable",
      ["exe"],
      "C:\\Users\\Penguin\\Downloads\\WintonUeCli\\WintonUeCli.exe"
    );
  }
  if (target === "usmap") {
    return pickFile(
      "Locate Fortnite .usmap Mappings File",
      "Unreal Mappings",
      ["usmap"],
      "C:\\Users\\Penguin\\AppData\\Local\\Winton\\fortnite.usmap"
    );
  }
  return pickFolder("Select Studio Photo Output Folder");
}

function invokeSaveCaptureImage(path: string, bytes: Uint8Array): Promise<string> {
  return invoke<string>("save_capture_image", bytes, {
    headers: { "x-winton-path": encodeURIComponent(path) },
  });
}

export async function saveStudioCapture(
  bytes: Uint8Array,
  filename: string,
  format: "png" | "webp" | "jpg",
  outputDir?: string
): Promise<string | null> {
  const mime =
    format === "webp" ? "image/webp" : format === "jpg" ? "image/jpeg" : "image/png";

  if (!isTauriRuntime()) {
    return triggerBrowserDownload(bytes, filename, mime);
  }

  const trimmedDir = outputDir?.trim();
  if (trimmedDir) {
    const targetPath = `${trimmedDir.replace(/[\\/]+$/, "")}\\${filename}`;
    return invokeSaveCaptureImage(targetPath, bytes);
  }

  const defaultDir = await getDefaultCapturesDir();
  const cleanDir = defaultDir.trim().replace(/[\\/]+$/, "");
  const defaultPath = cleanDir ? `${cleanDir}\\${filename}` : filename;
  const chosen = await saveDialog({
    title: "Save Studio Capture",
    defaultPath,
    filters: [
      {
        name:
          format === "webp"
            ? "WebP Image"
            : format === "jpg"
              ? "JPEG Image"
              : "PNG Image",
        extensions: [format],
      },
    ],
  });
  if (!chosen) return null;
  return invokeSaveCaptureImage(chosen, bytes);
}

async function getDefaultScenesDir(): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>("default_scenes_dir");
  }
  return "C:\\Users\\Public\\Documents\\Winton\\Scenes";
}

export async function saveStudioSceneFile(
  json: string,
  suggestedFilename: string,
  targetPath?: string | null
): Promise<string | null> {
  if (!isTauriRuntime()) {
    const bytes = new TextEncoder().encode(json);
    return triggerBrowserDownload(bytes, suggestedFilename, "application/json");
  }

  const explicit = targetPath?.trim();
  if (explicit) {
    return invoke<string>("save_scene_file", { path: explicit, json });
  }

  const defaultDir = await getDefaultScenesDir();
  const cleanDir = defaultDir.trim().replace(/[\\/]+$/, "");
  const defaultPath = cleanDir ? `${cleanDir}\\${suggestedFilename}` : suggestedFilename;
  const chosen = await saveDialog({
    title: "Save Winton Scene",
    defaultPath,
    filters: [{ name: "Winton Scene", extensions: ["wintonscene", "json"] }],
  });
  if (!chosen) return null;
  return invoke<string>("save_scene_file", { path: chosen, json });
}

export async function openStudioSceneFile(): Promise<{ path: string; content: string } | null> {
  if (!isTauriRuntime()) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".wintonscene,.json,application/json";
      let settled = false;
      const finish = (res: { path: string; content: string } | null) => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(res);
      };
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          finish(null);
          return;
        }
        void file
          .text()
          .then((content) => finish({ path: file.name, content }))
          .catch(() => finish(null));
      };
      input.oncancel = () => finish(null);
      input.click();
    });
  }

  const defaultDir = await getDefaultScenesDir();
  const chosen = await openDialog({
    title: "Load Winton Scene",
    directory: false,
    multiple: false,
    defaultPath: defaultDir,
    filters: [{ name: "Winton Scene", extensions: ["wintonscene", "json"] }],
  });
  if (typeof chosen !== "string" || !chosen.trim()) return null;
  const content = await invoke<string>("read_scene_file", { path: chosen });
  return { path: chosen, content };
}

export async function getWindowFullscreen(): Promise<boolean> {
  if (isTauriRuntime()) {
    try {
      return await getCurrentWindow().isFullscreen();
    } catch {
      return false;
    }
  }
  return typeof document !== "undefined" && Boolean(document.fullscreenElement);
}

export async function setWindowFullscreen(enabled: boolean): Promise<boolean> {
  if (isTauriRuntime()) {
    const win = getCurrentWindow();
    await win.setFullscreen(enabled);
    return await win.isFullscreen();
  }
  if (typeof document === "undefined") return false;
  try {
    if (enabled && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else if (!enabled && document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore browser gesture rejections
  }
  return Boolean(document.fullscreenElement);
}

export async function openExternalLink(url?: string): Promise<void> {
  const target = url || DATATOOL_GITHUB_RELEASES;
  if (isTauriRuntime()) {
    await openShellUrl(target);
    return;
  }
  window.open(target, "_blank", "noopener,noreferrer");
}
