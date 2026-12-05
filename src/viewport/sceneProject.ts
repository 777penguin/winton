import type * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { openStudioSceneFile, saveStudioSceneFile } from "../host/desktopHost";
import type { LoadedOw2Actor } from "../loader/ow2Loader";
import { usePostFxStore } from "../stores/usePostFxStore";
import { useSceneObjectsStore } from "../stores/useSceneObjectsStore";
import { useWintonStore } from "../stores/useWintonStore";
import type {
  CameraBookmark,
  CameraOpticsSettings,
  CameraProjection,
  ClothActorStats,
  ClothSimSettings,
  ControlSettings,
  ExportSettings,
  LightSlotId,
  PosingTabId,
  PostProcessingSettings,
  RigDensity,
  SavedPoseData,
  SceneCameraObject,
  SceneGroup,
  SceneLightObject,
  SelectedSceneObject,
  ShadingMode,
  StageActor,
  StageLightingSettings,
  TransformMode,
  VideoSettings,
} from "../types";
import type { ActorClothController } from "./clothSolver";
import type { ActorRigController } from "./ikRig";
import { focalLengthToFovDeg, updateOrthoFrustum } from "./viewportCameraCapture";

export interface SavedSceneActorEntry {
  id: string;
  heroName: string;
  skinName: string;
  entityPath: string | null;
  variantId: string | null;
  variantLabel: string | null;
  includeChildren: boolean;
  omitCockpit: boolean;
  isMythic: boolean;
  poseName: string;
  poseClipPath: string | null;
  poseDir: string | null;
  posePlaying: boolean;
  clipTime: number;
  visible: boolean;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  materialTweaks: StageActor["materialTweaks"];
  partVisibility: Record<string, boolean>;
  customPose: SavedPoseData | null;
}

export interface ViewportCameraState {
  position: [number, number, number];
  target: [number, number, number];
  orthoHalfH: number;
}

export interface WintonSceneProject {
  format: "winton-scene";
  version: 1;
  savedAt: string;
  activeActorId: string;
  actors: SavedSceneActorEntry[];
  sceneObjects: {
    groups: SceneGroup[];
    lights: SceneLightObject[];
    cameras: SceneCameraObject[];
    actorGroupMap: Record<string, string | null>;
    selectedObject: SelectedSceneObject | null;
  };
  viewportCamera: ViewportCameraState | null;
  cameraOptics: CameraOpticsSettings;
  cameraBookmarks: Array<CameraBookmark | null>;
  stageLighting: StageLightingSettings;
  selectedLightSlot: LightSlotId;
  posing: {
    poseMode: boolean;
    eyeFollowCamera: boolean;
    rigDensity: RigDensity;
    showRigOverlay: boolean;
    pinFeet: boolean;
    pinHands: boolean;
    posingTab: PosingTabId;
  };
  clothSim: ClothSimSettings;
  postProcessing?: PostProcessingSettings;
  shadingMode: ShadingMode;
  transformMode: TransformMode;
  theme: {
    themeId: string;
    customAccent: string;
  };
  video: Omit<VideoSettings, "fullscreen">;
  controls: ControlSettings;
  export: ExportSettings;
}

export interface BridgeActorRuntime {
  entityKey: string;
  poseKey: string | null;
  loaded: LoadedOw2Actor | null;
  rig: ActorRigController | null;
  cloth: ActorClothController | null;
  action: THREE.AnimationAction | null;
}

export interface ViewportBridgeDeps {
  perspCam: THREE.PerspectiveCamera;
  orthoCam: THREE.OrthographicCamera;
  activeCamRef: { current: THREE.PerspectiveCamera | THREE.OrthographicCamera | null };
  prevFocalRef: { current: number };
  prevProjRef: { current: CameraProjection };
  camLerpRef: { current: { active: boolean } };
  controls: OrbitControls;
  tc: TransformControls | null;
  host: HTMLDivElement;
  runtimesRef: { current: Map<string, BridgeActorRuntime> };
  setActorParts: (actorId: string, parts: StageActor["parts"]) => void;
  setActorClothStats: (actorId: string, stats: ClothActorStats | null) => void;
}

interface PendingActorRestore {
  partVisibility: Record<string, boolean>;
  clipTime: number;
  posePlaying: boolean;
  customPose: SavedPoseData | null;
  poseConsumed: boolean;
}

