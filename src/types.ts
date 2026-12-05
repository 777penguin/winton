export type AppScreen = "onboarding" | "library" | "converting" | "studio";

export type HeroRole = "tank" | "damage" | "support" | string;

export type ShadingMode =
  | "rendered"
  | "material"
  | "clay"
  | "matcap"
  | "wireframe"
  | "normals"
  | "uv";

export type TransformMode = "select" | "translate" | "rotate" | "scale";

export type WorkspacePreset = "photo-booth" | "look-dev" | "multi-stage" | "clean-inspect";

export type ToolWindowId =
  | "heroes"
  | "outliner"
  | "camera"
  | "lighting"
  | "shaders"
  | "posing"
  | "capture"
  | "perf";

export type PerfMetricKey =
  | "fps"
  | "fpsGraph"
  | "frameTime"
  | "gpuGraph"
  | "geometry"
  | "resources"
  | "memory";

export type SettingsTabId =
  | "appearance"
  | "video"
  | "controls"
  | "export"
  | "paths"
  | "tools";

export type ToneMappingMode = "aces" | "agx" | "neutral" | "reinhard";

export type NavigationPreset = "winton" | "blender" | "maya";

export type ExportImageFormat = "png" | "webp" | "jpg";

export type ExportResolutionPreset = "viewport" | "1080p" | "1440p" | "4k" | "8k";

export interface VideoSettings {
  fullscreen: boolean;
  resolutionScale: number;
  antialias: boolean;
  toneMapping: ToneMappingMode;
  exposure: number;
  envIntensity: number;
  showGrid: boolean;
  showPedestal: boolean;
  animatedBackground: boolean;
}

export interface ControlSettings {
  orbitSpeed: number;
  zoomSpeed: number;
  panSpeed: number;
  enableDamping: boolean;
  dampingFactor: number;
  invertZoom: boolean;
  navigationPreset: NavigationPreset;
}

export interface ExportSettings {
  format: ExportImageFormat;
  quality: number;
  resolution: ExportResolutionPreset;
  transparentBg: boolean;
  outputDir: string;
  filenameTemplate: string;
}

export type GameId = "ow2" | "fortnite";

export type StartupScreen = "studio" | "library";

export interface WintonConfig {
  overwatchPath: string | null;
  datatoolPath: string | null;
  libraryPath: string;
  setupCompleted: boolean;
  startupScreen: StartupScreen;
  fortnitePath: string | null;
  ueCliPath: string | null;
  fortniteUsmapPath: string | null;
  fortniteEnabled: boolean;
  themeId: string;
  customAccent: string;
  deduplicateTextures: boolean;
  trimAudio: boolean;
  fastDdsTextures: boolean;
  video: VideoSettings;
  controls: ControlSettings;
  export: ExportSettings;
}

export interface FortniteStatus {
  found: boolean;
  path: string | null;
  paksPath: string | null;
  buildInfo: string | null;
  gameRunning: boolean;
  cliFound: boolean;
  cliPath: string | null;
  usmapFound: boolean;
  usmapPath: string | null;
  aesReady: boolean;
  aesKeyCount: number;
  enabled: boolean;
  message: string;
}

export interface FortniteStyleOption {
  id: string;
  name: string;
  channel: string;
  tag: string;
}

export interface FortniteCatalogOutfit {
  id: string;
  name: string;
  description: string;
  rarity: string;
  setName: string | null;
  iconUrl: string | null;
  styles: FortniteStyleOption[];
  extracted: boolean;
  manifestPath: string | null;
}

export interface FortniteExtractRequest {
  fortnitePath: string;
  ueCliPath: string;
  usmapPath: string;
  libraryPath: string;
  outfitId: string;
  outfitName: string;
  iconUrl: string | null;
  rarity: string | null;
  setName: string | null;
}

