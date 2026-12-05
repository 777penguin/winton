import { memo, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import {
  MeshBasicNodeMaterial,
  MeshNormalNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  WebGPURenderer,
} from "three/webgpu";
import { color, uv, vec3 } from "three/tsl";
import { Loader2 } from "lucide-react";
import {
  disposeOw2Actor,
  loadOw2AnimClip,
  loadOw2SkinBundle,
  type LoadedOw2Actor,
} from "../loader/ow2Loader";
import { buildShadingOverrideMaterial, syncActorUniforms } from "../shaders/ow2Materials";
import { usePostFxStore } from "../stores/usePostFxStore";
import { isGroupVisible, useSceneObjectsStore } from "../stores/useSceneObjectsStore";
import { useWintonStore } from "../stores/useWintonStore";
import {
  makeSkinThumbKey,
  type CameraProjection,
  type ExportSettings,
  type LightSlotId,
  type SavedPoseData,
  type ShadingMode,
  type StageActor,
} from "../types";
import {
  createActorRigController,
  type ActorRigController,
  type PostureParams,
} from "./ikRig";
import { createActorClothController, type ActorClothController } from "./clothSolver";
import { perfTelemetry } from "./perfTelemetry";
import { createPostProcessingController, type PostProcessingController } from "./postProcessing";
import { createStudioStageController, type StudioStageController } from "./stageLighting";
import {
  createSceneObjects3dController,
  type SceneObjects3dController,
} from "./sceneObjects3d";
import {
  applyDutchTilt,
  applyViewportPreferences,
  captureAutoThumbnail,
  captureStudioFrame,
  computeCameraPresetPose,
  focalLengthToFovDeg,
  resolveToneMapping,
  updateOrthoFrustum,
} from "./viewportCameraCapture";
import {
  attachViewportSceneBridge,
  buildActorPartsList,
  finalizeActorPoseLoad,
  makeActorEntityKey,
  stashViewportSessionBeforeUnmount,
  UNSET_POSE_KEY,
} from "./sceneProject";

const _fcFwd = new THREE.Vector3();
const _fcRight = new THREE.Vector3();
const _fcUp = new THREE.Vector3(0, 1, 0);
const _fcMove = new THREE.Vector3();
const _dollyVec = new THREE.Vector3();

interface ActorRuntime {
  entityKey: string;
  poseKey: string | null;
  loaded: LoadedOw2Actor | null;
  rig: ActorRigController | null;
  cloth: ActorClothController | null;
  action: THREE.AnimationAction | null;
  placeholder: THREE.Group | null;
  loading: boolean;
}

export const StudioViewport = memo(function StudioViewport() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const actors = useWintonStore((s) => s.actors);
  const activeActorId = useWintonStore((s) => s.activeActorId);
  const shadingMode = useWintonStore((s) => s.shadingMode);
  const transformMode = useWintonStore((s) => s.transformMode);
  const poseMode = useWintonStore((s) => s.poseMode);
  const selectedRigHandleId = useWintonStore((s) => s.selectedRigHandleId);
  const selectedBoneName = useWintonStore((s) => s.selectedBoneName);
  const hoveredRigHandleLabel = useWintonStore((s) => s.hoveredRigHandleLabel);
  const actorRigHandles = useWintonStore((s) => s.actorRigHandles);
  const assetServerUrl = useWintonStore((s) => s.assetServerUrl);
  const videoSettings = useWintonStore((s) => s.config.video);
  const controlSettings = useWintonStore((s) => s.config.controls);
  const cameraOptics = useWintonStore((s) => s.cameraOptics);
  const stageLighting = useWintonStore((s) => s.stageLighting);
  const selectedLightSlot = useWintonStore((s) => s.selectedLightSlot);
  const clothSim = useWintonStore((s) => s.clothSim);
  const setRendererBackend = useWintonStore((s) => s.setRendererBackend);
  const setActorParts = useWintonStore((s) => s.setActorParts);
  const setActorRigMetadata = useWintonStore((s) => s.setActorRigMetadata);
  const setActorClothStats = useWintonStore((s) => s.setActorClothStats);
  const hoveredHandleIdRef = useRef<string | null>(null);
  const isCapturingRef = useRef(false);

  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<WebGPURenderer | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const stageRef = useRef<StudioStageController | null>(null);
  const postFxRef = useRef<PostProcessingController | null>(null);
  const sceneObjectsRef = useRef<SceneObjects3dController | null>(null);
  const actorGroupRef = useRef<THREE.Group | null>(null);
  const perspCamRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCamRef = useRef<THREE.OrthographicCamera | null>(null);
  const activeCamRef = useRef<THREE.PerspectiveCamera | THREE.OrthographicCamera | null>(null);
  const prevFocalRef = useRef<number>(useWintonStore.getState().cameraOptics.focalLengthMm);
  const prevProjRef = useRef<CameraProjection>(useWintonStore.getState().cameraOptics.projection);
  const camLerpRef = useRef<{
    active: boolean;
    startTs: number;
    durationMs: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromHalfH: number;
    toHalfH: number;
  }>({
    active: false,
    startTs: 0,
    durationMs: 260,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    fromHalfH: 1.0,
    toHalfH: 1.0,
  });
  const heldKeysRef = useRef<Set<string>>(new Set());
  const highlightMeshRef = useRef<THREE.Mesh | null>(null);
  const highlightMatRef = useRef<THREE.Material | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const ikProxyRef = useRef<THREE.Object3D | null>(null);
  const directDragRef = useRef<{
    active: boolean;
    handleId: string;
    plane: THREE.Plane;
    offset: THREE.Vector3;
  }>({
    active: false,
    handleId: "",
    plane: new THREE.Plane(),
    offset: new THREE.Vector3(),
  });
  const syncGizmoAttachmentRef = useRef<() => void>(() => {});
  const runtimesRef = useRef<Map<string, ActorRuntime>>(new Map());
  const overrideMatRef = useRef<THREE.Material | null>(null);
  const pendingThumbRef = useRef<{ root: string; key: string; readyAt: number } | null>(null);
  const thumbCheckedRef = useRef<Set<string>>(new Set());

  // Listen for camera preset, bookmarks, submesh highlight, rig undo/reset, and studio capture events
  useEffect(() => {
    const clearSubmeshHighlight = () => {
      if (highlightMeshRef.current) {
        highlightMeshRef.current.removeFromParent();
        highlightMeshRef.current = null;
      }
    };

    const getActorFocusBox = () => {
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      const box = new THREE.Box3();
      if (rt?.loaded) {
        const nonWeapons = rt.loaded.meshes.filter((m) => !m.isOriginWeapon && m.mesh.visible);
        const list = nonWeapons.length > 0 ? nonWeapons : rt.loaded.meshes.filter((m) => m.mesh.visible);
        for (const m of list) {
          box.expandByObject(m.mesh);
        }
      }
      if (box.isEmpty()) {
        box.set(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 1.75, 0.4));
      }
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      return {
        minY: box.min.y,
        maxY: box.max.y,
        height: Math.max(0.4, size.y),
        cx: center.x,
        cz: center.z,
      };
    };

    const startCameraGlide = (
      toPos: THREE.Vector3,
      toTarget: THREE.Vector3,
      toHalfH?: number
    ) => {
      const cam = activeCamRef.current;
      const ctrl = controlsRef.current;
      const ortho = orthoCamRef.current;
      if (!cam || !ctrl) return;
      const curHalfH = ortho ? ortho.top / Math.max(0.01, ortho.zoom) : 1.0;
      const lerp = camLerpRef.current;
      lerp.fromPos.copy(cam.position);
      lerp.toPos.copy(toPos);
      lerp.fromTarget.copy(ctrl.target);
      lerp.toTarget.copy(toTarget);
      lerp.fromHalfH = curHalfH;
      lerp.toHalfH = toHalfH ?? curHalfH;
      lerp.startTs = performance.now();
      lerp.active = true;
    };

    const onPreset = (e: Event) => {
      const preset = (e as CustomEvent<string>).detail;
      const persp = perspCamRef.current;
      if (!persp) return;
      const { toPos, toTarget, toHalfH } = computeCameraPresetPose(
        preset,
        getActorFocusBox(),
        persp.fov
      );
      startCameraGlide(toPos, toTarget, toHalfH);
    };

    const onSaveBookmark = (e: Event) => {
      const { slot } = (e as CustomEvent<{ slot: number }>).detail;
      const cam = activeCamRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return;
      const st = useWintonStore.getState();
      const actor = st.actors.find((a) => a.id === st.activeActorId);
      st.saveCameraBookmark(slot, {
        slot,
        label: actor ? `${actor.heroName} #${slot + 1}` : `Shot #${slot + 1}`,
        position: [cam.position.x, cam.position.y, cam.position.z],
        target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        focalLengthMm: st.cameraOptics.focalLengthMm,
        dutchTiltDeg: st.cameraOptics.dutchTiltDeg,
        projection: st.cameraOptics.projection,
      });
    };

    const onGotoBookmark = (e: Event) => {
      const { slot } = (e as CustomEvent<{ slot: number }>).detail;
      const st = useWintonStore.getState();
      const bm = st.cameraBookmarks[slot];
      if (!bm) return;
      prevFocalRef.current = bm.focalLengthMm;
      st.updateCameraOptics({
        focalLengthMm: bm.focalLengthMm,
        dutchTiltDeg: bm.dutchTiltDeg,
        projection: bm.projection,
      });
      const toPos = new THREE.Vector3(...bm.position);
      const toTarget = new THREE.Vector3(...bm.target);
      const dist = Math.max(0.25, toPos.distanceTo(toTarget));
      const toHalfH = dist * Math.tan(THREE.MathUtils.degToRad(focalLengthToFovDeg(bm.focalLengthMm) * 0.5));
      startCameraGlide(toPos, toTarget, toHalfH);
    };

    const onSceneCameraLookThrough = (e: Event) => {
      const { cameraId } = (e as CustomEvent<{ cameraId: string }>).detail;
      const camObj = useSceneObjectsStore.getState().cameras.find((c) => c.id === cameraId);
      if (!camObj) return;
      prevFocalRef.current = camObj.focalLengthMm;
      useWintonStore.getState().updateCameraOptics({
        focalLengthMm: camObj.focalLengthMm,
        dutchTiltDeg: camObj.dutchRollDeg,
        projection: camObj.projection,
      });
      const toPos = new THREE.Vector3(...camObj.position);
      const toTarget = new THREE.Vector3(...camObj.target);
      const dist = Math.max(0.25, toPos.distanceTo(toTarget));
      const toHalfH =
        dist * Math.tan(THREE.MathUtils.degToRad(focalLengthToFovDeg(camObj.focalLengthMm) * 0.5));
      startCameraGlide(toPos, toTarget, toHalfH);
    };

    const onSceneCameraMatchView = (e: Event) => {
      const { cameraId } = (e as CustomEvent<{ cameraId: string }>).detail;
      const cam = activeCamRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return;
      const opt = useWintonStore.getState().cameraOptics;
      useSceneObjectsStore.getState().updateCamera(cameraId, {
        position: [cam.position.x, cam.position.y, cam.position.z],
        target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        focalLengthMm: opt.focalLengthMm,
        dutchRollDeg: opt.dutchTiltDeg,
        projection: opt.projection,
      });
    };

    const onHighlightSubmesh = (e: Event) => {
      const { actorId, partId } = (e as CustomEvent<{ actorId: string; partId: string | null }>).detail;
      clearSubmeshHighlight();
      if (!partId) return;
      const mat = highlightMatRef.current;
      if (!mat) return;
      const rt = runtimesRef.current.get(actorId);
      const entry = rt?.loaded?.meshes.find((m) => m.id === partId);
      if (!entry || !entry.mesh.parent) return;

      let hl: THREE.Mesh;
      if (entry.mesh instanceof THREE.SkinnedMesh) {
        const skHl = new THREE.SkinnedMesh(entry.mesh.geometry, mat);
        skHl.bind(entry.mesh.skeleton, entry.mesh.bindMatrix);
        hl = skHl;
      } else {
        hl = new THREE.Mesh(entry.mesh.geometry, mat);
      }
      hl.name = "Winton_SubmeshHighlight";
      hl.renderOrder = 999;
      hl.frustumCulled = false;
      entry.mesh.parent.add(hl);
      highlightMeshRef.current = hl;
    };

    let postureSettleTimer: number | null = null;
    const settleActiveCloth = () => {
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      if (!rt?.cloth) return;
      if (st.clothSim.enabled) {
        st.setActorClothStats(st.activeActorId, rt.cloth.settlePose(st.clothSim));
      } else {
        rt.cloth.restoreRestPose();
        st.setActorClothStats(st.activeActorId, { ...rt.cloth.stats });
      }
    };

    const schedulePostureClothSettle = () => {
      if (postureSettleTimer !== null) {
        window.clearTimeout(postureSettleTimer);
      }
      postureSettleTimer = window.setTimeout(() => {
        postureSettleTimer = null;
        settleActiveCloth();
      }, 60);
    };

    const onClothSettle = () => {
      settleActiveCloth();
    };

    const onClothReset = () => {
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      if (!rt?.cloth) return;
      rt.cloth.restoreRestPose();
      st.setActorClothStats(st.activeActorId, { ...rt.cloth.stats });
    };

    const onRigUndo = () => {
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      if (rt?.rig?.undo()) {
        syncGizmoAttachmentRef.current();
        window.dispatchEvent(new CustomEvent("winton:rig-posture-ui-reset"));
        settleActiveCloth();
      }
    };

    const onRigReset = () => {
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      if (rt?.rig?.resetToBase()) {
        syncGizmoAttachmentRef.current();
        window.dispatchEvent(new CustomEvent("winton:rig-posture-ui-reset"));
        settleActiveCloth();
      }
    };

    const onPostureStart = () => {
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      if (!rt?.rig) return;
      const activeActor = st.actors.find((a) => a.id === st.activeActorId);
      if (activeActor?.posePlaying) {
        st.setActorPosePlaying(st.activeActorId, false);
      }
      rt.rig.beginPostureAdjust(st.pinFeet, st.pinHands);
    };

    const onPostureApply = (e: Event) => {
      const params = (e as CustomEvent<PostureParams>).detail;
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      if (!rt?.rig) return;
      rt.rig.applyPostureDelta(params, { pinFeet: st.pinFeet, pinHands: st.pinHands });
      syncGizmoAttachmentRef.current();
      schedulePostureClothSettle();
    };

    const onSavePose = (e: Event) => {
      const detail = (e as CustomEvent<{ name: string }>).detail;
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      const activeActor = st.actors.find((a) => a.id === st.activeActorId);
      if (!rt?.rig || !activeActor) return;
      const poseData = rt.rig.exportPoseData(detail.name, activeActor.heroName);
      void st.savePoseToLibrary(poseData);
    };

    const onLoadPose = (e: Event) => {
      const detail = (e as CustomEvent<SavedPoseData>).detail;
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      const activeActor = st.actors.find((a) => a.id === st.activeActorId);
      if (!rt?.rig || !activeActor) return;
      if (activeActor.posePlaying) {
        st.setActorPosePlaying(st.activeActorId, false);
      }
      rt.rig.applyPoseData(detail, activeActor.heroName);
      syncGizmoAttachmentRef.current();
      window.dispatchEvent(new CustomEvent("winton:rig-posture-ui-reset"));
      settleActiveCloth();
    };

    const onPoseScrub = (e: Event) => {
      const { time } = (e as CustomEvent<{ time: number }>).detail;
      const st = useWintonStore.getState();
      const rt = runtimesRef.current.get(st.activeActorId);
      if (!rt?.loaded || !rt.action) return;
      const dur = Math.max(0.01, rt.action.getClip().duration);
      const clamped = Math.max(0, Math.min(dur, time));
      st.setActorPosePlaying(st.activeActorId, false);
      rt.action.paused = false;
      rt.action.enabled = true;
      rt.action.time = clamped;
      rt.loaded.mixer.update(0);
      rt.loaded.root.updateMatrixWorld(true);
      const scrubbedKeyed = rt.action.getClip().tracks.map((t) => t.name.split(".")[0]);
      rt.cloth?.setKeyedBones(scrubbedKeyed);
      rt.rig?.resetBaseSnapshot();
      rt.rig?.captureBaseIfEmpty();
      settleActiveCloth();
      st.setClipTiming(clamped, dur);
      syncGizmoAttachmentRef.current();
      window.dispatchEvent(new CustomEvent("winton:rig-posture-ui-reset"));
    };

    const onCapturePhoto = (e: Event) => {
      const opts = (e as CustomEvent<ExportSettings>).detail;
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = activeCamRef.current;
      const perspCam = perspCamRef.current;
      const orthoCam = orthoCamRef.current;
      const controls = controlsRef.current;
      const host = hostRef.current;
      if (!renderer || !scene || !camera || !host || !perspCam || !orthoCam || !controls) {
        useWintonStore
          .getState()
          .setCaptureStatus(false, "Capture failed: viewport renderer is not ready yet.");
        return;
      }

      const rigGroups: THREE.Group[] = [];
      for (const rt of runtimesRef.current.values()) {
        if (rt.rig) rigGroups.push(rt.rig.overlayGroup);
      }

      captureStudioFrame({
        opts,
        renderer,
        scene,
        camera,
        perspCam,
        orthoCam,
        controls,
        host,
        grid: gridRef.current,
        tc: transformControlsRef.current,
        highlightMesh: highlightMeshRef.current,
        rigGroups,
        stage: stageRef.current,
        postFx: postFxRef.current,
        onCapturingChange: (active) => {
          isCapturingRef.current = active;
        },
      });
    };

    window.addEventListener("winton:camera-preset", onPreset);
    window.addEventListener("winton:camera-save-bookmark", onSaveBookmark);
    window.addEventListener("winton:camera-goto-bookmark", onGotoBookmark);
    window.addEventListener("winton:scene-camera-look-through", onSceneCameraLookThrough);
    window.addEventListener("winton:scene-camera-match-view", onSceneCameraMatchView);
    window.addEventListener("winton:highlight-submesh", onHighlightSubmesh);
    window.addEventListener("winton:rig-undo", onRigUndo);
    window.addEventListener("winton:rig-reset", onRigReset);
    window.addEventListener("winton:rig-posture-start", onPostureStart);
    window.addEventListener("winton:rig-posture-apply", onPostureApply);
    window.addEventListener("winton:rig-save-pose", onSavePose);
    window.addEventListener("winton:rig-load-pose", onLoadPose);
    window.addEventListener("winton:pose-scrub", onPoseScrub);
    window.addEventListener("winton:cloth-settle", onClothSettle);
    window.addEventListener("winton:cloth-reset", onClothReset);
    window.addEventListener("winton:capture-photo", onCapturePhoto);
    return () => {
      if (postureSettleTimer !== null) {
        window.clearTimeout(postureSettleTimer);
      }
      window.removeEventListener("winton:camera-preset", onPreset);
      window.removeEventListener("winton:camera-save-bookmark", onSaveBookmark);
      window.removeEventListener("winton:camera-goto-bookmark", onGotoBookmark);
      window.removeEventListener("winton:scene-camera-look-through", onSceneCameraLookThrough);
      window.removeEventListener("winton:scene-camera-match-view", onSceneCameraMatchView);
      window.removeEventListener("winton:highlight-submesh", onHighlightSubmesh);
      window.removeEventListener("winton:rig-undo", onRigUndo);
      window.removeEventListener("winton:rig-reset", onRigReset);
      window.removeEventListener("winton:rig-posture-start", onPostureStart);
      window.removeEventListener("winton:rig-posture-apply", onPostureApply);
      window.removeEventListener("winton:rig-save-pose", onSavePose);
      window.removeEventListener("winton:rig-load-pose", onLoadPose);
      window.removeEventListener("winton:pose-scrub", onPoseScrub);
      window.removeEventListener("winton:cloth-settle", onClothSettle);
      window.removeEventListener("winton:cloth-reset", onClothReset);
      window.removeEventListener("winton:capture-photo", onCapturePhoto);
      clearSubmeshHighlight();
    };
  }, []);

  // Initialize WebGPURenderer + Scene
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;
    let renderer: WebGPURenderer | null = null;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#07090f");
    sceneRef.current = scene;

    const initAspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
    const initOptics = useWintonStore.getState().cameraOptics;
    const perspCam = new THREE.PerspectiveCamera(
      focalLengthToFovDeg(initOptics.focalLengthMm),
      initAspect,
      0.05,
      100
    );
    perspCam.position.set(1.5, 1.32, 2.85);
    perspCamRef.current = perspCam;

    const orthoCam = new THREE.OrthographicCamera(
      -initAspect,
      initAspect,
      1,
      -1,
      0.05,
      100
    );
    orthoCam.position.copy(perspCam.position);
    orthoCamRef.current = orthoCam;

    activeCamRef.current = initOptics.projection === "ortho" ? orthoCam : perspCam;
    prevFocalRef.current = initOptics.focalLengthMm;
    prevProjRef.current = initOptics.projection;

    const highlightMat = new MeshBasicNodeMaterial({
      color: new THREE.Color("#38bdf8"),
      wireframe: true,
      transparent: true,
      opacity: 0.52,
      depthTest: false,
    });
    highlightMatRef.current = highlightMat;

    const grid = new THREE.GridHelper(14, 28, 0x334155, 0x161b28);
    grid.position.y = 0.001;
    grid.visible = useWintonStore.getState().config.video.showGrid;
    gridRef.current = grid;
    scene.add(grid);

    const stage = createStudioStageController(scene);
    stageRef.current = stage;
    const initStageState = useWintonStore.getState();
    stage.applySettings(
      initStageState.stageLighting,
      initStageState.selectedLightSlot,
      initStageState.config.video.showPedestal,
      initStageState.config.video.envIntensity
    );

    const sceneObjectsCtrl = createSceneObjects3dController(scene);
    sceneObjectsRef.current = sceneObjectsCtrl;
    const syncSceneObjects = () => {
      const so = useSceneObjectsStore.getState();
      sceneObjectsCtrl.sync(so.lights, so.cameras, so.groups, so.selectedObject);
      for (const actor of useWintonStore.getState().actors) {
        const rt = runtimesRef.current.get(actor.id);
        const vis = actor.visible && isGroupVisible(so.groups, so.actorGroupMap[actor.id]);
        if (rt?.loaded) rt.loaded.root.visible = vis;
        if (rt?.placeholder) rt.placeholder.visible = vis;
      }
      syncGizmoAttachmentRef.current();
    };
    syncSceneObjects();
    const unsubSceneObjects = useSceneObjectsStore.subscribe(syncSceneObjects);

    const actorsGroup = new THREE.Group();
    actorGroupRef.current = actorsGroup;
    scene.add(actorsGroup);

    let cachedRect: DOMRect | null = null;
    const onResize = () => {
      if (!host || !renderer) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      const aspect = w / h;
      perspCam.aspect = aspect;
      perspCam.updateProjectionMatrix();
      updateOrthoFrustum(orthoCam, orthoCam.top, aspect);
      renderer.setSize(w, h);
      cachedRect = renderer.domElement.getBoundingClientRect();
    };

    const start = async () => {
      try {
        const initCfg = useWintonStore.getState().config;
        renderer = new WebGPURenderer({
          antialias: initCfg.video.antialias,
          alpha: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(
          Math.max(0.5, Math.min(2.5, (window.devicePixelRatio || 1) * initCfg.video.resolutionScale))
        );
        renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
        await renderer.init();

        if (disposed) {
          if (rendererRef.current === renderer) rendererRef.current = null;
          renderer.dispose();
          return;
        }
        rendererRef.current = renderer;

        const backendName = (renderer.backend as { isWebGPUBackend?: boolean } | undefined)
          ?.isWebGPUBackend
          ? "WebGPU · DX12"
          : "WebGL2 Fallback";
        setRendererBackend(backendName);

        renderer.toneMapping = resolveToneMapping(initCfg.video.toneMapping);
        renderer.toneMappingExposure = initCfg.video.exposure;

        stage.initEnvironment(renderer);

        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.style.display = "block";
        host.appendChild(renderer.domElement);

        const initialCam = activeCamRef.current ?? perspCam;
        postFxRef.current = createPostProcessingController(renderer, scene, initialCam);
        const controls = new OrbitControls(initialCam, renderer.domElement);
        controls.target.set(0, 0.95, 0);
        controlsRef.current = controls;
        controls.addEventListener("start", () => {
          camLerpRef.current.active = false;
        });

        const ikProxy = new THREE.Object3D();
        ikProxy.name = "Winton_IkProxy";
        scene.add(ikProxy);
        ikProxyRef.current = ikProxy;

        const tc = new TransformControls(initialCam, renderer.domElement);
        tc.setSize(0.75);
        scene.add(tc.getHelper());
        transformControlsRef.current = tc;

        const syncGizmoAttachment = () => {
          if (tc.dragging) return;
          const st = useWintonStore.getState();
          const soSel = useSceneObjectsStore.getState().selectedObject;
          if (!st.poseMode && soSel && (soSel.kind === "light" || soSel.kind === "camera")) {
            const anchor = sceneObjectsRef.current?.getAnchor(soSel.kind, soSel.id);
            if (!anchor || st.transformMode === "select") {
              tc.detach();
              return;
            }
            tc.setSize(0.65);
            tc.setMode("translate");
            tc.setSpace("world");
            if (tc.object !== anchor) tc.attach(anchor);
            return;
          }

          const activeRt = runtimesRef.current.get(st.activeActorId);
          if (!activeRt) {
            tc.detach();
            return;
          }

          if (st.poseMode && activeRt.rig) {
            tc.setSize(0.54);
            const handle = st.selectedRigHandleId
              ? activeRt.rig.getHandle(st.selectedRigHandleId)
              : undefined;
            const targetBoneName = st.selectedBoneName || handle?.boneName || null;
            const bone = targetBoneName ? activeRt.rig.getBone(targetBoneName) : undefined;
            if (!bone) {
              tc.detach();
              return;
            }
            bone.getWorldPosition(ikProxy.position);
            bone.getWorldQuaternion(ikProxy.quaternion);
            ikProxy.scale.setScalar(1);
            ikProxy.updateMatrixWorld(true);

            const wantsRotate =
              st.transformMode === "rotate" || handle?.kind === "fk" || !handle;
            if (wantsRotate) {
              tc.setMode("rotate");
              tc.setSpace("local");
            } else {
              tc.setMode("translate");
              tc.setSpace("world");
            }
            tc.attach(ikProxy);
            return;
          }

          tc.setSize(0.76);
          const actorObj = activeRt.loaded?.root ?? activeRt.placeholder;
          if (!actorObj || st.transformMode === "select") {
            tc.detach();
            return;
          }
          tc.setMode(st.transformMode);
          tc.setSpace("world");
          tc.attach(actorObj);
        };
        syncGizmoAttachmentRef.current = syncGizmoAttachment;

        tc.addEventListener("dragging-changed", (event) => {
          const dragging = Boolean((event as { value?: unknown }).value);
          controls.enabled = !dragging;
          const st = useWintonStore.getState();
          const soSel = useSceneObjectsStore.getState().selectedObject;
          if (!st.poseMode && soSel && (soSel.kind === "light" || soSel.kind === "camera")) {
            if (!dragging) {
              const anchor = sceneObjectsRef.current?.getAnchor(soSel.kind, soSel.id);
              if (anchor) {
                const pos: [number, number, number] = [
                  anchor.position.x,
                  anchor.position.y,
                  anchor.position.z,
                ];
                if (soSel.kind === "light") useSceneObjectsStore.getState().updateLight(soSel.id, { position: pos });
                else useSceneObjectsStore.getState().updateCamera(soSel.id, { position: pos });
              }
            }
            return;
          }
          const activeRt = runtimesRef.current.get(st.activeActorId);
          if (!activeRt) return;

          if (dragging) {
            if (st.poseMode && activeRt.rig) {
              activeRt.rig.pushUndoSnapshot();
              activeRt.rig.beginStroke(st.selectedRigHandleId, st.pinFeet, st.pinHands);
              const activeActor = st.actors.find((a) => a.id === st.activeActorId);
              if (activeActor?.posePlaying) {
                st.setActorPosePlaying(st.activeActorId, false);
              }
            }
          } else {
            if (st.poseMode && activeRt.rig) {
              activeRt.rig.endStroke();
              if (activeRt.cloth && st.clothSim.enabled) {
                st.setActorClothStats(st.activeActorId, activeRt.cloth.settlePose(st.clothSim));
              }
            } else {
              const obj = activeRt.loaded?.root ?? activeRt.placeholder;
              if (obj) {
                st.updateActorTransform(st.activeActorId, {
                  position: [obj.position.x, obj.position.y, obj.position.z],
                  rotationY: obj.rotation.y,
                  scale: obj.scale.x,
                });
              }
            }
          }
        });

        tc.addEventListener("objectChange", () => {
          const st = useWintonStore.getState();
          const soSel = useSceneObjectsStore.getState().selectedObject;
          if (!st.poseMode && soSel && (soSel.kind === "light" || soSel.kind === "camera")) {
            const anchor = sceneObjectsRef.current?.getAnchor(soSel.kind, soSel.id);
            if (anchor) {
              sceneObjectsRef.current?.refreshTransform(soSel.kind, soSel.id);
              const pos: [number, number, number] = [
                anchor.position.x,
                anchor.position.y,
                anchor.position.z,
              ];
              if (soSel.kind === "light") useSceneObjectsStore.getState().updateLight(soSel.id, { position: pos });
              else useSceneObjectsStore.getState().updateCamera(soSel.id, { position: pos });
            }
            return;
          }
          const activeRt = runtimesRef.current.get(st.activeActorId);
          if (!activeRt) return;

          if (st.poseMode && activeRt.rig) {
            if (tc.mode === "translate" && st.selectedRigHandleId) {
              activeRt.rig.solveHandleToWorldTarget(st.selectedRigHandleId, ikProxy.position, {
                pinFeet: st.pinFeet,
                pinHands: st.pinHands,
              });
            } else if (tc.mode === "rotate") {
              const handle = st.selectedRigHandleId
                ? activeRt.rig.getHandle(st.selectedRigHandleId)
                : undefined;
              const boneName = st.selectedBoneName || handle?.boneName || null;
              if (boneName) {
                activeRt.rig.applyBoneWorldQuaternion(boneName, ikProxy.quaternion);
                if (
                  boneName === "Spine_1" ||
                  boneName === "Spine_2" ||
                  boneName === "Spine_3" ||
                  boneName === "Neck" ||
                  boneName === "Head"
                ) {
                  window.dispatchEvent(new CustomEvent("winton:rig-posture-ui-reset"));
                }
              }
            }
          } else {
            const obj = activeRt.loaded?.root ?? activeRt.placeholder;
            if (obj) {
              if (tc.mode === "scale") {
                const uniform = Math.max(0.05, obj.scale.x);
                obj.scale.setScalar(uniform);
              }
              st.updateActorTransform(st.activeActorId, {
                position: [obj.position.x, obj.position.y, obj.position.z],
                rotationY: obj.rotation.y,
                scale: obj.scale.x,
              });
            }
          }
        });

        // Direct screen-space click & drag on glowing IK handles + actor click selection
        const dom = renderer.domElement;
        cachedRect = dom.getBoundingClientRect();
        const raycaster = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const camDir = new THREE.Vector3();
        const hitPt = new THREE.Vector3();
        const updateNdc = (ev: PointerEvent) => {
          const rect = cachedRect ?? (cachedRect = dom.getBoundingClientRect());
          ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        };

        const onPointerDown = (ev: PointerEvent) => {
          if (tc.axis !== null) return;
          cachedRect = dom.getBoundingClientRect();
          const st = useWintonStore.getState();
          const activeCam = activeCamRef.current ?? perspCam;

          // Right-click picks either rig handle (Pose Mode) or submesh (Stage Mode) for Context Menu
          if (ev.button === 2) {
            updateNdc(ev);
            raycaster.setFromCamera(ndc, activeCam);
            if (st.poseMode && st.showRigOverlay) {
              const activeRt = runtimesRef.current.get(st.activeActorId);
              if (activeRt?.rig) {
                const visibleHits = activeRt.rig.hitMeshes.filter((m) => m.visible);
                const hits = raycaster.intersectObjects(visibleHits, false);
                if (hits.length > 0) {
                  const handleId = String(hits[0].object.userData.rigHandleId || "");
                  const handle = activeRt.rig.getHandle(handleId);
                  if (handle) {
                    st.setSelectedRigHandle(handle.id, handle.boneName);
                    syncGizmoAttachment();
                  }
                }
              }
            } else if (!st.poseMode) {
              const pickTargets: THREE.Object3D[] = [];
              const metaByUuid = new Map<
                string,
                { actorId: string; partId: string; label: string; attachmentGroup?: string }
              >();
              for (const actor of st.actors) {
                if (!actor.visible) continue;
                const rt = runtimesRef.current.get(actor.id);
                if (!rt?.loaded) continue;
                for (const m of rt.loaded.meshes) {
                  if (m.mesh.visible) {
                    pickTargets.push(m.mesh);
                    metaByUuid.set(m.mesh.uuid, {
                      actorId: actor.id,
                      partId: m.id,
                      label: m.name,
                      attachmentGroup: m.attachmentGroup,
                    });
                  }
                }
              }
              const hits = raycaster.intersectObjects(pickTargets, false);
              if (hits.length > 0) {
                const picked = metaByUuid.get(hits[0].object.uuid);
                if (picked) {
                  let attachmentGroupIds: string[] | undefined;
                  if (picked.attachmentGroup) {
                    const rt = runtimesRef.current.get(picked.actorId);
                    attachmentGroupIds = rt?.loaded?.meshes
                      .filter((m) => m.attachmentGroup === picked.attachmentGroup)
                      .map((m) => m.id);
                  }
                  st.setContextPickedPart({
                    actorId: picked.actorId,
                    partId: picked.partId,
                    label: picked.label,
                    attachmentGroup: picked.attachmentGroup,
                    attachmentGroupIds,
                  });
                } else {
                  st.setContextPickedPart(null);
                }
              } else {
                st.setContextPickedPart(null);
              }
            }
            return;
          }

          if (ev.button !== 0) return;
          updateNdc(ev);
          raycaster.setFromCamera(ndc, activeCam);

          if (st.stageLighting.showLightGizmos && stageRef.current) {
            const gizmoHits = raycaster.intersectObjects(
              stageRef.current.getGizmoPickTargets(),
              false
            );
            if (gizmoHits.length > 0) {
              const slot = gizmoHits[0].object.userData.lightSlot as LightSlotId | undefined;
              if (slot) {
                st.setSelectedLightSlot(slot);
                ev.preventDefault();
                return;
              }
            }
          }

          if (!st.poseMode && sceneObjectsRef.current) {
            const soHits = raycaster.intersectObjects(sceneObjectsRef.current.getHitMeshes(), false);
            if (soHits.length > 0) {
              const kind = soHits[0].object.userData.sceneObjectKind as "light" | "camera" | undefined;
              const id = String(soHits[0].object.userData.sceneObjectId || "");
              if (kind && id) {
                useSceneObjectsStore.getState().selectObject({ kind, id }, true);
                syncGizmoAttachment();
                ev.preventDefault();
                return;
              }
            }
          }

          if (st.poseMode && st.showRigOverlay) {
            const activeRt = runtimesRef.current.get(st.activeActorId);
            if (activeRt?.rig) {
              const visibleHits = activeRt.rig.hitMeshes.filter((m) => m.visible);
              const hits = raycaster.intersectObjects(visibleHits, false);
              if (hits.length > 0) {
                const handleId = String(hits[0].object.userData.rigHandleId || "");
                const handle = activeRt.rig.getHandle(handleId);
                if (handle) {
                  ev.preventDefault();
                  st.setSelectedRigHandle(handle.id, handle.boneName);
                  activeRt.rig.pushUndoSnapshot();
                  activeRt.rig.beginStroke(handle.id, st.pinFeet, st.pinHands);
                  if (
                    handle.id === "chest" ||
                    handle.id === "head" ||
                    handle.id === "waist" ||
                    handle.id === "mid_spine" ||
                    handle.id === "neck"
                  ) {
                    window.dispatchEvent(new CustomEvent("winton:rig-posture-ui-reset"));
                  }
                  const activeActor = st.actors.find((a) => a.id === st.activeActorId);
                  if (activeActor?.posePlaying) {
                    st.setActorPosePlaying(st.activeActorId, false);
                  }

                  if (handle.kind !== "fk" && st.transformMode !== "rotate") {
                    const worldPos = handle.bone.getWorldPosition(new THREE.Vector3());
                    activeCam.getWorldDirection(camDir);
                    directDragRef.current.plane.setFromNormalAndCoplanarPoint(camDir, worldPos);
                    if (raycaster.ray.intersectPlane(directDragRef.current.plane, hitPt)) {
                      directDragRef.current.offset.copy(worldPos).sub(hitPt);
                    } else {
                      directDragRef.current.offset.set(0, 0, 0);
                    }
                    directDragRef.current.handleId = handle.id;
                    directDragRef.current.active = true;
                    controls.enabled = false;
                    dom.style.cursor = "grabbing";
                    try {
                      dom.setPointerCapture(ev.pointerId);
                    } catch {
                      // ignore
                    }
                  }
                  syncGizmoAttachment();
                  return;
                }
              }
            }
          } else if (!st.poseMode && st.actors.length > 1) {
            const pickTargets: THREE.Object3D[] = [];
            const ownerByUuid = new Map<string, string>();
            for (const actor of st.actors) {
              if (!actor.visible) continue;
              const rt = runtimesRef.current.get(actor.id);
              if (rt?.loaded) {
                for (const m of rt.loaded.meshes) {
                  if (m.mesh.visible) {
                    pickTargets.push(m.mesh);
                    ownerByUuid.set(m.mesh.uuid, actor.id);
                  }
                }
              } else if (rt?.placeholder) {
                rt.placeholder.traverse((c) => {
                  if (c instanceof THREE.Mesh) {
                    pickTargets.push(c);
                    ownerByUuid.set(c.uuid, actor.id);
                  }
                });
              }
            }
            const actorHits = raycaster.intersectObjects(pickTargets, false);
            if (actorHits.length > 0) {
              const pickedId = ownerByUuid.get(actorHits[0].object.uuid);
              if (pickedId && pickedId !== st.activeActorId) {
                st.setActiveActor(pickedId);
                useSceneObjectsStore
                  .getState()
                  .selectObject({ kind: "actor", id: pickedId, partId: null }, false);
              }
            }
          }
        };

        const onPointerMove = (ev: PointerEvent) => {
          const st = useWintonStore.getState();
          const activeRt = runtimesRef.current.get(st.activeActorId);
          const activeCam = activeCamRef.current ?? perspCam;

          if (!directDragRef.current.active) {
            if (!st.poseMode || !st.showRigOverlay || !activeRt?.rig || tc.dragging) {
              if (hoveredHandleIdRef.current !== null || st.hoveredRigHandleLabel !== null) {
                hoveredHandleIdRef.current = null;
                if (st.hoveredRigHandleLabel !== null) st.setHoveredRigHandleLabel(null);
                dom.style.cursor = "";
              }
              return;
            }

            updateNdc(ev);
            raycaster.setFromCamera(ndc, activeCam);
            const visibleHits = activeRt.rig.hitMeshes.filter((m) => m.visible);
            const hits = raycaster.intersectObjects(visibleHits, false);
            if (hits.length > 0) {
              const hId = String(hits[0].object.userData.rigHandleId || "");
              const handle = activeRt.rig.getHandle(hId);
              hoveredHandleIdRef.current = handle ? handle.id : null;
              const nextLabel = handle ? handle.label : null;
              if (st.hoveredRigHandleLabel !== nextLabel) {
                st.setHoveredRigHandleLabel(nextLabel);
              }
              dom.style.cursor = handle ? "grab" : "";
            } else {
              hoveredHandleIdRef.current = null;
              if (st.hoveredRigHandleLabel !== null) {
                st.setHoveredRigHandleLabel(null);
              }
              dom.style.cursor = "";
            }
            return;
          }

          if (!activeRt?.rig) return;
          updateNdc(ev);
          raycaster.setFromCamera(ndc, activeCam);
          if (raycaster.ray.intersectPlane(directDragRef.current.plane, hitPt)) {
            const target = hitPt.clone().add(directDragRef.current.offset);
            activeRt.rig.solveHandleToWorldTarget(directDragRef.current.handleId, target, {
              pinFeet: st.pinFeet,
              pinHands: st.pinHands,
            });
            const h = activeRt.rig.getHandle(directDragRef.current.handleId);
            if (h) {
              h.bone.getWorldPosition(ikProxy.position);
              h.bone.getWorldQuaternion(ikProxy.quaternion);
            }
          }
        };

        const onPointerUp = (ev: PointerEvent) => {
          if (!directDragRef.current.active) return;
          const st = useWintonStore.getState();
          const activeRt = runtimesRef.current.get(st.activeActorId);
          activeRt?.rig?.endStroke();
          if (activeRt?.cloth && st.clothSim.enabled) {
            st.setActorClothStats(st.activeActorId, activeRt.cloth.settlePose(st.clothSim));
          }
          directDragRef.current.active = false;
          controls.enabled = true;
          dom.style.cursor = hoveredHandleIdRef.current ? "grab" : "";
          try {
            dom.releasePointerCapture(ev.pointerId);
          } catch {
            // ignore
          }
        };

        const onFreecamKeyDown = (ev: KeyboardEvent) => {
          if (
            ev.target instanceof HTMLInputElement ||
            ev.target instanceof HTMLTextAreaElement ||
            ev.target instanceof HTMLSelectElement ||
            (ev.target instanceof HTMLElement && ev.target.isContentEditable)
          ) {
            return;
          }
          if (ev.altKey || ev.metaKey) return;
          heldKeysRef.current.add(ev.code);
        };
        const onFreecamKeyUp = (ev: KeyboardEvent) => {
          heldKeysRef.current.delete(ev.code);
        };
        const onFreecamBlur = () => {
          heldKeysRef.current.clear();
        };

        dom.addEventListener("pointerdown", onPointerDown);
        dom.addEventListener("pointermove", onPointerMove);
        dom.addEventListener("pointerup", onPointerUp);
        window.addEventListener("keydown", onFreecamKeyDown);
        window.addEventListener("keyup", onFreecamKeyUp);
        window.addEventListener("blur", onFreecamBlur);
        const cleanupPointer = () => {
          dom.removeEventListener("pointerdown", onPointerDown);
          dom.removeEventListener("pointermove", onPointerMove);
          dom.removeEventListener("pointerup", onPointerUp);
          window.removeEventListener("keydown", onFreecamKeyDown);
          window.removeEventListener("keyup", onFreecamKeyUp);
          window.removeEventListener("blur", onFreecamBlur);
        };
        (tc as unknown as { __wintonCleanup?: () => void }).__wintonCleanup = cleanupPointer;

        const latestCfg = useWintonStore.getState().config;
        applyViewportPreferences(
          renderer,
          scene,
          controls,
          grid,
          latestCfg.video,
          latestCfg.controls
        );
        controls.update();
        attachViewportSceneBridge({
          perspCam,
          orthoCam,
          activeCamRef,
          prevFocalRef,
          prevProjRef,
          camLerpRef,
          controls,
          tc,
          host,
          runtimesRef,
          setActorParts,
          setActorClothStats,
        });

        window.addEventListener("resize", onResize);

        const clock = new THREE.Clock();
        let lastFrameTs = performance.now();
        let lastClipSyncTs = 0;
        let lastReportedErr = "";
        const tick = () => {
          if (disposed || !renderer) return;
          rafId = requestAnimationFrame(tick);
          if (isCapturingRef.current) return;

          const frameNow = performance.now();
          const rawFrameMs = frameNow - lastFrameTs;
          lastFrameTs = frameNow;

          try {
            const dt = Math.min(clock.getDelta(), 0.05);
            const state = useWintonStore.getState();
            stageRef.current?.tick(frameNow * 0.001, state.stageLighting.animatedBackdrop);
            const activeCam = activeCamRef.current ?? perspCam;

            const lerp = camLerpRef.current;
            if (lerp.active) {
              const t = Math.min(1, (frameNow - lerp.startTs) / lerp.durationMs);
              const ease = 1 - Math.pow(1 - t, 3);
              activeCam.position.lerpVectors(lerp.fromPos, lerp.toPos, ease);
              controls.target.lerpVectors(lerp.fromTarget, lerp.toTarget, ease);
              if (activeCam === orthoCam) {
                const halfH = lerp.fromHalfH + (lerp.toHalfH - lerp.fromHalfH) * ease;
                const aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
                orthoCam.zoom = 1;
                updateOrthoFrustum(orthoCam, halfH, aspect);
              }
              if (t >= 1) lerp.active = false;
            }

            if (state.cameraOptics.freecamEnabled && heldKeysRef.current.size > 0) {
              const keys = heldKeysRef.current;
              const fwdInput =
                (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) -
                (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
              const rightInput =
                (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
                (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
              const upInput = (keys.has("KeyE") ? 1 : 0) - (keys.has("KeyQ") ? 1 : 0);

              if (fwdInput !== 0 || rightInput !== 0 || upInput !== 0) {
                lerp.active = false;
                activeCam.getWorldDirection(_fcFwd);
                _fcRight.crossVectors(_fcFwd, _fcUp).normalize();
                const mult =
                  keys.has("ShiftLeft") || keys.has("ShiftRight")
                    ? 2.4
                    : keys.has("ControlLeft") || keys.has("ControlRight")
                      ? 0.35
                      : 1.0;
                const step = state.cameraOptics.freecamSpeed * mult * dt;
                _fcMove
                  .set(0, 0, 0)
                  .addScaledVector(_fcFwd, fwdInput * step)
                  .addScaledVector(_fcRight, rightInput * step)
                  .addScaledVector(_fcUp, upInput * step);
                activeCam.position.add(_fcMove);
                controls.target.add(_fcMove);
              }
            }

            for (const actor of state.actors) {
              const rt = runtimesRef.current.get(actor.id);
              const clipRunning = Boolean(
                rt?.loaded &&
                  actor.posePlaying &&
                  rt.action &&
                  (rt.action.getClip().duration || 0) > 0.05
              );
              if (clipRunning && rt?.loaded) {
                rt.loaded.mixer.update(dt);
                rt.loaded.root.updateMatrixWorld(true);
              }
              rt?.cloth?.step(dt, state.clothSim, clipRunning);
              rt?.rig?.updateEyeFollow(activeCam.position, state.eyeFollowCamera, dt);
              if (rt?.rig) {
                const showThisRig =
                  state.poseMode &&
                  state.showRigOverlay &&
                  actor.id === state.activeActorId &&
                  actor.visible;
                rt.rig.overlayGroup.visible = showThisRig;
                if (showThisRig) {
                  rt.rig.syncOverlay({
                    camera: activeCam,
                    density: state.rigDensity,
                    selectedHandleId: state.selectedRigHandleId,
                    selectedBoneName: state.selectedBoneName,
                    hoveredHandleId: hoveredHandleIdRef.current,
                    draggingHandleId: directDragRef.current.active
                      ? directDragRef.current.handleId
                      : null,
                    pinFeet: state.pinFeet,
                    pinHands: state.pinHands,
                  });
                }
              }
            }

            if (frameNow - lastClipSyncTs > 120) {
              lastClipSyncTs = frameNow;
              const posingVisible =
                state.windows.posing.open &&
                !state.windows.posing.collapsed &&
                state.posingTab === "ow2";
              if (posingVisible) {
                const activeActor = state.actors.find((a) => a.id === state.activeActorId);
                const actRt = runtimesRef.current.get(state.activeActorId);
                if (actRt?.action && activeActor?.posePlaying) {
                  const dur = actRt.action.getClip().duration || 0;
                  if (dur > 0.05) {
                    const cur = actRt.action.time % dur;
                    if (
                      Math.abs(cur - state.clipTime) >= 0.02 ||
                      Math.abs(dur - state.clipDuration) >= 0.001
                    ) {
                      state.setClipTiming(cur, dur);
                    }
                  }
                }
              }
            }

            if (
              state.poseMode &&
              !tc.dragging &&
              !directDragRef.current.active &&
              tc.object === ikProxy
            ) {
              const activeRt = runtimesRef.current.get(state.activeActorId);
              const handle = state.selectedRigHandleId
                ? activeRt?.rig?.getHandle(state.selectedRigHandleId)
                : undefined;
              const boneName = state.selectedBoneName || handle?.boneName || null;
              const bone = boneName ? activeRt?.rig?.getBone(boneName) : undefined;
              if (bone) {
                bone.getWorldPosition(ikProxy.position);
                bone.getWorldQuaternion(ikProxy.quaternion);
              }
            }

            activeCam.up.set(0, 1, 0);
            controls.update();
            applyDutchTilt(activeCam, controls.target, state.cameraOptics.dutchTiltDeg);
            const renderStart = performance.now();
            const postFx = postFxRef.current;
            if (postFx) {
              postFx.render(
                activeCam,
                usePostFxStore.getState().settings,
                activeCam.position.distanceTo(controls.target),
                frameNow * 0.001
              );
            } else {
              renderer.render(scene, activeCam);
            }
            const renderMs = performance.now() - renderStart;

            const pending = pendingThumbRef.current;
            if (pending && performance.now() >= pending.readyAt) {
              pendingThumbRef.current = null;
              if (
                state.shadingMode === "rendered" &&
                state.actors.length === 1 &&
                state.assetServerUrl
              ) {
                captureAutoThumbnail(
                  renderer.domElement,
                  state.assetServerUrl,
                  pending.root,
                  pending.key
                );
              }
            }

            const info = renderer.info;
            if (rawFrameMs <= 500) {
              perfTelemetry.pushSample({
                frameMs: rawFrameMs,
                renderMs,
                drawCalls: info?.render?.drawCalls ?? 0,
                triangles: info?.render?.triangles ?? 0,
                geometries: info?.memory?.geometries ?? 0,
                textures: info?.memory?.textures ?? 0,
                gpuMemoryBytes: info?.memory?.total ?? 0,
              });
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg !== lastReportedErr) {
              lastReportedErr = msg;
              console.error("[Winton] Render frame error:", err);
              setLoadError(`Render error: ${msg}`);
            }
          }
        };
        rafId = requestAnimationFrame(tick);
      } catch (initErr) {
        const msg = initErr instanceof Error ? initErr.message : String(initErr);
        console.error("[Winton] WebGPU renderer init failed:", initErr);
        setLoadError(`Renderer init failed: ${msg}`);
      }
    };

    void start();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      stashViewportSessionBeforeUnmount();
      attachViewportSceneBridge(null);
      unsubSceneObjects();
      window.removeEventListener("resize", onResize);
      if (transformControlsRef.current) {
        const tcAny = transformControlsRef.current as unknown as { __wintonCleanup?: () => void };
        tcAny.__wintonCleanup?.();
        transformControlsRef.current.detach();
        scene.remove(transformControlsRef.current.getHelper());
        transformControlsRef.current.dispose();
        transformControlsRef.current = null;
      }
      if (highlightMeshRef.current) {
        highlightMeshRef.current.removeFromParent();
        highlightMeshRef.current = null;
      }
      highlightMatRef.current?.dispose();
      highlightMatRef.current = null;
      if (ikProxyRef.current) {
        scene.remove(ikProxyRef.current);
        ikProxyRef.current = null;
      }
      controlsRef.current?.dispose();
      sceneObjectsRef.current?.dispose();
      sceneObjectsRef.current = null;
      stageRef.current?.dispose();
      stageRef.current = null;
      postFxRef.current?.dispose();
      postFxRef.current = null;
      for (const rt of runtimesRef.current.values()) {
        if (rt.cloth) {
          rt.cloth.dispose();
          rt.cloth = null;
        }
        if (rt.rig) {
          scene.remove(rt.rig.overlayGroup);
          rt.rig.dispose();
        }
        if (rt.loaded) disposeOw2Actor(rt.loaded);
      }
      runtimesRef.current.clear();
      if (renderer) {
        if (rendererRef.current === renderer) rendererRef.current = null;
        renderer.domElement.remove();
        renderer.dispose();
      }
      gridRef.current = null;
      controlsRef.current = null;
    };
  }, [setRendererBackend]);

  // Live sync Video & Control preferences into WebGPU renderer and OrbitControls
  useEffect(() => {
    applyViewportPreferences(
      rendererRef.current,
      sceneRef.current,
      controlsRef.current,
      gridRef.current,
      videoSettings,
      controlSettings
    );
  }, [videoSettings, controlSettings]);

  // Live sync Stage & Lighting Engine (backdrop, floor, 4-light rig, PMREM IBL, light gizmos)
  useEffect(() => {
    stageRef.current?.applySettings(
      stageLighting,
      selectedLightSlot,
      videoSettings.showPedestal,
      videoSettings.envIntensity
    );
  }, [
    stageLighting,
    selectedLightSlot,
    videoSettings.showPedestal,
    videoSettings.envIntensity,
  ]);

  // Live sync Cinema Optics (Focal Length + Dolly Comp, Perspective <-> Ortho)
  useEffect(() => {
    const persp = perspCamRef.current;
    const ortho = orthoCamRef.current;
    const ctrl = controlsRef.current;
    const tc = transformControlsRef.current;
    const host = hostRef.current;
    if (!persp || !ortho || !ctrl || !host) return;

    const aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
    const prevFocal = prevFocalRef.current;
    const nextFocal = cameraOptics.focalLengthMm;

    if (
      cameraOptics.projection === "perspective" &&
      prevProjRef.current === "perspective" &&
      Math.abs(nextFocal - prevFocal) > 0.05
    ) {
      const oldFov = persp.fov;
      const newFov = focalLengthToFovDeg(nextFocal);
      if (cameraOptics.dollyCompensate) {
        _dollyVec.subVectors(persp.position, ctrl.target);
        const curDist = _dollyVec.length();
        if (curDist > 1e-4) {
          const ratio =
            Math.tan(THREE.MathUtils.degToRad(oldFov * 0.5)) /
            Math.max(1e-4, Math.tan(THREE.MathUtils.degToRad(newFov * 0.5)));
          const nextDist = Math.max(0.35, Math.min(30, curDist * ratio));
          _dollyVec.multiplyScalar(nextDist / curDist);
          persp.position.copy(ctrl.target).add(_dollyVec);
        }
      }
      persp.fov = newFov;
      persp.updateProjectionMatrix();
      ctrl.update();
    } else if (Math.abs(nextFocal - prevFocal) > 0.05) {
      persp.fov = focalLengthToFovDeg(nextFocal);
      persp.updateProjectionMatrix();
    }
    prevFocalRef.current = nextFocal;

    if (prevProjRef.current !== cameraOptics.projection) {
      if (cameraOptics.projection === "ortho") {
        ortho.position.copy(persp.position);
        const dist = Math.max(0.25, persp.position.distanceTo(ctrl.target));
        const halfH = dist * Math.tan(THREE.MathUtils.degToRad(persp.fov * 0.5));
        ortho.zoom = 1;
        updateOrthoFrustum(ortho, halfH, aspect);
        activeCamRef.current = ortho;
        ctrl.object = ortho;
        if (tc) tc.camera = ortho;
        ctrl.update();
      } else {
        const halfH = ortho.top / Math.max(0.01, ortho.zoom);
        const newDist = Math.max(
          0.35,
          Math.min(30, halfH / Math.max(1e-4, Math.tan(THREE.MathUtils.degToRad(persp.fov * 0.5))))
        );
        _dollyVec.subVectors(ortho.position, ctrl.target);
        if (_dollyVec.lengthSq() < 1e-6) _dollyVec.set(0, 0, 1);
        _dollyVec.normalize().multiplyScalar(newDist);
        persp.position.copy(ctrl.target).add(_dollyVec);
        persp.aspect = aspect;
        persp.updateProjectionMatrix();
        activeCamRef.current = persp;
        ctrl.object = persp;
        if (tc) tc.camera = persp;
        ctrl.update();
      }
      prevProjRef.current = cameraOptics.projection;
    }
  }, [cameraOptics]);

  // Sync actors (load native OW2 skin bundles, poses, uniforms, shading mode, visibility)
  useEffect(() => {
    const group = actorGroupRef.current;
    if (!group) return;

    const runtimes = runtimesRef.current;
    const activeIds = new Set(actors.map((a) => a.id));
    useSceneObjectsStore.getState().pruneMissingActors(actors.map((a) => a.id));

    // Remove deleted actors
    for (const [id, rt] of runtimes.entries()) {
      if (!activeIds.has(id)) {
        if (rt.cloth) {
          rt.cloth.dispose();
          rt.cloth = null;
        }
        if (rt.rig) {
          sceneRef.current?.remove(rt.rig.overlayGroup);
          rt.rig.dispose();
        }
        if (rt.loaded) {
          group.remove(rt.loaded.root);
          disposeOw2Actor(rt.loaded);
        }
        if (rt.placeholder) {
          group.remove(rt.placeholder);
        }
        setActorClothStats(id, null);
        runtimes.delete(id);
      }
    }

    // Prepare shading override material if needed
    overrideMatRef.current?.dispose();
    const activeActor = actors.find((a) => a.id === activeActorId) ?? actors[0];
    const overrideMat = buildShadingOverrideMaterial(
      shadingMode,
      activeActor?.materialTweaks.hairDyePrimary ?? "#38bdf8"
    );
    overrideMatRef.current = overrideMat;

    const buildPlaceholder = (actor: StageActor, mode: ShadingMode) => {
      const root = new THREE.Group();
      const mat =
        mode === "normals"
          ? new MeshNormalNodeMaterial()
          : mode === "wireframe"
            ? new MeshBasicNodeMaterial({
                color: new THREE.Color(actor.materialTweaks.hairDyePrimary),
                wireframe: true,
              })
            : mode === "clay"
              ? new MeshStandardNodeMaterial({ color: new THREE.Color("#cbd5e1"), roughness: 0.72 })
              : mode === "uv"
                ? (() => {
                    const m = new MeshBasicNodeMaterial();
                    const vUv = uv();
                    m.colorNode = vec3(vUv.x, vUv.y, 0.35);
                    return m;
                  })()
                : (() => {
                    const m = new MeshPhysicalNodeMaterial({
                      color: new THREE.Color("#1e293b"),
                      roughness: Math.max(0.08, Math.min(1, 0.36 * actor.materialTweaks.roughnessScale)),
                      metalness: Math.max(0, Math.min(1, 0.25 + actor.materialTweaks.metalnessBias)),
                      clearcoat: 0.85,
                    });
                    m.emissiveNode = color(actor.materialTweaks.hairDyePrimary).mul(
                      0.12 * actor.materialTweaks.emissiveBoost
                    );
                    return m;
                  })();

      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.82, 16, 32), mat);
      torso.position.y = 0.9;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 20), mat);
      head.position.y = 1.62;
      root.add(torso, head);
      return root;
    };

    for (const actor of actors) {
      let rt = runtimes.get(actor.id);
      if (!rt) {
        rt = {
          entityKey: "",
          poseKey: UNSET_POSE_KEY,
          loaded: null,
          rig: null,
          cloth: null,
          action: null,
          placeholder: null,
          loading: false,
        };
        runtimes.set(actor.id, rt);
      }

      // 1. Load real OW2 skin bundle if entityPath + assetServerUrl exist
      if (actor.entityPath && assetServerUrl) {
        const includeChildren = actor.includeChildren ?? true;
        const omitCockpit = actor.omitCockpit ?? false;
        const desiredKey = makeActorEntityKey(actor);
        if (rt.entityKey !== desiredKey && !rt.loading) {
          rt.loading = true;
          rt.entityKey = desiredKey;
          setLoadError(null);
          setLoadingLabel(
            `Streaming ${actor.heroName} · ${actor.skinName}${
              actor.variantLabel ? ` (${actor.variantLabel})` : ""
            }...`
          );

          if (rt.placeholder) {
            group.remove(rt.placeholder);
            rt.placeholder = null;
          }
          if (rt.cloth) {
            rt.cloth.dispose();
            rt.cloth = null;
          }
          if (rt.rig) {
            sceneRef.current?.remove(rt.rig.overlayGroup);
            rt.rig.dispose();
            rt.rig = null;
          }
          if (rt.loaded) {
            group.remove(rt.loaded.root);
            disposeOw2Actor(rt.loaded);
            rt.loaded = null;
          }

          void loadOw2SkinBundle(
            assetServerUrl,
            actor.entityPath,
            actor.isMythic,
            actor.materialTweaks,
            includeChildren,
            omitCockpit
          )
            .then((loaded) => {
              const currRt = runtimesRef.current.get(actor.id);
              if (!currRt || currRt.entityKey !== desiredKey) {
                disposeOw2Actor(loaded);
                return;
              }
              currRt.loaded = loaded;
              currRt.loading = false;
              currRt.poseKey = UNSET_POSE_KEY;
              const soLoad = useSceneObjectsStore.getState();
              loaded.root.visible =
                actor.visible && isGroupVisible(soLoad.groups, soLoad.actorGroupMap[actor.id]);
              loaded.root.position.set(...actor.position);
              loaded.root.rotation.y = actor.rotationY;
              loaded.root.scale.setScalar(actor.scale);
              group.add(loaded.root);

              if (loaded.skeletons.length > 0 && sceneRef.current) {
                const rig = createActorRigController(
                  actor.id,
                  loaded.root,
                  loaded.skeletons[0]
                );
                currRt.rig = rig;
                sceneRef.current.add(rig.overlayGroup);
                setActorRigMetadata(actor.id, rig.handleSummaries, rig.boneCatalog);
              } else {
                setActorRigMetadata(actor.id, [], []);
              }
              const cloth = createActorClothController(loaded);
              currRt.cloth = cloth;
              setActorClothStats(actor.id, { ...cloth.stats });
              syncGizmoAttachmentRef.current();

              setActorParts(actor.id, buildActorPartsList(actor, loaded));
              setLoadingLabel(null);

              const st = useWintonStore.getState();
              if (
                st.actors.length === 1 &&
                st.shadingMode === "rendered" &&
                st.config.libraryPath
              ) {
                const tKey = makeSkinThumbKey(actor.heroName, actor.skinName, actor.variantId);
                if (tKey && !thumbCheckedRef.current.has(tKey)) {
                  thumbCheckedRef.current.add(tKey);
                  const thumbUrl = `${assetServerUrl}/api/thumb?root=${encodeURIComponent(
                    st.config.libraryPath
                  )}&key=${encodeURIComponent(tKey)}`;
                  void fetch(thumbUrl)
                    .then((r) => {
                      if (r.status === 404) {
                        pendingThumbRef.current = {
                          root: st.config.libraryPath,
                          key: tKey,
                          readyAt: performance.now() + 900,
                        };
                      }
                    })
                    .catch(() => {});
                }
              }
            })
            .catch((err) => {
              const currRt = runtimesRef.current.get(actor.id);
              if (currRt) currRt.loading = false;
              setLoadingLabel(null);
              setLoadError(err instanceof Error ? err.message : String(err));
            });
        }
      } else if (!rt.loaded) {
        // Browser Preview fallback proxy
        const soFallback = useSceneObjectsStore.getState();
        if (rt.placeholder) group.remove(rt.placeholder);
        rt.placeholder = buildPlaceholder(actor, shadingMode);
        rt.placeholder.visible =
          actor.visible && isGroupVisible(soFallback.groups, soFallback.actorGroupMap[actor.id]);
        rt.placeholder.position.set(...actor.position);
        rt.placeholder.rotation.y = actor.rotationY;
        rt.placeholder.scale.setScalar(actor.scale);
        group.add(rt.placeholder);
      }

      // 2. Sync loaded OW2 actor transforms, poses, uniforms, shading mode, and part visibility
      if (rt.loaded) {
        const loaded = rt.loaded;
        const soSync = useSceneObjectsStore.getState();
        loaded.root.visible =
          actor.visible && isGroupVisible(soSync.groups, soSync.actorGroupMap[actor.id]);
        loaded.root.position.set(...actor.position);
        loaded.root.rotation.y = actor.rotationY;
        loaded.root.scale.setScalar(actor.scale);

        syncActorUniforms(
          loaded.uniforms,
          actor.materialTweaks,
          actor.materialTweaks.hairDyeOverride
        );

        const partVis = new Map(actor.parts.map((p) => [p.id, p.visible]));
        for (const m of loaded.meshes) {
          m.mesh.visible = partVis.get(m.id) ?? true;
          m.mesh.material = overrideMat ?? m.originalMaterial;
        }

        // Load or clear pose clip
        const desiredPoseKey = actor.poseClipPath
          ? `${actor.poseClipPath}|${actor.poseDir ?? ""}`
          : null;
        if (desiredPoseKey !== rt.poseKey && assetServerUrl) {
          rt.poseKey = desiredPoseKey;
          loaded.mixer.stopAllAction();
          rt.action = null;
          if (actor.poseClipPath && desiredPoseKey) {
            const clipPath = actor.poseClipPath;
            void loadOw2AnimClip(
              assetServerUrl,
              clipPath,
              actor.poseName,
              actor.entityPath,
              actor.poseDir ?? null
            )
              .then((clip) => {
                const currRt = runtimesRef.current.get(actor.id);
                if (!currRt?.loaded || currRt.poseKey !== desiredPoseKey) return;
                if (clip.tracks.length === 0) {
                  finalizeActorPoseLoad(actor, currRt, null, setActorClothStats);
                  return;
                }
                const action = currRt.loaded.mixer.clipAction(clip);
                action.reset();
                action.setLoop(THREE.LoopRepeat, Infinity);
                action.clampWhenFinished = false;
                action.play();
                finalizeActorPoseLoad(actor, currRt, action, setActorClothStats);
              })
              .catch(() => {});
          } else {
            finalizeActorPoseLoad(actor, rt, null, setActorClothStats);
          }
        }
      }
    }
  }, [
    actors,
    activeActorId,
    shadingMode,
    assetServerUrl,
    setActorParts,
    setActorRigMetadata,
    setActorClothStats,
  ]);

  // React to Cloth & Hair simulation setting changes
  useEffect(() => {
    const state = useWintonStore.getState();
    for (const [id, rt] of runtimesRef.current.entries()) {
      if (!rt.cloth) continue;
      if (!clothSim.enabled) {
        rt.cloth.restoreRestPose();
        setActorClothStats(id, { ...rt.cloth.stats });
      } else {
        setActorClothStats(id, rt.cloth.settlePose(state.clothSim));
      }
    }
  }, [
    clothSim.enabled,
    clothSim.solveCloth,
    clothSim.solveHair,
    clothSim.overrideClipCloth,
    clothSim.livePhysics,
    clothSim.collisionMargin,
    clothSim.gravity,
    clothSim.stiffness,
    clothSim.preset,
    setActorClothStats,
  ]);

  useEffect(() => {
    const rt = runtimesRef.current.get(activeActorId);
    const st = useWintonStore.getState();
    if (rt?.action) {
      const dur = rt.action.getClip().duration || 0;
      const cur = dur > 0 ? rt.action.time % dur : 0;
      st.setClipTiming(cur, dur);
    } else {
      st.setClipTiming(0, 0);
    }
  }, [activeActorId]);

  useEffect(() => {
    syncGizmoAttachmentRef.current();
  }, [
    actors,
    activeActorId,
    transformMode,
    poseMode,
    selectedRigHandleId,
    selectedBoneName,
    actorRigHandles,
  ]);

  return (
    <div
      data-winton-viewport="true"
      className="relative h-full w-full select-none touch-none overflow-hidden"
    >
      <div ref={hostRef} className="h-full w-full select-none touch-none" />

      {loadingLabel && (
        <div
          style={{ "--winton-grad-angle": "112deg", "--winton-grad-s1": "18%", "--winton-grad-s2": "60%", "--winton-grad-s3": "106%" } as React.CSSProperties}
          className="winton-glass pointer-events-none fixed bottom-10 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-1.5 text-xs text-white"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />
          {loadingLabel}
        </div>
      )}

      {loadError && (
        <div className="pointer-events-none fixed bottom-10 left-1/2 z-30 -translate-x-1/2 rounded-full border border-rose-400/40 bg-rose-950/80 px-4 py-1.5 text-xs text-rose-200">
          {loadError}
        </div>
      )}

      {poseMode && hoveredRigHandleLabel && (
        <div
          style={{ "--winton-grad-angle": "112deg", "--winton-grad-s1": "18%", "--winton-grad-s2": "60%", "--winton-grad-s3": "106%" } as React.CSSProperties}
          className="winton-glass pointer-events-none fixed bottom-10 left-1/2 z-20 -translate-x-1/2 rounded-full px-3.5 py-1 text-[11px] font-medium text-zinc-100"
        >
          {hoveredRigHandleLabel} · Drag to move or press R to rotate
        </div>
      )}
    </div>
  );
});