export interface SceneFileActionResult {
  ok: boolean;
  cancelled?: boolean;
  path?: string;
  message: string;
}

export const UNSET_POSE_KEY = "__unset__";

/** Builds the canonical entity cache key shared between StudioViewport and sceneProject. */
export function makeActorEntityKey(actor: StageActor): string {
  const includeChildren = actor.includeChildren ?? true;
  const omitCockpit = actor.omitCockpit ?? false;
  return `${actor.entityPath ?? ""}|${actor.isMythic}|${includeChildren}|${omitCockpit}`;
}

function isClipActivelyPlaying(actor: StageActor, action: THREE.AnimationAction | null): boolean {
  return Boolean(
    actor.poseClipPath &&
      actor.posePlaying &&
      action &&
      (action.getClip().duration || 0) > 0.05
  );
}

let currentScenePath: string | null = null;
let bridgeDeps: ViewportBridgeDeps | null = null;
let stashedViewportCamera: ViewportCameraState | null = null;
const pendingRestores = new Map<string, PendingActorRestore>();

function applyCameraToBridge(
  deps: ViewportBridgeDeps,
  savedCam: ViewportCameraState | null,
  optics: CameraOpticsSettings
): void {
  deps.camLerpRef.current.active = false;
  deps.prevFocalRef.current = optics.focalLengthMm;
  deps.prevProjRef.current = optics.projection;
  deps.perspCam.fov = focalLengthToFovDeg(optics.focalLengthMm);
  deps.perspCam.updateProjectionMatrix();
  if (!savedCam) return;
  const aspect = Math.max(1, deps.host.clientWidth) / Math.max(1, deps.host.clientHeight);
  deps.perspCam.position.set(...savedCam.position);
  deps.orthoCam.position.set(...savedCam.position);
  deps.orthoCam.zoom = 1;
  updateOrthoFrustum(deps.orthoCam, savedCam.orthoHalfH || 1.2, aspect);
  const targetCam = optics.projection === "ortho" ? deps.orthoCam : deps.perspCam;
  deps.activeCamRef.current = targetCam;
  deps.controls.object = targetCam;
  if (deps.tc) deps.tc.camera = targetCam;
  deps.controls.target.set(...savedCam.target);
  deps.controls.update();
}

function captureBridgeCamera(deps: ViewportBridgeDeps): ViewportCameraState {
  const cam = deps.activeCamRef.current ?? deps.perspCam;
  return {
    position: [cam.position.x, cam.position.y, cam.position.z],
    target: [deps.controls.target.x, deps.controls.target.y, deps.controls.target.z],
    orthoHalfH: deps.orthoCam.top / Math.max(0.01, deps.orthoCam.zoom),
  };
}

/** Stashes live poses, part visibility, clip times, and camera before StudioViewport unmounts (e.g. switching to Library). */
export function stashViewportSessionBeforeUnmount(): void {
  if (!bridgeDeps) return;
  let hasLoadedActor = false;
  for (const rt of bridgeDeps.runtimesRef.current.values()) {
    if (rt.loaded) {
      hasLoadedActor = true;
      break;
    }
  }
  if (!hasLoadedActor) return;

  stashedViewportCamera = captureBridgeCamera(bridgeDeps);
  for (const actor of useWintonStore.getState().actors) {
    if (pendingRestores.has(actor.id)) continue;
    const rt = bridgeDeps.runtimesRef.current.get(actor.id);
    if (!rt?.loaded) continue;
    const partVisibility: Record<string, boolean> = {};
    for (const part of actor.parts) partVisibility[part.id] = part.visible;
    const customPose =
      rt.rig && !isClipActivelyPlaying(actor, rt.action)
        ? rt.rig.exportPoseData("Session Pose", actor.heroName)
        : null;
    pendingRestores.set(actor.id, {
      partVisibility,
      clipTime: rt.action ? rt.action.time : 0,
      posePlaying: actor.posePlaying,
      customPose,
      poseConsumed: false,
    });
  }
}

/** Registers or detaches the live StudioViewport dependencies for scene save/load and screen transitions. */
export function attachViewportSceneBridge(deps: ViewportBridgeDeps | null): void {
  bridgeDeps = deps;
  if (deps && stashedViewportCamera) {
    applyCameraToBridge(deps, stashedViewportCamera, useWintonStore.getState().cameraOptics);
    stashedViewportCamera = null;
  }
}

