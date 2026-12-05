import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { uniform } from "three/tsl";
import type {
  SceneCameraObject,
  SceneGroup,
  SceneLightObject,
  SceneLightType,
  SelectedSceneObject,
} from "../types";

export interface SceneObjects3dController {
  sync: (
    lights: SceneLightObject[],
    cameras: SceneCameraObject[],
    groups: SceneGroup[],
    selected: SelectedSceneObject | null
  ) => void;
  getAnchor: (kind: "light" | "camera", id: string) => THREE.Group | null;
  getHitMeshes: () => THREE.Object3D[];
  refreshTransform: (kind: "light" | "camera", id: string) => void;
  dispose: () => void;
}

interface LightRuntime {
  id: string;
  lightType: SceneLightType;
  shapeSignature: string;
  anchorGroup: THREE.Group;
  targetObj: THREE.Object3D;
  lightNode: THREE.Light;
  gizmoGroup: THREE.Group;
  shapeHolder: THREE.Group;
  shapeLines: THREE.LineSegments;
  shapeMat: THREE.LineBasicMaterial;
  bulbMat: MeshBasicNodeMaterial;
  bulbColorUniform: { value: THREE.Color };
  hitMesh: THREE.Mesh;
  aimLine: THREE.Line;
  aimLineGeo: THREE.BufferGeometry;
  aimLineMat: THREE.LineBasicMaterial;
}

interface CameraRuntime {
  id: string;
  shapeSignature: string;
  anchorGroup: THREE.Group;
  frustumHolder: THREE.Group;
  frustumLines: THREE.LineSegments;
  lineMat: THREE.LineBasicMaterial;
  bodyMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  targetPos: THREE.Vector3;
  dutchRollDeg: number;
}

function groupIsVisible(groups: SceneGroup[], groupId: string | null): boolean {
  if (!groupId) return true;
  const g = groups.find((entry) => entry.id === groupId);
  return g ? g.visible : true;
}

function buildLightNode(type: SceneLightType): THREE.Light {
  switch (type) {
    case "spot":
      return new THREE.SpotLight("#ffffff", 3, 12, Math.PI / 4, 0.45, 2);
    case "sun":
      return new THREE.DirectionalLight("#ffffff", 2.4);
    case "area":
      return new THREE.SpotLight("#ffffff", 4, 14, Math.PI / 2.25, 0.95, 1.4);
    case "point":
    default:
      return new THREE.PointLight("#ffffff", 3, 12, 2);
  }
}

