import { create } from "zustand";
import { applyThemeToDom } from "../theme/themes";
import {
  browseHostPath,
  getWindowFullscreen,
  loadHostConfig,
  probeHostEnvironment,
  saveHostConfig,
  setWindowFullscreen,
} from "../host/desktopHost";
import {
  detectFortniteStatus,
  discoverCatalog,
  discoverFortniteCatalog,
  extractFortniteOutfit,
  extractSingleUnlock,
  runExtractionQueue,
  scanLocalLibrary,
} from "../pipeline/extractionService";
import type {
  AppScreen,
  CameraBookmark,
  CameraOpticsSettings,
  CatalogHero,
  ClothActorStats,
  ClothSimPresetId,
  ClothSimSettings,
  ContextPickedPart,
  ControlSettings,
  DependencyStatus,
  ExportSettings,
  ExtractionProgressEvent,
  ExtractionSession,
  FloatingWindowState,
  FortniteCatalogOutfit,
  FortniteStatus,
  GameId,
  HardwareInfo,
  HeroSelectionConfig,
  HostPathTarget,
  LightRigPresetId,
  LightSlotId,
  LocalHeroEntry,
  LocalLibraryManifest,
  LocalModelVariant,
  LocalPoseEntry,
  LocalSkinEntry,
  PerfMetricKey,
  PosingTabId,
  RigBoneSummary,
  RigDensity,
  RigHandleSummary,
  SavedPoseData,
  SavedPoseMeta,
  SceneSnapshotPatch,
  SettingsTabId,
  ShadingMode,
  SingleUnlockType,
  StageActor,
  StageLightingSettings,
  StudioLightConfig,
  ToolWindowId,
  TransformMode,
  VideoSettings,
  WintonConfig,
  WorkspacePreset,
  BackdropPresetId,
} from "../types";
import {
  DEFAULT_STAGE_LIGHTING,
  cloneRigLights,
  findBackdropPreset,
  findLightRigPreset,
} from "../theme/stagePresets";

export interface QueueHeroItem {
  heroId: string;
  heroName: string;
  stage: ExtractionProgressEvent["stage"];
  heroPercent: number;
  statusLabel: string;
}

interface WintonStore {
  screen: AppScreen;
  initialized: boolean;
  isDesktopRuntime: boolean;
  config: WintonConfig;
  hardware: HardwareInfo | null;
  deps: DependencyStatus | null;
  depsLoading: boolean;

  assetServerUrl: string | null;
  localLibrary: LocalLibraryManifest | null;
  localLibraryLoading: boolean;
  thumbRevision: number;
  bumpThumbRevision: () => void;

  catalog: CatalogHero[];
  catalogLoading: boolean;
  catalogError: string | null;
  selections: Record<string, HeroSelectionConfig>;

  // Fortnite (UE5) Extension
  activeGameTab: GameId;
  fortniteStatus: FortniteStatus | null;
  fortniteStatusLoading: boolean;
  fortniteCatalog: FortniteCatalogOutfit[];
  fortniteCatalogLoading: boolean;
  fortniteCatalogError: string | null;
  extractingFortniteId: string | null;

  queueRunId: string | null;
  queueRunning: boolean;
  queueOverallPercent: number;
  queueStatusLabel: string;
  queueEtaSeconds: number | null;
  queueItems: Record<string, QueueHeroItem>;
  queueLogs: string[];
  readyHeroCount: number;

  // Studio Workspace
  uiHidden: boolean;
  settingsOpen: boolean;
  settingsTab: SettingsTabId;
  shadingMode: ShadingMode;
  transformMode: TransformMode;
  workspacePreset: WorkspacePreset;
  rendererBackend: "WebGPU · DX12" | "WebGL2 Fallback" | "Initializing";
  windows: Record<ToolWindowId, FloatingWindowState>;
  topZ: number;
  perfVisible: Record<PerfMetricKey, boolean>;
  actors: StageActor[];
  activeActorId: string;

  // Interactive IK/FK Bone Rig & Studio Capture
  poseMode: boolean;
  eyeFollowCamera: boolean;
  rigDensity: RigDensity;
  showRigOverlay: boolean;
  pinFeet: boolean;
  pinHands: boolean;
  selectedRigHandleId: string | null;
  selectedBoneName: string | null;
  hoveredRigHandleLabel: string | null;
  actorRigHandles: Record<string, RigHandleSummary[]>;
  actorBoneList: Record<string, RigBoneSummary[]>;
  posingTab: PosingTabId;
  savedPoses: SavedPoseMeta[];
  streamingUnlockKey: string | null;
  streamingError: string | null;
  clipTime: number;
  clipDuration: number;
  captureBusy: boolean;
  lastCaptureMsg: string | null;
  contextPickedPart: ContextPickedPart | null;
  cameraOptics: CameraOpticsSettings;
  cameraBookmarks: Array<CameraBookmark | null>;
  stageLighting: StageLightingSettings;
  selectedLightSlot: LightSlotId;
  clothSim: ClothSimSettings;
  actorClothStats: Record<string, ClothActorStats>;

  // Actions
  bootstrap: () => Promise<void>;
  setScreen: (screen: AppScreen) => void;
  openSettings: (tab?: SettingsTabId) => void;
  closeSettings: () => void;
  setSettingsTab: (tab: SettingsTabId) => void;
  setRendererBackend: (backend: WintonStore["rendererBackend"]) => void;
  setTheme: (themeId: string, customAccent?: string) => Promise<void>;
  updateConfig: (partial: Partial<WintonConfig>) => Promise<void>;
  updateVideoSettings: (patch: Partial<VideoSettings>) => Promise<void>;
  toggleFullscreen: () => Promise<void>;
  updateControlSettings: (patch: Partial<ControlSettings>) => Promise<void>;
  updateExportSettings: (patch: Partial<ExportSettings>) => Promise<void>;
  resetSettingsSection: (tab: SettingsTabId) => Promise<void>;
  browseAndApplyPath: (target: HostPathTarget) => Promise<void>;
  rescanDependencies: () => Promise<void>;
  refreshLocalLibrary: (overridePath?: string) => Promise<void>;
  loadHeroCatalog: () => Promise<void>;
  toggleHeroSelected: (heroId: string) => void;
  setHeroSelectionConfig: (heroId: string, patch: Partial<HeroSelectionConfig>) => void;
  selectAllFiltered: (heroIds: string[], selected: boolean) => void;
  beginExtraction: () => Promise<void>;
  abortExtraction: () => Promise<void>;