/** Extracts the base filename from a path for compact UI display. */
export function sceneFileDisplayName(path: string | null): string | null {
  if (!path) return null;
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

/** Returns the active scene file path if the user has saved or loaded one in this session. */
export function getCurrentScenePath(): string | null {
  return currentScenePath;
}

function consumePendingPartVisibility(actorId: string): Record<string, boolean> | null {
  const entry = pendingRestores.get(actorId);
  if (!entry) return null;
  const map = entry.partVisibility;
  entry.partVisibility = {};
  if (entry.poseConsumed) pendingRestores.delete(actorId);
  return map;
}

function consumePendingPoseRestore(actorId: string): PendingActorRestore | null {
  const entry = pendingRestores.get(actorId);
  if (!entry || entry.poseConsumed) return null;
  entry.poseConsumed = true;
  if (Object.keys(entry.partVisibility).length === 0) pendingRestores.delete(actorId);
  return entry;
}

/** Builds StageActor part descriptors, preserving any pending saved visibility flags. */
export function buildActorPartsList(actor: StageActor, loaded: LoadedOw2Actor): StageActor["parts"] {
  const visMap = consumePendingPartVisibility(actor.id);
  return loaded.meshes.map((m) => ({
    id: m.id,
    label: m.name,
    visible: visMap?.[m.id] ?? !(m.isOriginWeapon && !actor.poseClipPath),
    isOriginWeapon: m.isOriginWeapon,
    partGroup: m.partGroup,
    attachmentGroup: m.attachmentGroup,
    region: m.region,
    shaderKind: m.shaderKind,
    triangles: m.triangles,
  }));
}

/** Applies saved clip seek position, custom skeleton pose tweaks, and settles cloth/hair after clip or A-Pose bind. */
export function finalizeActorPoseLoad(
  actor: StageActor,
  rt: BridgeActorRuntime,
  action: THREE.AnimationAction | null,
  setActorClothStats: (actorId: string, stats: ClothActorStats | null) => void
): void {
  if (!rt.loaded) return;
  const pending = consumePendingPoseRestore(actor.id);

  if (action) {
    const dur = action.getClip().duration || 0;
    action.enabled = true;
    action.time =
      pending && pending.clipTime > 0
        ? dur > 0
          ? Math.max(0, Math.min(dur, pending.clipTime))
          : 0
        : dur > 0.05
          ? Math.min(0.034, dur)
          : 0;
    rt.loaded.mixer.update(0);
    rt.loaded.root.updateMatrixWorld(true);
    rt.action = action;
    rt.rig?.resetBaseSnapshot();
    rt.rig?.captureBaseIfEmpty();
    rt.cloth?.setKeyedBones(action.getClip().tracks.map((t) => t.name.split(".")[0]));
    if (pending?.customPose && rt.rig && !isClipActivelyPlaying(actor, action)) {
      rt.rig.applyPoseData(pending.customPose, actor.heroName);
    }
  } else {
    for (const skel of rt.loaded.skeletons) skel.pose();
    rt.loaded.root.updateMatrixWorld(true);
    rt.action = null;
    rt.rig?.resetBaseSnapshot();
    rt.rig?.captureBaseIfEmpty();
    rt.cloth?.setKeyedBones(null);
    if (pending?.customPose && rt.rig) {
      rt.rig.applyPoseData(pending.customPose, actor.heroName);
    }
  }

  const stNow = useWintonStore.getState();
  if (rt.cloth) {
    if (!action && (!stNow.clothSim.enabled || !pending?.customPose)) {
      rt.cloth.restoreRestPose();
    }
    setActorClothStats(
      actor.id,
      stNow.clothSim.enabled ? rt.cloth.settlePose(stNow.clothSim) : { ...rt.cloth.stats }
    );
  } else {
    setActorClothStats(actor.id, null);
  }

  if (actor.id === stNow.activeActorId) {
    stNow.setClipTiming(action ? action.time : 0, action ? action.getClip().duration || 0 : 0);
  }
}

function buildSuggestedFilename(actors: StageActor[], activeActorId: string): string {
  const main = actors.find((a) => a.id === activeActorId) ?? actors[0];
  const clean = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "scene";
  if (!main) return "winton_scene.wintonscene";
  return `${clean(main.heroName)}_${clean(main.skinName)}.wintonscene`;
}

function resolveActorFromLocalLibrary(saved: SavedSceneActorEntry): {
  entityPath: string | null;
  poseClipPath: string | null;
  poseDir: string | null;
} {
  let { entityPath, poseClipPath, poseDir } = saved;
  const lib = useWintonStore.getState().localLibrary;
  const hero = lib?.heroes.find((h) => h.name.toLowerCase() === saved.heroName.toLowerCase());
  if (!hero) return { entityPath, poseClipPath, poseDir };

  const skin = hero.skins.find((s) => s.name.toLowerCase() === saved.skinName.toLowerCase());
  if (skin) {
    if (saved.variantId && skin.variants?.length) {
      const matched = skin.variants.find(
        (v) => v.id.toLowerCase() === saved.variantId?.toLowerCase()
      );
      if (matched) entityPath = matched.entityPath;
    } else if (!entityPath) {
      entityPath = skin.entityPath;
    }
  }

  if (saved.poseName && saved.poseName.toLowerCase() !== "a-pose") {
    const pose = hero.poses.find((p) => p.name.toLowerCase() === saved.poseName.toLowerCase());
    if (pose) {
      if (!poseClipPath) poseClipPath = pose.clipPath;
      if (!poseDir && pose.poseDir) poseDir = pose.poseDir;
    }
  }
  return { entityPath, poseClipPath, poseDir };
}

/** Captures every character, pose, lighting, camera, physics, and render setting (excluding window layout & geometry). */
export function serializeSceneProject(): WintonSceneProject {
  const st = useWintonStore.getState();
  const so = useSceneObjectsStore.getState();

  let viewportCamera: ViewportCameraState | null = stashedViewportCamera;
  const actorSnapshots: Record<string, { clipTime: number; customPose: SavedPoseData | null }> = {};
  if (bridgeDeps) {
    viewportCamera = captureBridgeCamera(bridgeDeps);
    for (const actor of st.actors) {
      const rt = bridgeDeps.runtimesRef.current.get(actor.id);
      if (!rt) continue;
      const customPose =
        rt.rig && !isClipActivelyPlaying(actor, rt.action)
          ? rt.rig.exportPoseData("Scene Pose", actor.heroName)
          : null;
      actorSnapshots[actor.id] = { clipTime: rt.action ? rt.action.time : 0, customPose };
    }
  }

  const actors: SavedSceneActorEntry[] = st.actors.map((actor) => {
    const partVisibility: Record<string, boolean> = {};
    for (const part of actor.parts) partVisibility[part.id] = part.visible;
    const live = actorSnapshots[actor.id];
    return {
      id: actor.id,
      heroName: actor.heroName,
      skinName: actor.skinName,
      entityPath: actor.entityPath,
      variantId: actor.variantId ?? null,
      variantLabel: actor.variantLabel ?? null,
      includeChildren: actor.includeChildren ?? true,
      omitCockpit: actor.omitCockpit ?? false,
      isMythic: actor.isMythic,
      poseName: actor.poseName,
      poseClipPath: actor.poseClipPath,
      poseDir: actor.poseDir ?? null,
      posePlaying: actor.posePlaying,
      clipTime: live?.clipTime ?? 0,
      visible: actor.visible,
      position: [...actor.position] as [number, number, number],
      rotationY: actor.rotationY,
      scale: actor.scale,
      materialTweaks: { ...actor.materialTweaks },
      partVisibility,
      customPose: live?.customPose ?? null,
    };
  });

  const { fullscreen: _fs, ...videoWithoutFullscreen } = st.config.video;

  return {
    format: "winton-scene",
    version: 1,
    savedAt: new Date().toISOString(),
    activeActorId: st.activeActorId,
    actors,
    sceneObjects: {
      groups: so.groups.map((g) => ({ ...g })),
      lights: so.lights.map((l) => ({
        ...l,
        position: [...l.position] as [number, number, number],
        target: [...l.target] as [number, number, number],
      })),
      cameras: so.cameras.map((c) => ({
        ...c,
        position: [...c.position] as [number, number, number],
        target: [...c.target] as [number, number, number],
      })),
      actorGroupMap: { ...so.actorGroupMap },
      selectedObject: so.selectedObject ? { ...so.selectedObject } : null,
    },
    viewportCamera,
    cameraOptics: { ...st.cameraOptics },
    cameraBookmarks: st.cameraBookmarks.map((b) =>
      b
        ? {
            ...b,
            position: [...b.position] as [number, number, number],
            target: [...b.target] as [number, number, number],
          }
        : null
    ),
    stageLighting: {
      ...st.stageLighting,
      lights: {
        key: { ...st.stageLighting.lights.key },
        fill: { ...st.stageLighting.lights.fill },
        rim: { ...st.stageLighting.lights.rim },
        accent: { ...st.stageLighting.lights.accent },
      },
    },
    selectedLightSlot: st.selectedLightSlot,
    posing: {
      poseMode: st.poseMode,
      eyeFollowCamera: st.eyeFollowCamera,
      rigDensity: st.rigDensity,
      showRigOverlay: st.showRigOverlay,
      pinFeet: st.pinFeet,
      pinHands: st.pinHands,
      posingTab: st.posingTab,
    },
    clothSim: { ...st.clothSim },
    postProcessing: { ...usePostFxStore.getState().settings },
    shadingMode: st.shadingMode,
    transformMode: st.transformMode,
    theme: {
      themeId: st.config.themeId,
      customAccent: st.config.customAccent,
    },
    video: videoWithoutFullscreen,
    controls: { ...st.config.controls },
    export: { ...st.config.export },
  };
}

/** Parses and validates a `.wintonscene` JSON payload. */
export function parseSceneProject(raw: string): WintonSceneProject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid scene file: could not parse JSON.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid scene file: expected JSON object.");
  }
  const obj = parsed as Partial<WintonSceneProject>;
  if (obj.format !== "winton-scene" || obj.version !== 1 || !Array.isArray(obj.actors)) {
    throw new Error("Unsupported or unrecognized Winton scene file.");
  }
  if (obj.actors.length === 0) {
    throw new Error("Scene file contains no characters.");
  }
  return obj as WintonSceneProject;
}

