import type {
  BackdropPresetId,
  HdriPresetId,
  LightRigPresetId,
  LightSlotId,
  StageFloorStyle,
  StageLightingSettings,
  StudioLightConfig,
} from "../types";

export interface BackdropPresetMeta {
  id: BackdropPresetId;
  name: string;
  subtitle: string;
  centerColor: string;
  midColor: string;
  outerColor: string;
  haloStrength: number;
  beamStrength: number;
  stripeStrength: number;
  vignette: number;
  recommendedFloorStyle: StageFloorStyle;
  floorBaseColor: string;
  floorAccentColor: string;
  floorGlowIntensity: number;
  floorRoughness: number;
  contactShadowStrength: number;
  recommendedHdri: HdriPresetId;
  recommendedRig: LightRigPresetId;
}

export const BACKDROP_PRESETS: BackdropPresetMeta[] = [
  {
    id: "ow2-night-watch",
    name: "Night Watch",
    subtitle: "OW2 dusk tactical lobby",
    centerColor: "#335481",
    midColor: "#1a2b46",
    outerColor: "#0a101d",
    haloStrength: 0.72,
    beamStrength: 0.58,
    stripeStrength: 0.52,
    vignette: 0.28,
    recommendedFloorStyle: "hero-deck",
    floorBaseColor: "#141a26",
    floorAccentColor: "#38bdf8",
    floorGlowIntensity: 1.75,
    floorRoughness: 0.28,
    contactShadowStrength: 0.72,
    recommendedHdri: "softbox-studio",
    recommendedRig: "editorial-3pt",
  },
  {
    id: "ow2-hero-select",
    name: "Hero Select",
    subtitle: "OW2 bright sky halo & deck",
    centerColor: "#e6f2fc",
    midColor: "#78a4cf",
    outerColor: "#243b5e",
    haloStrength: 0.95,
    beamStrength: 0.72,
    stripeStrength: 0.42,
    vignette: 0.16,
    recommendedFloorStyle: "hero-deck",
    floorBaseColor: "#242c3a",
    floorAccentColor: "#fb923c",
    floorGlowIntensity: 1.5,
    floorRoughness: 0.34,
    contactShadowStrength: 0.65,
    recommendedHdri: "ow2-gallery",
    recommendedRig: "ow2-hero-select",
  },
  {
    id: "fortnite-locker",
    name: "Locker Cobalt",
    subtitle: "UE5 cobalt radial locker",
    centerColor: "#50b8ff",
    midColor: "#1d5fb8",
    outerColor: "#0a1840",
    haloStrength: 0.88,
    beamStrength: 0.64,
    stripeStrength: 0.34,
    vignette: 0.22,
    recommendedFloorStyle: "hero-deck",
    floorBaseColor: "#12213d",
    floorAccentColor: "#38bdf8",
    floorGlowIntensity: 2.0,
    floorRoughness: 0.26,
    contactShadowStrength: 0.68,
    recommendedHdri: "fortnite-locker",
    recommendedRig: "ow2-hero-select",
  },
  {
    id: "obsidian-studio",
    name: "Obsidian Studio",
    subtitle: "Deep slate charcoal cyclorama",
    centerColor: "#232a38",
    midColor: "#131722",
    outerColor: "#05070b",
    haloStrength: 0.52,
    beamStrength: 0.22,
    stripeStrength: 0.14,
    vignette: 0.36,
    recommendedFloorStyle: "reflective-obsidian",
    floorBaseColor: "#0b0f17",
    floorAccentColor: "#e4e4e7",
    floorGlowIntensity: 0.5,
    floorRoughness: 0.18,
    contactShadowStrength: 0.78,
    recommendedHdri: "softbox-studio",
    recommendedRig: "editorial-3pt",
  },
  {
    id: "infinity-cyclorama",
    name: "Infinity White",
    subtitle: "High-key commercial cyc",
    centerColor: "#f8fafc",
    midColor: "#dce5f0",
    outerColor: "#aebdcc",
    haloStrength: 0.82,
    beamStrength: 0.18,
    stripeStrength: 0.08,
    vignette: 0.1,
    recommendedFloorStyle: "cyclorama-sweep",
    floorBaseColor: "#e2e8f0",
    floorAccentColor: "#94a3b8",
    floorGlowIntensity: 0.2,
    floorRoughness: 0.44,
    contactShadowStrength: 0.58,
    recommendedHdri: "monochrome-high",
    recommendedRig: "high-key-fashion",
  },
  {
    id: "neon-tokyo",
    name: "Neon Tokyo",
    subtitle: "Cyan & magenta arcade haze",
    centerColor: "#3b1d5e",
    midColor: "#171c3e",
    outerColor: "#070914",
    haloStrength: 0.85,
    beamStrength: 0.68,
    stripeStrength: 0.46,
    vignette: 0.32,
    recommendedFloorStyle: "reflective-obsidian",
    floorBaseColor: "#0c1020",
    floorAccentColor: "#ec4899",
    floorGlowIntensity: 2.2,
    floorRoughness: 0.16,
    contactShadowStrength: 0.74,
    recommendedHdri: "cyber-neon",
    recommendedRig: "cyberpunk-split",
  },
  {
    id: "sunset-editorial",
    name: "Sunset Editorial",
    subtitle: "Warm golden-hour gradient",
    centerColor: "#f6c192",
    midColor: "#9a4b5d",
    outerColor: "#231528",
    haloStrength: 0.9,
    beamStrength: 0.62,
    stripeStrength: 0.24,
    vignette: 0.24,
    recommendedFloorStyle: "cyclorama-sweep",
    floorBaseColor: "#2b1b29",
    floorAccentColor: "#f59e0b",
    floorGlowIntensity: 1.1,
    floorRoughness: 0.38,
    contactShadowStrength: 0.66,
    recommendedHdri: "sunset-rim",
    recommendedRig: "dramatic-rembrandt",
  },
  {
    id: "chroma-green",
    name: "Chroma Green",
    subtitle: "Flat keying green screen",
    centerColor: "#12b84a",
    midColor: "#0ea340",
    outerColor: "#0b8a35",
    haloStrength: 0.08,
    beamStrength: 0.0,
    stripeStrength: 0.0,
    vignette: 0.04,
    recommendedFloorStyle: "none",
    floorBaseColor: "#0fa842",
    floorAccentColor: "#22c55e",
    floorGlowIntensity: 0.0,
    floorRoughness: 0.65,
    contactShadowStrength: 0.35,
    recommendedHdri: "softbox-studio",
    recommendedRig: "editorial-3pt",
  },
];