export interface HardwareInfo {
  cpuName: string;
  physicalCores: number;
  logicalThreads: number;
  totalRamGb: number;
  availableRamGb: number;
  gpuName: string;
  libraryFreeGb: number;
  recommendedConcurrency: number;
}

export interface OverwatchCheckResult {
  found: boolean;
  path: string | null;
  buildInfo: string | null;
  gameRunning: boolean;
  message: string;
}

export interface DataToolCheckResult {
  found: boolean;
  path: string | null;
  version: string | null;
  githubUrl: string;
  message: string;
}

export interface DependencyStatus {
  overwatch: OverwatchCheckResult;
  datatool: DataToolCheckResult;
  allReady: boolean;
}

export interface CatalogSkin {
  id: string;
  name: string;
  category: string;
  rarity: string;
  isMythic: boolean;
  extracted: boolean;
}

export interface CatalogHero {
  id: string;
  name: string;
  role: HeroRole;
  skins: CatalogSkin[];
  weaponCount: number;
  victoryPoseCount: number;
  emoteCount: number;
  highlightIntroCount?: number;
  extractedSkins: number;
  status: "ready" | "partial" | "not_extracted" | string;
  estimatedMbPerSkin: number;
}

export interface HeroSelectionConfig {
  selected: boolean;
  skinIds: string[] | null; // null = all skins
  includeWeapons: boolean;
  includeVictoryPoses: boolean;
  includeEmotes: boolean;
  includeHighlightIntros: boolean;
}

export interface HeroExtractionTarget {
  heroName: string;
  heroId: string;
  skinNames: string[] | null;
  includeWeapons: boolean;
  includeVictoryPoses: boolean;
  includeEmotes: boolean;
  includeHighlightIntros: boolean;
  expectedSkins: number;
  expectedVictoryPoses: number;
  expectedEmotes: number;
  expectedHighlightIntros: number;
}

export interface ExtractionRequest {
  overwatchPath: string;
  datatoolPath: string;
  libraryPath: string;
  deduplicateTextures: boolean;
  trimAudio: boolean;
  fastDdsTextures: boolean;
  heroes: HeroExtractionTarget[];
}

export interface ExtractionProgressEvent {
  runId: string;
  heroId: string;
  heroName: string;
  stage: "queued" | "extracting" | "indexing" | "cleaning" | "ready" | "error" | "cancelled";
  heroIndex: number;
  totalHeroes: number;
  heroPercent: number;
  overallPercent: number;
  completedSteps: number;
  totalSteps: number;
  statusLabel: string;
  etaSeconds: number | null;
  logLine: string | null;
  finished: boolean;
  error: string | null;
}