function buildLightShapeGeometry(light: SceneLightObject): THREE.BufferGeometry {
  const pts: number[] = [];
  const pushSeg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    pts.push(ax, ay, az, bx, by, bz);
  };

  if (light.lightType === "point") {
    const r = 0.22;
    const segs = 24;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      pushSeg(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r);
      pushSeg(Math.cos(a0) * r, Math.sin(a0) * r, 0, Math.cos(a1) * r, Math.sin(a1) * r, 0);
    }
  } else if (light.lightType === "spot") {
    const len = 0.68;
    const radius = Math.tan(THREE.MathUtils.degToRad(Math.max(5, Math.min(80, light.angleDeg)))) * len;
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = Math.cos(a0) * radius;
      const y0 = Math.sin(a0) * radius;
      const x1 = Math.cos(a1) * radius;
      const y1 = Math.sin(a1) * radius;
      pushSeg(x0, y0, len, x1, y1, len);
      if (i % 5 === 0) pushSeg(0, 0, 0, x0, y0, len);
    }
  } else if (light.lightType === "sun") {
    const r = 0.2;
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      pushSeg(Math.cos(a0) * r, Math.sin(a0) * r, 0, Math.cos(a1) * r, Math.sin(a1) * r, 0);
      if (i % 5 === 0) {
        const rx = Math.cos(a0) * r;
        const ry = Math.sin(a0) * r;
        pushSeg(rx, ry, 0, rx, ry, 0.55);
      }
    }
    pushSeg(0, 0, 0, 0, 0, 0.7);
  } else {
    const hw = Math.max(0.15, light.width * 0.25);
    const hh = Math.max(0.15, light.height * 0.25);
    pushSeg(-hw, -hh, 0, hw, -hh, 0);
    pushSeg(hw, -hh, 0, hw, hh, 0);
    pushSeg(hw, hh, 0, -hw, hh, 0);
    pushSeg(-hw, hh, 0, -hw, -hh, 0);
    pushSeg(-hw, -hh, 0, hw, hh, 0);
    pushSeg(-hw, hh, 0, hw, -hh, 0);
    pushSeg(0, 0, 0, 0, 0, 0.55);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function buildCameraFrustumGeometry(cam: SceneCameraObject): THREE.BufferGeometry {
  const pts: number[] = [];
  const pushSeg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    pts.push(ax, ay, az, bx, by, bz);
  };

  const depth = 0.54;
  const halfH =
    cam.projection === "ortho"
      ? 0.28
      : THREE.MathUtils.clamp((22 / Math.max(12, cam.focalLengthMm)) * 0.42, 0.1, 0.55);
  const halfW = halfH * 1.45;

  // Frustum pyramid pointing forward along +Z
  pushSeg(0, 0, 0, -halfW, -halfH, depth);
  pushSeg(0, 0, 0, halfW, -halfH, depth);
  pushSeg(0, 0, 0, halfW, halfH, depth);
  pushSeg(0, 0, 0, -halfW, halfH, depth);

  pushSeg(-halfW, -halfH, depth, halfW, -halfH, depth);
  pushSeg(halfW, -halfH, depth, halfW, halfH, depth);
  pushSeg(halfW, halfH, depth, -halfW, halfH, depth);
  pushSeg(-halfW, halfH, depth, -halfW, -halfH, depth);

  // Blender-style top orientation triangle
  const triY0 = halfH + 0.04;
  const triY1 = halfH + 0.2;
  const triHalfW = halfW * 0.45;
  pushSeg(-triHalfW, triY0, depth, triHalfW, triY0, depth);
  pushSeg(triHalfW, triY0, depth, 0, triY1, depth);
  pushSeg(0, triY1, depth, -triHalfW, triY0, depth);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

/**
 * Manages 3D Blender-style lights, camera frustums, picking targets, and TransformControls anchors.
 */
export function createSceneObjects3dController(scene: THREE.Scene): SceneObjects3dController {
  const root = new THREE.Group();
  root.name = "Winton_SceneObjects";
  scene.add(root);

  const sharedBulbGeo = new THREE.SphereGeometry(0.085, 14, 10);
  const sharedCamBodyGeo = new THREE.BoxGeometry(0.16, 0.12, 0.22);
  const sharedHitGeo = new THREE.SphereGeometry(0.24, 12, 10);
  const hitMat = new MeshBasicNodeMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  const lightsMap = new Map<string, LightRuntime>();
  const camerasMap = new Map<string, CameraRuntime>();
  const tmpColor = new THREE.Color();

  const updateLightAimGeometry = (rt: LightRuntime) => {
    const pos = rt.aimLineGeo.getAttribute("position") as THREE.BufferAttribute;
    pos.setXYZ(0, rt.anchorGroup.position.x, rt.anchorGroup.position.y, rt.anchorGroup.position.z);
    pos.setXYZ(1, rt.targetObj.position.x, rt.targetObj.position.y, rt.targetObj.position.z);
    pos.needsUpdate = true;
    rt.aimLineGeo.computeBoundingSphere();
    rt.shapeHolder.lookAt(rt.targetObj.position);
  };

  const applyLightTypeNode = (rt: LightRuntime, light: SceneLightObject) => {
    if (rt.lightNode.parent) rt.lightNode.parent.remove(rt.lightNode);
    rt.lightNode.dispose();
    const nextNode = buildLightNode(light.lightType);
    nextNode.name = `Winton_SceneLight_${light.id}`;
    if (nextNode instanceof THREE.SpotLight || nextNode instanceof THREE.DirectionalLight) {
      nextNode.target = rt.targetObj;
    }
    rt.anchorGroup.add(nextNode);
    rt.lightNode = nextNode;
    rt.lightType = light.lightType;
  };

  const createLightRuntime = (light: SceneLightObject): LightRuntime => {
    const anchorGroup = new THREE.Group();
    anchorGroup.name = `Winton_SceneLightAnchor_${light.id}`;
    anchorGroup.position.set(...light.position);
    root.add(anchorGroup);

    const targetObj = new THREE.Object3D();
    targetObj.name = `Winton_SceneLightTarget_${light.id}`;
    targetObj.position.set(...light.target);
    root.add(targetObj);

    const lightNode = buildLightNode(light.lightType);
    lightNode.name = `Winton_SceneLight_${light.id}`;
    if (lightNode instanceof THREE.SpotLight || lightNode instanceof THREE.DirectionalLight) {
      lightNode.target = targetObj;
    }
    anchorGroup.add(lightNode);

    const gizmoGroup = new THREE.Group();
    gizmoGroup.name = `Winton_SceneLightGizmo_${light.id}`;
    anchorGroup.add(gizmoGroup);

    const bulbColorUniform = uniform(new THREE.Color(light.color));
    const bulbMat = new MeshBasicNodeMaterial();
    bulbMat.colorNode = bulbColorUniform;
    const bulbMesh = new THREE.Mesh(sharedBulbGeo, bulbMat);
    gizmoGroup.add(bulbMesh);

    const hitMesh = new THREE.Mesh(sharedHitGeo, hitMat);
    hitMesh.userData = { sceneObjectKind: "light", sceneObjectId: light.id };
    gizmoGroup.add(hitMesh);

    const shapeHolder = new THREE.Group();
    gizmoGroup.add(shapeHolder);

    const shapeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(light.color),
      transparent: true,
      opacity: 0.78,
    });
    const shapeGeo = buildLightShapeGeometry(light);
    const shapeLines = new THREE.LineSegments(shapeGeo, shapeMat);
    shapeHolder.add(shapeLines);

    const aimLineGeo = new THREE.BufferGeometry();
    aimLineGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([...light.position, ...light.target], 3)
    );
    const aimLineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(light.color),
      transparent: true,
      opacity: 0.45,
    });
    const aimLine = new THREE.Line(aimLineGeo, aimLineMat);
    aimLine.frustumCulled = false;
    root.add(aimLine);

    return {
      id: light.id,
      lightType: light.lightType,
      shapeSignature: "",
      anchorGroup,
      targetObj,
      lightNode,
      gizmoGroup,
      shapeHolder,
      shapeLines,
      shapeMat,
      bulbMat,
      bulbColorUniform,
      hitMesh,
      aimLine,
      aimLineGeo,
      aimLineMat,
    };
  };

  const createCameraRuntime = (cam: SceneCameraObject): CameraRuntime => {
    const anchorGroup = new THREE.Group();
    anchorGroup.name = `Winton_SceneCamAnchor_${cam.id}`;
    anchorGroup.position.set(...cam.position);
    root.add(anchorGroup);

    const frustumHolder = new THREE.Group();
    anchorGroup.add(frustumHolder);

    const lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color("#94a3b8"),
      transparent: true,
      opacity: 0.85,
    });
    const frustumGeo = buildCameraFrustumGeometry(cam);
    const frustumLines = new THREE.LineSegments(frustumGeo, lineMat);
    frustumHolder.add(frustumLines);

    const bodyMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#1e293b"),
      wireframe: true,
    });
    const bodyMesh = new THREE.Mesh(sharedCamBodyGeo, bodyMat);
    bodyMesh.position.z = -0.11;
    frustumHolder.add(bodyMesh);

    const hitMesh = new THREE.Mesh(sharedHitGeo, hitMat);
    hitMesh.userData = { sceneObjectKind: "camera", sceneObjectId: cam.id };
    anchorGroup.add(hitMesh);

    return {
      id: cam.id,
      shapeSignature: "",
      anchorGroup,
      frustumHolder,
      frustumLines,
      lineMat,
      bodyMesh,
      hitMesh,
      targetPos: new THREE.Vector3(...cam.target),
      dutchRollDeg: cam.dutchRollDeg,
    };
  };

  const orientCameraRuntime = (rt: CameraRuntime) => {
    rt.anchorGroup.lookAt(rt.targetPos);
    rt.frustumHolder.rotation.set(0, 0, THREE.MathUtils.degToRad(rt.dutchRollDeg));
  };

  const disposeLightRuntime = (rt: LightRuntime) => {
    rt.anchorGroup.removeFromParent();
    rt.targetObj.removeFromParent();
    rt.aimLine.removeFromParent();
    rt.lightNode.dispose();
    rt.shapeLines.geometry.dispose();
    rt.shapeMat.dispose();
    rt.bulbMat.dispose();
    rt.aimLineGeo.dispose();
    rt.aimLineMat.dispose();
  };

  const disposeCameraRuntime = (rt: CameraRuntime) => {
    rt.anchorGroup.removeFromParent();
    rt.frustumLines.geometry.dispose();
    rt.lineMat.dispose();
    (rt.bodyMesh.material as THREE.Material).dispose();
  };

  return {
    sync(lights, cameras, groups, selected) {
      const liveLightIds = new Set(lights.map((l) => l.id));
      for (const [id, rt] of lightsMap.entries()) {
        if (!liveLightIds.has(id)) {
          disposeLightRuntime(rt);
          lightsMap.delete(id);
        }
      }

      for (const light of lights) {
        let rt = lightsMap.get(light.id);
        if (!rt) {
          rt = createLightRuntime(light);
          lightsMap.set(light.id, rt);
        }
        if (rt.lightType !== light.lightType) {
          applyLightTypeNode(rt, light);
        }

        const shapeSig = `${light.lightType}|${light.angleDeg.toFixed(1)}|${light.width.toFixed(
          2
        )}|${light.height.toFixed(2)}`;
        if (rt.shapeSignature !== shapeSig) {
          rt.shapeSignature = shapeSig;
          rt.shapeLines.geometry.dispose();
          rt.shapeLines.geometry = buildLightShapeGeometry(light);
        }

        const isVisible = light.visible && groupIsVisible(groups, light.groupId);
        const isSelected = selected?.kind === "light" && selected.id === light.id;

        rt.anchorGroup.position.set(...light.position);
        rt.targetObj.position.set(...light.target);
        rt.lightNode.visible = isVisible;
        rt.gizmoGroup.visible = light.showGizmo && groupIsVisible(groups, light.groupId);
        rt.aimLine.visible =
          rt.gizmoGroup.visible && light.lightType !== "point";

        tmpColor.set(light.color);
        rt.lightNode.color.copy(tmpColor);
        if (light.lightType === "area") {
          const areaFactor = Math.max(0.45, Math.sqrt(Math.max(0.1, light.width * light.height)));
          rt.lightNode.intensity = light.intensity * areaFactor;
        } else {
          rt.lightNode.intensity = light.intensity;
        }

        if (rt.lightNode instanceof THREE.PointLight) {
          rt.lightNode.distance = light.distance;
          rt.lightNode.decay = light.decay;
          rt.lightNode.castShadow = light.castShadow;
        } else if (rt.lightNode instanceof THREE.SpotLight) {
          rt.lightNode.distance = light.distance;
          rt.lightNode.decay = light.lightType === "area" ? 1.4 : light.decay;
          rt.lightNode.angle =
            light.lightType === "area"
              ? Math.PI / 2.25
              : THREE.MathUtils.degToRad(THREE.MathUtils.clamp(light.angleDeg, 5, 85));
          rt.lightNode.penumbra = light.lightType === "area" ? 0.95 : light.penumbra;
          rt.lightNode.castShadow = light.castShadow;
        } else if (rt.lightNode instanceof THREE.DirectionalLight) {
          rt.lightNode.castShadow = light.castShadow;
        }

        rt.bulbColorUniform.value.copy(tmpColor).multiplyScalar(isVisible ? 1.4 : 0.35);
        rt.shapeMat.color.set(isSelected ? "#38bdf8" : light.color);
        rt.shapeMat.opacity = isSelected ? 0.98 : isVisible ? 0.65 : 0.25;
        rt.aimLineMat.color.set(isSelected ? "#38bdf8" : light.color);
        rt.aimLineMat.opacity = isSelected ? 0.8 : 0.4;
        updateLightAimGeometry(rt);
      }

      const liveCamIds = new Set(cameras.map((c) => c.id));
      for (const [id, rt] of camerasMap.entries()) {
        if (!liveCamIds.has(id)) {
          disposeCameraRuntime(rt);
          camerasMap.delete(id);
        }
      }

      for (const cam of cameras) {
        let rt = camerasMap.get(cam.id);
        if (!rt) {
          rt = createCameraRuntime(cam);
          camerasMap.set(cam.id, rt);
        }
        const shapeSig = `${cam.projection}|${cam.focalLengthMm.toFixed(1)}`;
        if (rt.shapeSignature !== shapeSig) {
          rt.shapeSignature = shapeSig;
          rt.frustumLines.geometry.dispose();
          rt.frustumLines.geometry = buildCameraFrustumGeometry(cam);
        }

        const isVisible = cam.visible && cam.showGizmo && groupIsVisible(groups, cam.groupId);
        const isSelected = selected?.kind === "camera" && selected.id === cam.id;

        rt.anchorGroup.visible = isVisible;
        rt.anchorGroup.position.set(...cam.position);
        rt.targetPos.set(...cam.target);
        rt.dutchRollDeg = cam.dutchRollDeg;
        rt.lineMat.color.set(isSelected ? "#38bdf8" : "#cbd5e1");
        rt.lineMat.opacity = isSelected ? 1 : 0.72;
        orientCameraRuntime(rt);
      }
    },

    getAnchor(kind, id) {
      if (kind === "light") return lightsMap.get(id)?.anchorGroup ?? null;
      return camerasMap.get(id)?.anchorGroup ?? null;
    },

    getHitMeshes() {
      const out: THREE.Object3D[] = [];
      for (const rt of lightsMap.values()) {
        if (rt.gizmoGroup.visible) out.push(rt.hitMesh);
      }
      for (const rt of camerasMap.values()) {
        if (rt.anchorGroup.visible) out.push(rt.hitMesh);
      }
      return out;
    },

    refreshTransform(kind, id) {
      if (kind === "light") {
        const rt = lightsMap.get(id);
        if (rt) updateLightAimGeometry(rt);
      } else {
        const rt = camerasMap.get(id);
        if (rt) orientCameraRuntime(rt);
      }
    },

    dispose() {
      for (const rt of lightsMap.values()) disposeLightRuntime(rt);
      for (const rt of camerasMap.values()) disposeCameraRuntime(rt);
      lightsMap.clear();
      camerasMap.clear();
      sharedBulbGeo.dispose();
      sharedCamBodyGeo.dispose();
      sharedHitGeo.dispose();
      hitMat.dispose();
      root.removeFromParent();
    },
  };
}
