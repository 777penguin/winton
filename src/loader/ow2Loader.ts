import * as THREE from "three";
import { loadDdsTexture } from "./ddsLoader";
import {
  buildOw2NodeMaterial,
  createActorUniforms,
  type Ow2ActorUniforms,
} from "../shaders/ow2Materials";
import { buildUe5NodeMaterial } from "../shaders/ue5Materials";
import type {
  BundleBone,
  BundleMaterialDesc,
  OWAnimClipData,
  SkinBundleHeader,
  StageActor,
} from "../types";

const textureCache = new Map<string, THREE.Texture>();
const texturePromiseCache = new Map<string, Promise<THREE.Texture | null>>();
const textureLoader = new THREE.TextureLoader();

const SRGB_SLOTS = new Set([
  "albedo",
  "baseColor",
  "diffuse",
  "shaded",
  "emission",
  "emissive",
  "hairAlbedo",
  "hairGlow",
  "eyeColor",
  "glassColor",
  "glassDirt",
  "glassEmission",
  "decalVfx",
  "decalAlbedo",
]);

function preloadSingleTexture(fullUrl: string, srgb: boolean): Promise<THREE.Texture | null> {
  const cacheKey = `${fullUrl}|${srgb ? "srgb" : "lin"}`;
  const existing = textureCache.get(cacheKey);
  if (existing) return Promise.resolve(existing);

  const inFlight = texturePromiseCache.get(cacheKey);
  if (inFlight) return inFlight;

  const isDds = fullUrl.split("?")[0].toLowerCase().endsWith(".dds");
  const loadTask = isDds
    ? loadDdsTexture(fullUrl, srgb)
    : textureLoader.loadAsync(fullUrl).then((tex) => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.flipY = true;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      });

  const p = loadTask
    .then((tex) => {
      textureCache.set(cacheKey, tex);
      return tex;
    })
    .catch((err) => {
      console.warn("[Winton] Texture failed to load:", fullUrl, err);
      return null;
    });

  texturePromiseCache.set(cacheKey, p);
  return p;
}

async function preloadOw2Textures(
  serverUrl: string,
  materials: Record<string, BundleMaterialDesc>
): Promise<void> {
  const jobs: Promise<THREE.Texture | null>[] = [];
  const queued = new Set<string>();

  for (const mat of Object.values(materials)) {
    for (const [slot, relUrl] of Object.entries(mat.textures)) {
      if (!relUrl) continue;
      const fullUrl = relUrl.startsWith("http") ? relUrl : `${serverUrl}${relUrl}`;
      const srgb = SRGB_SLOTS.has(slot);
      const key = `${fullUrl}|${srgb ? "srgb" : "lin"}`;
      if (!queued.has(key)) {
        queued.add(key);
        jobs.push(preloadSingleTexture(fullUrl, srgb));
      }
    }
    for (const dSlot of mat.detailSlots) {
      if (!dSlot.texUrl) continue;
      const fullUrl = dSlot.texUrl.startsWith("http")
        ? dSlot.texUrl
        : `${serverUrl}${dSlot.texUrl}`;
      const key = `${fullUrl}|lin`;
      if (!queued.has(key)) {
        queued.add(key);
        jobs.push(preloadSingleTexture(fullUrl, false));
      }
    }
  }

  await Promise.allSettled(jobs);
}

function resolveOw2Texture(
  serverUrl: string,
  relUrl: string | undefined,
  srgb: boolean
): THREE.Texture | null {
  if (!relUrl) return null;
  const fullUrl = relUrl.startsWith("http") ? relUrl : `${serverUrl}${relUrl}`;
  const cacheKey = `${fullUrl}|${srgb ? "srgb" : "lin"}`;
  const existing = textureCache.get(cacheKey);
  if (existing) return existing;

  // Fallback if not preloaded (do NOT set needsUpdate = true before image decodes)
  void preloadSingleTexture(fullUrl, srgb);
  return null;
}

export interface LoadedOw2MeshEntry {
  id: string;
  name: string;
  mesh: THREE.Mesh;
  originalMaterial: THREE.Material;
  isOriginWeapon: boolean;
  partGroup: string;
  attachmentGroup?: string;
  region: string;
  shaderKind: string;
  triangles: number;
}