export interface LightRigPresetMeta {
  id: LightRigPresetId;
  name: string;
  subtitle: string;
  ambientColor: string;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  lights: Record<LightSlotId, StudioLightConfig>;
}

function makeLight(
  id: LightSlotId,
  label: string,
  enabled: boolean,
  color: string,
  intensity: number,
  azimuthDeg: number,
  elevationDeg: number,
  distance: number
): StudioLightConfig {
  return { id, label, enabled, color, intensity, azimuthDeg, elevationDeg, distance };
}

export const LIGHT_RIG_PRESETS: LightRigPresetMeta[] = [
  {
    id: "ow2-hero-select",
    name: "Hero Select",
    subtitle: "Crisp lobby key + sky fill + warm rim",
    ambientColor: "#93c5fd",
    ambientIntensity: 0.85,
    hemiSkyColor: "#e2eeff",
    hemiGroundColor: "#2d3b52",
    hemiIntensity: 1.05,
    lights: {
      key: makeLight("key", "Key", true, "#fff5e8", 3.25, 36, 42, 6.2),
      fill: makeLight("fill", "Fill", true, "#bfdbfe", 1.55, -54, 24, 5.4),
      rim: makeLight("rim", "Rim", true, "#7dd3fc", 2.35, -142, 34, 5.6),
      accent: makeLight("accent", "Accent", true, "#fdba74", 1.4, 134, 16, 5.0),
    },
  },
  {
    id: "editorial-3pt",
    name: "Editorial 3-Pt",
    subtitle: "Balanced warm key & cool separation",
    ambientColor: "#334155",
    ambientIntensity: 0.72,
    hemiSkyColor: "#cbd5e1",
    hemiGroundColor: "#0f172a",
    hemiIntensity: 0.8,
    lights: {
      key: makeLight("key", "Key", true, "#fff6eb", 3.1, 40, 44, 6.0),
      fill: makeLight("fill", "Fill", true, "#bae6fd", 1.35, -55, 22, 5.2),
      rim: makeLight("rim", "Rim", true, "#38bdf8", 2.4, -155, 32, 5.5),
      accent: makeLight("accent", "Accent", false, "#f8fafc", 0.9, 145, 20, 5.0),
    },
  },
  {
    id: "dramatic-rembrandt",
    name: "Rembrandt",
    subtitle: "High-contrast 45° key & warm kicker",
    ambientColor: "#1e293b",
    ambientIntensity: 0.42,
    hemiSkyColor: "#94a3b8",
    hemiGroundColor: "#090d16",
    hemiIntensity: 0.48,
    lights: {
      key: makeLight("key", "Key", true, "#ffedd5", 3.85, 48, 38, 5.8),
      fill: makeLight("fill", "Fill", true, "#64748b", 0.65, -64, 14, 5.4),
      rim: makeLight("rim", "Rim", true, "#fb923c", 2.9, -138, 28, 5.2),
      accent: makeLight("accent", "Accent", true, "#38bdf8", 1.15, 162, 42, 5.5),
    },
  },
  {
    id: "high-key-fashion",
    name: "High-Key",
    subtitle: "Soft even beauty light & wrap fill",
    ambientColor: "#e2e8f0",
    ambientIntensity: 1.05,
    hemiSkyColor: "#ffffff",
    hemiGroundColor: "#94a3b8",
    hemiIntensity: 1.15,
    lights: {
      key: makeLight("key", "Key", true, "#ffffff", 2.85, 22, 34, 6.5),
      fill: makeLight("fill", "Fill", true, "#f1f5f9", 2.25, -36, 26, 6.0),
      rim: makeLight("rim", "Rim", true, "#e0f2fe", 1.95, 175, 42, 6.0),
      accent: makeLight("accent", "Accent", true, "#fef3c7", 1.2, -135, 18, 5.4),
    },
  },
  {
    id: "cyberpunk-split",
    name: "Cyber Split",
    subtitle: "Electric cyan vs magenta cross-gels",
    ambientColor: "#1e1b4b",
    ambientIntensity: 0.56,
    hemiSkyColor: "#818cf8",
    hemiGroundColor: "#180b29",
    hemiIntensity: 0.62,
    lights: {
      key: makeLight("key", "Key", true, "#22d3ee", 3.3, 62, 28, 5.6),
      fill: makeLight("fill", "Fill", true, "#f472b6", 2.65, -68, 22, 5.4),
      rim: makeLight("rim", "Rim", true, "#a855f7", 3.1, -155, 36, 5.2),
      accent: makeLight("accent", "Accent", true, "#ffffff", 1.25, 8, 58, 6.2),
    },
  },
  {
    id: "crimson-noir",
    name: "Crimson Noir",
    subtitle: "Moody top key with ruby edge light",
    ambientColor: "#18181b",
    ambientIntensity: 0.36,
    hemiSkyColor: "#71717a",
    hemiGroundColor: "#09090b",
    hemiIntensity: 0.38,
    lights: {
      key: makeLight("key", "Key", true, "#f4f4f5", 3.4, 24, 54, 5.6),
      fill: makeLight("fill", "Fill", true, "#3f3f46", 0.55, -72, 12, 5.6),
      rim: makeLight("rim", "Rim", true, "#ef4444", 3.35, -148, 26, 5.0),
      accent: makeLight("accent", "Accent", true, "#f59e0b", 1.5, 132, 14, 5.0),
    },
  },
];