  // Studio & Floating Windows
  setUiHidden: (hidden: boolean) => void;
  setShadingMode: (mode: ShadingMode) => void;
  setTransformMode: (mode: TransformMode) => void;
  applyWorkspacePreset: (preset: WorkspacePreset) => void;
  toggleWindow: (id: ToolWindowId) => void;
  focusWindow: (id: ToolWindowId) => void;
  updateWindow: (id: ToolWindowId, patch: Partial<FloatingWindowState>) => void;
  togglePerfMetric: (key: PerfMetricKey) => void;
  spawnActor: (
    heroName: string,
    skin:
      | Pick<LocalSkinEntry, "name" | "entityPath" | "isMythic" | "variants">
      | {
          name: string;
          entityPath: string | null;
          isMythic?: boolean;
          variants?: LocalModelVariant[];
        },
    defaultPose?: LocalPoseEntry | null,
    variant?: LocalModelVariant | null
  ) => void;
  loadSkinOnActiveActor: (
    heroName: string,
    skin: Pick<LocalSkinEntry, "name" | "entityPath" | "isMythic" | "variants">,
    defaultPose?: LocalPoseEntry | null,
    variant?: LocalModelVariant | null
  ) => void;
  setActorPose: (
    actorId: string,
    poseName: string,
    clipPath: string | null,
    poseDir?: string | null
  ) => void;
  toggleActorPosePlay: (actorId: string) => void;
  setActorPosePlaying: (actorId: string, playing: boolean) => void;
  setActorParts: (actorId: string, parts: StageActor["parts"]) => void;
  setActiveActor: (id: string) => void;
  toggleActorPart: (actorId: string, partId: string) => void;
  setActorPartsVisibility: (actorId: string, partIds: string[], visible: boolean) => void;
  soloActorPart: (actorId: string, partId: string) => void;
  showAllActorParts: (actorId: string) => void;
  setContextPickedPart: (picked: ContextPickedPart | null) => void;
  updateCameraOptics: (patch: Partial<CameraOpticsSettings>) => void;
  resetCameraOptics: () => void;
  saveCameraBookmark: (slot: number, bookmark: CameraBookmark) => void;
  clearCameraBookmark: (slot: number) => void;
  updateActorMaterial: (
    actorId: string,
    patch: Partial<StageActor["materialTweaks"]>
  ) => void;
  updateActorTransform: (
    actorId: string,
    patch: Partial<Pick<StageActor, "position" | "rotationY" | "scale">>
  ) => void;
  toggleActorVisible: (actorId: string) => void;
  removeActor: (actorId: string) => void;
  resetActorTransform: (actorId: string) => void;
  setPoseMode: (enabled: boolean) => void;
  setEyeFollowCamera: (enabled: boolean) => void;
  setRigDensity: (density: RigDensity) => void;
  setShowRigOverlay: (show: boolean) => void;
  setPinFeet: (pin: boolean) => void;
  setPinHands: (pin: boolean) => void;
  setSelectedRigHandle: (handleId: string | null, boneName?: string | null) => void;
  setHoveredRigHandleLabel: (label: string | null) => void;
  setPosingTab: (tab: PosingTabId) => void;
  setActorRigMetadata: (
    actorId: string,
    handles: RigHandleSummary[],
    bones: RigBoneSummary[]
  ) => void;
  refreshSavedPoses: () => Promise<void>;
  savePoseToLibrary: (pose: SavedPoseData) => Promise<void>;
  loadPoseFromLibrary: (id: string) => Promise<SavedPoseData | null>;
  deletePoseFromLibrary: (id: string) => Promise<void>;
  streamSingleUnlock: (
    heroName: string,
    unlockType: SingleUnlockType,
    unlockName: string
  ) => Promise<LocalLibraryManifest | null>;
  setClipTiming: (time: number, duration: number) => void;
  setCaptureStatus: (busy: boolean, msg: string | null) => void;
  applySceneSnapshot: (snapshot: SceneSnapshotPatch) => void;

  // Stage Lighting & Stagecraft Actions
  updateStageLighting: (patch: Partial<StageLightingSettings>) => void;
  applyBackdropPreset: (presetId: BackdropPresetId) => void;
  applyLightRigPreset: (presetId: LightRigPresetId) => void;
  updateStudioLight: (slot: LightSlotId, patch: Partial<StudioLightConfig>) => void;
  setSelectedLightSlot: (slot: LightSlotId) => void;
  resetStageLighting: () => void;

  // Cloth & Hair Physics Actions
  updateClothSim: (patch: Partial<ClothSimSettings>) => void;
  applyClothPreset: (preset: ClothSimPresetId) => void;
  resetClothSim: () => void;
  setActorClothStats: (actorId: string, stats: ClothActorStats | null) => void;

  // Fortnite Actions
  setActiveGameTab: (tab: GameId) => void;
  refreshFortniteStatus: (syncMetadata?: boolean) => Promise<void>;
  loadFortniteCatalog: (forceRefresh?: boolean) => Promise<void>;
  streamFortniteOutfit: (outfit: FortniteCatalogOutfit) => Promise<LocalHeroEntry | null>;
}

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  fullscreen: false,
  resolutionScale: 1.0,
  antialias: true,
  toneMapping: "aces",
  exposure: 1.05,
  envIntensity: 0.85,
  showGrid: true,
  showPedestal: true,
  animatedBackground: true,
};

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  orbitSpeed: 1.0,
  zoomSpeed: 1.0,
  panSpeed: 1.0,
  enableDamping: true,
  dampingFactor: 0.06,
  invertZoom: false,
  navigationPreset: "winton",
};

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  format: "png",
  quality: 95,
  resolution: "4k",
  transparentBg: false,
  outputDir: "",
  filenameTemplate: "{hero}_{skin}_{pose}_{timestamp}",
};

const DEFAULT_CONFIG: WintonConfig = {
  overwatchPath: null,
  datatoolPath: null,
  libraryPath: "",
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
  video: DEFAULT_VIDEO_SETTINGS,
  controls: DEFAULT_CONTROL_SETTINGS,
  export: DEFAULT_EXPORT_SETTINGS,
};

const INITIAL_WINDOWS: Record<ToolWindowId, FloatingWindowState> = {
  heroes: {
    id: "heroes",
    title: "Heroes & Skins",
    open: true,
    pinned: "left",
    collapsed: false,
    x: 16,
    y: 72,
    width: 310,
    height: 520,
    zIndex: 21,
  },
  outliner: {
    id: "outliner",
    title: "Scene Objects",
    open: true,
    pinned: "right",
    collapsed: false,
    x: 1080,
    y: 72,
    width: 330,
    height: 460,
    zIndex: 22,
  },
  camera: {
    id: "camera",
    title: "Camera & Cinema Optics",
    open: false,
    pinned: "none",
    collapsed: false,
    x: 356,
    y: 76,
    width: 325,
    height: 520,
    zIndex: 23,
  },
  lighting: {
    id: "lighting",
    title: "Lighting & Stagecraft",
    open: false,
    pinned: "none",
    collapsed: false,
    x: 690,
    y: 80,
    width: 344,
    height: 550,
    zIndex: 24,
  },
  shaders: {
    id: "shaders",
    title: "Post-Processing & Look",
    open: false,
    pinned: "none",
    collapsed: false,
    x: 380,
    y: 160,
    width: 320,
    height: 480,
    zIndex: 25,
  },
  posing: {
    id: "posing",
    title: "Posing, Emotes & Cloth Sim",
    open: false,
    pinned: "none",
    collapsed: false,
    x: 720,
    y: 160,
    width: 320,
    height: 360,
    zIndex: 26,
  },
  capture: {
    id: "capture",
    title: "Studio Capture & Presets",
    open: false,
    pinned: "none",
    collapsed: false,
    x: 520,
    y: 210,
    width: 310,
    height: 290,
    zIndex: 27,
  },
  perf: {
    id: "perf",
    title: "Performance Monitor",
    open: false,
    pinned: "none",
    collapsed: false,
    x: 360,
    y: 84,
    width: 320,
    height: 460,
    zIndex: 28,
  },
};

const INITIAL_PERF_VISIBLE: Record<PerfMetricKey, boolean> = {
  fps: true,
  fpsGraph: true,
  frameTime: true,
  gpuGraph: true,
  geometry: true,
  resources: true,
  memory: true,
};

const DEFAULT_TWEAKS: StageActor["materialTweaks"] = {
  roughnessScale: 1,
  metalnessBias: 0,
  skinSss: 0.75,
  hairSheen: 0.45,
  emissiveBoost: 1.0,
  detailNormal: 1,
  hairDyePrimary: "#7c3aed",
  hairDyeOverride: false,
};

