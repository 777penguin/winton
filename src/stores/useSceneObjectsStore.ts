import { create } from "zustand";
import type {
  SceneCameraObject,
  SceneGroup,
  SceneLightObject,
  SelectedSceneObject,
} from "../types";

export interface SceneObjectsStoreState {
  groups: SceneGroup[];
  lights: SceneLightObject[];
  cameras: SceneCameraObject[];
  actorGroupMap: Record<string, string | null>;
  selectedObject: SelectedSceneObject | null;
  inspectorOpen: boolean;

  createGroup: (name?: string) => string;
  renameGroup: (id: string, name: string) => void;
  toggleGroupCollapsed: (id: string) => void;
  toggleGroupVisible: (id: string) => void;
  deleteGroup: (id: string) => void;
  assignActorToGroup: (actorId: string, groupId: string | null) => void;

  addLight: (groupId?: string | null) => string;
  updateLight: (id: string, patch: Partial<Omit<SceneLightObject, "id">>) => void;
  removeLight: (id: string) => void;

  addCamera: (groupId?: string | null, seed?: Partial<Omit<SceneCameraObject, "id">>) => string;
  updateCamera: (id: string, patch: Partial<Omit<SceneCameraObject, "id">>) => void;
  removeCamera: (id: string) => void;

  selectObject: (target: SelectedSceneObject | null, openInspector?: boolean) => void;
  closeInspector: () => void;
  pruneMissingActors: (validActorIds: string[]) => void;
  replaceSceneObjects: (data: {
    groups: SceneGroup[];
    lights: SceneLightObject[];
    cameras: SceneCameraObject[];
    actorGroupMap: Record<string, string | null>;
    selectedObject: SelectedSceneObject | null;
  }) => void;
}