export interface LoadedOw2Actor {
  root: THREE.Group;
  skeletons: THREE.Skeleton[];
  meshes: LoadedOw2MeshEntry[];
  uniforms: Ow2ActorUniforms;
  mixer: THREE.AnimationMixer;
}

function formatShaderLabel(shaderKind: string | undefined): string {
  switch (shaderKind) {
    case "ow2_hair":
    case "ow1_hair":
    case "ue5_hair":
      return "Hair";
    case "ow2_eye":
    case "ue5_eye":
      return "Eyes";
    case "glass":
    case "refractive":
    case "ue5_glass":
      return "Glass / Visor";
    case "decal":
    case "ue5_vfx":
      return "Decal / VFX";
    case "ow2_skin":
    case "ow1_skin":
    case "ue5_skin":
      return "Skin";
    case "cloth":
      return "Cloth";
    case "ue5_toon":
      return "Toon / Stylized";
    case "ue5_pbr":
      return "Outfit / PBR";
    default:
      return shaderKind?.startsWith("ue5_") ? "Outfit / PBR" : "Armor / Detail";
  }
}

type AttachmentSocket = "Torso Attachment" | "Head Attachment" | "Lower Attachment";

const STANDARD_BONE_NAMES = new Set([
  "Head",
  "Neck",
  "Pelvis",
  "Hips",
  "Camera",
  "Spine_1",
  "Spine_2",
  "Spine_3",
  "Thigh_R",
  "Thigh_L",
  "Knee_R",
  "Knee_L",
  "Foot_R",
  "Foot_L",
  "Toe_R",
  "Toe_L",
  "Arm_R",
  "Arm_L",
  "Elbow_R",
  "Elbow_L",
  "Clavicle_R",
  "Clavicle_L",
  "Wrist_R",
  "Wrist_L",
  "Weapon_R",
  "Weapon_L",
  "Jaw",
  "Eyeball_R",
  "Eyeball_L",
  "UpperLids_R",
  "UpperLids_L",
  "LowerLids_R",
  "LowerLids_L",
]);

function isStandardBodyOrFaceBone(name: string): boolean {
  if (STANDARD_BONE_NAMES.has(name) || name.startsWith("cloth_")) return true;
  if (!name.startsWith("bone_")) return false;
  const hex = parseInt(name.slice(5), 16);
  if (Number.isNaN(hex)) return false;
  if (hex <= 0x00ff) return true;
  if (hex >= 0x0380 && hex <= 0x03ff) return true;
  if (hex >= 0x0600 && hex <= 0x06ff) return true;
  return hex === 0x097f || hex === 0x0984 || hex === 0x0985;
}

function getCoreAnchorSocket(name: string): AttachmentSocket | null {
  if (
    name === "Spine_3" ||
    name === "Spine_2" ||
    name === "Spine_1" ||
    name === "bone_000F" ||
    name === "bone_0051" ||
    name === "bone_0052"
  ) {
    return "Torso Attachment";
  }
  if (name === "Head" || name === "bone_0012") {
    return "Head Attachment";
  }
  if (name === "Pelvis" || name === "Hips" || name === "bone_0054") {
    return "Lower Attachment";
  }
  return null;
}

interface AttachmentBoneInfo {
  boneToRoot: Int32Array;
  rootSockets: Map<number, AttachmentSocket>;
}

function buildAttachmentBoneMap(bones: BundleBone[]): AttachmentBoneInfo {
  const n = bones.length;
  const boneToRoot = new Int32Array(n).fill(-1);
  const rootSockets = new Map<number, AttachmentSocket>();
  const visiting = new Uint8Array(n);

  const resolve = (idx: number): number => {
    if (idx < 0 || idx >= n) return -1;
    if (boneToRoot[idx] !== -1) return boneToRoot[idx];
    if (visiting[idx] === 2) return boneToRoot[idx];
    if (visiting[idx] === 1) return -1;
    visiting[idx] = 1;

    const b = bones[idx];
    const pIdx = b.parent;
    let rootId = -1;

    if (pIdx >= 0 && pIdx < n) {
      const parentSocket = getCoreAnchorSocket(bones[pIdx].name);
      if (parentSocket && !isStandardBodyOrFaceBone(b.name)) {
        rootId = idx;
        rootSockets.set(idx, parentSocket);
      } else {
        rootId = resolve(pIdx);
      }
    }

    visiting[idx] = 2;
    boneToRoot[idx] = rootId;
    return rootId;
  };

  for (let i = 0; i < n; i++) {
    resolve(i);
  }

  return { boneToRoot, rootSockets };
}

