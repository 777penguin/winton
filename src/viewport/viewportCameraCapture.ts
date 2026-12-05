import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { WebGPURenderer } from "three/webgpu";
import { saveStudioCapture } from "../host/desktopHost";
import { usePostFxStore } from "../stores/usePostFxStore";
import { useWintonStore } from "../stores/useWintonStore";
import {
  parseAspectRatio,
  type ControlSettings,
  type ExportSettings,
  type ToneMappingMode,
  type VideoSettings,
} from "../types";
import type { PostProcessingController } from "./postProcessing";
import type { StudioStageController } from "./stageLighting";

const _tiltFwd = new THREE.Vector3();
const _tiltQ = new THREE.Quaternion();

export function focalLengthToFovDeg(mm: number): number {
  return (2 * Math.atan(24 / (2 * Math.max(10, mm))) * 180) / Math.PI;
}

export function applyDutchTilt(
  cam: THREE.PerspectiveCamera | THREE.OrthographicCamera,
  target: THREE.Vector3,
  tiltDeg: number
) {
  if (Math.abs(tiltDeg) <= 0.01) return;
  _tiltFwd.subVectors(target, cam.position);
  if (_tiltFwd.lengthSq() < 1e-8) return;
  _tiltFwd.normalize();
  _tiltQ.setFromAxisAngle(_tiltFwd, THREE.MathUtils.degToRad(tiltDeg));
  cam.quaternion.premultiply(_tiltQ);
  cam.updateMatrixWorld();
}

export function updateOrthoFrustum(
  ortho: THREE.OrthographicCamera,
  halfH: number,
  aspect: number
) {
  const safeHalf = Math.max(0.08, halfH);
  ortho.left = -safeHalf * aspect;
  ortho.right = safeHalf * aspect;
  ortho.top = safeHalf;
  ortho.bottom = -safeHalf;
  ortho.updateProjectionMatrix();
}

export function resolveToneMapping(mode: ToneMappingMode): THREE.ToneMapping {
  if (mode === "agx") return THREE.AgXToneMapping;
  if (mode === "neutral") return THREE.NeutralToneMapping;
  if (mode === "reinhard") return THREE.ReinhardToneMapping;
  return THREE.ACESFilmicToneMapping;
}

export function applyViewportPreferences(
  renderer: WebGPURenderer | null,
  scene: THREE.Scene | null,
  controls: OrbitControls | null,
  grid: THREE.GridHelper | null,
  video: VideoSettings,
  ctrl: ControlSettings
) {
  if (grid) grid.visible = video.showGrid;
  if (scene) scene.environmentIntensity = video.envIntensity;

  if (renderer) {
    renderer.setPixelRatio(
      Math.max(0.5, Math.min(2.5, (window.devicePixelRatio || 1) * video.resolutionScale))
    );
    renderer.toneMapping = resolveToneMapping(video.toneMapping);
    renderer.toneMappingExposure = video.exposure;
  }

  if (controls) {
    controls.rotateSpeed = ctrl.orbitSpeed;
    controls.panSpeed = ctrl.panSpeed;
    controls.zoomSpeed = (ctrl.invertZoom ? -1 : 1) * ctrl.zoomSpeed;
    controls.enableDamping = ctrl.enableDamping;
    controls.dampingFactor = ctrl.dampingFactor;
    if (ctrl.navigationPreset === "blender") {
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      };
    } else if (ctrl.navigationPreset === "maya") {
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.DOLLY,
      };
    } else {
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
    }
  }
}

export interface ActorFocusBounds {
  minY: number;
  maxY: number;
  height: number;
  cx: number;
  cz: number;
}

export function computeCameraPresetPose(
  preset: string,
  bounds: ActorFocusBounds,
  perspFovDeg: number
): { toPos: THREE.Vector3; toTarget: THREE.Vector3; toHalfH: number } {
  const { minY, height, cx, cz } = bounds;
  const halfFovTan = Math.max(0.08, Math.tan(THREE.MathUtils.degToRad(perspFovDeg * 0.5)));
  const fitFullDist = (height * 0.62) / halfFovTan;

  const toTarget = new THREE.Vector3(cx, minY + height * 0.52, cz);
  const toPos = new THREE.Vector3(
    cx + fitFullDist * 0.44,
    minY + height * 0.68,
    cz + fitFullDist * 0.88
  );
  let toHalfH = height * 0.62;

  if (preset === "front") {
    toPos.set(cx, minY + height * 0.54, cz + fitFullDist);
  } else if (preset === "side") {
    toPos.set(cx + fitFullDist, minY + height * 0.54, cz);
  } else if (preset === "back") {
    toPos.set(cx, minY + height * 0.54, cz - fitFullDist);
  } else if (preset === "top") {
    toPos.set(cx, minY + height * 0.54 + fitFullDist * 1.15, cz + 0.18);
  } else if (preset === "full") {
    toTarget.set(cx, minY + height * 0.49, cz);
    toPos.set(cx + fitFullDist * 0.24, minY + height * 0.55, cz + fitFullDist * 0.96);
    toHalfH = height * 0.58;
  } else if (preset === "portrait") {
    const d = (height * 0.34) / halfFovTan;
    toTarget.set(cx, minY + height * 0.68, cz);
    toPos.set(cx + d * 0.26, minY + height * 0.72, cz + d * 0.94);
    toHalfH = height * 0.34;
  } else if (preset === "headshot") {
    const d = (height * 0.16) / halfFovTan;
    toTarget.set(cx, minY + height * 0.86, cz);
    toPos.set(cx + d * 0.18, minY + height * 0.87, cz + d * 0.96);
    toHalfH = height * 0.16;
  } else if (preset === "low") {
    const d = (height * 0.58) / halfFovTan;
    toTarget.set(cx, minY + height * 0.58, cz);
    toPos.set(cx - d * 0.34, minY + height * 0.2, cz + d * 0.88);
    toHalfH = height * 0.58;
  }

  return { toPos, toTarget, toHalfH };
}

