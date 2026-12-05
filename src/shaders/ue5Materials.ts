import * as THREE from "three";
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";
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
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import type { BundleMaterialDesc } from "../types";
import type { Ow2ActorUniforms, TextureLookup } from "./ow2Materials";

function sampleUe5(tex: THREE.Texture, uvNode: Node<"vec2"> = uv()) {
  const vUv = tex.userData?.isDds ? vec2(uvNode.x, float(1.0).sub(uvNode.y)) : uvNode;
  return texture(tex, vUv);
}

/**
 * Fortnite / UE5 uses DirectX tangent-space normal maps (-Y).
 * Flip the green channel to match WebGPU / OpenGL tangent space (+Y).
 */
function unpackUe5NormalNode(normTex: THREE.Texture, uvNode: Node<"vec2"> = uv()): Node<"vec3"> {
  const n = sampleUe5(normTex, uvNode);
  return vec3(n.r, float(1.0).sub(n.g), n.b);
}

interface Ue5ResolvedMaps {
  diffuse: THREE.Texture | null;
  shaded: THREE.Texture | null;
  stt: THREE.Texture | null;
  dfl: THREE.Texture | null;
  fx: THREE.Texture | null;
  hairMask: THREE.Texture | null;
  normal: THREE.Texture | null;
  srm: THREE.Texture | null;
  mask: THREE.Texture | null;
  emissive: THREE.Texture | null;
  opacity: THREE.Texture | null;
}

function resolveUe5Maps(desc: BundleMaterialDesc, resolveTexture: TextureLookup): Ue5ResolvedMaps {
  const t = desc.textures;
  return {
    diffuse: resolveTexture(t.diffuse || t.baseColor || t.albedo, true),
    shaded: resolveTexture(t.shaded, true),
    stt: resolveTexture(t.stt, false),
    dfl: resolveTexture(t.dfl, false),
    fx: resolveTexture(t.fx, false),
    hairMask: resolveTexture(t.hairMask, false),
    normal: resolveTexture(t.normal, false),
    srm: resolveTexture(t.srm, false),
    mask: resolveTexture(t.mask, false),
    emissive: resolveTexture(t.emissive || t.emission, true),
    opacity: resolveTexture(t.opacity || t.alpha, false),
  };
}

function applyCommonUe5Surface(
  mat: MeshPhysicalNodeMaterial,
  desc: BundleMaterialDesc,
  maps: Ue5ResolvedMaps,
  uniforms: Ow2ActorUniforms,
  defaultRoughness: number,
  overrideMetallic?: Node<"float">
) {
  if (overrideMetallic) {
    mat.metalnessNode = overrideMetallic;
  }

  if (maps.srm) {
    // Fortnite _S (SRM): R = Specular, G = Roughness, B = Metallic
    const srm = sampleUe5(maps.srm, uv(0));
    mat.specularIntensityNode = clamp(srm.r, 0.0, 1.0);
    mat.roughnessNode = clamp(srm.g.mul(uniforms.roughnessScale), 0.04, 1.0);
    if (!overrideMetallic) {
      mat.metalnessNode = clamp(srm.b.add(uniforms.metalnessBias), 0.0, 1.0);
    }
  } else {
    mat.roughnessNode = clamp(float(defaultRoughness).mul(uniforms.roughnessScale), 0.04, 1.0);
    if (!overrideMetallic) {
      mat.metalnessNode = clamp(uniforms.metalnessBias, 0.0, 1.0);
    }
  }

  if (maps.mask) {
    // Fortnite _M: R = AO, G = Cavity, B = Skin SSS Mask (never average B into AO)
    const ao = clamp(sampleUe5(maps.mask, uv(0)).r, 0.0, 1.0);
    mat.aoNode = mix(float(0.82), float(1.0), ao);
  }

  if (maps.normal) {
    mat.normalNode = normalMap(unpackUe5NormalNode(maps.normal, uv(0)));
  }

  if (maps.opacity) {
    mat.opacityNode = sampleUe5(maps.opacity, uv(0)).r.mul(desc.opacity);
    mat.alphaTest = 0.35;
    mat.side = THREE.DoubleSide;
    if (desc.opacity < 0.99) {
      mat.transparent = true;
    }
  } else if (desc.opacity < 0.99) {
    mat.transparent = true;
    mat.opacityNode = float(desc.opacity);
  }
}

