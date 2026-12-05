import * as THREE from "three";
import {
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  PMREMGenerator,
  WebGPURenderer,
} from "three/webgpu";
import {
  abs,
  clamp,
  color,
  cos,
  dot,
  exp,
  float,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
} from "three/tsl";
import { findHdriPreset } from "../theme/stagePresets";
import type {
  HdriPresetId,
  LightSlotId,
  StageFloorStyle,
  StageLightingSettings,
  StudioLightConfig,
} from "../types";

export interface StudioStageController {
  initEnvironment(renderer: WebGPURenderer): void;
  applySettings(
    settings: StageLightingSettings,
    selectedLightSlot: LightSlotId,
    showPedestal: boolean,
    envIntensity: number
  ): void;
  tick(elapsedSec: number, animated: boolean): void;
  getGizmoPickTargets(): THREE.Object3D[];
  beginCapture(transparentBg: boolean): () => void;
  dispose(): void;
}

const LIGHT_SLOTS: readonly LightSlotId[] = ["key", "fill", "rim", "accent"];
const TARGET_Y = 1.0;

function computeLightWorldPosition(
  light: StudioLightConfig,
  rigRotationDeg: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(light.azimuthDeg + rigRotationDeg);
  const el = THREE.MathUtils.degToRad(light.elevationDeg);
  const dist = Math.max(0.5, light.distance);
  const cosEl = Math.cos(el);
  out.set(
    dist * cosEl * Math.sin(az),
    TARGET_Y + dist * Math.sin(el),
    dist * cosEl * Math.cos(az)
  );
  return out;
}