export interface HdriPresetMeta {
  id: HdriPresetId;
  name: string;
  subtitle: string;
  topColor: string;
  bottomColor: string;
  panels: Array<{
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number];
    color: string;
    intensity: number;
  }>;
}

export const HDRI_PRESETS: HdriPresetMeta[] = [
  {
    id: "ow2-gallery",
    name: "Hero Gallery",
    subtitle: "Cool sky dome + warm specular bounce",
    topColor: "#335480",
    bottomColor: "#111927",
    panels: [
      { position: [4.8, 3.6, 4.2], rotation: [0, -Math.PI * 0.25, 0], scale: [4.4, 3.2], color: "#fff4e6", intensity: 4.0 },
      { position: [-5.2, 2.4, 2.4], rotation: [0, Math.PI * 0.35, 0], scale: [4.2, 3.4], color: "#bae6fd", intensity: 2.4 },
      { position: [0.0, 6.2, -1.6], rotation: [Math.PI * 0.45, 0, 0], scale: [6.4, 4.0], color: "#e0f2fe", intensity: 3.1 },
      { position: [2.2, 1.5, -5.0], rotation: [0, Math.PI * 0.88, 0], scale: [3.2, 2.2], color: "#fdba74", intensity: 2.2 },
    ],
  },
  {
    id: "softbox-studio",
    name: "Softbox Pro",
    subtitle: "Neutral dual softbox + crisp rim strip",
    topColor: "#111827",
    bottomColor: "#06080f",
    panels: [
      { position: [4.5, 3.8, 3.8], rotation: [0, -Math.PI * 0.25, 0], scale: [3.6, 3.6], color: "#fff7ed", intensity: 4.5 },
      { position: [-4.8, 2.2, 2.5], rotation: [0, Math.PI * 0.35, 0], scale: [3.2, 4.0], color: "#e0f2fe", intensity: 2.4 },
      { position: [-1.4, 3.5, -5.2], rotation: [0, Math.PI * 0.92, 0], scale: [3.0, 2.2], color: "#7dd3fc", intensity: 3.4 },
      { position: [0.0, 6.0, 0.0], rotation: [Math.PI * 0.5, 0, 0], scale: [5.0, 5.0], color: "#ffffff", intensity: 1.8 },
    ],
  },
  {
    id: "fortnite-locker",
    name: "Locker Rig",
    subtitle: "Crisp cobalt dome & electric blue kicker",
    topColor: "#1d4ed8",
    bottomColor: "#0b1530",
    panels: [
      { position: [4.2, 4.0, 4.0], rotation: [0, -Math.PI * 0.24, 0], scale: [4.2, 3.5], color: "#ffffff", intensity: 4.2 },
      { position: [-4.8, 2.6, 2.0], rotation: [0, Math.PI * 0.38, 0], scale: [4.0, 3.2], color: "#60a5fa", intensity: 3.1 },
      { position: [0.0, 2.8, -5.0], rotation: [0, Math.PI, 0], scale: [5.0, 2.6], color: "#38bdf8", intensity: 3.6 },
    ],
  },
  {
    id: "cyber-neon",
    name: "Cyber Neon",
    subtitle: "Cyan/magenta vertical strip tubes",
    topColor: "#181036",
    bottomColor: "#060711",
    panels: [
      { position: [4.6, 2.6, 2.6], rotation: [0, -Math.PI * 0.34, 0], scale: [1.4, 5.4], color: "#22d3ee", intensity: 5.2 },
      { position: [-4.6, 2.6, 2.6], rotation: [0, Math.PI * 0.34, 0], scale: [1.4, 5.4], color: "#ec4899", intensity: 5.0 },
      { position: [0.0, 5.2, -3.4], rotation: [Math.PI * 0.2, Math.PI, 0], scale: [5.4, 1.4], color: "#a855f7", intensity: 3.8 },
    ],
  },
  {
    id: "sunset-rim",
    name: "Golden Hour",
    subtitle: "Amber horizon strip & lavender bounce",
    topColor: "#4a2545",
    bottomColor: "#160d18",
    panels: [
      { position: [4.8, 2.2, 3.6], rotation: [0, -Math.PI * 0.28, 0], scale: [4.8, 2.6], color: "#fb923c", intensity: 4.6 },
      { position: [-4.6, 3.2, 2.0], rotation: [0, Math.PI * 0.38, 0], scale: [4.4, 3.4], color: "#c4b5fd", intensity: 2.3 },
      { position: [-1.5, 2.0, -5.0], rotation: [0, Math.PI * 0.9, 0], scale: [4.2, 2.2], color: "#fde68a", intensity: 3.4 },
    ],
  },
  {
    id: "monochrome-high",
    name: "High-Key White",
    subtitle: "Wraparound pure-white commercial bounce",
    topColor: "#e2e8f0",
    bottomColor: "#64748b",
    panels: [
      { position: [4.5, 3.4, 4.0], rotation: [0, -Math.PI * 0.25, 0], scale: [5.4, 4.2], color: "#ffffff", intensity: 3.6 },
      { position: [-4.5, 3.4, 4.0], rotation: [0, Math.PI * 0.25, 0], scale: [5.4, 4.2], color: "#f8fafc", intensity: 3.4 },
      { position: [0.0, 6.2, 0.0], rotation: [Math.PI * 0.5, 0, 0], scale: [7.0, 7.0], color: "#ffffff", intensity: 2.8 },
    ],
  },
];