export interface StudioCaptureContext {
  opts: ExportSettings;
  renderer: WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  perspCam: THREE.PerspectiveCamera;
  orthoCam: THREE.OrthographicCamera;
  controls: OrbitControls;
  host: HTMLDivElement;
  grid: THREE.GridHelper | null;
  tc: TransformControls | null;
  highlightMesh: THREE.Mesh | null;
  rigGroups: THREE.Group[];
  stage: StudioStageController | null;
  postFx?: PostProcessingController | null;
  onCapturingChange?: (active: boolean) => void;
}

export function captureStudioFrame(ctx: StudioCaptureContext): void {
  const {
    opts,
    renderer,
    scene,
    camera,
    perspCam,
    orthoCam,
    controls,
    host,
    grid,
    tc,
    highlightMesh,
    rigGroups,
    stage,
    postFx,
    onCapturingChange,
  } = ctx;

  const st = useWintonStore.getState();
  st.setCaptureStatus(true, "Rendering studio frame...");
  onCapturingChange?.(true);

  const srcW = Math.max(1, host.clientWidth);
  const srcH = Math.max(1, host.clientHeight);
  const srcAspect = srcW / srcH;
  const forcedAspect = st.cameraOptics.matchCaptureAspect
    ? parseAspectRatio(st.cameraOptics.aspectRatio)
    : null;
  const dpr = window.devicePixelRatio || 1;
  const curDpr = Math.max(0.5, Math.min(2.5, dpr * st.config.video.resolutionScale));

  let targetW = Math.min(4096, Math.round(srcW * curDpr));
  let targetH = Math.min(4096, Math.round(srcH * curDpr));
  if (opts.resolution !== "viewport") {
    const longEdge =
      opts.resolution === "8k"
        ? 4096
        : opts.resolution === "4k"
          ? 3840
          : opts.resolution === "1440p"
            ? 2560
            : 1920;
    const a = forcedAspect ?? srcAspect;
    if (a >= 1) {
      targetW = longEdge;
      targetH = Math.max(1, Math.round(longEdge / a));
    } else {
      targetH = longEdge;
      targetW = Math.max(1, Math.round(longEdge * a));
    }
  } else if (forcedAspect !== null) {
    if (srcAspect > forcedAspect) {
      targetW = Math.max(1, Math.round(targetH * forcedAspect));
    } else {
      targetH = Math.max(1, Math.round(targetW / forcedAspect));
    }
  }

  const prevBg = scene.background;
  const prevGridVis = grid ? grid.visible : false;
  const tcHelper = tc ? tc.getHelper() : null;
  const prevTcVis = tcHelper ? tcHelper.visible : false;
  const prevHighlightVis = highlightMesh ? highlightMesh.visible : false;
  if (highlightMesh) highlightMesh.visible = false;

  const rigVisStates = rigGroups.map((group) => {
    const vis = group.visible;
    group.visible = false;
    return { group, vis };
  });

  const prevPerspAspect = perspCam.aspect;
  const prevOrthoHalfH = orthoCam.top;

  const useTransparent = opts.transparentBg && opts.format !== "jpg";
  const restoreStage = stage?.beginCapture(useTransparent);
  if (tcHelper) tcHelper.visible = false;
  if (useTransparent) {
    scene.background = null;
    renderer.setClearAlpha(0);
    if (grid) grid.visible = false;
  }

  const restoreViewport = () => {
    scene.background = prevBg;
    renderer.setClearAlpha(1);
    if (grid) grid.visible = prevGridVis;
    restoreStage?.();
    if (tcHelper) tcHelper.visible = prevTcVis;
    if (highlightMesh) highlightMesh.visible = prevHighlightVis;
    for (const item of rigVisStates) {
      item.group.visible = item.vis;
    }
    renderer.setPixelRatio(curDpr);
    renderer.setSize(srcW, srcH, false);
    perspCam.aspect = prevPerspAspect;
    perspCam.updateProjectionMatrix();
    updateOrthoFrustum(orthoCam, prevOrthoHalfH, srcAspect);
    camera.up.set(0, 1, 0);
    controls.update();
    applyDutchTilt(camera, controls.target, useWintonStore.getState().cameraOptics.dutchTiltDeg);
    const fxSettings = usePostFxStore.getState().settings;
    if (postFx && postFx.isActive(fxSettings)) {
      postFx.render(
        camera,
        fxSettings,
        camera.position.distanceTo(controls.target),
        performance.now() * 0.001
      );
    } else {
      renderer.render(scene, camera);
    }
  };

  const outCanvas = document.createElement("canvas");
  outCanvas.width = targetW;
  outCanvas.height = targetH;
  const ctx2d = outCanvas.getContext("2d");

  let capturedOk = false;
  try {
    const capAspect = targetW / targetH;
    renderer.setPixelRatio(1);
    renderer.setSize(targetW, targetH, false);
    if (camera === perspCam) {
      perspCam.aspect = capAspect;
      perspCam.updateProjectionMatrix();
    } else {
      updateOrthoFrustum(orthoCam, prevOrthoHalfH, capAspect);
    }
    camera.up.set(0, 1, 0);
    controls.update();
    applyDutchTilt(camera, controls.target, st.cameraOptics.dutchTiltDeg);
    const fxSettings = usePostFxStore.getState().settings;
    if (!useTransparent && postFx && postFx.isActive(fxSettings)) {
      postFx.render(
        camera,
        fxSettings,
        camera.position.distanceTo(controls.target),
        performance.now() * 0.001
      );
    } else {
      renderer.render(scene, camera);
    }

    if (!ctx2d) {
      throw new Error("2D snapshot canvas context is unavailable.");
    }
    ctx2d.clearRect(0, 0, targetW, targetH);
    ctx2d.drawImage(renderer.domElement, 0, 0, targetW, targetH);
    capturedOk = true;
  } catch (err) {
    useWintonStore
      .getState()
      .setCaptureStatus(
        false,
        `Capture failed: ${err instanceof Error ? err.message : String(err)}`
      );
  } finally {
    restoreViewport();
    onCapturingChange?.(false);
  }

  if (!capturedOk) return;

  const mime =
    opts.format === "webp"
      ? "image/webp"
      : opts.format === "jpg"
        ? "image/jpeg"
        : "image/png";
  const q = opts.format === "png" ? undefined : Math.max(0.1, Math.min(1, opts.quality / 100));

  void (async () => {
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob((b) => resolve(b), mime, q)
      );
      if (!blob) {
        useWintonStore.getState().setCaptureStatus(false, "Capture failed: empty image buffer.");
        return;
      }
      const ab = await blob.arrayBuffer();
      const actor = st.actors.find((a) => a.id === st.activeActorId) ?? st.actors[0];
      const clean = (s: string) =>
        s
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, "-")
          .replace(/^-+|-+$/g, "") || "shot";
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const baseName = (opts.filenameTemplate || "{hero}_{skin}_{pose}_{timestamp}")
        .replace("{hero}", clean(actor?.heroName ?? "winton"))
        .replace("{skin}", clean(actor?.skinName ?? "skin"))
        .replace("{pose}", clean(actor?.poseName ?? "pose"))
        .replace("{timestamp}", ts);
      const filename = `${baseName}.${opts.format}`;
      const saved = await saveStudioCapture(
        new Uint8Array(ab),
        filename,
        opts.format,
        opts.outputDir
      );
      if (saved) {
        useWintonStore
          .getState()
          .setCaptureStatus(false, `Saved ${targetW}×${targetH} capture → ${saved}`);
      } else {
        useWintonStore.getState().setCaptureStatus(false, "Capture cancelled.");
      }
    } catch (err) {
      useWintonStore
        .getState()
        .setCaptureStatus(
          false,
          `Save error: ${err instanceof Error ? err.message : String(err)}`
        );
    }
  })();
}

export function captureAutoThumbnail(
  srcCanvas: HTMLCanvasElement,
  assetServerUrl: string,
  root: string,
  key: string
): void {
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  if (sw <= 0 || sh <= 0) return;

  const cropSize = Math.min(sw, sh) * 0.72;
  const sx = Math.max(0, (sw - cropSize) * 0.5);
  const sy = Math.max(0, (sh - cropSize) * 0.36);
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = 160;
  thumbCanvas.height = 160;
  const ctx = thumbCanvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#0b0f17";
  ctx.fillRect(0, 0, 160, 160);
  ctx.drawImage(srcCanvas, sx, sy, cropSize, cropSize, 0, 0, 160, 160);
  const postUrl = `${assetServerUrl}/api/thumb?root=${encodeURIComponent(
    root
  )}&key=${encodeURIComponent(key)}`;
  thumbCanvas.toBlob((blob) => {
    if (!blob) return;
    void fetch(postUrl, {
      method: "POST",
      headers: { "Content-Type": "image/png" },
      body: blob,
    })
      .then((r) => {
        if (r.ok) useWintonStore.getState().bumpThumbRevision();
      })
      .catch(() => {});
  }, "image/png");
}