function buildUe5ToonMaterial(
  desc: BundleMaterialDesc,
  maps: Ue5ResolvedMaps,
  uniforms: Ow2ActorUniforms,
  emissiveScale: number
): THREE.Material {
  const mat = new MeshBasicNodeMaterial({
    transparent: Boolean(maps.opacity) || desc.opacity < 0.99,
    alphaTest: maps.opacity ? 0.35 : 0.0,
    side: maps.opacity ? THREE.DoubleSide : THREE.FrontSide,
  });

  const litCol = maps.diffuse ? sampleUe5(maps.diffuse, uv(0)).rgb : vec3(0.85, 0.85, 0.85);
  const shadedCol = maps.shaded
    ? sampleUe5(maps.shaded, uv(0)).rgb
    : litCol.mul(vec3(0.76, 0.70, 0.78));

  const nView = normalize(normalView);
  const keyDir = normalize(vec3(0.38, 0.52, 0.76));
  const ndotl = dot(nView, keyDir);

  const sttSample = maps.stt ? sampleUe5(maps.stt, uv(0)) : null;
  const threshBias = sttSample ? sttSample.g.sub(0.5).mul(0.55) : float(0.0);
  const celT = smoothstep(float(0.0), float(0.22), ndotl.add(threshBias));
  let cel: Node<"vec3"> = mix(shadedCol, litCol, celT);

  if (maps.dfl) {
    const dflVal = clamp(sampleUe5(maps.dfl, uv(0)).r, 0.0, 1.0);
    cel = mix(cel, cel.mul(0.26), dflVal.mul(0.85));
  }

  const hVec = normalize(keyDir.add(positionViewDirection));
  const sttSpec = sttSample ? sttSample.r.mul(0.45) : float(0.1);
  const fxMetal = maps.fx ? sampleUe5(maps.fx, uv(0)).r.mul(0.65) : float(0.0);
  const specMask = sttSpec.add(fxMetal);
  const spec = smoothstep(float(0.9), float(0.95), max(dot(nView, hVec), 0.0))
    .mul(specMask)
    .mul(0.55);

  const ndotv = clamp(dot(nView, positionViewDirection).abs(), 0.0, 1.0);
  const outlineWeight = sttSample ? clamp(sttSample.b, 0.15, 0.85) : float(0.35);
  const inkMask = float(1.0).sub(smoothstep(float(0.14), float(0.28), ndotv)).mul(outlineWeight);
  const rimHighlight = pow(float(1.0).sub(ndotv), 3.2)
    .mul(max(ndotl, 0.0))
    .mul(litCol)
    .mul(0.22);

  let finalCol: Node<"vec3"> = mix(cel.add(spec).add(rimHighlight), cel.mul(0.22), inkMask);
  if (maps.emissive) {
    const em = sampleUe5(maps.emissive, uv(0)).rgb.mul(emissiveScale).mul(uniforms.emissiveBoost);
    finalCol = finalCol.add(em);
  }
  mat.colorNode = finalCol;

  if (maps.opacity) {
    mat.opacityNode = sampleUe5(maps.opacity, uv(0)).r.mul(desc.opacity);
  } else if (desc.opacity < 0.99) {
    mat.opacityNode = float(desc.opacity);
  }
  return mat;
}

/**
 * Build a native WebGPU node material from a Fortnite / UE5 material descriptor.
 */