function createSubGeometry(
  baseGeo: THREE.BufferGeometry,
  indices: Uint32Array
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  for (const [key, attr] of Object.entries(baseGeo.attributes)) {
    geo.setAttribute(key, attr);
  }
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

export async function loadOw2SkinBundle(
  serverUrl: string,
  entityPath: string,
  _isMythic: boolean,
  tweaks: StageActor["materialTweaks"],
  includeChildren = true,
  omitCockpit = false
): Promise<LoadedOw2Actor> {
  const url = `${serverUrl}/api/skin/bundle?entity=${encodeURIComponent(
    entityPath
  )}&noMatless=true&includeChildren=${includeChildren ? "true" : "false"}&omitCockpit=${
    omitCockpit ? "true" : "false"
  }`;

  const res = await fetch(url);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to load OW2 skin bundle (${res.status}): ${errText}`);
  }

  const buffer = await res.arrayBuffer();
  const view = new DataView(buffer);
  const headerLen = view.getUint32(0, true);
  const headerBytes = new Uint8Array(buffer, 4, headerLen);
  const header: SkinBundleHeader = JSON.parse(new TextDecoder().decode(headerBytes));

  const pad = (4 - (headerLen % 4)) % 4;
  const payloadBase = 4 + headerLen + pad;

  await preloadOw2Textures(serverUrl, header.materials);

  const uniforms = createActorUniforms(tweaks);
  const root = new THREE.Group();
  const skeletons: THREE.Skeleton[] = [];
  const meshEntries: LoadedOw2MeshEntry[] = [];
  const materialCache = new Map<string, THREE.Material>();

  let parentPartBoneMap: Map<string, THREE.Bone> | null = null;
  let primaryPartGroup: THREE.Group = root;
  const attachmentInfoByPart: AttachmentBoneInfo[] = [];
  const rootTriTotals = new Map<number, number>();
  const entryRootId = new Map<string, number>();

  for (let pIdx = 0; pIdx < header.parts.length; pIdx++) {
    const part = header.parts[pIdx];
    const partAttInfo = buildAttachmentBoneMap(part.bones);
    attachmentInfoByPart.push(partAttInfo);
    const partGroup = new THREE.Group();
    partGroup.name = part.name || `part_${pIdx}`;

    const boneList: THREE.Bone[] = [];
    const boneInverses: THREE.Matrix4[] = [];
    const boneMap = new Map<string, THREE.Bone>();

    for (const b of part.bones) {
      const bone = new THREE.Bone();
      bone.name = b.name;
      bone.position.set(b.localPos[0], b.localPos[1], b.localPos[2]);
      bone.quaternion.set(b.localQuat[0], b.localQuat[1], b.localQuat[2], b.localQuat[3]);
      bone.scale.set(b.localScale[0], b.localScale[1], b.localScale[2]);
      boneList.push(bone);
      boneMap.set(b.name, bone);

      const inv = new THREE.Matrix4().fromArray(b.inverseBindMatrix);
      boneInverses.push(inv);
    }

    const rootBones: THREE.Bone[] = [];
    for (let i = 0; i < part.bones.length; i++) {
      const parentIdx = part.bones[i].parent;
      if (parentIdx >= 0 && parentIdx < boneList.length) {
        boneList[parentIdx].add(boneList[i]);
      } else {
        rootBones.push(boneList[i]);
      }
    }

    for (const rb of rootBones) {
      partGroup.add(rb);
    }
    partGroup.updateMatrixWorld(true);

    const skeleton = boneList.length > 0 ? new THREE.Skeleton(boneList, boneInverses) : null;
    if (skeleton) {
      skeletons.push(skeleton);
    }

    if (pIdx === 0) {
      parentPartBoneMap = boneMap;
      primaryPartGroup = partGroup;
      root.add(partGroup);
    } else {
      let attached = false;
      if (part.attachment && parentPartBoneMap) {
        const parentEmpty = header.parts[0]?.empties.find((e) => e.name === part.attachment);
        const targetBoneName = parentEmpty?.hardpoint || part.attachment;
        const targetBone = parentPartBoneMap.get(targetBoneName);
        if (targetBone) {
          if (parentEmpty) {
            partGroup.position.set(
              parentEmpty.position[0],
              parentEmpty.position[1],
              parentEmpty.position[2]
            );
            partGroup.quaternion.set(
              parentEmpty.rotation[0],
              parentEmpty.rotation[1],
              parentEmpty.rotation[2],
              parentEmpty.rotation[3]
            );
          }
          targetBone.add(partGroup);
          attached = true;
        }
      }
      if (!attached) {
        root.add(partGroup);
      }
    }

    for (let mIdx = 0; mIdx < part.meshes.length; mIdx++) {
      const mDesc = part.meshes[mIdx];
      if (mDesc.vertexCount === 0 || mDesc.indexCount === 0) {
        continue;
      }

      const geo = new THREE.BufferGeometry();

      const posArr = new Float32Array(
        buffer,
        payloadBase + mDesc.posOffset,
        mDesc.vertexCount * 3
      );
      const normArr = new Float32Array(
        buffer,
        payloadBase + mDesc.normOffset,
        mDesc.vertexCount * 3
      );
      geo.setAttribute("position", new THREE.BufferAttribute(posArr.slice(), 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(normArr.slice(), 3));

      if (mDesc.uv0Offset !== null) {
        const uv0 = new Float32Array(
          buffer,
          payloadBase + mDesc.uv0Offset,
          mDesc.vertexCount * 2
        );
        geo.setAttribute("uv", new THREE.BufferAttribute(uv0.slice(), 2));
      } else {
        geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(mDesc.vertexCount * 2), 2));
      }
      const hasUv1 = mDesc.uv1Offset !== null;
      if (mDesc.uv1Offset !== null) {
        const uv1 = new Float32Array(
          buffer,
          payloadBase + mDesc.uv1Offset,
          mDesc.vertexCount * 2
        );
        geo.setAttribute("uv1", new THREE.BufferAttribute(uv1.slice(), 2));
      }

      if (mDesc.hasSkinning && mDesc.skinIdxOffset !== null && mDesc.skinWgtOffset !== null) {
        const sIdx = new Uint16Array(
          buffer,
          payloadBase + mDesc.skinIdxOffset,
          mDesc.vertexCount * 4
        );
        const sWgt = new Float32Array(
          buffer,
          payloadBase + mDesc.skinWgtOffset,
          mDesc.vertexCount * 4
        );
        geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(sIdx.slice(), 4));
        geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sWgt.slice(), 4));
      }

      const idxArr = new Uint32Array(buffer, payloadBase + mDesc.idxOffset, mDesc.indexCount);
      geo.setIndex(new THREE.BufferAttribute(idxArr.slice(), 1));
      geo.computeBoundingSphere();

      const matDesc = header.materials[mDesc.materialKeyHex];
      const rawShaderKind = matDesc?.shaderKind ?? "";
      const isUe5 = rawShaderKind.startsWith("ue5_");

      const matCacheKey = `${mDesc.materialKeyHex}|${isUe5 ? "ue5" : "ow2"}|${hasUv1 ? "uv1" : "uv0"}|${
        mDesc.hasSkinning ? "skin" : "rigid"
      }`;
      let material = materialCache.get(matCacheKey);
      if (!material) {
        const texLookup = (relUrl: string | undefined, srgb: boolean) =>
          resolveOw2Texture(serverUrl, relUrl, srgb);
        material = isUe5
          ? buildUe5NodeMaterial(matDesc, texLookup, uniforms)
          : buildOw2NodeMaterial(matDesc, texLookup, uniforms, hasUv1);
        materialCache.set(matCacheKey, material);
      }

      const rawName = mDesc.name;
      const isCockpit = rawName.startsWith("[Cockpit]");
      const ue5TagMatch = isUe5
        ? rawName.match(/^\[(Body|Head|Hat|Face|Extra)\]\s*(.*)$/i)
        : null;
      const ue5Tag = ue5TagMatch
        ? ue5TagMatch[1].charAt(0).toUpperCase() + ue5TagMatch[1].slice(1).toLowerCase()
        : null;
      const shortName = ue5TagMatch
        ? ue5TagMatch[2] || `Submesh_${mIdx}`
        : rawName.replace(/^\[(Prop|Cockpit)\]\s*/i, "") || `Submesh_${mIdx}`;
      const shaderLabel = formatShaderLabel(rawShaderKind);
      const triTotal = Math.floor(mDesc.indexCount / 3);

      const skinIdxAttr = geo.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
      const canSplitAttachments =
        !isUe5 &&
        pIdx === 0 &&
        !mDesc.isOriginWeapon &&
        !isCockpit &&
        mDesc.hasSkinning &&
        Boolean(skeleton) &&
        Boolean(skinIdxAttr) &&
        rawShaderKind !== "ow2_hair" &&
        rawShaderKind !== "ow1_hair" &&
        rawShaderKind !== "ow2_eye" &&
        rawShaderKind !== "ow2_skin" &&
        rawShaderKind !== "ow1_skin" &&
        triTotal > 0;

      const attBoneMap = attachmentInfoByPart[pIdx].boneToRoot;
      const partitions: Array<{ rootIdx: number; geo: THREE.BufferGeometry; tris: number }> = [];

      if (canSplitAttachments && skinIdxAttr) {
        const sArr = skinIdxAttr.array as Uint16Array;
        const triRoots = new Int32Array(triTotal);
        const bucketCounts = new Map<number, number>();

        for (let t = 0; t < triTotal; t++) {
          const i0 = idxArr[t * 3];
          const i1 = idxArr[t * 3 + 1];
          const i2 = idxArr[t * 3 + 2];
          const r0 = attBoneMap[sArr[i0 * 4]] ?? -1;
          const r1 = attBoneMap[sArr[i1 * 4]] ?? -1;
          const r2 = attBoneMap[sArr[i2 * 4]] ?? -1;

          let r = -1;
          if (r0 !== -1 && (r0 === r1 || r0 === r2)) r = r0;
          else if (r1 !== -1 && r1 === r2) r = r1;

          triRoots[t] = r;
          bucketCounts.set(r, (bucketCounts.get(r) ?? 0) + 1);
        }

        let topAttRoot = -1;
        let topAttCount = 0;
        for (const [r, cnt] of bucketCounts.entries()) {
          if (r !== -1 && cnt > topAttCount) {
            topAttRoot = r;
            topAttCount = cnt;
          }
        }

        const isGlass = rawShaderKind === "glass" || rawShaderKind === "refractive";
        const wholeThreshold = isGlass ? triTotal * 0.4 : triTotal * 0.55;

        if (topAttRoot !== -1 && topAttCount >= wholeThreshold) {
          partitions.push({ rootIdx: topAttRoot, geo, tris: triTotal });
        } else {
          const keptRoots = new Set<number>();
          for (const [r, cnt] of bucketCounts.entries()) {
            if (r !== -1 && (cnt >= 80 || cnt >= triTotal * 0.2)) {
              keptRoots.add(r);
            }
          }

          if (keptRoots.size === 0) {
            partitions.push({ rootIdx: -1, geo, tris: triTotal });
          } else {
            const perRootIndices = new Map<number, number[]>();
            for (let t = 0; t < triTotal; t++) {
              const bucket = keptRoots.has(triRoots[t]) ? triRoots[t] : -1;
              let list = perRootIndices.get(bucket);
              if (!list) {
                list = [];
                perRootIndices.set(bucket, list);
              }
              list.push(idxArr[t * 3], idxArr[t * 3 + 1], idxArr[t * 3 + 2]);
            }

            for (const [r, indList] of perRootIndices.entries()) {
              if (indList.length === 0) continue;
              const subIndices = new Uint32Array(indList);
              const subGeo = createSubGeometry(geo, subIndices);
              partitions.push({
                rootIdx: r,
                geo: subGeo,
                tris: Math.floor(subIndices.length / 3),
              });
            }
            if (partitions.length > 1) {
              geo.dispose();
            }
          }
        }
      } else {
        partitions.push({ rootIdx: -1, geo, tris: triTotal });
      }

      for (const partSlice of partitions) {
        let mesh: THREE.Mesh;
        if (mDesc.hasSkinning && skeleton) {
          const skinned = new THREE.SkinnedMesh(partSlice.geo, material);
          partGroup.add(skinned);
          skinned.bind(skeleton, new THREE.Matrix4());
          mesh = skinned;
        } else {
          mesh = new THREE.Mesh(partSlice.geo, material);
          partGroup.add(mesh);
        }

        const entryId =
          partSlice.rootIdx >= 0
            ? `${pIdx}_${mIdx}_${rawName}__att_${partSlice.rootIdx}`
            : `${pIdx}_${mIdx}_${rawName}`;

        if (partSlice.rootIdx >= 0) {
          rootTriTotals.set(
            partSlice.rootIdx,
            (rootTriTotals.get(partSlice.rootIdx) ?? 0) + partSlice.tris
          );
          entryRootId.set(entryId, partSlice.rootIdx);
        }

        const partGroupLabel = ue5Tag
          ? ue5Tag
          : mDesc.isOriginWeapon
            ? "Weapons"
            : isCockpit
              ? "Cockpit"
              : pIdx > 0
                ? "Attached Props"
                : partSlice.rootIdx >= 0
                  ? "Attachments"
                  : "Character Body";

        mesh.name = shortName;
        mesh.frustumCulled = false;
        if (rawShaderKind === "ue5_eye" || rawShaderKind === "ow2_eye") {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
        meshEntries.push({
          id: entryId,
          name: shortName,
          mesh,
          originalMaterial: material,
          isOriginWeapon: mDesc.isOriginWeapon,
          partGroup: partGroupLabel,
          attachmentGroup: ue5Tag ?? undefined,
          region: ue5Tag
            ? ue5Tag
            : mDesc.isOriginWeapon
              ? "Weapons"
              : isCockpit
                ? "Cockpit"
                : shaderLabel === "Hair"
                  ? "Hair"
                  : shaderLabel === "Eyes" || shaderLabel === "Glass / Visor"
                    ? "Eyes & Glass"
                    : shaderLabel === "Decal / VFX"
                      ? "Decals & VFX"
                      : "Body & Armor",
          shaderKind: shaderLabel,
          triangles: partSlice.tris,
        });
      }
    }
  }

  // Name discovered pIdx === 0 attachment roots generally by socket & triangle size
  const rootLabels = new Map<number, string>();
  const primarySockets = attachmentInfoByPart[0]?.rootSockets;
  if (primarySockets && rootTriTotals.size > 0) {
    const bySocket = new Map<AttachmentSocket, Array<{ rootIdx: number; tris: number }>>();
    for (const [rootIdx, tris] of rootTriTotals.entries()) {
      const sock = primarySockets.get(rootIdx) ?? "Torso Attachment";
      const list = bySocket.get(sock) ?? [];
      list.push({ rootIdx, tris });
      bySocket.set(sock, list);
    }
    for (const [sock, list] of bySocket.entries()) {
      list.sort((a, b) => b.tris - a.tris);
      for (let i = 0; i < list.length; i++) {
        rootLabels.set(list[i].rootIdx, list.length === 1 ? sock : `${sock} ${i + 1}`);
      }
    }
  }

  for (const entry of meshEntries) {
    const shortName = entry.mesh.name;
    if (entry.attachmentGroup && entry.partGroup === entry.attachmentGroup) {
      entry.name = `${entry.attachmentGroup} · ${entry.shaderKind} (${shortName})`;
      entry.mesh.name = entry.name;
      continue;
    }
    if (entry.isOriginWeapon) {
      entry.name = `Weapon · ${entry.shaderKind} (${shortName})`;
      entry.mesh.name = entry.name;
      continue;
    }
    if (entry.partGroup === "Cockpit") {
      entry.name = `Cockpit · ${entry.shaderKind} (${shortName})`;
      entry.mesh.name = entry.name;
      continue;
    }
    if (entry.partGroup === "Attached Props") {
      entry.attachmentGroup = "Attached Prop";
      entry.name = `Attached Prop · ${entry.shaderKind} (${shortName})`;
      entry.mesh.name = entry.name;
      continue;
    }

    const rIdx = entryRootId.get(entry.id);
    if (rIdx !== undefined) {
      const attLabel = rootLabels.get(rIdx) ?? "Attachment";
      entry.attachmentGroup = attLabel;
      entry.region = attLabel;
      entry.name = `${attLabel} · ${entry.shaderKind} (${shortName})`;
      entry.mesh.name = entry.name;
      continue;
    }

    entry.name = `${entry.shaderKind} (${shortName})`;
    entry.mesh.name = entry.name;
  }

  const mixer = new THREE.AnimationMixer(primaryPartGroup);
  return {
    root,
    skeletons,
    meshes: meshEntries,
    uniforms,
    mixer,
  };
}

export async function loadOw2AnimClip(
  serverUrl: string,
  clipPath: string,
  name: string,
  entityPath?: string | null,
  poseDir?: string | null
): Promise<THREE.AnimationClip> {
  const params = new URLSearchParams({ clip: clipPath });
  if (entityPath) params.set("entity", entityPath);
  if (poseDir) params.set("poseDir", poseDir);
  const res = await fetch(`${serverUrl}/api/anim?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Failed to load anim clip: ${res.status}`);
  }
  const clipData: OWAnimClipData = await res.json();
  const fps = clipData.fps || 30;
  const tracks: THREE.KeyframeTrack[] = [];

  const toSafeTimes = (kfs: { frame: number }[]) => {
    let last = -1;
    return kfs.map((k) => {
      const t = Math.max(last + 0.0001, k.frame / fps);
      last = t;
      return t;
    });
  };

  for (const bone of clipData.bones) {
    if (bone.positions.length > 0) {
      const times = toSafeTimes(bone.positions);
      const values = bone.positions.flatMap((k) => [
        k.data[0] ?? 0,
        k.data[1] ?? 0,
        k.data[2] ?? 0,
      ]);
      tracks.push(new THREE.VectorKeyframeTrack(`${bone.name}.position`, times, values));
    }
    if (bone.rotations.length > 0) {
      const times = toSafeTimes(bone.rotations);
      const values = bone.rotations.flatMap((k) => {
        const x = k.data[0] ?? 0;
        const y = k.data[1] ?? 0;
        const z = k.data[2] ?? 0;
        const w = k.data[3] ?? 1;
        const len = Math.hypot(x, y, z, w);
        return len > 1e-5 ? [x / len, y / len, z / len, w / len] : [0, 0, 0, 1];
      });
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
    }
    if (bone.scales.length > 0) {
      const times = toSafeTimes(bone.scales);
      const values = bone.scales.flatMap((k) => [
        k.data[0] ?? 1,
        k.data[1] ?? 1,
        k.data[2] ?? 1,
      ]);
      tracks.push(new THREE.VectorKeyframeTrack(`${bone.name}.scale`, times, values));
    }
  }

  const duration = Math.max(0.033, (clipData.duration || 1) / fps);
  return new THREE.AnimationClip(name, duration, tracks);
}

export function disposeOw2Actor(actor: LoadedOw2Actor) {
  actor.mixer.stopAllAction();
  const disposedMats = new Set<THREE.Material>();
  for (const entry of actor.meshes) {
    entry.mesh.geometry.dispose();
    if (!disposedMats.has(entry.originalMaterial)) {
      entry.originalMaterial.dispose();
      disposedMats.add(entry.originalMaterial);
    }
  }
}
