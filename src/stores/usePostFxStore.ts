import { create } from "zustand";
import type { PostLookPresetId, PostProcessingSettings } from "../types";

export interface PostLookPresetMeta {
  id: PostLookPresetId;
  label: string;
  exposureOffset: number;
  contrast: number;
  saturation: number;
  vignette: number;
  grain: number;
  tint: [number, number, number];
  monochrome: number;
}

export const POST_LOOK_PRESETS: Record<PostLookPresetId, PostLookPresetMeta> = {
  neutral: {
    id: "neutral",
    label: "Neutral",
    exposureOffset: 0,
    contrast: 0,
    saturation: 0,
    vignette: 0,
    grain: 0,
    tint: [1, 1, 1],
    monochrome: 0,
  },
  "hero-gallery": {
    id: "hero-gallery",
    label: "Hero Gallery",
    exposureOffset: 0.04,
    contrast: 0.08,
    saturation: 0.12,
    vignette: 0.12,
    grain: 0,
    tint: [1.01, 1.01, 1.02],
    monochrome: 0,
  },
  editorial: {
    id: "editorial",
    label: "Editorial",
    exposureOffset: 0.02,
    contrast: -0.04,
    saturation: -0.08,
    vignette: 0.28,
    grain: 0.028,
    tint: [1.03, 1.0, 0.96],
    monochrome: 0,
  },
  "cyber-neon": {
    id: "cyber-neon",
    label: "Cyber Neon",
    exposureOffset: 0.03,
    contrast: 0.14,
    saturation: 0.24,
    vignette: 0.26,
    grain: 0.02,
    tint: [0.96, 0.99, 1.06],
    monochrome: 0,
  },
  golden: {
    id: "golden",
    label: "Golden Hour",
    exposureOffset: 0.05,
    contrast: 0.04,
    saturation: 0.1,
    vignette: 0.22,
    grain: 0.015,
    tint: [1.06, 1.0, 0.91],
    monochrome: 0,
  },
  noir: {
    id: "noir",
    label: "Noir",
    exposureOffset: 0.04,
    contrast: 0.24,
    saturation: -1.0,
    vignette: 0.36,
    grain: 0.055,
    tint: [1.0, 0.99, 0.97],
    monochrome: 1,
  },
};

export const DEFAULT_POST_PROCESSING: PostProcessingSettings = {
  enabled: true,

  bloomEnabled: true,
  bloomStrength: 0.28,
  bloomRadius: 0.42,
  bloomThreshold: 0.95,

  dofEnabled: false,
  dofAutoFocus: true,
  dofFocusDistance: 2.2,
  dofFocalRange: 1.4,
  dofBokehScale: 2.4,

  blurEnabled: false,
  blurStrength: 0.65,

  vignetteEnabled: false,
  vignetteStrength: 0.28,

  chromaticEnabled: false,
  chromaticStrength: 0.35,

  grainEnabled: false,
  grainStrength: 0.035,

  sharpenEnabled: false,
  sharpenStrength: 0.35,

  lookPreset: "neutral",
  exposureOffset: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
};

interface PostFxStore {
  settings: PostProcessingSettings;
  updatePostFx: (patch: Partial<PostProcessingSettings>) => void;
  applyLookPreset: (preset: PostLookPresetId) => void;
  replacePostFx: (settings: PostProcessingSettings) => void;
  resetPostFx: () => void;
}

export const usePostFxStore = create<PostFxStore>((set) => ({
  settings: { ...DEFAULT_POST_PROCESSING },

  updatePostFx: (patch) =>
    set((s) => ({
      settings: { ...s.settings, ...patch },
    })),

  applyLookPreset: (lookPreset) =>
    set((s) => ({
      settings: {
        ...s.settings,
        enabled: true,
        lookPreset,
      },
    })),

  replacePostFx: (incoming) =>
    set({
      settings: { ...DEFAULT_POST_PROCESSING, ...incoming },
    }),

  resetPostFx: () =>
    set({
      settings: { ...DEFAULT_POST_PROCESSING },
    }),
}));