const INITIAL_ACTORS: StageActor[] = [
  {
    id: "actor-1",
    heroName: "Juno",
    skinName: "Overwatch",
    entityPath: null,
    isMythic: false,
    poseName: "A-Pose",
    poseClipPath: null,
    posePlaying: true,
    visible: true,
    position: [0, 0, 0],
    rotationY: 0,
    scale: 1,
    parts: [
      { id: "visor", label: "Helmet Visor (OWM: Glass)", visible: true },
      { id: "hair", label: "Dual-UV Hair + Neon Curl", visible: true },
      { id: "pack", label: "Orbital Boosters", visible: true },
      { id: "weapon", label: "Mediblaster Prop", visible: true },
    ],
    materialTweaks: { ...DEFAULT_TWEAKS },
  },
];

export const DEFAULT_CAMERA_OPTICS: CameraOpticsSettings = {
  focalLengthMm: 50,
  dollyCompensate: true,
  projection: "perspective",
  dutchTiltDeg: 0,
  aspectRatio: "free",
  maskOpacity: 0.78,
  matchCaptureAspect: true,
  framingGuide: "none",
  freecamEnabled: false,
  freecamSpeed: 2.2,
};

export const DEFAULT_CLOTH_SIM: ClothSimSettings = {
  enabled: true,
  preset: "heroic-clean",
  solveCloth: true,
  solveHair: true,
  overrideClipCloth: false,
  livePhysics: true,
  frozen: false,
  collisionMargin: 1.0,
  gravity: 0.45,
  stiffness: 0.58,
  damping: 0.78,
  windStrength: 0.0,
  windDirectionDeg: 35,
  windTurbulence: 0.35,
};

export const CLOTH_SIM_PRESETS: Array<{
  id: ClothSimPresetId;
  name: string;
  subtitle: string;
  patch: Partial<ClothSimSettings>;
}> = [
  {
    id: "heroic-clean",
    name: "Heroic Clean",
    subtitle: "Crisp anti-clip + gentle drape",
    patch: {
      enabled: true,
      livePhysics: true,
      frozen: false,
      collisionMargin: 1.0,
      gravity: 0.45,
      stiffness: 0.58,
      damping: 0.78,
      windStrength: 0.0,
      windTurbulence: 0.35,
    },
  },
  {
    id: "silk-breeze",
    name: "Silk Breeze",
    subtitle: "Soft editorial studio air",
    patch: {
      enabled: true,
      livePhysics: true,
      frozen: false,
      collisionMargin: 1.05,
      gravity: 0.55,
      stiffness: 0.36,
      damping: 0.72,
      windStrength: 0.55,
      windDirectionDeg: 35,
      windTurbulence: 0.4,
    },
  },
  {
    id: "windy-studio",
    name: "Windy Studio",
    subtitle: "Dramatic fashion fan billow",
    patch: {
      enabled: true,
      livePhysics: true,
      frozen: false,
      collisionMargin: 1.1,
      gravity: 0.4,
      stiffness: 0.25,
      damping: 0.68,
      windStrength: 1.35,
      windDirectionDeg: 45,
      windTurbulence: 0.65,
    },
  },
  {
    id: "heavy-cape",
    name: "Heavy Cape",
    subtitle: "Weighted drape & taut return",
    patch: {
      enabled: true,
      livePhysics: true,
      frozen: false,
      collisionMargin: 1.15,
      gravity: 0.95,
      stiffness: 0.72,
      damping: 0.86,
      windStrength: 0.25,
      windTurbulence: 0.2,
    },
  },
  {
    id: "static-collision",
    name: "Static Anti-Clip",
    subtitle: "Zero sway, pure pose settle",
    patch: {
      enabled: true,
      livePhysics: false,
      frozen: false,
      collisionMargin: 1.05,
      gravity: 0.0,
      stiffness: 0.78,
      damping: 0.88,
      windStrength: 0.0,
      windTurbulence: 0.0,
    },
  },
];

function loadSavedCameraBookmarks(): Array<CameraBookmark | null> {
  const empty: Array<CameraBookmark | null> = [null, null, null, null, null, null];
  try {
    const raw = localStorage.getItem("winton.cameraBookmarks");
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return empty;
    return empty.map((_, idx) => {
      const item = parsed[idx];
      return item && typeof item === "object" ? (item as CameraBookmark) : null;
    });
  } catch {
    return empty;
  }
}

let activeExtraction: ExtractionSession | null = null;