export interface StageFloorOptionMeta {
  id: StageFloorStyle;
  name: string;
  subtitle: string;
}

export const STAGE_FLOOR_OPTIONS: StageFloorOptionMeta[] = [
  { id: "hero-deck", name: "Hero Deck", subtitle: "Titanium disc & glow ring" },
  { id: "reflective-obsidian", name: "Obsidian Mirror", subtitle: "Glossy dark studio slate" },
  { id: "cyclorama-sweep", name: "Cyc Platform", subtitle: "Matte seamless floor" },
  { id: "none", name: "Shadow Only", subtitle: "Contact shadow only" },
];

export function findBackdropPreset(id: BackdropPresetId): BackdropPresetMeta {
  return BACKDROP_PRESETS.find((p) => p.id === id) ?? BACKDROP_PRESETS[0];
}

export function findLightRigPreset(id: LightRigPresetId): LightRigPresetMeta {
  return LIGHT_RIG_PRESETS.find((p) => p.id === id) ?? LIGHT_RIG_PRESETS[0];
}

export function findHdriPreset(id: HdriPresetId): HdriPresetMeta {
  return HDRI_PRESETS.find((p) => p.id === id) ?? HDRI_PRESETS[0];
}

export function cloneRigLights(
  lights: Record<LightSlotId, StudioLightConfig>
): Record<LightSlotId, StudioLightConfig> {
  return {
    key: { ...lights.key },
    fill: { ...lights.fill },
    rim: { ...lights.rim },
    accent: { ...lights.accent },
  };
}