/** Hydrates scene actors, poses, lighting, camera, and studio settings without modifying tool window layout. */
export function applySceneProject(project: WintonSceneProject): void {
  const prevState = useWintonStore.getState();
  pendingRestores.clear();

  const stageActors: StageActor[] = project.actors.map((entry) => {
    const resolved = resolveActorFromLocalLibrary(entry);
    pendingRestores.set(entry.id, {
      partVisibility: entry.partVisibility ? { ...entry.partVisibility } : {},
      clipTime: Number.isFinite(entry.clipTime) ? entry.clipTime : 0,
      posePlaying: Boolean(entry.posePlaying),
      customPose: entry.customPose ?? null,
      poseConsumed: false,
    });

    return {
      id: entry.id,
      heroName: entry.heroName,
      skinName: entry.skinName,
      entityPath: resolved.entityPath,
      variantId: entry.variantId ?? null,
      variantLabel: entry.variantLabel ?? null,
      includeChildren: entry.includeChildren ?? true,
      omitCockpit: entry.omitCockpit ?? false,
      isMythic: Boolean(entry.isMythic),
      poseName: entry.poseName || "A-Pose",
      poseClipPath: resolved.poseClipPath,
      poseDir: resolved.poseDir,
      posePlaying: Boolean(entry.posePlaying),
      visible: entry.visible !== false,
      position: entry.position ?? [0, 0, 0],
      rotationY: Number.isFinite(entry.rotationY) ? entry.rotationY : 0,
      scale: Number.isFinite(entry.scale) && entry.scale > 0 ? entry.scale : 1,
      parts: [],
      materialTweaks: { ...prevState.actors[0]?.materialTweaks, ...entry.materialTweaks },
    };
  });

  const activeActorId = stageActors.some((a) => a.id === project.activeActorId)
    ? project.activeActorId
    : stageActors[0].id;
  const optics = { ...prevState.cameraOptics, ...project.cameraOptics };
  if (bridgeDeps) {
    applyCameraToBridge(bridgeDeps, project.viewportCamera ?? null, optics);
    stashedViewportCamera = null;
  } else {
    stashedViewportCamera = project.viewportCamera ?? null;
  }

  useSceneObjectsStore.getState().replaceSceneObjects({
    groups: project.sceneObjects?.groups ?? [],
    lights: project.sceneObjects?.lights ?? [],
    cameras: project.sceneObjects?.cameras ?? [],
    actorGroupMap: project.sceneObjects?.actorGroupMap ?? {},
    selectedObject: project.sceneObjects?.selectedObject ?? null,
  });

  prevState.applySceneSnapshot({
    actors: stageActors,
    activeActorId,
    shadingMode: project.shadingMode ?? prevState.shadingMode,
    transformMode: project.transformMode ?? prevState.transformMode,
    poseMode: project.posing?.poseMode ?? false,
    eyeFollowCamera: project.posing?.eyeFollowCamera ?? false,
    rigDensity: project.posing?.rigDensity ?? prevState.rigDensity,
    showRigOverlay: project.posing?.showRigOverlay ?? true,
    pinFeet: project.posing?.pinFeet ?? true,
    pinHands: project.posing?.pinHands ?? false,
    posingTab: project.posing?.posingTab ?? prevState.posingTab,
    cameraOptics: optics,
    cameraBookmarks: Array.isArray(project.cameraBookmarks)
      ? project.cameraBookmarks
      : prevState.cameraBookmarks,
    stageLighting: project.stageLighting ?? prevState.stageLighting,
    selectedLightSlot: project.selectedLightSlot ?? prevState.selectedLightSlot,
    clothSim: project.clothSim ?? prevState.clothSim,
    video: project.video
      ? project.video
      : {
          resolutionScale: prevState.config.video.resolutionScale,
          antialias: prevState.config.video.antialias,
          toneMapping: prevState.config.video.toneMapping,
          exposure: prevState.config.video.exposure,
          envIntensity: prevState.config.video.envIntensity,
          showGrid: prevState.config.video.showGrid,
          showPedestal: prevState.config.video.showPedestal,
          animatedBackground: prevState.config.video.animatedBackground,
        },
    controls: project.controls ?? prevState.config.controls,
    exportSettings: project.export ?? prevState.config.export,
    themeId: project.theme?.themeId ?? prevState.config.themeId,
    customAccent: project.theme?.customAccent ?? prevState.config.customAccent,
  });
  if (project.postProcessing) {
    usePostFxStore.getState().replacePostFx(project.postProcessing);
  }

  if (bridgeDeps) {
    for (const actor of useWintonStore.getState().actors) {
      const rt = bridgeDeps.runtimesRef.current.get(actor.id);
      const desiredKey = makeActorEntityKey(actor);
      if (!rt?.loaded || rt.entityKey !== desiredKey) continue;
      bridgeDeps.setActorParts(actor.id, buildActorPartsList(actor, rt.loaded));
      const desiredPoseKey = actor.poseClipPath
        ? `${actor.poseClipPath}|${actor.poseDir ?? ""}`
        : null;
      if (rt.poseKey === desiredPoseKey) {
        finalizeActorPoseLoad(actor, rt, rt.action, bridgeDeps.setActorClothStats);
      }
    }
  }
}