export const useWintonStore = create<WintonStore>((set, get) => ({
  screen: "onboarding",
  initialized: false,
  isDesktopRuntime: true,
  config: DEFAULT_CONFIG,
  hardware: null,
  deps: null,
  depsLoading: true,

  assetServerUrl: null,
  localLibrary: null,
  localLibraryLoading: false,
  thumbRevision: 0,
  bumpThumbRevision: () => set((s) => ({ thumbRevision: s.thumbRevision + 1 })),

  catalog: [],
  catalogLoading: false,
  catalogError: null,
  selections: {},

  activeGameTab: "ow2",
  fortniteStatus: null,
  fortniteStatusLoading: false,
  fortniteCatalog: [],
  fortniteCatalogLoading: false,
  fortniteCatalogError: null,
  extractingFortniteId: null,

  queueRunId: null,
  queueRunning: false,
  queueOverallPercent: 0,
  queueStatusLabel: "Idle",
  queueEtaSeconds: null,
  queueItems: {},
  queueLogs: [],
  readyHeroCount: 0,

  uiHidden: false,
  settingsOpen: false,
  settingsTab: "appearance",
  shadingMode: "rendered",
  transformMode: "select",
  workspacePreset: "photo-booth",
  rendererBackend: "Initializing",
  windows: INITIAL_WINDOWS,
  topZ: 30,
  perfVisible: INITIAL_PERF_VISIBLE,
  actors: INITIAL_ACTORS,
  activeActorId: "actor-1",

  poseMode: false,
  eyeFollowCamera: false,
  rigDensity: "essential",
  showRigOverlay: true,
  pinFeet: true,
  pinHands: false,
  selectedRigHandleId: null,
  selectedBoneName: null,
  hoveredRigHandleLabel: null,
  actorRigHandles: {},
  actorBoneList: {},
  posingTab: "rig",
  savedPoses: [],
  streamingUnlockKey: null,
  streamingError: null,
  clipTime: 0,
  clipDuration: 0,
  captureBusy: false,
  lastCaptureMsg: null,
  contextPickedPart: null,
  cameraOptics: DEFAULT_CAMERA_OPTICS,
  cameraBookmarks: loadSavedCameraBookmarks(),
  stageLighting: DEFAULT_STAGE_LIGHTING,
  selectedLightSlot: "key",
  clothSim: DEFAULT_CLOTH_SIM,
  actorClothStats: {},

  bootstrap: async () => {
    if (get().initialized) return;
    const rawCfg = await loadHostConfig();
    const cfg: WintonConfig = {
      ...DEFAULT_CONFIG,
      ...rawCfg,
      video: { ...DEFAULT_VIDEO_SETTINGS, ...(rawCfg.video ?? {}) },
      controls: { ...DEFAULT_CONTROL_SETTINGS, ...(rawCfg.controls ?? {}) },
      export: { ...DEFAULT_EXPORT_SETTINGS, ...(rawCfg.export ?? {}) },
    };
    const initialScreen: AppScreen = cfg.setupCompleted
      ? cfg.startupScreen === "library"
        ? "library"
        : "studio"
      : "onboarding";
    applyThemeToDom(cfg.themeId, cfg.customAccent);
    set({ config: cfg, initialized: true, screen: initialScreen });

    const env = await probeHostEnvironment({
      overwatchPath: cfg.overwatchPath,
      datatoolPath: cfg.datatoolPath,
      libraryPath: cfg.libraryPath,
    });

    const nextCfg: WintonConfig = {
      ...cfg,
      overwatchPath: env.deps.overwatch.found ? env.deps.overwatch.path : cfg.overwatchPath,
      datatoolPath: env.deps.datatool.found ? env.deps.datatool.path : cfg.datatoolPath,
      video: env.isDesktop
        ? cfg.video
        : { ...cfg.video, fullscreen: await getWindowFullscreen() },
    };
    if (env.isDesktop) {
      await setWindowFullscreen(Boolean(nextCfg.video.fullscreen));
    }
    await saveHostConfig(nextCfg);

    set({
      isDesktopRuntime: env.isDesktop,
      config: nextCfg,
      hardware: env.hardware,
      deps: env.deps,
      depsLoading: false,
      assetServerUrl: env.assetServerUrl,
    });

    await get().refreshLocalLibrary(nextCfg.libraryPath);
    if (initialScreen === "library") {
      void get().loadHeroCatalog();
    }
    void get().refreshFortniteStatus();
  },

  setScreen: (screen) => set({ screen }),
  openSettings: (tab) =>
    set((s) => ({
      settingsOpen: true,
      settingsTab: tab ?? s.settingsTab,
    })),
  closeSettings: () => set({ settingsOpen: false }),
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  setRendererBackend: (rendererBackend) => set({ rendererBackend }),

  setTheme: async (themeId, customAccent) => {
    const prev = get().config;
    const next: WintonConfig = {
      ...prev,
      themeId,
      customAccent: customAccent ?? prev.customAccent,
    };
    applyThemeToDom(next.themeId, next.customAccent);
    set({ config: next });
    await saveHostConfig(next);
  },

  updateConfig: async (partial) => {
    const next = { ...get().config, ...partial };
    set({ config: next });
    await saveHostConfig(next);
    if (partial.libraryPath) {
      const env = await probeHostEnvironment({
        overwatchPath: next.overwatchPath,
        datatoolPath: next.datatoolPath,
        libraryPath: next.libraryPath,
      });
      set({ hardware: env.hardware });
      await get().refreshLocalLibrary(next.libraryPath);
    }
  },

  updateVideoSettings: async (patch) => {
    const resolvedPatch =
      patch.fullscreen !== undefined
        ? { ...patch, fullscreen: await setWindowFullscreen(patch.fullscreen) }
        : patch;
    const prev = get().config;
    const next: WintonConfig = {
      ...prev,
      video: { ...prev.video, ...resolvedPatch },
    };
    set({ config: next });
    await saveHostConfig(next);
  },

  toggleFullscreen: async () => {
    const current = await getWindowFullscreen();
    await get().updateVideoSettings({ fullscreen: !current });
  },

  updateControlSettings: async (patch) => {
    const prev = get().config;
    const next: WintonConfig = {
      ...prev,
      controls: { ...prev.controls, ...patch },
    };
    set({ config: next });
    await saveHostConfig(next);
  },

  updateExportSettings: async (patch) => {
    const prev = get().config;
    const next: WintonConfig = {
      ...prev,
      export: { ...prev.export, ...patch },
    };
    set({ config: next });
    await saveHostConfig(next);
  },

  resetSettingsSection: async (tab) => {
    const prev = get().config;
    let next: WintonConfig = prev;
    if (tab === "appearance") {
      next = {
        ...prev,
        themeId: "obsidian-silver",
        customAccent: "#e4e4e7",
        video: { ...prev.video, animatedBackground: true },
      };
      applyThemeToDom(next.themeId, next.customAccent);
    } else if (tab === "video") {
      if (prev.video.fullscreen) {
        await setWindowFullscreen(false);
      }
      next = { ...prev, video: { ...DEFAULT_VIDEO_SETTINGS } };
    } else if (tab === "controls") {
      next = { ...prev, controls: { ...DEFAULT_CONTROL_SETTINGS } };
    } else if (tab === "export") {
      next = { ...prev, export: { ...DEFAULT_EXPORT_SETTINGS } };
    } else if (tab === "paths") {
      next = { ...prev, deduplicateTextures: true, trimAudio: true };
    } else {
      return;
    }
    set({ config: next });
    await saveHostConfig(next);
  },

  browseAndApplyPath: async (target) => {
    const picked = await browseHostPath(target);
    if (!picked) return;
    if (target === "overwatch") {
      await get().updateConfig({ overwatchPath: picked });
      await get().rescanDependencies();
      return;
    }
    if (target === "datatool") {
      await get().updateConfig({ datatoolPath: picked });
      await get().rescanDependencies();
      return;
    }
    if (target === "library") {
      await get().updateConfig({ libraryPath: picked });
      return;
    }
    if (target === "fortnite") {
      await get().updateConfig({ fortnitePath: picked });
      await get().refreshFortniteStatus();
      return;
    }
    if (target === "ue_cli") {
      await get().updateConfig({ ueCliPath: picked });
      await get().refreshFortniteStatus();
      return;
    }
    if (target === "usmap") {
      await get().updateConfig({ fortniteUsmapPath: picked });
      await get().refreshFortniteStatus();
      return;
    }
    await get().updateExportSettings({ outputDir: picked });
  },

  refreshLocalLibrary: async (overridePath) => {
    const targetPath = overridePath ?? get().config.libraryPath;
    if (!targetPath) return;
    set({ localLibraryLoading: true });
    try {
      const manifest = await scanLocalLibrary(targetPath);
      const readyCount = manifest.heroes.length;
      set({
        localLibrary: manifest,
        localLibraryLoading: false,
        readyHeroCount: Math.max(get().readyHeroCount, readyCount),
      });

      const actors = get().actors;
      if (actors.length > 0 && !actors[0].entityPath && manifest.heroes.length > 0) {
        const preferred =
          manifest.heroes.find((h) => h.id === "juno") ?? manifest.heroes[0];
        const skin = preferred.skins[0];
        const heroic = preferred.poses.find((p) => p.name.toLowerCase() === "heroic") ?? null;
        if (skin) {
          get().loadSkinOnActiveActor(preferred.name, skin, heroic);
        }
      }
    } catch {
      set({ localLibraryLoading: false });
    }
  },

  rescanDependencies: async () => {
    set({ depsLoading: true });
    const cfg = get().config;
    const env = await probeHostEnvironment({
      overwatchPath: cfg.overwatchPath,
      datatoolPath: cfg.datatoolPath,
      libraryPath: cfg.libraryPath,
    });
    const nextCfg: WintonConfig = {
      ...cfg,
      overwatchPath: env.deps.overwatch.found ? env.deps.overwatch.path : cfg.overwatchPath,
      datatoolPath: env.deps.datatool.found ? env.deps.datatool.path : cfg.datatoolPath,
      video: env.isDesktop
        ? cfg.video
        : { ...cfg.video, fullscreen: await getWindowFullscreen() },
    };
    if (env.isDesktop) {
      await setWindowFullscreen(Boolean(nextCfg.video.fullscreen));
    }
    await saveHostConfig(nextCfg);
    set({
      isDesktopRuntime: env.isDesktop,
      config: nextCfg,
      hardware: env.hardware,
      deps: env.deps,
      depsLoading: false,
    });
  },

  loadHeroCatalog: async () => {
    const { config, deps } = get();
    const ow = config.overwatchPath || deps?.overwatch.path;
    const dt = config.datatoolPath || deps?.datatool.path;
    if (!ow || !dt) {
      set({ catalogError: "Overwatch 2 and DataTool paths must be configured first." });
      return;
    }

    set({ catalogLoading: true, catalogError: null });
    try {
      const heroes = await discoverCatalog(ow, dt, config.libraryPath);
      const prevSelections = get().selections;
      const nextSelections: Record<string, HeroSelectionConfig> = {};
      for (const h of heroes) {
        nextSelections[h.id] = prevSelections[h.id] ?? {
          selected: false,
          skinIds: null,
          includeWeapons: true,
          includeVictoryPoses: true,
          includeEmotes: true,
          includeHighlightIntros: true,
        };
      }
      set({
        catalog: heroes,
        selections: nextSelections,
        catalogLoading: false,
        readyHeroCount: heroes.filter((h) => h.extractedSkins > 0).length,
      });
    } catch (err) {
      set({
        catalogLoading: false,
        catalogError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  toggleHeroSelected: (heroId) => {
    const prev = get().selections[heroId] ?? {
      selected: false,
      skinIds: null,
      includeWeapons: true,
      includeVictoryPoses: true,
      includeEmotes: true,
      includeHighlightIntros: true,
    };
    set({
      selections: {
        ...get().selections,
        [heroId]: { ...prev, selected: !prev.selected },
      },
    });
  },

  setHeroSelectionConfig: (heroId, patch) => {
    const prev = get().selections[heroId] ?? {
      selected: true,
      skinIds: null,
      includeWeapons: true,
      includeVictoryPoses: true,
      includeEmotes: true,
      includeHighlightIntros: true,
    };
    set({
      selections: {
        ...get().selections,
        [heroId]: { ...prev, ...patch },
      },
    });
  },

  selectAllFiltered: (heroIds, selected) => {
    const next = { ...get().selections };
    for (const id of heroIds) {
      const prev = next[id] ?? {
        selected: false,
        skinIds: null,
        includeWeapons: true,
        includeVictoryPoses: true,
        includeEmotes: true,
        includeHighlightIntros: true,
      };
      next[id] = { ...prev, selected };
    }
    set({ selections: next });
  },

  beginExtraction: async () => {
    const { catalog, selections, config, deps } = get();
    const ow = config.overwatchPath || deps?.overwatch.path || "";
    const dt = config.datatoolPath || deps?.datatool.path || "";

    const selectedHeroes = catalog.filter((h) => selections[h.id]?.selected);
    if (selectedHeroes.length === 0) return;

    const queueItems: Record<string, QueueHeroItem> = {};
    const targets = selectedHeroes.map((h) => {
      const sel = selections[h.id];
      const skinNames =
        sel?.skinIds && sel.skinIds.length > 0
          ? h.skins.filter((s) => sel.skinIds!.includes(s.id)).map((s) => s.name)
          : null;

      queueItems[h.id] = {
        heroId: h.id,
        heroName: h.name,
        stage: "queued",
        heroPercent: 0,
        statusLabel: "Queued",
      };

      const expectedSkins = skinNames ? skinNames.length : h.skins.length;

      return {
        heroName: h.name,
        heroId: h.id,
        skinNames,
        includeWeapons: sel?.includeWeapons ?? true,
        includeVictoryPoses: sel?.includeVictoryPoses ?? true,
        includeEmotes: sel?.includeEmotes ?? true,
        includeHighlightIntros: sel?.includeHighlightIntros ?? true,
        expectedSkins,
        expectedVictoryPoses: h.victoryPoseCount,
        expectedEmotes: h.emoteCount,
        expectedHighlightIntros: h.highlightIntroCount ?? 0,
      };
    });

    const handleProgress = (ev: ExtractionProgressEvent) => {
      const state = get();
      const updatedItems: Record<string, QueueHeroItem> = {
        ...state.queueItems,
        [ev.heroId]: {
          heroId: ev.heroId,
          heroName: ev.heroName,
          stage: ev.stage,
          heroPercent: ev.heroPercent ?? (ev.stage === "ready" ? 100 : 0),
          statusLabel: ev.statusLabel,
        },
      };

      const readyCount = Object.values(updatedItems).filter((i) => i.stage === "ready").length;
      const nextLogs = ev.logLine
        ? [...state.queueLogs.slice(-120), ev.logLine]
        : state.queueLogs;

      set({
        queueItems: updatedItems,
        queueOverallPercent: ev.overallPercent,
        queueStatusLabel: ev.statusLabel,
        queueEtaSeconds: ev.etaSeconds,
        queueLogs: nextLogs,
        queueRunning: !ev.finished,
        readyHeroCount: Math.max(state.readyHeroCount, readyCount),
      });

      if (ev.finished) {
        void get().refreshLocalLibrary();
      }
    };

    set({
      screen: "converting",
      queueRunning: true,
      queueOverallPercent: 0,
      queueStatusLabel: `Preparing ${targets.length} hero(es)...`,
      queueEtaSeconds: null,
      queueItems,
      queueLogs: [`[Winton] Queued ${targets.length} hero(es) using DataTool`],
    });

    activeExtraction = await runExtractionQueue(
      {
        overwatchPath: ow,
        datatoolPath: dt,
        libraryPath: config.libraryPath,
        deduplicateTextures: config.deduplicateTextures,
        trimAudio: config.trimAudio,
        fastDdsTextures: config.fastDdsTextures ?? true,
        heroes: targets,
      },
      handleProgress
    );
    set({ queueRunId: activeExtraction.runId });
  },

  abortExtraction: async () => {
    await activeExtraction?.cancel();
    set({
      queueRunning: false,
      queueStatusLabel: "Cancelled by user.",
    });
  },

  setUiHidden: (uiHidden) => set({ uiHidden }),
  setShadingMode: (shadingMode) => set({ shadingMode }),
  setTransformMode: (transformMode) => set({ transformMode }),

  applyWorkspacePreset: (preset) => {
    const w = { ...get().windows };
    const setOpen = (id: ToolWindowId, open: boolean, pinned: FloatingWindowState["pinned"]) => {
      w[id] = { ...w[id], open, pinned, collapsed: false };
    };

    if (preset === "photo-booth") {
      setOpen("heroes", true, "left");
      setOpen("outliner", true, "right");
      setOpen("camera", false, "none");
      setOpen("lighting", false, "none");
      setOpen("shaders", false, "none");
      setOpen("posing", false, "none");
      setOpen("capture", false, "none");
    } else if (preset === "look-dev") {
      setOpen("heroes", false, "none");
      setOpen("outliner", true, "right");
      setOpen("shaders", true, "left");
      setOpen("lighting", true, "floating");
      setOpen("camera", false, "none");
      setOpen("posing", false, "none");
      setOpen("capture", false, "none");
    } else if (preset === "multi-stage") {
      setOpen("outliner", true, "left");
      setOpen("posing", true, "right");
      setOpen("heroes", true, "floating");
      setOpen("camera", true, "floating");
      setOpen("lighting", false, "none");
      setOpen("shaders", false, "none");
      setOpen("capture", false, "none");
    } else {
      (Object.keys(w) as ToolWindowId[]).forEach((k) => {
        w[k] = { ...w[k], open: false };
      });
    }

    set({ workspacePreset: preset, windows: w });
  },

  toggleWindow: (id) => {
    const win = get().windows[id];
    const nextZ = get().topZ + 1;
    set({
      topZ: nextZ,
      windows: {
        ...get().windows,
        [id]: {
          ...win,
          open: !win.open,
          zIndex: nextZ,
        },
      },
    });
  },

  focusWindow: (id) => {
    const nextZ = get().topZ + 1;
    set({
      topZ: nextZ,
      windows: {
        ...get().windows,
        [id]: { ...get().windows[id], zIndex: nextZ },
      },
    });
  },

  updateWindow: (id, patch) => {
    set({
      windows: {
        ...get().windows,
        [id]: { ...get().windows[id], ...patch },
      },
    });
  },

  togglePerfMetric: (key) => {
    const prev = get().perfVisible;
    set({
      perfVisible: {
        ...prev,
        [key]: !prev[key],
      },
    });
  },

  spawnActor: (heroName, skin, defaultPose, variant) => {
    const actors = get().actors;
    const offsetX =
      (actors.length % 3 === 0 ? 0 : actors.length % 2 === 1 ? -1.1 : 1.1) *
      Math.ceil(actors.length / 2);
    const chosenVariant = variant ?? (skin.variants?.length ? skin.variants[0] : null);
    const id = `actor-${Date.now()}`;
    const newActor: StageActor = {
      id,
      heroName,
      skinName: skin.name,
      entityPath: chosenVariant ? chosenVariant.entityPath : skin.entityPath,
      variantId: chosenVariant?.id ?? null,
      variantLabel: chosenVariant?.label ?? null,
      includeChildren: chosenVariant?.includeChildren ?? true,
      omitCockpit: chosenVariant?.omitCockpit ?? false,
      isMythic: Boolean(skin.isMythic),
      poseName: defaultPose ? defaultPose.name : "A-Pose",
      poseClipPath: defaultPose ? defaultPose.clipPath : null,
      poseDir: defaultPose?.poseDir ?? null,
      posePlaying: true,
      visible: true,
      position: [offsetX, 0, 0],
      rotationY: 0,
      scale: 1,
      parts: [],
      materialTweaks: { ...DEFAULT_TWEAKS },
    };
    const hasValidActive = actors.some((a) => a.id === get().activeActorId);
    set({
      actors: [...actors, newActor],
      activeActorId: hasValidActive ? get().activeActorId : id,
    });
  },

  loadSkinOnActiveActor: (heroName, skin, defaultPose, variant) => {
    const activeId = get().activeActorId;
    const chosenVariant = variant ?? (skin.variants?.length ? skin.variants[0] : null);
    set({
      contextPickedPart: null,
      actors: get().actors.map((a) =>
        a.id === activeId
          ? {
              ...a,
              heroName,
              skinName: skin.name,
              entityPath: chosenVariant ? chosenVariant.entityPath : skin.entityPath,
              variantId: chosenVariant?.id ?? null,
              variantLabel: chosenVariant?.label ?? null,
              includeChildren: chosenVariant?.includeChildren ?? true,
              omitCockpit: chosenVariant?.omitCockpit ?? false,
              isMythic: Boolean(skin.isMythic),
              poseName:
                defaultPose !== undefined
                  ? defaultPose
                    ? defaultPose.name
                    : "A-Pose"
                  : a.poseName,
              poseClipPath:
                defaultPose !== undefined
                  ? defaultPose
                    ? defaultPose.clipPath
                    : null
                  : a.poseClipPath,
              poseDir:
                defaultPose !== undefined
                  ? defaultPose?.poseDir ?? null
                  : a.poseDir ?? null,
              parts: [],
            }
          : a
      ),
    });
  },

  setActorPose: (actorId, poseName, clipPath, poseDir = null) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId
          ? { ...a, poseName, poseClipPath: clipPath, poseDir, posePlaying: true }
          : a
      ),
    });
  },

  toggleActorPosePlay: (actorId) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId ? { ...a, posePlaying: !a.posePlaying } : a
      ),
    });
  },

  setActorPosePlaying: (actorId, playing) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId ? { ...a, posePlaying: playing } : a
      ),
    });
  },

  setActorParts: (actorId, parts) => {
    set({
      actors: get().actors.map((a) => (a.id === actorId ? { ...a, parts } : a)),
    });
  },

  setActiveActor: (activeActorId) =>
    set({
      activeActorId,
      selectedRigHandleId: null,
      selectedBoneName: null,
      contextPickedPart: null,
    }),

  toggleActorPart: (actorId, partId) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId
          ? {
              ...a,
              parts: a.parts.map((p) => (p.id === partId ? { ...p, visible: !p.visible } : p)),
            }
          : a
      ),
    });
  },

  setActorPartsVisibility: (actorId, partIds, visible) => {
    const idSet = new Set(partIds);
    set({
      actors: get().actors.map((a) =>
        a.id === actorId
          ? {
              ...a,
              parts: a.parts.map((p) => (idSet.has(p.id) ? { ...p, visible } : p)),
            }
          : a
      ),
    });
  },

  soloActorPart: (actorId, partId) => {
    set({
      actors: get().actors.map((a) => {
        if (a.id !== actorId) return a;
        const alreadySolo = a.parts.every((p) =>
          p.id === partId ? p.visible : !p.visible
        );
        return {
          ...a,
          parts: a.parts.map((p) => ({
            ...p,
            visible: alreadySolo ? !p.isOriginWeapon || Boolean(a.poseClipPath) : p.id === partId,
          })),
        };
      }),
    });
  },

  showAllActorParts: (actorId) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId
          ? {
              ...a,
              parts: a.parts.map((p) => ({
                ...p,
                visible: !p.isOriginWeapon || Boolean(a.poseClipPath) || p.visible,
              })),
            }
          : a
      ),
    });
  },

  setContextPickedPart: (contextPickedPart) => set({ contextPickedPart }),

  updateCameraOptics: (patch) => {
    set({
      cameraOptics: { ...get().cameraOptics, ...patch },
    });
  },

  resetCameraOptics: () => {
    set({ cameraOptics: DEFAULT_CAMERA_OPTICS });
  },

  saveCameraBookmark: (slot, bookmark) => {
    if (slot < 0 || slot >= 6) return;
    const next = [...get().cameraBookmarks];
    next[slot] = bookmark;
    set({ cameraBookmarks: next });
    try {
      localStorage.setItem("winton.cameraBookmarks", JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  },

  clearCameraBookmark: (slot) => {
    if (slot < 0 || slot >= 6) return;
    const next = [...get().cameraBookmarks];
    next[slot] = null;
    set({ cameraBookmarks: next });
    try {
      localStorage.setItem("winton.cameraBookmarks", JSON.stringify(next));
    } catch {
      // ignore
    }
  },

  updateActorMaterial: (actorId, patch) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId ? { ...a, materialTweaks: { ...a.materialTweaks, ...patch } } : a
      ),
    });
  },

  updateActorTransform: (actorId, patch) => {
    set({
      actors: get().actors.map((a) => (a.id === actorId ? { ...a, ...patch } : a)),
    });
  },

  toggleActorVisible: (actorId) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId ? { ...a, visible: !a.visible } : a
      ),
    });
  },

  removeActor: (actorId) => {
    const remaining = get().actors.filter((a) => a.id !== actorId);
    if (remaining.length === 0) return;
    const nextActive =
      get().activeActorId === actorId ? remaining[0].id : get().activeActorId;
    const nextHandles = { ...get().actorRigHandles };
    const nextBones = { ...get().actorBoneList };
    const nextClothStats = { ...get().actorClothStats };
    delete nextHandles[actorId];
    delete nextBones[actorId];
    delete nextClothStats[actorId];
    set({
      actors: remaining,
      activeActorId: nextActive,
      actorRigHandles: nextHandles,
      actorBoneList: nextBones,
      actorClothStats: nextClothStats,
      selectedRigHandleId: null,
      selectedBoneName: null,
      contextPickedPart: null,
    });
  },

  resetActorTransform: (actorId) => {
    set({
      actors: get().actors.map((a) =>
        a.id === actorId
          ? { ...a, position: [0, 0, 0], rotationY: 0, scale: 1 }
          : a
      ),
    });
  },

  setPoseMode: (poseMode) =>
    set((s) => ({
      poseMode,
      selectedRigHandleId: poseMode ? s.selectedRigHandleId : null,
      selectedBoneName: poseMode ? s.selectedBoneName : null,
      hoveredRigHandleLabel: poseMode ? s.hoveredRigHandleLabel : null,
    })),

  setEyeFollowCamera: (eyeFollowCamera) => set({ eyeFollowCamera }),

  setRigDensity: (rigDensity) => set({ rigDensity }),
  setShowRigOverlay: (showRigOverlay) => set({ showRigOverlay }),
  setPinFeet: (pinFeet) => set({ pinFeet }),
  setPinHands: (pinHands) => set({ pinHands }),
  setSelectedRigHandle: (selectedRigHandleId, selectedBoneName = null) =>
    set({ selectedRigHandleId, selectedBoneName: selectedBoneName ?? null }),
  setHoveredRigHandleLabel: (hoveredRigHandleLabel) => set({ hoveredRigHandleLabel }),
  setPosingTab: (posingTab) => set({ posingTab }),

  setActorRigMetadata: (actorId, handles, bones) =>
    set((s) => ({
      actorRigHandles: { ...s.actorRigHandles, [actorId]: handles },
      actorBoneList: { ...s.actorBoneList, [actorId]: bones },
    })),

  refreshSavedPoses: async () => {
    const serverUrl = get().assetServerUrl;
    const root = get().config.libraryPath;
    if (serverUrl && root) {
      try {
        const res = await fetch(
          `${serverUrl}/api/poses?root=${encodeURIComponent(root)}`
        );
        if (res.ok) {
          const list = (await res.json()) as SavedPoseMeta[];
          set({ savedPoses: list });
          return;
        }
      } catch {
        // fallback below
      }
    }
    try {
      const raw = localStorage.getItem("winton.savedPoses");
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, SavedPoseData>;
        const list: SavedPoseMeta[] = Object.values(parsed)
          .map(({ id, name, heroName, createdAt, boneCount }) => ({
            id,
            name,
            heroName,
            createdAt,
            boneCount,
          }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        set({ savedPoses: list });
      }
    } catch {
      // ignore
    }
  },

  savePoseToLibrary: async (pose) => {
    const serverUrl = get().assetServerUrl;
    const root = get().config.libraryPath;
    if (serverUrl && root) {
      await fetch(
        `${serverUrl}/api/poses/item?root=${encodeURIComponent(
          root
        )}&key=${encodeURIComponent(pose.id)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(pose, null, 2),
        }
      );
      await get().refreshSavedPoses();
      return;
    }
    try {
      const raw = localStorage.getItem("winton.savedPoses");
      const parsed = raw ? (JSON.parse(raw) as Record<string, SavedPoseData>) : {};
      parsed[pose.id] = pose;
      localStorage.setItem("winton.savedPoses", JSON.stringify(parsed));
      await get().refreshSavedPoses();
    } catch {
      // ignore
    }
  },

  loadPoseFromLibrary: async (id) => {
    const serverUrl = get().assetServerUrl;
    const root = get().config.libraryPath;
    if (serverUrl && root) {
      const res = await fetch(
        `${serverUrl}/api/poses/item?root=${encodeURIComponent(
          root
        )}&key=${encodeURIComponent(id)}`
      );
      if (res.ok) {
        return (await res.json()) as SavedPoseData;
      }
    }
    try {
      const raw = localStorage.getItem("winton.savedPoses");
      const parsed = raw ? (JSON.parse(raw) as Record<string, SavedPoseData>) : {};
      return parsed[id] ?? null;
    } catch {
      return null;
    }
  },

  deletePoseFromLibrary: async (id) => {
    const serverUrl = get().assetServerUrl;
    const root = get().config.libraryPath;
    if (serverUrl && root) {
      await fetch(
        `${serverUrl}/api/poses/item?root=${encodeURIComponent(
          root
        )}&key=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      await get().refreshSavedPoses();
      return;
    }
    try {
      const raw = localStorage.getItem("winton.savedPoses");
      const parsed = raw ? (JSON.parse(raw) as Record<string, SavedPoseData>) : {};
      delete parsed[id];
      localStorage.setItem("winton.savedPoses", JSON.stringify(parsed));
      await get().refreshSavedPoses();
    } catch {
      // ignore
    }
  },

  streamSingleUnlock: async (heroName, unlockType, unlockName) => {
    const { config, deps } = get();
    const ow = config.overwatchPath || deps?.overwatch.path;
    const dt = config.datatoolPath || deps?.datatool.path;
    if (!ow || !dt) {
      set({
        streamingError: "Overwatch 2 and DataTool paths must be configured in Setup.",
      });
      return null;
    }

    const key = `${heroName}|${unlockType}|${unlockName}`;
    set({ streamingUnlockKey: key, streamingError: null });
    try {
      const manifest = await extractSingleUnlock({
        overwatchPath: ow,
        datatoolPath: dt,
        libraryPath: config.libraryPath,
        heroName,
        unlockType,
        unlockName,
        deduplicateTextures: config.deduplicateTextures,
        trimAudio: config.trimAudio,
        fastDdsTextures: config.fastDdsTextures ?? true,
      });

      const localHeroMap = new Map(
        manifest.heroes.map((lh) => [lh.name.toLowerCase(), lh])
      );
      const nextCatalog = get().catalog.map((ch) => {
        const lh = localHeroMap.get(ch.name.toLowerCase());
        if (!lh) return ch;
        const extNames = new Set(lh.skins.map((s) => s.name.toLowerCase()));
        let count = 0;
        const skins = ch.skins.map((cs) => {
          const ok = extNames.has(cs.name.toLowerCase());
          if (ok) count++;
          return { ...cs, extracted: ok };
        });
        return {
          ...ch,
          skins,
          extractedSkins: count,
          status: count >= ch.skins.length ? "ready" : count > 0 ? "partial" : "not_extracted",
        };
      });

      set({
        localLibrary: manifest,
        catalog: nextCatalog,
        readyHeroCount: Math.max(get().readyHeroCount, manifest.heroes.length),
        streamingUnlockKey: null,
      });
      return manifest;
    } catch (err) {
      set({
        streamingUnlockKey: null,
        streamingError: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  },

  setClipTiming: (clipTime, clipDuration) => set({ clipTime, clipDuration }),

  setCaptureStatus: (captureBusy, lastCaptureMsg) =>
    set({ captureBusy, lastCaptureMsg }),

  applySceneSnapshot: (snap) => {
    const prevCfg = get().config;
    const nextConfig: WintonConfig = {
      ...prevCfg,
      themeId: snap.themeId,
      customAccent: snap.customAccent,
      video: { ...snap.video, fullscreen: prevCfg.video.fullscreen },
      controls: snap.controls,
      export: snap.exportSettings,
    };
    applyThemeToDom(nextConfig.themeId, nextConfig.customAccent);
    void saveHostConfig(nextConfig);
    set({
      actors: snap.actors,
      activeActorId: snap.activeActorId,
      shadingMode: snap.shadingMode,
      transformMode: snap.transformMode,
      poseMode: snap.poseMode,
      eyeFollowCamera: snap.eyeFollowCamera,
      rigDensity: snap.rigDensity,
      showRigOverlay: snap.showRigOverlay,
      pinFeet: snap.pinFeet,
      pinHands: snap.pinHands,
      posingTab: snap.posingTab,
      selectedRigHandleId: null,
      selectedBoneName: null,
      hoveredRigHandleLabel: null,
      contextPickedPart: null,
      cameraOptics: snap.cameraOptics,
      cameraBookmarks: snap.cameraBookmarks,
      stageLighting: snap.stageLighting,
      selectedLightSlot: snap.selectedLightSlot,
      clothSim: snap.clothSim,
      config: nextConfig,
    });
  },

  updateStageLighting: (patch) =>
    set((s) => ({
      stageLighting: {
        ...s.stageLighting,
        ...patch,
        lights: patch.lights ? patch.lights : s.stageLighting.lights,
      },
    })),

  applyBackdropPreset: (presetId) => {
    const preset = findBackdropPreset(presetId);
    const rig = findLightRigPreset(preset.recommendedRig);
    set((s) => ({
      stageLighting: {
        ...s.stageLighting,
        backdropPreset: preset.id,
        backdropCenterColor: preset.centerColor,
        backdropMidColor: preset.midColor,
        backdropOuterColor: preset.outerColor,
        backdropHaloStrength: preset.haloStrength,
        backdropBeamStrength: preset.beamStrength,
        backdropStripeStrength: preset.stripeStrength,
        backdropVignette: preset.vignette,
        floorStyle: preset.recommendedFloorStyle,
        floorBaseColor: preset.floorBaseColor,
        floorAccentColor: preset.floorAccentColor,
        floorGlowIntensity: preset.floorGlowIntensity,
        floorRoughness: preset.floorRoughness,
        contactShadowStrength: preset.contactShadowStrength,
        hdriPreset: preset.recommendedHdri,
        lightRigPreset: rig.id,
        ambientColor: rig.ambientColor,
        ambientIntensity: rig.ambientIntensity,
        hemiSkyColor: rig.hemiSkyColor,
        hemiGroundColor: rig.hemiGroundColor,
        hemiIntensity: rig.hemiIntensity,
        lights: cloneRigLights(rig.lights),
      },
    }));
  },

  applyLightRigPreset: (presetId) => {
    const rig = findLightRigPreset(presetId);
    set((s) => ({
      stageLighting: {
        ...s.stageLighting,
        lightRigPreset: rig.id,
        ambientColor: rig.ambientColor,
        ambientIntensity: rig.ambientIntensity,
        hemiSkyColor: rig.hemiSkyColor,
        hemiGroundColor: rig.hemiGroundColor,
        hemiIntensity: rig.hemiIntensity,
        lights: cloneRigLights(rig.lights),
      },
    }));
  },

  updateStudioLight: (slot, patch) =>
    set((s) => ({
      stageLighting: {
        ...s.stageLighting,
        lights: {
          ...s.stageLighting.lights,
          [slot]: {
            ...s.stageLighting.lights[slot],
            ...patch,
          },
        },
      },
    })),

  setSelectedLightSlot: (selectedLightSlot) => set({ selectedLightSlot }),

  resetStageLighting: () =>
    set({
      stageLighting: {
        ...DEFAULT_STAGE_LIGHTING,
        lights: cloneRigLights(DEFAULT_STAGE_LIGHTING.lights),
      },
    }),

  updateClothSim: (patch) =>
    set((s) => ({
      clothSim: { ...s.clothSim, ...patch },
    })),

  applyClothPreset: (presetId) => {
    const preset = CLOTH_SIM_PRESETS.find((p) => p.id === presetId) ?? CLOTH_SIM_PRESETS[0];
    set((s) => ({
      clothSim: {
        ...s.clothSim,
        ...preset.patch,
        preset: preset.id,
      },
    }));
  },

  resetClothSim: () => set({ clothSim: { ...DEFAULT_CLOTH_SIM } }),

  setActorClothStats: (actorId, stats) =>
    set((s) => {
      const next = { ...s.actorClothStats };
      if (stats) {
        next[actorId] = stats;
      } else {
        delete next[actorId];
      }
      return { actorClothStats: next };
    }),

  setActiveGameTab: (activeGameTab) => set({ activeGameTab }),

  refreshFortniteStatus: async (syncMetadata = false) => {
    set({ fortniteStatusLoading: true });
    try {
      const cfg = get().config;
      const status = await detectFortniteStatus(
        cfg.fortnitePath,
        cfg.ueCliPath,
        cfg.fortniteUsmapPath,
        cfg.fortniteEnabled,
        syncMetadata
      );

      const nextFortnitePath = status.found && status.path ? status.path : cfg.fortnitePath;
      const nextCliPath = status.cliFound && status.cliPath ? status.cliPath : cfg.ueCliPath;
      const nextUsmapPath =
        status.usmapFound && status.usmapPath ? status.usmapPath : cfg.fortniteUsmapPath;

      if (
        nextFortnitePath !== cfg.fortnitePath ||
        nextCliPath !== cfg.ueCliPath ||
        nextUsmapPath !== cfg.fortniteUsmapPath
      ) {
        const nextCfg: WintonConfig = {
          ...cfg,
          fortnitePath: nextFortnitePath,
          ueCliPath: nextCliPath,
          fortniteUsmapPath: nextUsmapPath,
        };
        set({ config: nextCfg });
        await saveHostConfig(nextCfg);
      }

      set({ fortniteStatus: status, fortniteStatusLoading: false });
    } catch (err) {
      set({
        fortniteStatusLoading: false,
        fortniteCatalogError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  loadFortniteCatalog: async (forceRefresh = false) => {
    const libraryPath = get().config.libraryPath;
    set({ fortniteCatalogLoading: true, fortniteCatalogError: null });
    try {
      const outfits = await discoverFortniteCatalog(libraryPath, forceRefresh);
      const localFnHeroes = (get().localLibrary?.heroes ?? []).filter(
        (h) => h.game === "fortnite"
      );
      const extractedIds = new Set(localFnHeroes.map((h) => h.id.toLowerCase()));
      const extractedNames = new Set(localFnHeroes.map((h) => h.name.toLowerCase()));

      const synced = outfits.map((o) => ({
        ...o,
        extracted:
          o.extracted ||
          extractedIds.has(o.id.toLowerCase()) ||
          extractedNames.has(o.name.toLowerCase()),
      }));
      set({ fortniteCatalog: synced, fortniteCatalogLoading: false });
    } catch (err) {
      set({
        fortniteCatalogLoading: false,
        fortniteCatalogError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  streamFortniteOutfit: async (outfit) => {
    const { config, fortniteStatus } = get();
    const fortnitePath = config.fortnitePath || fortniteStatus?.path;
    const ueCliPath = config.ueCliPath || fortniteStatus?.cliPath;
    const usmapPath = config.fortniteUsmapPath || fortniteStatus?.usmapPath || "";

    if (!fortnitePath || !ueCliPath) {
      set({
        fortniteCatalogError:
          "Fortnite installation folder and CUE4Parse UE5 CLI must be configured in Settings -> Additional Tools.",
      });
      return null;
    }

    set({ extractingFortniteId: outfit.id, fortniteCatalogError: null });
    try {
      const manifest = await extractFortniteOutfit({
        fortnitePath,
        ueCliPath,
        usmapPath,
        libraryPath: config.libraryPath,
        outfitId: outfit.id,
        outfitName: outfit.name,
        iconUrl: outfit.iconUrl,
        rarity: outfit.rarity,
        setName: outfit.setName,
      });

      const nextCatalog = get().fortniteCatalog.map((item) =>
        item.id === outfit.id ? { ...item, extracted: true } : item
      );

      set({
        localLibrary: manifest,
        readyHeroCount: manifest.heroes.length,
        fortniteCatalog: nextCatalog,
        extractingFortniteId: null,
      });

      const extractedHero =
        manifest.heroes.find(
          (h) =>
            h.game === "fortnite" &&
            (h.id.toLowerCase() === outfit.id.toLowerCase() ||
              h.name.toLowerCase() === outfit.name.toLowerCase())
        ) ??
        manifest.heroes.find((h) => h.name.toLowerCase() === outfit.name.toLowerCase()) ??
        null;

      return extractedHero;
    } catch (err) {
      set({
        extractingFortniteId: null,
        fortniteCatalogError: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  },
}));