function createBackdropDome(scene: THREE.Scene) {
  const uCenterColor = uniform(new THREE.Color("#e6f2fc"));
  const uMidColor = uniform(new THREE.Color("#78a4cf"));
  const uOuterColor = uniform(new THREE.Color("#243b5e"));
  const uHaloStrength = uniform(0.95);
  const uBeamStrength = uniform(0.72);
  const uStripeStrength = uniform(0.42);
  const uVignette = uniform(0.16);
  const uTime = uniform(0.0);

  const dir = normalize(positionLocal);

  // Base vertical horizon gradient blending outer -> mid around horizon
  const horizonBand = pow(clamp(float(1.0).sub(abs(dir.y).mul(1.35)), 0.0, 1.0), 1.65);
  const lowerDeepen = smoothstep(0.0, 0.55, max(dir.y.negate(), 0.0));
  const baseCol = mix(
    mix(uOuterColor, uMidColor, horizonBand),
    uOuterColor.mul(0.72),
    lowerDeepen.mul(0.55)
  );

  // Radial behind-subject luminous Hero Gallery halo
  const haloDir = normalize(vec3(0.0, 0.14, -1.0));
  const haloDot = max(dot(dir, haloDir), 0.0);
  const haloWide = pow(haloDot, 3.0);
  const haloCore = pow(haloDot, 9.5);
  const haloWeight = clamp(haloWide.mul(0.68).add(haloCore.mul(0.82)), 0.0, 1.0).mul(
    uHaloStrength
  );
  const withHalo = mix(baseCol, uCenterColor, clamp(haloWeight, 0.0, 1.0)).add(
    uCenterColor.mul(haloCore.mul(uHaloStrength).mul(0.24))
  );

  // Soft diagonal Overwatch-style volumetric light shafts
  const beamMask = smoothstep(-0.35, 0.45, dir.z.negate()).mul(smoothstep(-0.25, 0.35, dir.y));
  const diagA = dir.x.mul(0.78).sub(dir.y.mul(0.62));
  const diagB = dir.x.mul(0.54).sub(dir.y.mul(0.84));
  const shaftA = pow(clamp(sin(diagA.mul(5.2).add(uTime.mul(0.18))).mul(0.5).add(0.5), 0.0, 1.0), 4.0);
  const shaftB = pow(clamp(cos(diagB.mul(8.4).sub(uTime.mul(0.12))).mul(0.5).add(0.5), 0.0, 1.0), 6.0);
  const beams = shaftA.mul(0.56).add(shaftB.mul(0.44)).mul(beamMask).mul(uBeamStrength);
  const withBeams = withHalo.add(mix(uMidColor, uCenterColor, 0.65).mul(beams.mul(0.42)));

  // Futuristic gallery horizon band & diagonal chevron accent luminance
  const horizonLine = float(1.0).sub(smoothstep(0.0, 0.042, abs(dir.y.add(0.03))));
  const upperBand = float(1.0).sub(smoothstep(0.0, 0.018, abs(dir.y.sub(0.19))));
  const chevronCoord = abs(dir.x).mul(0.68).sub(dir.y.mul(0.73));
  const chevronBand = float(1.0)
    .sub(smoothstep(0.0, 0.024, abs(chevronCoord.sub(0.32))))
    .mul(smoothstep(0.14, 0.52, abs(dir.x)))
    .mul(smoothstep(-0.2, 0.45, dir.z.negate()));
  const stripes = horizonLine
    .mul(0.42)
    .add(upperBand.mul(0.22))
    .add(chevronBand.mul(0.56))
    .mul(uStripeStrength);
  const withStripes = withBeams.add(uCenterColor.mul(stripes.mul(0.46)));

  // Soft perimeter / zenith vignette
  const vigCoord = clamp(abs(dir.y).mul(0.85).add(max(dir.z, 0.0).mul(0.35)), 0.0, 1.0);
  const vigFactor = clamp(
    float(1.0).sub(pow(vigCoord, 1.5).mul(clamp(uVignette, 0.0, 0.95))),
    0.12,
    1.0
  );

  const mat = new MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  mat.colorNode = withStripes.mul(vigFactor);

  const geo = new THREE.SphereGeometry(42, 48, 32);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "Winton_BackdropDome";
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  scene.add(mesh);

  return {
    mesh,
    apply(settings: StageLightingSettings) {
      uCenterColor.value.set(settings.backdropCenterColor);
      uMidColor.value.set(settings.backdropMidColor);
      uOuterColor.value.set(settings.backdropOuterColor);
      uHaloStrength.value = settings.backdropHaloStrength;
      uBeamStrength.value = settings.backdropBeamStrength;
      uStripeStrength.value = settings.backdropStripeStrength;
      uVignette.value = settings.backdropVignette;
    },
    tick(elapsedSec: number, animated: boolean) {
      if (animated) {
        uTime.value = elapsedSec;
      }
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}

function createStageFloorsAndShadow(scene: THREE.Scene) {
  const floorGroup = new THREE.Group();
  floorGroup.name = "Winton_StageFloorGroup";
  scene.add(floorGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Hero Deck (multi-tiered metallic disc + collar + glowing HDR rim + hairline ring)
  const heroDeckGroup = new THREE.Group();
  heroDeckGroup.name = "Winton_Floor_HeroDeck";
  const heroMainGeo = new THREE.CylinderGeometry(1.55, 1.66, 0.045, 72);
  const heroMainMat = new MeshPhysicalNodeMaterial({
    color: new THREE.Color("#242c3a"),
    roughness: 0.34,
    metalness: 0.45,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
  });
  const heroMainMesh = new THREE.Mesh(heroMainGeo, heroMainMat);
  heroMainMesh.position.y = -0.0225;

  const heroCollarGeo = new THREE.CylinderGeometry(1.78, 1.88, 0.024, 72);
  const heroCollarMat = new MeshStandardNodeMaterial({
    color: new THREE.Color("#141923"),
    roughness: 0.48,
    metalness: 0.55,
  });
  const heroCollarMesh = new THREE.Mesh(heroCollarGeo, heroCollarMat);
  heroCollarMesh.position.y = -0.036;

  const uRimGlowColor = uniform(new THREE.Color("#fb923c"));
  const uRimGlowMult = uniform(1.85);
  const heroRimGeo = new THREE.TorusGeometry(1.6, 0.016, 12, 96);
  const heroRimMat = new MeshBasicNodeMaterial();
  heroRimMat.colorNode = uRimGlowColor.mul(uRimGlowMult);
  const heroRimMesh = new THREE.Mesh(heroRimGeo, heroRimMat);
  heroRimMesh.rotation.x = -Math.PI / 2;
  heroRimMesh.position.y = 0.002;

  const heroHairlineGeo = new THREE.RingGeometry(1.08, 1.1, 72);
  const heroHairlineMat = new MeshStandardNodeMaterial({
    color: new THREE.Color("#94a3b8"),
    roughness: 0.25,
    metalness: 0.85,
    side: THREE.DoubleSide,
  });
  const heroHairlineMesh = new THREE.Mesh(heroHairlineGeo, heroHairlineMat);
  heroHairlineMesh.rotation.x = -Math.PI / 2;
  heroHairlineMesh.position.y = 0.001;

  heroDeckGroup.add(heroMainMesh, heroCollarMesh, heroRimMesh, heroHairlineMesh);
  floorGroup.add(heroDeckGroup);
  disposables.push(
    heroMainGeo,
    heroMainMat,
    heroCollarGeo,
    heroCollarMat,
    heroRimGeo,
    heroRimMat,
    heroHairlineGeo,
    heroHairlineMat
  );

  // 2. Reflective Obsidian
  const obsidianGroup = new THREE.Group();
  obsidianGroup.name = "Winton_Floor_Obsidian";
  const obsGeo = new THREE.CylinderGeometry(2.1, 2.2, 0.032, 72);
  const obsMat = new MeshPhysicalNodeMaterial({
    color: new THREE.Color("#0b0f17"),
    roughness: 0.14,
    metalness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  });
  const obsMesh = new THREE.Mesh(obsGeo, obsMat);
  obsMesh.position.y = -0.016;

  const obsRingGeo = new THREE.RingGeometry(2.04, 2.07, 72);
  const obsRingMat = new MeshStandardNodeMaterial({
    color: new THREE.Color("#e4e4e7"),
    roughness: 0.28,
    metalness: 0.72,
    side: THREE.DoubleSide,
  });
  const obsRingMesh = new THREE.Mesh(obsRingGeo, obsRingMat);
  obsRingMesh.rotation.x = -Math.PI / 2;
  obsRingMesh.position.y = 0.001;

  obsidianGroup.add(obsMesh, obsRingMesh);
  floorGroup.add(obsidianGroup);
  disposables.push(obsGeo, obsMat, obsRingGeo, obsRingMat);

  // 3. Cyclorama Sweep
  const cycGroup = new THREE.Group();
  cycGroup.name = "Winton_Floor_Cyclorama";
  const cycGeo = new THREE.CylinderGeometry(3.2, 3.2, 0.02, 72);
  const cycMat = new MeshStandardNodeMaterial({
    color: new THREE.Color("#e2e8f0"),
    roughness: 0.59,
    metalness: 0.05,
  });
  const cycMesh = new THREE.Mesh(cycGeo, cycMat);
  cycMesh.position.y = -0.01;
  cycGroup.add(cycMesh);
  floorGroup.add(cycGroup);
  disposables.push(cycGeo, cycMat);

  // 4. Contact Shadow Disc (always outside floorGroup so floorStyle === "none" keeps shadow)
  const uShadowStrength = uniform(0.65);
  const shadowGeo = new THREE.PlaneGeometry(3.8, 3.8);
  const shadowMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
  });
  const centered = uv().sub(0.5).mul(2.0);
  const r2 = dot(centered, centered);
  const gauss = exp(r2.mul(-4.8));
  const edgeFade = float(1.0).sub(smoothstep(0.55, 1.0, r2));
  shadowMat.colorNode = vec3(0.0, 0.0, 0.0);
  shadowMat.opacityNode = clamp(gauss.mul(edgeFade).mul(uShadowStrength), 0.0, 0.95);

  const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadowMesh.name = "Winton_ContactShadow";
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.y = 0.003;
  contactShadowMesh.renderOrder = 1;
  scene.add(contactShadowMesh);
  disposables.push(shadowGeo, shadowMat);

  const styleGroups: Record<Exclude<StageFloorStyle, "none">, THREE.Group> = {
    "hero-deck": heroDeckGroup,
    "reflective-obsidian": obsidianGroup,
    "cyclorama-sweep": cycGroup,
  };
  const collarTint = new THREE.Color();

  return {
    floorGroup,
    contactShadowMesh,
    apply(settings: StageLightingSettings, showPedestal: boolean) {
      const style = settings.floorStyle;
      floorGroup.visible = showPedestal && style !== "none";
      const safeScale = Math.max(0.25, settings.floorScale);
      floorGroup.scale.set(safeScale, 1, safeScale);

      for (const [key, grp] of Object.entries(styleGroups)) {
        grp.visible = key === style;
      }

      heroMainMat.color.set(settings.floorBaseColor);
      heroMainMat.roughness = THREE.MathUtils.clamp(settings.floorRoughness, 0.05, 0.95);
      collarTint.set(settings.floorBaseColor).multiplyScalar(0.58);
      heroCollarMat.color.copy(collarTint);
      uRimGlowColor.value.set(settings.floorAccentColor);
      uRimGlowMult.value = 0.35 + Math.max(0, settings.floorGlowIntensity);
      heroHairlineMat.color.set(settings.floorAccentColor).lerp(new THREE.Color("#cbd5e1"), 0.65);

      obsMat.color.set(settings.floorBaseColor);
      obsMat.roughness = THREE.MathUtils.clamp(settings.floorRoughness * 0.55, 0.06, 0.85);
      obsRingMat.color.set(settings.floorAccentColor);

      cycMat.color.set(settings.floorBaseColor);
      cycMat.roughness = THREE.MathUtils.clamp(settings.floorRoughness + 0.15, 0.2, 0.95);

      uShadowStrength.value = settings.contactShadowStrength;
      contactShadowMesh.visible = settings.contactShadowStrength > 0.01;
    },
    dispose() {
      floorGroup.removeFromParent();
      contactShadowMesh.removeFromParent();
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

function createLightRigAndGizmos(scene: THREE.Scene) {
  const lightTarget = new THREE.Object3D();
  lightTarget.name = "Winton_LightTarget";
  lightTarget.position.set(0, TARGET_Y, 0);
  scene.add(lightTarget);

  const ambient = new THREE.AmbientLight("#93c5fd", 0.85);
  const hemi = new THREE.HemisphereLight("#e2eeff", "#2d3b52", 1.05);
  scene.add(ambient, hemi);

  const gizmosGroup = new THREE.Group();
  gizmosGroup.name = "Winton_LightGizmos";
  gizmosGroup.visible = false;
  scene.add(gizmosGroup);

  const sharedSphereGeo = new THREE.SphereGeometry(0.105, 16, 12);
  const tmpPos = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  const slotEntries = LIGHT_SLOTS.map((slot) => {
    const light = new THREE.DirectionalLight("#ffffff", 1.0);
    light.name = `Winton_DirLight_${slot}`;
    light.target = lightTarget;
    scene.add(light);

    const sphereColorUniform = uniform(new THREE.Color("#ffffff"));
    const sphereScaleUniform = uniform(1.0);
    const sphereMat = new MeshBasicNodeMaterial();
    sphereMat.colorNode = sphereColorUniform.mul(sphereScaleUniform);

    const sphere = new THREE.Mesh(sharedSphereGeo, sphereMat);
    sphere.name = `Winton_LightGizmo_${slot}`;
    sphere.userData.lightSlot = slot;
    gizmosGroup.add(sphere);

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array([0, 2, 0, 0, TARGET_Y, 0]), 3)
    );
    const lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color("#ffffff"),
      transparent: true,
      opacity: 0.55,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    line.name = `Winton_LightAim_${slot}`;
    line.frustumCulled = false;
    gizmosGroup.add(line);

    return [
      slot,
      {
        light,
        sphere,
        sphereMat,
        sphereColorUniform,
        sphereScaleUniform,
        lineGeo,
        lineMat,
        line,
      },
    ] as const;
  });
  const slots = new Map(slotEntries);

  return {
    gizmosGroup,
    apply(settings: StageLightingSettings, selectedLightSlot: LightSlotId) {
      ambient.color.set(settings.ambientColor);
      ambient.intensity = settings.ambientIntensity;
      hemi.color.set(settings.hemiSkyColor);
      hemi.groundColor.set(settings.hemiGroundColor);
      hemi.intensity = settings.hemiIntensity;

      gizmosGroup.visible = settings.showLightGizmos;

      for (const slot of LIGHT_SLOTS) {
        const cfg = settings.lights[slot];
        const entry = slots.get(slot);
        if (!cfg || !entry) continue;

        computeLightWorldPosition(cfg, settings.rigRotationDeg, tmpPos);

        entry.light.position.copy(tmpPos);
        entry.light.color.set(cfg.color);
        entry.light.intensity = cfg.intensity;
        entry.light.visible = cfg.enabled;

        const isSelected = slot === selectedLightSlot;
        entry.sphere.position.copy(tmpPos);
        entry.sphere.scale.setScalar(isSelected ? 1.45 : 1.0);

        tmpCol.set(cfg.color);
        if (!cfg.enabled) {
          tmpCol.multiplyScalar(0.32);
        }
        entry.sphereColorUniform.value.copy(tmpCol);
        entry.sphereScaleUniform.value = isSelected ? 1.85 : cfg.enabled ? 1.1 : 0.75;

        const posAttr = entry.lineGeo.getAttribute("position") as THREE.BufferAttribute;
        posAttr.setXYZ(0, tmpPos.x, tmpPos.y, tmpPos.z);
        posAttr.setXYZ(1, 0, TARGET_Y, 0);
        posAttr.needsUpdate = true;
        entry.lineMat.color.copy(tmpCol);
        entry.lineMat.opacity = isSelected ? 0.85 : cfg.enabled ? 0.42 : 0.14;
      }
    },
    getPickTargets(): THREE.Object3D[] {
      if (!gizmosGroup.visible) return [];
      const targets: THREE.Object3D[] = [];
      for (const entry of slots.values()) {
        if (entry.sphere.visible) {
          targets.push(entry.sphere);
        }
      }
      return targets;
    },
    dispose() {
      lightTarget.removeFromParent();
      ambient.removeFromParent();
      hemi.removeFromParent();
      gizmosGroup.removeFromParent();
      sharedSphereGeo.dispose();
      for (const entry of slots.values()) {
        entry.light.removeFromParent();
        entry.sphereMat.dispose();
        entry.lineGeo.dispose();
        entry.lineMat.dispose();
      }
      slots.clear();
    },
  };
}

function createIblManager(scene: THREE.Scene) {
  let rendererRef: WebGPURenderer | null = null;
  let pmrem: PMREMGenerator | null = null;
  let envRT: ReturnType<PMREMGenerator["fromScene"]> | null = null;
  let activePreset: HdriPresetId | null = null;
  let desiredPreset: HdriPresetId = "ow2-gallery";

  const rebuildEnv = (presetId: HdriPresetId) => {
    if (!rendererRef) return;
    if (activePreset === presetId && envRT) return;

    const preset = findHdriPreset(presetId);
    const prevRT = envRT;
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(preset.bottomColor);

    const domeGeo = new THREE.SphereGeometry(18, 24, 16);
    const domeMat = new MeshBasicNodeMaterial({ side: THREE.BackSide });
    const gradT = smoothstep(-0.35, 0.75, normalize(positionLocal).y);
    domeMat.colorNode = mix(color(preset.bottomColor), color(preset.topColor), gradT);
    const domeMesh = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(domeMesh);

    const tempResources: Array<{ dispose: () => void }> = [domeGeo, domeMat];
    for (const panel of preset.panels) {
      const pGeo = new THREE.PlaneGeometry(panel.scale[0], panel.scale[1]);
      const pMat = new MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      pMat.colorNode = color(panel.color).mul(panel.intensity);
      const pMesh = new THREE.Mesh(pGeo, pMat);
      pMesh.position.set(...panel.position);
      pMesh.rotation.set(...panel.rotation);
      envScene.add(pMesh);
      tempResources.push(pGeo, pMat);
    }

    try {
      if (!pmrem) {
        pmrem = new PMREMGenerator(rendererRef);
      }
      const nextRT = pmrem.fromScene(envScene, 0.04);
      envRT = nextRT;
      activePreset = presetId;
      scene.environment = nextRT.texture;
      prevRT?.dispose();
    } catch (envErr) {
      console.warn("[Winton] Studio IBL fallback (non-fatal):", envErr);
    } finally {
      for (const res of tempResources) {
        res.dispose();
      }
    }
  };

  return {
    init(renderer: WebGPURenderer) {
      rendererRef = renderer;
      rebuildEnv(desiredPreset);
    },
    apply(presetId: HdriPresetId, envIntensity: number) {
      desiredPreset = presetId;
      scene.environmentIntensity = envIntensity;
      if (rendererRef && activePreset !== presetId) {
        rebuildEnv(presetId);
      }
    },
    dispose() {
      scene.environment = null;
      envRT?.dispose();
      envRT = null;
      pmrem?.dispose();
      pmrem = null;
      rendererRef = null;
      activePreset = null;
    },
  };
}

export function createStudioStageController(
  scene: THREE.Scene,
  renderer?: WebGPURenderer | null
): StudioStageController {
  const backdrop = createBackdropDome(scene);
  const floors = createStageFloorsAndShadow(scene);
  const rig = createLightRigAndGizmos(scene);
  const ibl = createIblManager(scene);

  if (renderer) {
    ibl.init(renderer);
  }

  return {
    initEnvironment(r: WebGPURenderer) {
      ibl.init(r);
    },
    applySettings(
      settings: StageLightingSettings,
      selectedLightSlot: LightSlotId,
      showPedestal: boolean,
      envIntensity: number
    ) {
      backdrop.apply(settings);
      floors.apply(settings, showPedestal);
      rig.apply(settings, selectedLightSlot);
      ibl.apply(settings.hdriPreset, envIntensity);
    },
    tick(elapsedSec: number, animated: boolean) {
      backdrop.tick(elapsedSec, animated);
    },
    getGizmoPickTargets(): THREE.Object3D[] {
      return rig.getPickTargets();
    },
    beginCapture(transparentBg: boolean): () => void {
      const prevGizmosVis = rig.gizmosGroup.visible;
      const prevBackdropVis = backdrop.mesh.visible;
      const prevFloorVis = floors.floorGroup.visible;
      const prevShadowVis = floors.contactShadowMesh.visible;

      rig.gizmosGroup.visible = false;
      if (transparentBg) {
        backdrop.mesh.visible = false;
        floors.floorGroup.visible = false;
        floors.contactShadowMesh.visible = false;
      }

      return () => {
        rig.gizmosGroup.visible = prevGizmosVis;
        backdrop.mesh.visible = prevBackdropVis;
        floors.floorGroup.visible = prevFloorVis;
        floors.contactShadowMesh.visible = prevShadowVis;
      };
    },
    dispose() {
      backdrop.dispose();
      floors.dispose();
      rig.dispose();
      ibl.dispose();
    },
  };
}