const initialBackdrop = findBackdropPreset("ow2-night-watch");
const initialRig = findLightRigPreset(initialBackdrop.recommendedRig);

export const DEFAULT_STAGE_LIGHTING: StageLightingSettings = {
  backdropPreset: initialBackdrop.id,
  backdropCenterColor: initialBackdrop.centerColor,
  backdropMidColor: initialBackdrop.midColor,
  backdropOuterColor: initialBackdrop.outerColor,
  backdropHaloStrength: initialBackdrop.haloStrength,
  backdropBeamStrength: initialBackdrop.beamStrength,
  backdropStripeStrength: initialBackdrop.stripeStrength,
  backdropVignette: initialBackdrop.vignette,
  animatedBackdrop: true,

  floorStyle: initialBackdrop.recommendedFloorStyle,
  floorBaseColor: initialBackdrop.floorBaseColor,
  floorAccentColor: initialBackdrop.floorAccentColor,
  floorGlowIntensity: initialBackdrop.floorGlowIntensity,
  floorRoughness: initialBackdrop.floorRoughness,
  contactShadowStrength: initialBackdrop.contactShadowStrength,
  floorScale: 1.0,

  hdriPreset: initialBackdrop.recommendedHdri,
  lightRigPreset: initialRig.id,
  rigRotationDeg: 0,
  showLightGizmos: false,
  ambientColor: initialRig.ambientColor,
  ambientIntensity: initialRig.ambientIntensity,
  hemiSkyColor: initialRig.hemiSkyColor,
  hemiGroundColor: initialRig.hemiGroundColor,
  hemiIntensity: initialRig.hemiIntensity,
  lights: cloneRigLights(initialRig.lights),
};