export interface FloatingWindowState {
  id: ToolWindowId;
  title: string;
  open: boolean;
  pinned: "none" | "left" | "right" | "floating";
  collapsed: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export type RigHandleKind = "root" | "limb_ik" | "spine" | "head" | "pole" | "fk";
export type RigHandleSide = "center" | "left" | "right";
export type RigDensity = "essential" | "full";

export interface RigHandleSummary {
  id: string;
  label: string;
  boneName: string;
  kind: RigHandleKind;
  side: RigHandleSide;
  tier: RigDensity;
}

export interface RigBoneSummary {
  name: string;
  group: "core" | "hands" | "face" | "extras";
}

export interface SavedPoseMeta {
  id: string;
  name: string;
  heroName: string;
  createdAt: string;
  boneCount: number;
}

export interface SavedPoseData extends SavedPoseMeta {
  pelvisPos?: [number, number, number];
  bones: Record<string, [number, number, number, number]>;
}

export interface StageActor {
  id: string;
  heroName: string;
  skinName: string;
  entityPath: string | null;
  variantId?: string | null;
  variantLabel?: string | null;
  includeChildren?: boolean;
  omitCockpit?: boolean;
  isMythic: boolean;
  poseName: string;
  poseClipPath: string | null;
  poseDir?: string | null;
  posePlaying: boolean;
  visible: boolean;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  parts: {
    id: string;
    label: string;
    visible: boolean;
    isOriginWeapon?: boolean;
    partGroup?: string;
    attachmentGroup?: string;
    region?: string;
    shaderKind?: string;
    triangles?: number;
  }[];
  materialTweaks: {
    roughnessScale: number;
    metalnessBias: number;
    skinSss: number;
    hairSheen: number;
    emissiveBoost: number;
    detailNormal: number;
    hairDyePrimary: string;
    hairDyeOverride: boolean;
  };
}

export interface ContextPickedPart {
  actorId: string;
  partId: string;
  label: string;
  attachmentGroup?: string;
  attachmentGroupIds?: string[];
}

export type CameraProjection = "perspective" | "ortho";

export type FramingGuideMode = "none" | "thirds" | "golden" | "crosshair" | "diagonal";

export type AspectRatioPreset = "free" | "16:9" | "21:9" | "4:5" | "9:16" | "1:1" | "3:2";

export function parseAspectRatio(preset: AspectRatioPreset): number | null {
  switch (preset) {
    case "16:9":
      return 16 / 9;
    case "21:9":
      return 21 / 9;
    case "4:5":
      return 4 / 5;
    case "9:16":
      return 9 / 16;
    case "1:1":
      return 1;
    case "3:2":
      return 3 / 2;
    default:
      return null;
  }
}

export interface CameraBookmark {
  slot: number;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  focalLengthMm: number;
  dutchTiltDeg: number;
  projection: CameraProjection;
}

export interface CameraOpticsSettings {
  focalLengthMm: number;
  dollyCompensate: boolean;
  projection: CameraProjection;
  dutchTiltDeg: number;
  aspectRatio: AspectRatioPreset;
  maskOpacity: number;
  matchCaptureAspect: boolean;
  framingGuide: FramingGuideMode;
  freecamEnabled: boolean;
  freecamSpeed: number;
}

export type HostPathTarget =
  | "overwatch"
  | "datatool"
  | "library"
  | "captures"
  | "fortnite"
  | "ue_cli"
  | "usmap";

export interface HostEnvironment {
  hardware: HardwareInfo;
  deps: DependencyStatus;
  assetServerUrl: string | null;
  isDesktop: boolean;
}

export type SingleUnlockType = "Skin" | "VictoryPose" | "Emote" | "HighlightIntro";

export interface SingleUnlockRequest {
  overwatchPath: string;
  datatoolPath: string;
  libraryPath: string;
  heroName: string;
  unlockType: SingleUnlockType;
  unlockName: string;
  deduplicateTextures: boolean;
  trimAudio: boolean;
  fastDdsTextures: boolean;
}

export interface ExtractionSession {
  runId: string;
  cancel: () => Promise<void>;
}

export interface LocalModelVariant {
  id: string;
  label: string;
  entityPath: string;
  includeChildren: boolean;
  omitCockpit: boolean;
}

export interface LocalSkinEntry {
  id: string;
  name: string;
  category: string;
  isMythic: boolean;
  variantName: string | null;
  entityPath: string;
  variants?: LocalModelVariant[];
  iconUrl?: string | null;
}

export interface LocalPoseEntry {
  id: string;
  name: string;
  category: string;
  kind: "victory_pose" | "emote" | string;
  clipPath: string;
  poseDir?: string;
}

export function makeSkinThumbKey(
  heroName: string,
  skinName: string,
  variantId?: string | null
): string {
  const raw = variantId ? `${heroName}_${skinName}_${variantId}` : `${heroName}_${skinName}`;
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export interface LocalHeroEntry {
  id: string;
  name: string;
  role: string;
  game?: GameId;
  skins: LocalSkinEntry[];
  poses: LocalPoseEntry[];
}

export interface LocalLibraryManifest {
  libraryPath: string;
  heroes: LocalHeroEntry[];
}

export interface BundleDetailSlot {
  slotIndex: number;
  texUrl: string;
  scaleU: number;
  scaleV: number;
  offsetU: number;
  offsetV: number;
  multiplier: number;
}

export interface BundleMaterialDesc {
  keyHex: string;
  guid: string;
  shaderId: number;
  shaderKind: string;
  textures: Record<string, string>;
  hairPaletteLo: [number, number, number][];
  hairPaletteMid: [number, number, number][];
  hairPaletteHi: [number, number, number][];
  emissionStrength: number;
  opacity: number;
  detailSlots: BundleDetailSlot[];
}

export interface BundleBone {
  name: string;
  parent: number;
  localPos: [number, number, number];
  localQuat: [number, number, number, number];
  localScale: [number, number, number];
  inverseBindMatrix: number[];
}

export interface BundleEmpty {
  name: string;
  hardpoint: string;
  position: [number, number, number];
  rotation: [number, number, number, number];
}

export interface BundleMeshDesc {
  name: string;
  materialKeyHex: string;
  hasSkinning: boolean;
  isOriginWeapon: boolean;
  vertexCount: number;
  indexCount: number;
  uvCount: number;
  posOffset: number;
  normOffset: number;
  uv0Offset: number | null;
  uv1Offset: number | null;
  skinIdxOffset: number | null;
  skinWgtOffset: number | null;
  idxOffset: number;
}

export interface BundlePart {
  name: string;
  attachment: string | null;
  bones: BundleBone[];
  empties: BundleEmpty[];
  meshes: BundleMeshDesc[];
}

export interface SkinBundleHeader {
  materials: Record<string, BundleMaterialDesc>;
  parts: BundlePart[];
}

export interface OWAnimKeyframe {
  frame: number;
  data: number[];
}

export interface OWAnimBoneTracks {
  name: string;
  positions: OWAnimKeyframe[];
  rotations: OWAnimKeyframe[];
  scales: OWAnimKeyframe[];
}

export interface OWAnimClipData {
  fps: number;
  duration: number;
  bones: OWAnimBoneTracks[];
}

export type BackdropPresetId =
  | "ow2-hero-select"
  | "ow2-night-watch"
  | "fortnite-locker"
  | "obsidian-studio"
  | "infinity-cyclorama"
  | "neon-tokyo"
  | "sunset-editorial"
  | "chroma-green";

export type StageFloorStyle =
  | "hero-deck"
  | "reflective-obsidian"
  | "cyclorama-sweep"
  | "none";

export type HdriPresetId =
  | "ow2-gallery"
  | "softbox-studio"
  | "fortnite-locker"
  | "cyber-neon"
  | "sunset-rim"
  | "monochrome-high";

export type LightRigPresetId =
  | "ow2-hero-select"
  | "editorial-3pt"
  | "dramatic-rembrandt"
  | "high-key-fashion"
  | "cyberpunk-split"
  | "crimson-noir";

export type LightSlotId = "key" | "fill" | "rim" | "accent";

export interface StudioLightConfig {
  id: LightSlotId;
  label: string;
  enabled: boolean;
  color: string;
  intensity: number;
  azimuthDeg: number;
  elevationDeg: number;
  distance: number;
}

export interface StageLightingSettings {
  backdropPreset: BackdropPresetId;
  backdropCenterColor: string;
  backdropMidColor: string;
  backdropOuterColor: string;
  backdropHaloStrength: number;
  backdropBeamStrength: number;
  backdropStripeStrength: number;
  backdropVignette: number;
  animatedBackdrop: boolean;

  floorStyle: StageFloorStyle;
  floorBaseColor: string;
  floorAccentColor: string;
  floorGlowIntensity: number;
  floorRoughness: number;
  contactShadowStrength: number;
  floorScale: number;

  hdriPreset: HdriPresetId;
  lightRigPreset: LightRigPresetId;
  rigRotationDeg: number;
  showLightGizmos: boolean;
  ambientColor: string;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  lights: Record<LightSlotId, StudioLightConfig>;
}

export type PosingTabId = "rig" | "saved" | "ow2" | "cloth";

export type ClothSimPresetId =
  | "heroic-clean"
  | "silk-breeze"
  | "windy-studio"
  | "heavy-cape"
  | "static-collision";

export interface ClothSimSettings {
  enabled: boolean;
  preset: ClothSimPresetId;
  solveCloth: boolean;
  solveHair: boolean;
  overrideClipCloth: boolean;
  livePhysics: boolean;
  frozen: boolean;
  collisionMargin: number;
  gravity: number;
  stiffness: number;
  damping: number;
  windStrength: number;
  windDirectionDeg: number;
  windTurbulence: number;
}

export interface ClothActorStats {
  clothChains: number;
  hairChains: number;
  simBones: number;
  colliderBones: number;
  colliderTris: number;
  penetrationsBefore: number;
  penetrationsAfter: number;
  maxPenetrationMm: number;
  lastSolveMs: number;
}

export type SceneLightType = "point" | "spot" | "sun" | "area";

export interface SceneGroup {
  id: string;
  name: string;
  visible: boolean;
  collapsed: boolean;
}

export interface SceneLightObject {
  id: string;
  name: string;
  groupId: string | null;
  visible: boolean;
  showGizmo: boolean;
  lightType: SceneLightType;
  color: string;
  intensity: number;
  position: [number, number, number];
  target: [number, number, number];
  distance: number;
  decay: number;
  angleDeg: number;
  penumbra: number;
  width: number;
  height: number;
  castShadow: boolean;
}

export interface SceneCameraObject {
  id: string;
  name: string;
  groupId: string | null;
  visible: boolean;
  showGizmo: boolean;
  projection: CameraProjection;
  focalLengthMm: number;
  dutchRollDeg: number;
  position: [number, number, number];
  target: [number, number, number];
}

export type SelectedSceneObject =
  | { kind: "actor"; id: string; partId?: string | null }
  | { kind: "light"; id: string }
  | { kind: "camera"; id: string }
  | { kind: "group"; id: string };

export interface SceneSnapshotPatch {
  actors: StageActor[];
  activeActorId: string;
  shadingMode: ShadingMode;
  transformMode: TransformMode;
  poseMode: boolean;
  eyeFollowCamera: boolean;
  rigDensity: RigDensity;
  showRigOverlay: boolean;
  pinFeet: boolean;
  pinHands: boolean;
  posingTab: PosingTabId;
  cameraOptics: CameraOpticsSettings;
  cameraBookmarks: Array<CameraBookmark | null>;
  stageLighting: StageLightingSettings;
  selectedLightSlot: LightSlotId;
  clothSim: ClothSimSettings;
  video: Omit<VideoSettings, "fullscreen">;
  controls: ControlSettings;
  exportSettings: ExportSettings;
  themeId: string;
  customAccent: string;
}

export type PostLookPresetId =
  | "neutral"
  | "hero-gallery"
  | "editorial"
  | "cyber-neon"
  | "golden"
  | "noir";

export interface PostProcessingSettings {
  enabled: boolean;

  bloomEnabled: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;

  dofEnabled: boolean;
  dofAutoFocus: boolean;
  dofFocusDistance: number;
  dofFocalRange: number;
  dofBokehScale: number;

  blurEnabled: boolean;
  blurStrength: number;

  vignetteEnabled: boolean;
  vignetteStrength: number;

  chromaticEnabled: boolean;
  chromaticStrength: number;

  grainEnabled: boolean;
  grainStrength: number;

  sharpenEnabled: boolean;
  sharpenStrength: number;

  lookPreset: PostLookPresetId;
  exposureOffset: number;
  contrast: number;
  saturation: number;
  temperature: number;
}