function nextUniqueName(base: string, existingNames: string[], separator = "."): string {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let index = 1;
  while (index < 1000) {
    const candidate =
      separator === " "
        ? `${base} ${index}`
        : `${base}${separator}${String(index).padStart(3, "0")}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
    index++;
  }
  return `${base}${separator}${Date.now().toString().slice(-4)}`;
}

function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Returns whether an object belonging to `groupId` should currently be visible in the stage. */
export function isGroupVisible(groups: SceneGroup[], groupId: string | null | undefined): boolean {
  if (!groupId) return true;
  const found = groups.find((g) => g.id === groupId);
  return found ? found.visible : true;
}

export const useSceneObjectsStore = create<SceneObjectsStoreState>((set, get) => ({
  groups: [],
  lights: [],
  cameras: [],
  actorGroupMap: {},
  selectedObject: null,
  inspectorOpen: false,

  createGroup: (name) => {
    const id = nextId("col");
    const state = get();
    const resolvedName =
      name?.trim() ||
      nextUniqueName(
        "Collection",
        state.groups.map((g) => g.name),
        " "
      );
    const group: SceneGroup = {
      id,
      name: resolvedName,
      visible: true,
      collapsed: false,
    };
    set({
      groups: [...state.groups, group],
      selectedObject: { kind: "group", id },
      inspectorOpen: true,
    });
    return id;
  },

  renameGroup: (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      groups: s.groups.map((g) => (g.id === id ? { ...g, name: trimmed } : g)),
    }));
  },

  toggleGroupCollapsed: (id) =>
    set((s) => ({
      groups: s.groups.map((g) => (g.id === id ? { ...g, collapsed: !g.collapsed } : g)),
    })),

  toggleGroupVisible: (id) =>
    set((s) => ({
      groups: s.groups.map((g) => (g.id === id ? { ...g, visible: !g.visible } : g)),
    })),

  deleteGroup: (id) =>
    set((s) => {
      const nextActorMap: Record<string, string | null> = {};
      for (const [actorId, gid] of Object.entries(s.actorGroupMap)) {
        nextActorMap[actorId] = gid === id ? null : gid;
      }
      const clearsSelection = s.selectedObject?.kind === "group" && s.selectedObject.id === id;
      return {
        groups: s.groups.filter((g) => g.id !== id),
        lights: s.lights.map((l) => (l.groupId === id ? { ...l, groupId: null } : l)),
        cameras: s.cameras.map((c) => (c.groupId === id ? { ...c, groupId: null } : c)),
        actorGroupMap: nextActorMap,
        selectedObject: clearsSelection ? null : s.selectedObject,
        inspectorOpen: clearsSelection ? false : s.inspectorOpen,
      };
    }),

  assignActorToGroup: (actorId, groupId) =>
    set((s) => ({
      actorGroupMap: {
        ...s.actorGroupMap,
        [actorId]: groupId,
      },
    })),

  addLight: (groupId = null) => {
    const id = nextId("light");
    const state = get();
    const light: SceneLightObject = {
      id,
      name: nextUniqueName(
        "Light",
        state.lights.map((l) => l.name)
      ),
      groupId: groupId ?? null,
      visible: true,
      showGizmo: true,
      lightType: "point",
      color: "#fff4e6",
      intensity: 3.2,
      position: [1.8, 2.2, 1.8],
      target: [0, 1.05, 0],
      distance: 12,
      decay: 2,
      angleDeg: 38,
      penumbra: 0.45,
      width: 1.6,
      height: 1.2,
      castShadow: true,
    };
    set({
      lights: [...state.lights, light],
      selectedObject: { kind: "light", id },
      inspectorOpen: true,
    });
    return id;
  },

  updateLight: (id, patch) =>
    set((s) => ({
      lights: s.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    })),

  removeLight: (id) =>
    set((s) => {
      const clearsSelection = s.selectedObject?.kind === "light" && s.selectedObject.id === id;
      return {
        lights: s.lights.filter((l) => l.id !== id),
        selectedObject: clearsSelection ? null : s.selectedObject,
        inspectorOpen: clearsSelection ? false : s.inspectorOpen,
      };
    }),

  addCamera: (groupId = null, seed) => {
    const id = nextId("cam");
    const state = get();
    const offsetIndex = state.cameras.length;
    const cam: SceneCameraObject = {
      id,
      name:
        seed?.name ||
        nextUniqueName(
          "Camera",
          state.cameras.map((c) => c.name)
        ),
      groupId: groupId ?? null,
      visible: true,
      showGizmo: true,
      projection: seed?.projection ?? "perspective",
      focalLengthMm: seed?.focalLengthMm ?? 50,
      dutchRollDeg: seed?.dutchRollDeg ?? 0,
      position: seed?.position ?? [0.4 + offsetIndex * 0.45, 1.45, 3.2],
      target: seed?.target ?? [0, 1.05, 0],
    };
    set({
      cameras: [...state.cameras, cam],
      selectedObject: { kind: "camera", id },
      inspectorOpen: true,
    });
    return id;
  },

  updateCamera: (id, patch) =>
    set((s) => ({
      cameras: s.cameras.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    })),

  removeCamera: (id) =>
    set((s) => {
      const clearsSelection = s.selectedObject?.kind === "camera" && s.selectedObject.id === id;
      return {
        cameras: s.cameras.filter((c) => c.id !== id),
        selectedObject: clearsSelection ? null : s.selectedObject,
        inspectorOpen: clearsSelection ? false : s.inspectorOpen,
      };
    }),

  selectObject: (target, openInspector) =>
    set({
      selectedObject: target,
      inspectorOpen: openInspector ?? target !== null,
    }),

  closeInspector: () => set({ inspectorOpen: false }),

  pruneMissingActors: (validActorIds) =>
    set((s) => {
      const valid = new Set(validActorIds);
      let changed = false;
      const nextMap: Record<string, string | null> = {};
      for (const [actorId, gid] of Object.entries(s.actorGroupMap)) {
        if (valid.has(actorId)) {
          nextMap[actorId] = gid;
        } else {
          changed = true;
        }
      }
      const deadSelected =
        s.selectedObject?.kind === "actor" && !valid.has(s.selectedObject.id);
      if (!changed && !deadSelected) return s;
      return {
        actorGroupMap: nextMap,
        selectedObject: deadSelected ? null : s.selectedObject,
        inspectorOpen: deadSelected ? false : s.inspectorOpen,
      };
    }),

  replaceSceneObjects: (data) =>
    set({
      groups: data.groups,
      lights: data.lights,
      cameras: data.cameras,
      actorGroupMap: data.actorGroupMap,
      selectedObject: data.selectedObject,
      inspectorOpen: false,
    }),
}));
