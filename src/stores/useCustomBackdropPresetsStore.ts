import { create } from "zustand";
import type { StageLightingSettings } from "../types";

const STORAGE_KEY = "winton.customBackdropPresets.v1";

export interface CustomBackdropPreset {
  id: string;
  name: string;
  createdAt: number;
  stageLighting: StageLightingSettings;
  envIntensity: number;
  exposure: number;
}

/** Deep-clone StageLightingSettings including every studio light slot. */
export function cloneStageLighting(
  src: StageLightingSettings
): StageLightingSettings {
  return {
    ...src,
    lights: {
      key: { ...src.lights.key },
      fill: { ...src.lights.fill },
      rim: { ...src.lights.rim },
      accent: { ...src.lights.accent },
    },
  };
}

function loadPersistedPresets(): CustomBackdropPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomBackdropPreset =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.createdAt === "number" &&
        typeof item.envIntensity === "number" &&
        typeof item.exposure === "number" &&
        Boolean(item.stageLighting) &&
        typeof item.stageLighting.backdropCenterColor === "string" &&
        typeof item.stageLighting.backdropMidColor === "string" &&
        typeof item.stageLighting.backdropOuterColor === "string" &&
        Boolean(item.stageLighting.lights) &&
        Boolean(item.stageLighting.lights.key) &&
        Boolean(item.stageLighting.lights.fill) &&
        Boolean(item.stageLighting.lights.rim) &&
        Boolean(item.stageLighting.lights.accent)
    );
  } catch {
    return [];
  }
}

function persistPresets(presets: CustomBackdropPreset[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors in restricted WebViews.
  }
}

interface CustomBackdropPresetsState {
  customPresets: CustomBackdropPreset[];
  activeCustomPresetId: string | null;
  saveCustomPreset: (
    name: string,
    stageLighting: StageLightingSettings,
    envIntensity: number,
    exposure: number
  ) => CustomBackdropPreset;
  deleteCustomPreset: (id: string) => void;
  setActiveCustomPresetId: (id: string | null) => void;
}

export const useCustomBackdropPresetsStore = create<CustomBackdropPresetsState>(
  (set, get) => ({
    customPresets: loadPersistedPresets(),
    activeCustomPresetId: null,

    saveCustomPreset: (name, stageLighting, envIntensity, exposure) => {
      const existing = get().customPresets;
      const trimmed = name.trim() || `Custom Preset ${existing.length + 1}`;
      const preset: CustomBackdropPreset = {
        id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        createdAt: Date.now(),
        stageLighting: cloneStageLighting(stageLighting),
        envIntensity,
        exposure,
      };
      const next = [preset, ...existing];
      persistPresets(next);
      set({ customPresets: next, activeCustomPresetId: preset.id });
      return preset;
    },

    deleteCustomPreset: (id) => {
      const next = get().customPresets.filter((p) => p.id !== id);
      persistPresets(next);
      set((s) => ({
        customPresets: next,
        activeCustomPresetId:
          s.activeCustomPresetId === id ? null : s.activeCustomPresetId,
      }));
    },

    setActiveCustomPresetId: (id) => set({ activeCustomPresetId: id }),
  })
);