export function buildUe5NodeMaterial(
  desc: BundleMaterialDesc | undefined,
  resolveTexture: TextureLookup,
  uniforms: Ow2ActorUniforms
): THREE.Material {
  if (!desc) {
    return new MeshStandardNodeMaterial({
      color: new THREE.Color("#94a3b8"),
      roughness: 0.6,
      metalness: 0.08,
    });
  }

  const kind = desc.shaderKind;
  const maps = resolveUe5Maps(desc, resolveTexture);
  const emissiveScale = Math.max(desc.emissionStrength, 1.0);

  // 1. Anime / Cel Shader (Fortnite Anime_Master_Material)
  if (kind === "ue5_toon") {
    return buildUe5ToonMaterial(desc, maps, uniforms, emissiveScale);
  }

  // 2. VFX / Additive Hologram / Emissive Effects
  if (kind === "ue5_vfx") {
    const vfxTex = maps.emissive ?? maps.diffuse;
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: maps.opacity ? THREE.NormalBlending : THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    if (vfxTex) {
      const c = sampleUe5(vfxTex, uv(0));
      mat.colorNode = c.rgb.mul(emissiveScale).mul(uniforms.emissiveBoost);
      mat.opacityNode = maps.opacity
        ? sampleUe5(maps.opacity, uv(0)).r.mul(desc.opacity)
        : c.a.mul(desc.opacity);
    } else {
      mat.colorNode = color("#38bdf8").mul(emissiveScale).mul(uniforms.emissiveBoost);
      mat.opacityNode = float(Math.min(0.65, desc.opacity));
    }
    return mat;
  }

  // 3. Glass / Translucent Visors / Lenses
  if (kind === "ue5_glass") {
    const mat = new MeshPhysicalNodeMaterial({
      transparent: true,
      depthWrite: false,
      metalness: 0.0,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: 0.35,
      side: THREE.DoubleSide,
    });
    if (maps.diffuse) {
      const d = sampleUe5(maps.diffuse, uv(0));
      mat.colorNode = d.rgb;
      const fres = pow(clamp(float(1.0).sub(dot(normalView, positionViewDirection).abs()), 0, 1), 2.4);
      const baseAlpha = maps.opacity
        ? sampleUe5(maps.opacity, uv(0)).r.mul(desc.opacity)
        : float(desc.opacity < 0.99 ? desc.opacity : 0.32);
      mat.opacityNode = clamp(baseAlpha.add(fres.mul(0.25)), 0.05, 0.92);
    } else {
      mat.colorNode = color("#93c5fd");
      mat.opacityNode = float(desc.opacity < 0.99 ? desc.opacity : 0.3);
    }
    if (maps.srm) {
      mat.roughnessNode = clamp(sampleUe5(maps.srm, uv(0)).g.mul(uniforms.roughnessScale), 0.04, 0.9);
    }
    if (maps.normal) {
      mat.normalNode = normalMap(unpackUe5NormalNode(maps.normal, uv(0)));
    }
    if (maps.emissive) {
      mat.emissiveNode = sampleUe5(maps.emissive, uv(0))
        .rgb.mul(emissiveScale)
        .mul(uniforms.emissiveBoost);
    }
    return mat;
  }

  // 4. Eye Stack (Luminous Sclera/Iris Scatter + Cornea Clearcoat Catchlights)
  if (kind === "ue5_eye") {
    const mat = new MeshPhysicalNodeMaterial({
      roughness: 0.24,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.42,
      side: THREE.FrontSide,
    });
    const eyeRough = maps.srm
      ? clamp(sampleUe5(maps.srm, uv(0)).g.mul(0.45).add(0.14).mul(uniforms.roughnessScale), 0.12, 0.42)
      : clamp(float(0.24).mul(uniforms.roughnessScale), 0.12, 0.42);
    mat.roughnessNode = eyeRough;
    mat.metalnessNode = float(0.0);
    if (maps.normal) {
      mat.normalNode = normalMap(unpackUe5NormalNode(maps.normal, uv(0)));
    }

    if (maps.diffuse) {
      const diff = sampleUe5(maps.diffuse, uv(0));
      mat.colorNode = diff.rgb;

      const nView = normalize(normalView);
      const keyDir = normalize(vec3(0.42, 0.56, 0.72));
      const fillDir = normalize(vec3(-0.45, 0.35, 0.82));
      const h1 = normalize(keyDir.add(positionViewDirection));
      const h2 = normalize(fillDir.add(positionViewDirection));
      const catch1 = pow(clamp(dot(nView, h1), 0.0, 1.0), 140.0).mul(0.95);
      const catch2 = pow(clamp(dot(nView, h2), 0.0, 1.0), 90.0).mul(0.32);
      const catchlights = vec3(1.0, 0.99, 0.96).mul(catch1.add(catch2));
      const eyeScatter = diff.rgb.mul(0.38);
      const emLift = maps.emissive
        ? sampleUe5(maps.emissive, uv(0)).rgb.mul(desc.emissionStrength).mul(uniforms.emissiveBoost)
        : float(0.0);
      mat.emissiveNode = clamp(eyeScatter.add(catchlights).add(emLift), 0.0, 0.98);
    }
    return mat;
  }

  // 5. Hair (Silky Pastel Sheen, Non-Metallic Strands, Translucent Backlit Lift)
  if (kind === "ue5_hair") {
    const mat = new MeshPhysicalNodeMaterial({
      roughness: 0.46,
      metalness: 0.0,
      sheen: 0.65,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color("#f8fafc"),
      side: THREE.DoubleSide,
    });
    mat.sheenNode = uniforms.hairSheen;

    const hairMetal = maps.srm
      ? maps.hairMask
        ? clamp(
            sampleUe5(maps.srm, uv(0))
              .b.mul(float(1.0).sub(clamp(sampleUe5(maps.hairMask, uv(0)).r, 0.0, 1.0)))
              .add(uniforms.metalnessBias),
            0.0,
            1.0
          )
        : clamp(sampleUe5(maps.srm, uv(0)).b.mul(0.15).add(uniforms.metalnessBias), 0.0, 0.25)
      : clamp(uniforms.metalnessBias, 0.0, 1.0);

    applyCommonUe5Surface(mat, desc, maps, uniforms, 0.46, hairMetal);

    if (maps.srm) {
      mat.roughnessNode = clamp(
        mix(float(0.46), sampleUe5(maps.srm, uv(0)).g, float(0.6)).mul(uniforms.roughnessScale),
        0.28,
        0.92
      );
    }

    if (maps.diffuse) {
      const diff = sampleUe5(maps.diffuse, uv(0));
      const lum = clamp(diff.r.mul(0.299).add(diff.g.mul(0.587)).add(diff.b.mul(0.114)), 0, 1);
      const tinted = mix(
        diff.rgb,
        uniforms.hairDyeTint.mul(lum.mul(0.85).add(0.25)),
        uniforms.hairDyeMix
      );
      mat.colorNode = tinted;
      if (!maps.opacity && desc.opacity < 0.99) {
        mat.opacityNode = diff.a.mul(desc.opacity);
        mat.alphaTest = 0.35;
      }

      const ndotv = clamp(dot(normalize(normalView), positionViewDirection).abs(), 0.0, 1.0);
      const rim = pow(float(1.0).sub(ndotv), 2.4);
      const hairRim = tinted.mul(rim.mul(0.28).add(0.12));
      mat.emissiveNode = maps.emissive
        ? sampleUe5(maps.emissive, uv(0))
            .rgb.mul(emissiveScale)
            .mul(uniforms.emissiveBoost)
            .add(hairRim)
        : hairRim;
    } else if (maps.emissive) {
      mat.emissiveNode = sampleUe5(maps.emissive, uv(0))
        .rgb.mul(emissiveScale)
        .mul(uniforms.emissiveBoost);
    }

    return mat;
  }

  // 6. PBR & Skin (M.B Per-Pixel Fortnite Skin SSS Mask on Head/Body Sheets)
  const isSkin = kind === "ue5_skin";
  const defaultRoughness = isSkin ? 0.48 : 0.52;

  const mat = new MeshPhysicalNodeMaterial({
    color: new THREE.Color("#ffffff"),
    roughness: defaultRoughness,
    metalness: 0.0,
  });

  if (maps.diffuse) {
    mat.colorNode = sampleUe5(maps.diffuse, uv(0)).rgb;
  }

  applyCommonUe5Surface(mat, desc, maps, uniforms, defaultRoughness);

  if (maps.emissive) {
    const em = sampleUe5(maps.emissive, uv(0)).rgb;
    mat.emissiveNode = em.mul(emissiveScale).mul(uniforms.emissiveBoost);
  } else if (maps.diffuse && (isSkin || maps.mask)) {
    const baseCol = sampleUe5(maps.diffuse, uv(0));
    const maskB = maps.mask ? clamp(sampleUe5(maps.mask, uv(0)).b, 0.0, 1.0) : float(0.0);
    const skinMask = isSkin ? (maps.mask ? maskB.max(0.45) : float(1.0)) : maskB;
    const ndotv = clamp(dot(normalize(normalView), positionViewDirection).abs(), 0.0, 1.0);
    const rim = pow(float(1.0).sub(ndotv), 2.1);
    mat.emissiveNode = baseCol.rgb
      .mul(vec3(0.36, 0.22, 0.18).mul(rim.mul(0.55).add(0.28)))
      .mul(skinMask)
      .mul(uniforms.skinSss);
  }

  return mat;
}