/** Saves the complete Studio setup (without tool window positions or model binaries) to a `.wintonscene` file. */
export async function saveSceneToFile(forceSaveAs = false): Promise<SceneFileActionResult> {
  try {
    const project = serializeSceneProject();
    const json = JSON.stringify(project, null, 2);
    const st = useWintonStore.getState();
    const suggested = buildSuggestedFilename(st.actors, st.activeActorId);
    const targetPath = forceSaveAs ? null : currentScenePath;
    const savedPath = await saveStudioSceneFile(json, suggested, targetPath);
    if (!savedPath) {
      return { ok: false, cancelled: true, message: "Scene save cancelled." };
    }
    if (savedPath.includes("\\") || savedPath.includes("/")) {
      currentScenePath = savedPath;
    }
    const name = sceneFileDisplayName(savedPath) ?? suggested;
    return { ok: true, path: savedPath, message: `Saved scene → ${name}` };
  } catch (err) {
    return {
      ok: false,
      message: `Scene save failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/** Opens and loads a `.wintonscene` file into the active Studio session. */
export async function loadSceneFromFile(): Promise<SceneFileActionResult> {
  try {
    const opened = await openStudioSceneFile();
    if (!opened) {
      return { ok: false, cancelled: true, message: "Scene load cancelled." };
    }
    const project = parseSceneProject(opened.content);
    applySceneProject(project);
    if (opened.path.includes("\\") || opened.path.includes("/")) {
      currentScenePath = opened.path;
    }
    const name = sceneFileDisplayName(opened.path) ?? "scene";
    return { ok: true, path: opened.path, message: `Loaded scene ← ${name}` };
  } catch (err) {
    return {
      ok: false,
      message: `Scene load failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
