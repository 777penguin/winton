import * as THREE from "three";
import {
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  MeshNormalNodeMaterial,
} from "three/webgpu";
import {
  clamp,
  color,
  dot,
  float,
  max,
  mix,
  normalMap,
  normalView,
  normalize,
  positionViewDirection,
  pow,
  select,
  sqrt,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import type { BundleMaterialDesc, ShadingMode, StageActor } from "../types";

export type TextureLookup = (relUrl: string | undefined, srgb: boolean) => THREE.Texture | null;

export function createActorUniforms(tweaks: StageActor["materialTweaks"]) {
  return {
    roughnessScale: uniform(tweaks.roughnessScale),
    metalnessBias: uniform(tweaks.metalnessBias),
    skinSss: uniform(tweaks.skinSss),
    hairSheen: uniform(tweaks.hairSheen),
    emissiveBoost: uniform(tweaks.emissiveBoost),
    detailNormal: uniform(tweaks.detailNormal),
    hairDyeTint: uniform(new THREE.Color(tweaks.hairDyePrimary)),
    hairDyeMix: uniform(0.0),
  };
}

export type Ow2ActorUniforms = ReturnType<typeof createActorUniforms>;

export function syncActorUniforms(
  u: Ow2ActorUniforms,
  tweaks: StageActor["materialTweaks"],
  dyeOverrideActive = false
) {
  u.roughnessScale.value = tweaks.roughnessScale;
  u.metalnessBias.value = tweaks.metalnessBias;
  u.skinSss.value = tweaks.skinSss;
  u.hairSheen.value = tweaks.hairSheen;
  u.emissiveBoost.value = tweaks.emissiveBoost;
  u.detailNormal.value = tweaks.detailNormal;
  u.hairDyeTint.value.set(tweaks.hairDyePrimary);
  u.hairDyeMix.value = dyeOverrideActive ? 0.55 : 0.0;
}

function sampleOw2(tex: THREE.Texture, uvNode: Node<"vec2"> = uv()) {
  const vUv = tex.userData?.isDds ? vec2(uvNode.x, float(1.0).sub(uvNode.y)) : uvNode;
  return texture(tex, vUv);
}

/**
 * Stereographic blue-channel Z reconstruction matching OW2 / OWM: Unpack Blue Channel:
 * scale = 1 / (B * 31.875 + 1)
 * ux = (R - 0.5) * scale + 0.5, uy = (G - 0.5) * scale + 0.5
 * vx = ux * 2 - 1, vy = uy * 2 - 1
 * factor = 2 / max(vx^2 + vy^2 + 1, 1e-6)
 * Returns unit tangent-space normal in [-1..1].
 */
function unpackOw2NormalVec3(normTex: THREE.Texture, uvNode: Node<"vec2"> = uv()): Node<"vec3"> {
  const raw = sampleOw2(normTex, uvNode);
  const scale = float(1.0).div(raw.b.mul(31.875).add(1.0));
  const ux = raw.r.sub(0.5).mul(scale).add(0.5);
  const uy = raw.g.sub(0.5).mul(scale).add(0.5);
  const vx = ux.mul(2.0).sub(1.0);
  const vy = uy.mul(2.0).sub(1.0);
  const d = max(vx.mul(vx).add(vy.mul(vy)).add(1.0), 1e-6);
  const factor = float(2.0).div(d);
  const nx = vx.mul(factor);
  const ny = vy.mul(factor);
  const nz = factor.sub(1.0);
  const invLen = float(1.0).div(sqrt(max(nx.mul(nx).add(ny.mul(ny)).add(nz.mul(nz)), 1e-8)));
  return vec3(nx.mul(invLen), ny.mul(invLen), nz.mul(invLen));
}

function encodeNormal01(n: Node<"vec3">) {
  return n.mul(0.5).add(0.5);
}

function unpackOw2NormalNode(normTex: THREE.Texture, uvNode: Node<"vec2"> = uv()) {
  return encodeNormal01(unpackOw2NormalVec3(normTex, uvNode));
}

/**
 * Build a native WebGPU MeshPhysicalNodeMaterial from an OW2 .owmat descriptor.
 */
export function buildOw2NodeMaterial(
  desc: BundleMaterialDesc | undefined,
  resolveTexture: TextureLookup,
  uniforms: Ow2ActorUniforms,
  hasUv1: boolean
): THREE.Material {
  if (!desc) {
    return new MeshStandardNodeMaterial({
      color: new THREE.Color("#94a3b8"),
      roughness: 0.65,
      metalness: 0.1,
    });
  }

  const t = desc.textures;
  const kind = desc.shaderKind;

  // 1. Hair (OWM: OW2 Hair / OW1 Hair)
  if (kind === "ow2_hair" || kind === "ow1_hair") {
    const hairTex = resolveTexture(t.hairAlbedo || t.albedo, true);
    const hairMaskTex = resolveTexture(t.hairMask, false);
    const hairGlowTex = resolveTexture(t.hairGlow || t.emission, true);
    const hairRoughTex = resolveTexture(t.hairRoughness, false);
    const hairAoTex = resolveTexture(t.hairAo || t.ao, false);
    const normTex = resolveTexture(t.normal, false);

    const mat = new MeshPhysicalNodeMaterial({
      roughness: 0.42,
      metalness: 0.0,
      sheen: 0.55,
      sheenRoughness: 0.42,
      side: hasUv1 || kind === "ow1_hair" ? THREE.DoubleSide : THREE.FrontSide,
    });

    if (hairTex) {
      const baseSample = sampleOw2(hairTex, uv(0));
      const cMax = max(baseSample.r, max(baseSample.g, baseSample.b));
      const cMin = baseSample.r.min(baseSample.g).min(baseSample.b);
      const isGray = cMax.sub(cMin).lessThan(0.06);

      // Build 3-slot OW2 Hair Dye palette if available
      const lo0 = desc.hairPaletteLo[0] ?? [0.12, 0.1, 0.18];
      const hi0 = desc.hairPaletteHi[0] ?? [0.45, 0.35, 0.65];
      const lo1 = desc.hairPaletteLo[1] ?? lo0;
      const hi1 = desc.hairPaletteHi[1] ?? hi0;
      const lo2 = desc.hairPaletteLo[2] ?? lo0;
      const hi2 = desc.hairPaletteHi[2] ?? hi0;

      const hasPalette = desc.hairPaletteHi.length > 0 || desc.hairPaletteLo.length > 0;
      if (hasPalette) {
        let darkNode: Node<"vec3"> = vec3(lo0[0], lo0[1], lo0[2]);
        let brightNode: Node<"vec3"> = vec3(hi0[0], hi0[1], hi0[2]);
        if (hairMaskTex) {
          const m = sampleOw2(hairMaskTex, uv(0));
          darkNode = mix(darkNode, vec3(lo1[0], lo1[1], lo1[2]), clamp(m.g, 0, 1));
          brightNode = mix(brightNode, vec3(hi1[0], hi1[1], hi1[2]), clamp(m.g, 0, 1));
          darkNode = mix(darkNode, vec3(lo2[0], lo2[1], lo2[2]), clamp(m.b, 0, 1));
          brightNode = mix(brightNode, vec3(hi2[0], hi2[1], hi2[2]), clamp(m.b, 0, 1));
        }
        const lum = clamp(baseSample.r.mul(0.299).add(baseSample.g.mul(0.587)).add(baseSample.b.mul(0.114)), 0, 1);
        const dyed = mix(darkNode, brightNode, pow(lum, float(0.85)));
        const blendedDye = select(isGray, dyed, baseSample.rgb);
        mat.colorNode = mix(blendedDye, uniforms.hairDyeTint.mul(lum.mul(0.9).add(0.25)), uniforms.hairDyeMix);
      } else {
        mat.colorNode = mix(baseSample.rgb, baseSample.rgb.mul(uniforms.hairDyeTint), uniforms.hairDyeMix);
      }

      if (hasUv1 || kind === "ow1_hair") {
        const alphaUv = kind === "ow2_hair" && hasUv1 ? uv(1) : uv(0);
        const strandAlpha = sampleOw2(hairTex, alphaUv).a;
        mat.opacityNode = strandAlpha;
        mat.alphaTest = 0.22;
      }
    }

    if (hairRoughTex) {
      mat.roughnessNode = clamp(sampleOw2(hairRoughTex, uv(0)).r.mul(uniforms.roughnessScale), 0.12, 0.95);
    } else {
      mat.roughnessNode = clamp(float(0.42).mul(uniforms.roughnessScale), 0.12, 0.95);
    }

    if (hairAoTex) {
      mat.aoNode = sampleOw2(hairAoTex, uv(0)).r;
    }

    mat.sheenNode = uniforms.hairSheen;
    mat.sheenColor = new THREE.Color("#e2e8f0");

    if (normTex) {
      mat.normalNode = normalMap(unpackOw2NormalNode(normTex));
    }

    if (hairGlowTex) {
      const g = sampleOw2(hairGlowTex, uv(0));
      mat.emissiveNode = g.rgb.mul(g.a).mul(desc.emissionStrength * 1.4).mul(uniforms.emissiveBoost);
    }

    return mat;
  }

  // 2. Eye Stack (OWM: OW2 Eye)
  if (kind === "ow2_eye") {
    const eyeTex = resolveTexture(t.eyeColor || t.albedo, true);
    const eyeNorm = resolveTexture(t.eyeNormal || t.normal, false);
    const eyeNorm2 = resolveTexture(t.eyeNormal2, false);
    const eyeMask = resolveTexture(t.eyeMask, false);

    const mat = new MeshPhysicalNodeMaterial({
      roughness: 0.34,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.4,
    });

    if (eyeTex) {
      const c = sampleOw2(eyeTex, uv(0));
      mat.colorNode = c.rgb;
      if (eyeMask) {
        const irisMask = sampleOw2(eyeMask, uv(0)).r;
        mat.emissiveNode = c.rgb.mul(irisMask).mul(0.45);
      }
    }

    if (eyeNorm && eyeNorm2) {
      const n1 = unpackOw2NormalVec3(eyeNorm);
      const n2 = unpackOw2NormalVec3(eyeNorm2);
      mat.normalNode = normalMap(encodeNormal01(normalize(mix(n1, n2, float(0.45)))));
    } else if (eyeNorm) {
      mat.normalNode = normalMap(unpackOw2NormalNode(eyeNorm));
    }
    return mat;
  }

  // 3. Glass / Visors / Eyelid Shadow Shells (OWM: Glass / Refractive)
  if (kind === "glass" || kind === "refractive") {
    const glassColor = resolveTexture(t.glassColor || t.albedo, true);
    const glassDirt = resolveTexture(t.glassDirt, true);
    const refractMask = resolveTexture(t.refractMask, false);
    const glassPbr = resolveTexture(t.glassPbr || t.pbr, false);
    const glassNorm = resolveTexture(t.glassNormal || t.normal, false);
    const glassEmis = resolveTexture(t.glassEmission || t.emission, true);

    const isEyelidShadow = Boolean(glassDirt && !glassEmis);

    const mat = new MeshPhysicalNodeMaterial({
      transparent: true,
      depthWrite: false,
      metalness: 0.0,
      roughness: isEyelidShadow ? 0.85 : 0.08,
      clearcoat: isEyelidShadow ? 0.0 : 1.0,
      clearcoatRoughness: 0.05,
      iridescence: isEyelidShadow ? 0.0 : 0.45,
      side: THREE.DoubleSide,
    });

    if (isEyelidShadow && glassDirt) {
      const d = sampleOw2(glassDirt, uv(0));
      mat.colorNode = d.rgb.mul(0.25);
      mat.opacityNode = clamp(d.a.mul(0.55), 0, 0.75);
    } else if (refractMask) {
      const r = sampleOw2(refractMask, uv(0));
      mat.colorNode = color("#cbd5e1");
      mat.opacityNode = clamp(r.r.mul(0.38), 0, 0.55);
    } else if (glassColor) {
      const gc = sampleOw2(glassColor, uv(0));
      mat.colorNode = gc.rgb;
      const fres = pow(clamp(float(1.0).sub(dot(normalView, positionViewDirection).abs()), 0, 1), 2.5);
      mat.opacityNode = clamp(gc.a.div(8.0).add(fres.mul(0.26)), 0.04, 0.85);
    } else if (kind === "refractive") {
      mat.colorNode = color("#e2e8f0");
      const fres = pow(clamp(float(1.0).sub(dot(normalView, positionViewDirection).abs()), 0, 1), 2.8);
      mat.opacityNode = clamp(fres.mul(0.18).add(0.04), 0.03, 0.24);
    } else {
      mat.colorNode = color("#38bdf8");
      mat.opacityNode = float(0.28);
    }

    if (glassPbr) {
      mat.roughnessNode = clamp(float(1.0).sub(sampleOw2(glassPbr, uv(0)).g).mul(uniforms.roughnessScale), 0.04, 1.0);
    }
    if (glassNorm) {
      mat.normalNode = normalMap(unpackOw2NormalNode(glassNorm));
    }
    if (glassEmis) {
      mat.emissiveNode = sampleOw2(glassEmis, uv(0)).rgb.mul(desc.emissionStrength).mul(uniforms.emissiveBoost);
    }
    return mat;
  }

  // 4. Decal / Additive VFX (e.g. holographic runes vs normal eyelashes/markings)
  if (kind === "decal") {
    const isAdditiveVfx = Boolean(t.decalVfx);
    const decalTex = resolveTexture(t.decalVfx || t.decalAlbedo || t.albedo, true);
    const alphaTex = resolveTexture(t.alpha, false);
    const decalPbr = resolveTexture(t.pbr, false);
    const decalNorm = resolveTexture(t.normal, false);

    if (isAdditiveVfx) {
      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      if (decalTex) {
        const c = sampleOw2(decalTex, uv(0));
        mat.colorNode = c.rgb.mul(desc.emissionStrength).mul(uniforms.emissiveBoost);
        mat.opacityNode = alphaTex ? sampleOw2(alphaTex, uv(0)).r.mul(desc.opacity) : c.a.mul(desc.opacity);
      }
      return mat;
    }

    const mat = new MeshPhysicalNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.0,
    });
    if (decalTex) {
      const c = sampleOw2(decalTex, uv(0));
      mat.colorNode = c.rgb;
      mat.opacityNode = alphaTex ? sampleOw2(alphaTex, uv(0)).r.mul(desc.opacity) : c.a.mul(desc.opacity);
    } else if (alphaTex) {
      mat.colorNode = color("#0f172a");
      mat.opacityNode = sampleOw2(alphaTex, uv(0)).r.mul(desc.opacity);
    }
    if (decalPbr) {
      const pbr = sampleOw2(decalPbr, uv(0));
      mat.roughnessNode = clamp(float(1.0).sub(pbr.g).mul(uniforms.roughnessScale), 0.08, 1.0);
    }
    if (decalNorm) {
      mat.normalNode = normalMap(unpackOw2NormalNode(decalNorm));
    }
    return mat;
  }

  // 5. Standard / Skin / Detail / Cloth (OWM: OW2 Skin, OW2 Detail, Cloth, Basic)
  const albedoTex = resolveTexture(t.albedo, true);
  const normTex = resolveTexture(t.normal, false);
  const pbrTex = resolveTexture(t.pbr, false);
  const aoTex = resolveTexture(t.ao, false);
  const emisTex = resolveTexture(t.emission, true);
  const clothTex = resolveTexture(t.clothMask, false);
  const skinSssTex = resolveTexture(t.skinSss, false);
  const detailMapTex = resolveTexture(t.detailMap, false);

  const isSkin = kind === "ow2_skin" || kind === "ow1_skin";
  const hasCloth = Boolean(clothTex);
  const isBlankBase = !albedoTex && desc.shaderId === 50;

  const mat = new MeshPhysicalNodeMaterial({
    color: isBlankBase ? new THREE.Color("#0d1118") : new THREE.Color("#ffffff"),
    roughness: isBlankBase ? 0.35 : 0.55,
    metalness: isBlankBase ? 0.45 : 0.0,
    sheen: hasCloth ? 0.65 : 0.0,
    sheenRoughness: 0.55,
  });

  if (albedoTex) {
    const baseCol = sampleOw2(albedoTex, uv(0));
    mat.colorNode = baseCol.rgb;

    // For OW2 Detail / Cloth, Albedo alpha holds baked AO
    if ((kind === "ow2_detail" || kind === "cloth") && !aoTex) {
      mat.aoNode = baseCol.a;
    }

    if (hasCloth && clothTex) {
      const cm = sampleOw2(clothTex, uv(0)).r;
      mat.sheenNode = cm.mul(0.75);
      mat.sheenColor = new THREE.Color("#f1f5f9");
    }
  }

  if (aoTex) {
    mat.aoNode = sampleOw2(aoTex, uv(hasUv1 ? 1 : 0)).r;
  }

  if (pbrTex) {
    const pbr = sampleOw2(pbrTex, uv(0));
    mat.roughnessNode = clamp(float(1.0).sub(pbr.g).mul(uniforms.roughnessScale), 0.04, 1.0);
    const rawMetal = select(
      pbr.r.greaterThan(0.525),
      clamp(pbr.r.sub(0.5).mul(2.0).add(uniforms.metalnessBias), 0.0, 1.0),
      clamp(uniforms.metalnessBias, 0.0, 1.0)
    );
    mat.metalnessNode = rawMetal;
  } else {
    mat.roughnessNode = clamp(float(0.55).mul(uniforms.roughnessScale), 0.04, 1.0);
  }

  // Normals + live tiled OW2 Micro-Detail Normal blending
  if (normTex) {
    let unpacked = unpackOw2NormalVec3(normTex);
    if (detailMapTex && desc.detailSlots.length > 0) {
      const dm = sampleOw2(detailMapTex, uv(0));
      const r = clamp(dm.r, 0.0, 1.0);
      const g = clamp(dm.g, 0.0, 1.0);
      const b = clamp(dm.b, 0.0, 1.0);
      const omr = float(1.0).sub(r);
      const omg = float(1.0).sub(g);
      const omb = float(1.0).sub(b);
      const detailBlend = clamp(dm.a, 0.0, 1.0);

      const regionWeightForSlot = (idx: number): Node<"float"> => {
        switch (idx) {
          case 0:
            return omr.mul(omg).mul(omb);
          case 1:
            return r.mul(omg).mul(omb);
          case 2:
            return omr.mul(g).mul(omb);
          case 3:
            return r.mul(g).mul(omb);
          case 4:
            return omr.mul(omg).mul(b);
          case 5:
            return r.mul(omg).mul(b);
          case 6:
            return omr.mul(g).mul(b);
          default:
            return r.mul(g).mul(b);
        }
      };

      let applied = 0;
      for (const slot of desc.detailSlots) {
        if (applied >= 3) break;
        if (slot.multiplier <= 0.005) continue;
        const dTex = resolveTexture(slot.texUrl, false);
        if (!dTex) continue;
        const regW = regionWeightForSlot(slot.slotIndex);
        const tiledUv = uv(0).mul(vec2(slot.scaleU, slot.scaleV));
        const dNorm = unpackOw2NormalVec3(dTex, tiledUv);
        const strength = clamp(
          regW.mul(detailBlend).mul(slot.multiplier).mul(uniforms.detailNormal).mul(0.45),
          0.0,
          0.85
        );
        unpacked = normalize(mix(unpacked, dNorm, strength));
        applied++;
      }
    }
    mat.normalNode = normalMap(encodeNormal01(unpacked));
  }

  // Emissive + Skin Subsurface subtle wrap glow
  if (emisTex) {
    const em = sampleOw2(emisTex, uv(0));
    mat.emissiveNode = em.rgb.mul(desc.emissionStrength).mul(uniforms.emissiveBoost);
  } else if (isSkin && albedoTex) {
    const baseCol = sampleOw2(albedoTex, uv(0));
    const sssDepth = skinSssTex ? sampleOw2(skinSssTex, uv(0)).r : float(0.6);
    const rim = pow(clamp(float(1.0).sub(dot(normalView, positionViewDirection).abs()), 0, 1), 2.2);
    const warmScatter = baseCol.rgb.mul(vec3(0.48, 0.18, 0.12)).mul(sssDepth).mul(uniforms.skinSss).mul(rim.mul(0.65).add(0.12));
    mat.emissiveNode = warmScatter;
  }

  return mat;
}

export function buildShadingOverrideMaterial(
  mode: ShadingMode,
  accentHex: string
): THREE.Material | null {
  if (mode === "rendered" || mode === "material") return null;
  if (mode === "normals") return new MeshNormalNodeMaterial();
  if (mode === "wireframe") {
    return new MeshBasicNodeMaterial({
      color: new THREE.Color(accentHex),
      wireframe: true,
    });
  }
  if (mode === "clay") {
    return new MeshStandardNodeMaterial({
      color: new THREE.Color("#cbd5e1"),
      roughness: 0.72,
      metalness: 0.0,
    });
  }
  if (mode === "uv") {
    const m = new MeshBasicNodeMaterial();
    const vUv = uv();
    m.colorNode = vec3(vUv.x, vUv.y, 0.35);
    return m;
  }
  return new MeshStandardNodeMaterial({
    color: new THREE.Color("#94a3b8"),
    roughness: 0.35,
    metalness: 0.35,
  });
}
