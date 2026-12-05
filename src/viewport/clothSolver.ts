import * as THREE from "three";
import type { LoadedOw2Actor, LoadedOw2MeshEntry } from "../loader/ow2Loader";
import type { ClothActorStats, ClothSimSettings } from "../types";
import {
  buildBoneLocalBvh,
  createEmptyNearestHit,
  queryNearestPoint,
  type BoneLocalBvh,
} from "./clothBvh";

export interface ActorClothController {
  stats: ClothActorStats;
  setKeyedBones: (boneNames: Iterable<string> | null) => void;
  settlePose: (settings: ClothSimSettings) => ClothActorStats;
  step: (dt: number, settings: ClothSimSettings, clipPlaying?: boolean) => void;
  restoreRestPose: () => void;
  dispose: () => void;
}

const CANONICAL_EXCLUDED_BONES = new Set([
  "Pelvis",
  "Hips",
  "Spine_1",
  "Spine_2",
  "Spine_3",
  "Neck",
  "Head",
  "Clavicle_L",
  "Clavicle_R",
  "Arm_L",
  "Arm_R",
  "Elbow_L",
  "Elbow_R",
  "Wrist_L",
  "Wrist_R",
  "Thigh_L",
  "Thigh_R",
  "Knee_L",
  "Knee_R",
  "Foot_L",
  "Foot_R",
  "Toe_L",
  "Toe_R",
  "Jaw",
  "Eyeball_L",
  "Eyeball_R",
  "UpperLids_L",
  "UpperLids_R",
  "LowerLids_L",
  "LowerLids_R",
]);

const RE_STRUCTURAL_EXCLUDE =
  /^(root|pelvis|hips|spine_|neck|head$|clavicle_|upperarm_|lowerarm_|hand_|thumb_|index_|middle_|ring_|pinky_|thigh_|calf_|foot_|ball_|base_|aim_|deform_|ik_|vb_|facial_|f_|weapon_|attach|camera|fx_|bowtie$|waist$|headsocket)/i;
const RE_CORRECTIVE_EXCLUDE =
  /_(base|twist|corrective|metacarpal|bicep|pectoral|deltoid|glute|scapula|rib|belly|butt)s?(?:_|$|\d)/i;
const RE_DYN_BODY_EXCLUDE = /^dyn_(uppertorso|chest|breast|pec|belly|glute|butt|cheek|jaw)/i;
const RE_SIM_ACCEPT =
  /(skirt|cape|cloth|ribbon|tassel|ponytail|pigtail|hair_|scarf|coat_|dress_|apron|sash|flap|lace_|bow_|tip_|lock_|strand_|fluff_)/i;
const RE_HELPER_PIVOT = /^(base_|aim_|bowtie$|waist$)/i;
const RE_HAIR_BONE_NAME = /hair|bang|pony|pigtail|lock|strand|tip_|spl_/i;
const RE_FACIAL_BONE =
  /^(bone_03[89A-F][0-9A-F]|bone_06[0-9A-F]{2}|bone_000B|bone_0008|jaw|eyeball_|upperlids_|lowerlids_|brow|lip|cheek|tongue|teeth|nose|chin|mouth|facial_)/i;
const SCALP_ROOT_BONES = new Set(["Head", "Neck", "bone_0010", "bone_0011", "bone_0012"]);
const FACIAL_ROOT_BONES = new Set([
  "bone_000B",
  "bone_0008",
  "Jaw",
  "Eyeball_L",
  "Eyeball_R",
  "UpperLids_L",
  "UpperLids_R",
  "LowerLids_L",
  "LowerLids_R",
]);
const RE_CANONICAL_COLLIDER =
  /^(pelvis|hips|spine_|neck|head$|clavicle_|arm_|elbow_|upperarm_|lowerarm_|thigh_|knee_|calf_|foot_|bone_0053|bone_0054|bone_0010|bone_0011|bone_0012)/i;
const RE_IGNORE_COLLIDER_BONE =
  /(thumb|index|middle|ring|pinky|jaw|eye|lid|brow|lip|tongue|teeth|cheek|nose|ear|chin|mouth|facial_|fx_|^bone_03|^bone_06|^bone_001[3-9A-F]$|^bone_002[0-9A-F]$|^bone_003[89A-F]$|^bone_004[0-9A-F]$)/i;

const SKIP_COLLIDER_SHADERS = new Set(["Hair", "Eyes", "Glass / Visor", "Decal / VFX"]);

export function isCandidateSimBone(name: string): boolean {
  if (!name) return false;
  if (name.startsWith("cloth_")) return true;
  if (CANONICAL_EXCLUDED_BONES.has(name)) return false;
  if (RE_STRUCTURAL_EXCLUDE.test(name)) return false;
  if (RE_CORRECTIVE_EXCLUDE.test(name)) return false;
  if (RE_DYN_BODY_EXCLUDE.test(name)) return false;
  if (/^dyn_/i.test(name) || /^spl_/i.test(name)) return true;
  return RE_SIM_ACCEPT.test(name);
}

interface ColliderBone {
  bone: THREE.Bone;
  name: string;
  bvh: BoneLocalBvh;
  centerLocal: THREE.Vector3;
  radiusLocal: number;
  centerWorld: THREE.Vector3;
  radiusWorld: number;
  isCanonical: boolean;
  restWorldMat: THREE.Matrix4;
  worldToBone: THREE.Matrix4;
  boneToWorld: THREE.Matrix4;
  boneToWorldNormal: THREE.Matrix3;
}

interface AnchorRelRest {
  colliderIdx: number;
  restRelPos: THREE.Vector3;
  restRelQuat: THREE.Quaternion;
}

interface AnchorGroup {
  key: string;
  anchorBone: THREE.Bone | null;
  rels: AnchorRelRest[];
  activeColliders: number[];
}

interface SimBoneNode {
  index: number;
  bone: THREE.Bone;
  name: string;
  category: "cloth" | "hair";
  depth: number;
  simParent: SimBoneNode | null;
  simChildren: SimBoneNode[];
  anchorGroupIdx: number;
  chainRootIdx: number;
  neighbors: SimBoneNode[];
  restLocalQuat: THREE.Quaternion;
  restDirInParent: THREE.Vector3;
  restDirInBoneLocal: THREE.Vector3;
  poseBaseLocalQuat: THREE.Quaternion;
  poseBaseDirInParent: THREE.Vector3;
  settledLocalQuat: THREE.Quaternion;
  settledDirInParent: THREE.Vector3;
  segLen: number;
  restIsDown: boolean;
  tucked: boolean;
  restClearance: number;
  tipTucked: boolean;
  tipClearance: number;
  maxDeviationRad: number;
  phase: number;
  sampleLocals: Float32Array;
  sampleClearances: Float32Array;
  sampleCount: number;
  curTipWorld: THREE.Vector3;
  velWorld: THREE.Vector3;
  prevSolvedQuat: THREE.Quaternion;
  currSolvedQuat: THREE.Quaternion;
}

// Preallocated scratch math to keep step() & settlePose() GC-free.
const _vDown = new THREE.Vector3(0, -1, 0);
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vHead = new THREE.Vector3();
const _vCurDir = new THREE.Vector3();
const _vDirParent = new THREE.Vector3();
const _vFallbackAxis = new THREE.Vector3();
const _vTargetDir = new THREE.Vector3();
const _vDesiredDir = new THREE.Vector3();
const _vDesiredTip = new THREE.Vector3();
const _vBestPush = new THREE.Vector3();
const _vPushNorm = new THREE.Vector3();
const _vPtWorld = new THREE.Vector3();
const _vPtLocal = new THREE.Vector3();
const _vHitWorld = new THREE.Vector3();
const _vNormWorld = new THREE.Vector3();
const _vAvgNbr = new THREE.Vector3();
const _vNbrDir = new THREE.Vector3();
const _qBoneW = new THREE.Quaternion();
const _qParentW = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qSwingParent = new THREE.Quaternion();
const _qTargetLocal = new THREE.Quaternion();
const _qRel = new THREE.Quaternion();
const _mRel = new THREE.Matrix4();
const _mAnchorInv = new THREE.Matrix4();
const _vScale = new THREE.Vector3();
const _vPosRel = new THREE.Vector3();
const _hit = createEmptyNearestHit();

function collectUniqueBones(loaded: LoadedOw2Actor): THREE.Bone[] {
  const seen = new Set<THREE.Bone>();
  const out: THREE.Bone[] = [];
  for (const skel of loaded.skeletons) {
    for (const b of skel.bones) {
      if (!seen.has(b)) {
        seen.add(b);
        out.push(b);
      }
    }
  }
  return out;
}

function getMeshBones(
  meshEntry: LoadedOw2MeshEntry,
  fallbackSkeleton: THREE.Skeleton
): THREE.Bone[] {
  const skinned = meshEntry.mesh as THREE.SkinnedMesh;
  if (skinned.isSkinnedMesh && skinned.skeleton?.bones?.length) {
    return skinned.skeleton.bones;
  }
  return fallbackSkeleton.bones;
}

function findSimParent(
  bone: THREE.Bone,
  simSet: Set<THREE.Bone>
): THREE.Bone | null {
  let cur: THREE.Object3D | null = bone.parent;
  while (cur) {
    if (cur instanceof THREE.Bone) {
      if (simSet.has(cur)) return cur;
      if (!RE_HELPER_PIVOT.test(cur.name)) return null;
    }
    cur = cur.parent;
  }
  return null;
}

function findAnchorBone(
  bone: THREE.Bone,
  simSet: Set<THREE.Bone>
): THREE.Bone | null {
  let cur: THREE.Object3D | null = bone.parent;
  while (cur) {
    if (cur instanceof THREE.Bone) {
      if (!simSet.has(cur) && !RE_HELPER_PIVOT.test(cur.name)) {
        return cur;
      }
    }
    cur = cur.parent;
  }
  return null;
}

function isUnderHeadOrNeck(bone: THREE.Bone): boolean {
  let cur: THREE.Object3D | null = bone.parent;
  while (cur) {
    if (cur instanceof THREE.Bone && SCALP_ROOT_BONES.has(cur.name)) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function isExcludedHeadOrFacialBone(bone: THREE.Bone): boolean {
  if (
    CANONICAL_EXCLUDED_BONES.has(bone.name) ||
    SCALP_ROOT_BONES.has(bone.name) ||
    FACIAL_ROOT_BONES.has(bone.name) ||
    RE_STRUCTURAL_EXCLUDE.test(bone.name) ||
    RE_CORRECTIVE_EXCLUDE.test(bone.name) ||
    RE_FACIAL_BONE.test(bone.name)
  ) {
    return true;
  }
  let cur: THREE.Object3D | null = bone.parent;
  while (cur) {
    if (cur instanceof THREE.Bone) {
      if (SCALP_ROOT_BONES.has(cur.name)) return false;
      if (FACIAL_ROOT_BONES.has(cur.name) || RE_FACIAL_BONE.test(cur.name)) {
        return true;
      }
    }
    cur = cur.parent;
  }
  return false;
}

function isHairAnchorName(name: string | undefined): boolean {
  if (!name) return false;
  if (/^(head|neck)$/i.test(name)) return true;
  return name === "bone_0010" || name === "bone_0011" || name === "bone_0012";
}

function syncChainBoneWorldMatrix(bone: THREE.Bone): void {
  bone.updateMatrix();
  const parent = bone.parent;
  if (parent) {
    bone.matrixWorld.multiplyMatrices(parent.matrixWorld, bone.matrix);
  } else {
    bone.matrixWorld.copy(bone.matrix);
  }
  const kids = bone.children;
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i];
    if (child instanceof THREE.Bone) {
      if (RE_HELPER_PIVOT.test(child.name)) {
        syncChainBoneWorldMatrix(child);
      } else {
        child.updateMatrix();
        child.matrixWorld.multiplyMatrices(bone.matrixWorld, child.matrix);
      }
    }
  }
}

function hashPhase(name: string, index: number): number {
  let h = index * 131 + 17;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) | 0;
  }
  return ((h >>> 0) % 6283) * 0.001;
}

function computeColliderBounds(bvh: BoneLocalBvh): {
  center: THREE.Vector3;
  radius: number;
} {
  const b = bvh.nodeBounds;
  const cx = (b[0] + b[3]) * 0.5;
  const cy = (b[1] + b[4]) * 0.5;
  const cz = (b[2] + b[5]) * 0.5;
  const dx = b[3] - cx;
  const dy = b[4] - cy;
  const dz = b[5] - cz;
  return {
    center: new THREE.Vector3(cx, cy, cz),
    radius: Math.sqrt(dx * dx + dy * dy + dz * dz),
  };
}

function clampDirectionDownY(dir: THREE.Vector3): void {
  if (dir.y > -0.22) {
    dir.y = -0.22;
    const lenSq = dir.lengthSq();
    if (lenSq > 1e-8) {
      dir.multiplyScalar(1 / Math.sqrt(lenSq));
    } else {
      dir.set(0, -1, 0);
    }
  }
}

export function createActorClothController(loaded: LoadedOw2Actor): ActorClothController {
  const primarySkeleton = loaded.skeletons[0];
  const emptyStats: ClothActorStats = {
    clothChains: 0,
    hairChains: 0,
    simBones: 0,
    colliderBones: 0,
    colliderTris: 0,
    penetrationsBefore: 0,
    penetrationsAfter: 0,
    maxPenetrationMm: 0,
    lastSolveMs: 0,
  };

  if (!primarySkeleton) {
    return {
      stats: emptyStats,
      setKeyedBones: () => {},
      settlePose: () => ({ ...emptyStats }),
      step: () => {},
      restoreRestPose: () => {},
      dispose: () => {},
    };
  }

  loaded.root.updateMatrixWorld(true);
  const allBones = collectUniqueBones(loaded);

  // 1. Discover candidate simulation bones (by name + hair-shader mesh weights/chains)
  const candSet = new Set<THREE.Bone>();
  for (const b of allBones) {
    if (isCandidateSimBone(b.name)) {
      candSet.add(b);
    }
  }

  // Scan mesh weights across all bones for simulation weights & hair shader voting
  const weightedCand = new Set<THREE.Bone>();
  const hairVertVotes = new Map<THREE.Bone, number>();
  const totalVertVotes = new Map<THREE.Bone, number>();

  for (const mEntry of loaded.meshes) {
    if (mEntry.isOriginWeapon || mEntry.partGroup === "Attached Props") continue;
    const geo = mEntry.mesh.geometry;
    const sIdxAttr = geo.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
    const sWgtAttr = geo.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;
    if (!sIdxAttr || !sWgtAttr) continue;

    const meshBones = getMeshBones(mEntry, primarySkeleton);
    const isHairMesh = mEntry.shaderKind === "Hair";
    const vCount = sIdxAttr.count;

    for (let v = 0; v < vCount; v++) {
      let bestBone: THREE.Bone | null = null;
      let bestW = 0.25;
      for (let k = 0; k < 4; k++) {
        const w = sWgtAttr.getComponent(v, k);
        if (w <= 0) continue;
        const bIdx = sIdxAttr.getComponent(v, k);
        const bone = meshBones[bIdx];
        if (!bone) continue;
        if (w > 0.25) weightedCand.add(bone);
        if (w > bestW) {
          bestW = w;
          bestBone = bone;
        }
      }
      if (bestBone) {
        totalVertVotes.set(bestBone, (totalVertVotes.get(bestBone) ?? 0) + 1);
        if (isHairMesh) {
          hairVertVotes.set(bestBone, (hairVertVotes.get(bestBone) ?? 0) + 1);
        }
      }
    }
  }

  // Discover non-cloth_ hair chains (e.g. Widowmaker bone_0083..0087, Mercy/Illari/Juno/Domina)
  const meshHairSet = new Set<THREE.Bone>();
  for (const b of allBones) {
    if (!isUnderHeadOrNeck(b) || isExcludedHeadOrFacialBone(b)) continue;
    const totV = totalVertVotes.get(b) ?? 0;
    const hairV = hairVertVotes.get(b) ?? 0;
    if (hairV >= 16 && hairV * 2 >= totV) {
      meshHairSet.add(b);
    }
  }

  // Walk upward to scalp root to include un-weighted intermediate pivot bones in hair chains
  for (const b of Array.from(meshHairSet)) {
    let cur = b.parent;
    while (cur instanceof THREE.Bone) {
      if (SCALP_ROOT_BONES.has(cur.name) || isExcludedHeadOrFacialBone(cur)) break;
      meshHairSet.add(cur);
      cur = cur.parent;
    }
  }

  // Include direct non-excluded child bones so ponytail tips/clasps ride with the chain
  for (const b of Array.from(meshHairSet)) {
    for (const child of b.children) {
      if (child instanceof THREE.Bone && !isExcludedHeadOrFacialBone(child)) {
        meshHairSet.add(child);
      }
    }
  }

  // Require multi-bone chain (>= 2) unless explicitly hair-named to leave single-bone bangs rigid
  const discoveredHairSet = new Set<THREE.Bone>();
  for (const b of meshHairSet) {
    const parentInChain =
      b.parent instanceof THREE.Bone && (meshHairSet.has(b.parent) || candSet.has(b.parent));
    const childInChain = b.children.some(
      (c) => c instanceof THREE.Bone && (meshHairSet.has(c) || candSet.has(c))
    );
    if (parentInChain || childInChain || RE_HAIR_BONE_NAME.test(b.name)) {
      discoveredHairSet.add(b);
      candSet.add(b);
    }
  }

  // Filter out isolated unweighted non-chain helper bones
  const candParent = new Map<THREE.Bone, THREE.Bone | null>();
  const candChildCount = new Map<THREE.Bone, number>();
  for (const b of candSet) {
    const p = findSimParent(b, candSet);
    candParent.set(b, p);
    if (p) {
      candChildCount.set(p, (candChildCount.get(p) ?? 0) + 1);
    }
  }

  const simSet = new Set<THREE.Bone>();
  for (const b of candSet) {
    const hasWeights = weightedCand.has(b);
    const inChain = candParent.get(b) !== null || (candChildCount.get(b) ?? 0) >= 1;
    if (hasWeights || inChain) {
      simSet.add(b);
    }
  }

  if (simSet.size === 0) {
    return {
      stats: emptyStats,
      setKeyedBones: () => {},
      settlePose: () => ({ ...emptyStats }),
      step: () => {},
      restoreRestPose: () => {},
      dispose: () => {},
    };
  }

  // 2. Build per-bone local-space body colliders + candidate sim sample points
  const boneTriPositions = new Map<THREE.Bone, number[]>();
  const boneTriNormals = new Map<THREE.Bone, number[]>();
  const rawSampleWorldPts = new Map<THREE.Bone, THREE.Vector3[]>();

  const meshToBoneMat = new THREE.Matrix4();
  const invBoneWorld = new THREE.Matrix4();
  const triA = new THREE.Vector3();
  const triB = new THREE.Vector3();
  const triC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const triN = new THREE.Vector3();

  for (const mEntry of loaded.meshes) {
    if (mEntry.isOriginWeapon || mEntry.partGroup === "Attached Props") continue;
    const geo = mEntry.mesh.geometry;
    const posAttr = geo.getAttribute("position") as THREE.BufferAttribute | undefined;
    const sIdxAttr = geo.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
    const sWgtAttr = geo.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;
    if (!posAttr || !sIdxAttr || !sWgtAttr) continue;

    const meshBones = getMeshBones(mEntry, primarySkeleton);
    const vCount = posAttr.count;
    const isSimVert = new Uint8Array(vCount);
    const domNonSim: Array<THREE.Bone | null> = new Array(vCount).fill(null);
    const domNonSimW = new Float32Array(vCount);
    const perMeshSamples = new Map<THREE.Bone, THREE.Vector3[]>();
    const isColliderMesh = !SKIP_COLLIDER_SHADERS.has(mEntry.shaderKind);

    for (let v = 0; v < vCount; v++) {
      let simWeight = 0;
      let bestSim: THREE.Bone | null = null;
      let bestSimW = 0.35;
      let bestNonSim: THREE.Bone | null = null;
      let bestNonSimW = 0;

      for (let k = 0; k < 4; k++) {
        const w = sWgtAttr.getComponent(v, k);
        if (w <= 0) continue;
        const bIdx = sIdxAttr.getComponent(v, k);
        const bone = meshBones[bIdx];
        if (!bone) continue;
        if (simSet.has(bone)) {
          simWeight += w;
          if (w > bestSimW) {
            bestSimW = w;
            bestSim = bone;
          }
        } else if (w > bestNonSimW) {
          bestNonSimW = w;
          bestNonSim = bone;
        }
      }

      isSimVert[v] = simWeight > 0.25 ? 1 : 0;
      domNonSim[v] = bestNonSim;
      domNonSimW[v] = bestNonSimW;

      if (bestSim) {
        const wp = new THREE.Vector3(
          posAttr.getX(v),
          posAttr.getY(v),
          posAttr.getZ(v)
        ).applyMatrix4(mEntry.mesh.matrixWorld);
        let list = perMeshSamples.get(bestSim);
        if (!list) {
          list = [];
          perMeshSamples.set(bestSim, list);
        }
        list.push(wp);
      }
    }

    for (const [simBone, pts] of perMeshSamples.entries()) {
      let dst = rawSampleWorldPts.get(simBone);
      if (!dst) {
        dst = [];
        rawSampleWorldPts.set(simBone, dst);
      }
      const stride = Math.max(1, Math.floor(pts.length / 16));
      for (let i = 0; i < pts.length && dst.length < 24; i += stride) {
        dst.push(pts[i]);
      }
    }

    if (!isColliderMesh) continue;

    const indexAttr = geo.getIndex();
    const triCount = indexAttr
      ? Math.floor(indexAttr.count / 3)
      : Math.floor(vCount / 3);
    const localMeshCache = new Map<THREE.Bone, THREE.Matrix4>();

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      if (isSimVert[i0] || isSimVert[i1] || isSimVert[i2]) continue;

      const b0 = domNonSim[i0];
      const b1 = domNonSim[i1];
      const b2 = domNonSim[i2];
      let domBone: THREE.Bone | null = null;
      if (b0 && (b0 === b1 || b0 === b2)) {
        domBone = b0;
      } else if (b1 && b1 === b2) {
        domBone = b1;
      } else {
        const w0 = b0 ? domNonSimW[i0] : -1;
        const w1 = b1 ? domNonSimW[i1] : -1;
        const w2 = b2 ? domNonSimW[i2] : -1;
        domBone = w0 >= w1 && w0 >= w2 ? b0 : w1 >= w2 ? b1 : b2;
      }
      if (!domBone) continue;

      let toBone = localMeshCache.get(domBone);
      if (!toBone) {
        invBoneWorld.copy(domBone.matrixWorld).invert();
        meshToBoneMat.multiplyMatrices(invBoneWorld, mEntry.mesh.matrixWorld);
        toBone = meshToBoneMat.clone();
        localMeshCache.set(domBone, toBone);
      }

      triA.set(posAttr.getX(i0), posAttr.getY(i0), posAttr.getZ(i0)).applyMatrix4(toBone);
      triB.set(posAttr.getX(i1), posAttr.getY(i1), posAttr.getZ(i1)).applyMatrix4(toBone);
      triC.set(posAttr.getX(i2), posAttr.getY(i2), posAttr.getZ(i2)).applyMatrix4(toBone);

      e1.subVectors(triB, triA);
      e2.subVectors(triC, triA);
      triN.crossVectors(e1, e2);
      const nLen = triN.length();
      if (nLen < 1e-8) continue;
      triN.multiplyScalar(1 / nLen);

      let posArr = boneTriPositions.get(domBone);
      let normArr = boneTriNormals.get(domBone);
      if (!posArr || !normArr) {
        posArr = [];
        normArr = [];
        boneTriPositions.set(domBone, posArr);
        boneTriNormals.set(domBone, normArr);
      }
      posArr.push(triA.x, triA.y, triA.z, triB.x, triB.y, triB.z, triC.x, triC.y, triC.z);
      normArr.push(triN.x, triN.y, triN.z);
    }
  }

  const colliders: ColliderBone[] = [];
  let totalColliderTris = 0;
  for (const [bone, triPos] of boneTriPositions.entries()) {
    const triNorm = boneTriNormals.get(bone);
    if (!triNorm || triPos.length < 24 * 9) continue;
    if (RE_IGNORE_COLLIDER_BONE.test(bone.name) && !RE_CANONICAL_COLLIDER.test(bone.name)) {
      continue;
    }
    const bvh = buildBoneLocalBvh(triPos, triNorm);
    if (!bvh) continue;
    const bounds = computeColliderBounds(bvh);
    totalColliderTris += bvh.triCount;
    const centerWorld = bounds.center.clone().applyMatrix4(bone.matrixWorld);
    colliders.push({
      bone,
      name: bone.name,
      bvh,
      centerLocal: bounds.center,
      radiusLocal: bounds.radius,
      centerWorld,
      radiusWorld: bounds.radius,
      isCanonical: RE_CANONICAL_COLLIDER.test(bone.name),
      restWorldMat: bone.matrixWorld.clone(),
      worldToBone: bone.matrixWorld.clone().invert(),
      boneToWorld: bone.matrixWorld.clone(),
      boneToWorldNormal: new THREE.Matrix3().getNormalMatrix(bone.matrixWorld),
    });
  }

  // 3. Build hierarchy, depth levels, rest-pose calibration, and anchor groups
  const sortedSimBones = Array.from(simSet).sort((a, b) => a.name.localeCompare(b.name));
  const simChildrenMap = new Map<THREE.Bone, THREE.Bone[]>();
  const simParentMap = new Map<THREE.Bone, THREE.Bone | null>();
  for (const b of sortedSimBones) {
    simChildrenMap.set(b, []);
  }
  const simRoots: THREE.Bone[] = [];
  for (const b of sortedSimBones) {
    const p = findSimParent(b, simSet);
    simParentMap.set(b, p);
    if (p) {
      simChildrenMap.get(p)!.push(b);
    } else {
      simRoots.push(b);
    }
  }

  const anchorGroups: AnchorGroup[] = [];
  const anchorGroupIdxByKey = new Map<string, number>();

  function getOrCreateAnchorGroup(anchorBone: THREE.Bone | null): number {
    const key = anchorBone ? anchorBone.uuid : "__root__";
    const existing = anchorGroupIdxByKey.get(key);
    if (existing !== undefined) return existing;

    const anchorWorldInv = (anchorBone ? anchorBone.matrixWorld : loaded.root.matrixWorld)
      .clone()
      .invert();
    const rels: AnchorRelRest[] = [];
    for (let ci = 0; ci < colliders.length; ci++) {
      const c = colliders[ci];
      if (c.bone === anchorBone) continue;
      const relMat = new THREE.Matrix4().multiplyMatrices(anchorWorldInv, c.restWorldMat);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const sc = new THREE.Vector3();
      relMat.decompose(pos, quat, sc);
      rels.push({
        colliderIdx: ci,
        restRelPos: pos,
        restRelQuat: quat,
      });
    }

    const idx = anchorGroups.length;
    anchorGroupIdxByKey.set(key, idx);
    anchorGroups.push({
      key,
      anchorBone,
      rels,
      activeColliders: [],
    });
    return idx;
  }

  // Helper: nearest rest-pose surface distance across all colliders
  function queryRestSurfaceSigned(ptWorld: THREE.Vector3): {
    hit: boolean;
    dist: number;
    signed: number;
  } {
    let bestDistSq = 0.08 * 0.08;
    let bestSigned = 0;
    let anyHit = false;

    for (let ci = 0; ci < colliders.length; ci++) {
      const c = colliders[ci];
      _vPtLocal.copy(ptWorld).applyMatrix4(c.worldToBone);
      const dx = _vPtLocal.x - c.centerLocal.x;
      const dy = _vPtLocal.y - c.centerLocal.y;
      const dz = _vPtLocal.z - c.centerLocal.z;
      const maxR = c.radiusLocal + 0.09;
      if (dx * dx + dy * dy + dz * dz > maxR * maxR) continue;

      if (queryNearestPoint(c.bvh, _vPtLocal.x, _vPtLocal.y, _vPtLocal.z, 0.08, _hit)) {
        _vHitWorld.set(_hit.cx, _hit.cy, _hit.cz).applyMatrix4(c.boneToWorld);
        const wd2 = ptWorld.distanceToSquared(_vHitWorld);
        if (wd2 < bestDistSq) {
          bestDistSq = wd2;
          _vNormWorld.set(_hit.nx, _hit.ny, _hit.nz).applyMatrix3(c.boneToWorldNormal).normalize();
          bestSigned = _vB.subVectors(ptWorld, _vHitWorld).dot(_vNormWorld);
          anyHit = true;
        }
      }
    }
    return { hit: anyHit, dist: Math.sqrt(bestDistSq), signed: bestSigned };
  }

  const simNodes: SimBoneNode[] = [];
  const nodeByBone = new Map<THREE.Bone, SimBoneNode>();
  const depthLevels: SimBoneNode[][] = [];

  // BFS from roots to build topological depthLevels
  let frontier: Array<{ bone: THREE.Bone; depth: number; rootIdx: number }> = [];
  for (let r = 0; r < simRoots.length; r++) {
    frontier.push({ bone: simRoots[r], depth: 0, rootIdx: -1 });
  }

  const restParentWorldQ = new THREE.Quaternion();
  const restBoneWorldQ = new THREE.Quaternion();
  const restHeadW = new THREE.Vector3();
  const restTipW = new THREE.Vector3();
  const childPosTmp = new THREE.Vector3();
  const parentPosTmp = new THREE.Vector3();

  while (frontier.length > 0) {
    const levelNodes: SimBoneNode[] = [];
    const nextFrontier: Array<{ bone: THREE.Bone; depth: number; rootIdx: number }> = [];

    for (const item of frontier) {
      const b = item.bone;
      const idx = simNodes.length;
      const rootIdx = item.rootIdx >= 0 ? item.rootIdx : idx;
      const anchorBone = findAnchorBone(b, simSet);
      const anchorGroupIdx = getOrCreateAnchorGroup(anchorBone);

      const kids = simChildrenMap.get(b) ?? [];
      b.getWorldPosition(restHeadW);

      if (kids.length > 0) {
        restTipW.set(0, 0, 0);
        for (const k of kids) {
          k.getWorldPosition(childPosTmp);
          restTipW.add(childPosTmp);
        }
        restTipW.multiplyScalar(1 / kids.length);
      } else if (b.parent) {
        b.parent.getWorldPosition(parentPosTmp);
        _vA.subVectors(restHeadW, parentPosTmp);
        if (_vA.lengthSq() > 1e-8) {
          _vA.normalize();
        } else {
          _vA.set(0, -1, 0);
        }
        restTipW.copy(restHeadW).addScaledVector(_vA, 0.045);
      } else {
        restTipW.copy(restHeadW).setY(restHeadW.y - 0.045);
      }

      const segVec = _vA.subVectors(restTipW, restHeadW);
      const segLen = Math.max(0.015, segVec.length());
      const restDirW = segVec.lengthSq() > 1e-10 ? segVec.clone().normalize() : new THREE.Vector3(0, -1, 0);
      const restIsDown = restDirW.y < -0.25;

      const restDirInParent = restDirW.clone();
      if (b.parent) {
        b.parent.getWorldQuaternion(restParentWorldQ);
        restDirInParent.applyQuaternion(restParentWorldQ.clone().invert()).normalize();
      }
      b.getWorldQuaternion(restBoneWorldQ);
      const restDirInBoneLocal = restDirW
        .clone()
        .applyQuaternion(restBoneWorldQ.clone().invert())
        .normalize();

      const totalVotes = totalVertVotes.get(b) ?? 0;
      const hairVotes = hairVertVotes.get(b) ?? 0;
      const isHair =
        discoveredHairSet.has(b) ||
        isHairAnchorName(anchorBone?.name) ||
        RE_HAIR_BONE_NAME.test(b.name) ||
        (totalVotes > 0 && hairVotes * 2 >= totalVotes);

      let tucked = false;
      let restClearance = 0.012;
      if (colliders.length > 0) {
        const res = queryRestSurfaceSigned(restHeadW);
        if (res.hit && res.dist < 0.08) {
          if (res.signed < 0.002) {
            tucked = true;
            restClearance = 0;
          } else {
            restClearance = Math.min(0.015, Math.max(0.004, res.signed * 0.85));
          }
        }
      }

      let tipTucked = tucked;
      let tipClearance = restClearance;
      if (!tucked && colliders.length > 0) {
        const tipRes = queryRestSurfaceSigned(restTipW);
        if (tipRes.hit && tipRes.dist < 0.08) {
          if (tipRes.signed < 0.001) {
            tipTucked = true;
            tipClearance = 0;
          } else {
            tipClearance = Math.min(0.015, Math.max(0.004, tipRes.signed * 0.85));
          }
        }
      }

      // Filter tucked sample vertices, calibrate per-sample clearance, and convert to bone-local
      const rawPts = rawSampleWorldPts.get(b) ?? [];
      const keptPts: THREE.Vector3[] = [];
      const keptClear: number[] = [];
      if (!tucked && rawPts.length > 0) {
        const boneInv = b.matrixWorld.clone().invert();
        const stride = Math.max(1, Math.floor(rawPts.length / 4));
        for (let i = 0; i < rawPts.length && keptPts.length < 4; i += stride) {
          const wp = rawPts[i];
          let sc = restClearance > 0 ? restClearance : 0.01;
          if (colliders.length > 0) {
            const res = queryRestSurfaceSigned(wp);
            if (res.hit && res.dist < 0.08) {
              if (res.signed < 0.002) continue;
              sc = Math.min(0.015, Math.max(0.004, res.signed * 0.85));
            }
          }
          keptPts.push(wp.clone().applyMatrix4(boneInv));
          keptClear.push(sc);
        }
      }
      const sampleLocals = new Float32Array(keptPts.length * 3);
      const sampleClearances = new Float32Array(keptPts.length);
      for (let i = 0; i < keptPts.length; i++) {
        sampleLocals[i * 3] = keptPts[i].x;
        sampleLocals[i * 3 + 1] = keptPts[i].y;
        sampleLocals[i * 3 + 2] = keptPts[i].z;
        sampleClearances[i] = keptClear[i];
      }

      const node: SimBoneNode = {
        index: idx,
        bone: b,
        name: b.name,
        category: isHair ? "hair" : "cloth",
        depth: item.depth,
        simParent: null,
        simChildren: [],
        anchorGroupIdx,
        chainRootIdx: rootIdx,
        neighbors: [],
        restLocalQuat: b.quaternion.clone(),
        restDirInParent: restDirInParent.clone(),
        restDirInBoneLocal,
        poseBaseLocalQuat: b.quaternion.clone(),
        poseBaseDirInParent: restDirInParent.clone(),
        settledLocalQuat: b.quaternion.clone(),
        settledDirInParent: restDirInParent.clone(),
        segLen,
        restIsDown,
        tucked,
        restClearance,
        tipTucked,
        tipClearance,
        maxDeviationRad: isHair ? (restIsDown ? 1.35 : 1.72) : 1.15,
        phase: hashPhase(b.name, idx),
        sampleLocals,
        sampleClearances,
        sampleCount: keptPts.length,
        curTipWorld: restHeadW.clone().addScaledVector(restDirW, segLen),
        velWorld: new THREE.Vector3(),
        prevSolvedQuat: b.quaternion.clone(),
        currSolvedQuat: b.quaternion.clone(),
      };

      simNodes.push(node);
      nodeByBone.set(b, node);
      levelNodes.push(node);

      for (const k of kids) {
        nextFrontier.push({ bone: k, depth: item.depth + 1, rootIdx });
      }
    }

    depthLevels.push(levelNodes);
    frontier = nextFrontier;
  }

  // Wire simParent & simChildren node pointers
  for (const node of simNodes) {
    const pBone = simParentMap.get(node.bone);
    if (pBone) {
      const pNode = nodeByBone.get(pBone) ?? null;
      node.simParent = pNode;
      if (pNode) pNode.simChildren.push(node);
    }
  }

  // Build lateral neighbors among sibling cloth chains sharing the same anchorBone (< 0.15m)
  const clothRootRestPos = new Map<SimBoneNode, THREE.Vector3>();
  const clothRootsByAnchor = new Map<number, SimBoneNode[]>();
  for (const node of depthLevels[0] ?? []) {
    if (node.category !== "cloth") continue;
    const p = new THREE.Vector3();
    node.bone.getWorldPosition(p);
    clothRootRestPos.set(node, p);
    let grp = clothRootsByAnchor.get(node.anchorGroupIdx);
    if (!grp) {
      grp = [];
      clothRootsByAnchor.set(node.anchorGroupIdx, grp);
    }
    grp.push(node);
  }

  const rootNeighborRoots = new Map<number, number[]>();
  for (const grp of clothRootsByAnchor.values()) {
    if (grp.length < 2) continue;
    for (let i = 0; i < grp.length; i++) {
      const rA = grp[i];
      const pA = clothRootRestPos.get(rA)!;
      const nbrIds: number[] = [];
      for (let j = 0; j < grp.length; j++) {
        if (i === j) continue;
        const rB = grp[j];
        const pB = clothRootRestPos.get(rB)!;
        if (pA.distanceTo(pB) < 0.15) {
          nbrIds.push(rB.index);
        }
      }
      if (nbrIds.length > 0) {
        rootNeighborRoots.set(rA.index, nbrIds);
      }
    }
  }

  // Map (chainRootIdx, depth) -> node at that depth (first node of chain at depth)
  const chainDepthLookup = new Map<string, SimBoneNode[]>();
  for (const node of simNodes) {
    if (node.category !== "cloth") continue;
    const key = `${node.chainRootIdx}:${node.depth}`;
    let arr = chainDepthLookup.get(key);
    if (!arr) {
      arr = [];
      chainDepthLookup.set(key, arr);
    }
    arr.push(node);
  }

  for (const node of simNodes) {
    if (node.category !== "cloth") continue;
    const nbrRoots = rootNeighborRoots.get(node.chainRootIdx);
    if (!nbrRoots) continue;
    for (const nr of nbrRoots) {
      const matches = chainDepthLookup.get(`${nr}:${node.depth}`);
      if (matches) {
        for (const m of matches) node.neighbors.push(m);
      }
    }
  }

  let clothChains = 0;
  let hairChains = 0;
  for (const r of depthLevels[0] ?? []) {
    if (r.category === "hair") hairChains++;
    else clothChains++;
  }

  let keyedBones: Set<string> | null = null;
  let simTime = 0;
  let accumulator = 0;
  const FIXED_DT = 1 / 60;
  let lastStaticFingerprint = NaN;

  const stats: ClothActorStats = {
    clothChains,
    hairChains,
    simBones: simNodes.length,
    colliderBones: colliders.length,
    colliderTris: totalColliderTris,
    penetrationsBefore: 0,
    penetrationsAfter: 0,
    maxPenetrationMm: 0,
    lastSolveMs: 0,
  };

  function usePoseBase(node: SimBoneNode, settings: ClothSimSettings): boolean {
    return Boolean(
      keyedBones &&
        keyedBones.has(node.name) &&
        node.category === "hair" &&
        !settings.overrideClipCloth
    );
  }

  function isNodeEnabled(
    node: SimBoneNode,
    settings: ClothSimSettings,
    clipPlaying = false
  ): boolean {
    if (node.category === "cloth" && !settings.solveCloth) return false;
    if (node.category === "hair" && !settings.solveHair) return false;
    if (keyedBones && keyedBones.has(node.name) && !settings.overrideClipCloth) {
      return !clipPlaying && node.category === "hair";
    }
    return true;
  }

  function updateColliderMatrices(): void {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      c.boneToWorld.copy(c.bone.matrixWorld);
      c.worldToBone.copy(c.boneToWorld).invert();
      c.boneToWorldNormal.getNormalMatrix(c.boneToWorld);
      c.centerWorld.copy(c.centerLocal).applyMatrix4(c.boneToWorld);
      _vScale.setFromMatrixScale(c.boneToWorld);
      c.radiusWorld = c.radiusLocal * Math.max(_vScale.x, _vScale.y, _vScale.z);
    }
  }

  function updateActiveColliders(includeCanonical: boolean): void {
    for (let gi = 0; gi < anchorGroups.length; gi++) {
      const grp = anchorGroups[gi];
      const active = grp.activeColliders;
      active.length = 0;

      _mAnchorInv
        .copy(grp.anchorBone ? grp.anchorBone.matrixWorld : loaded.root.matrixWorld)
        .invert();

      for (let ri = 0; ri < grp.rels.length; ri++) {
        const rel = grp.rels[ri];
        const col = colliders[rel.colliderIdx];
        if (includeCanonical && col.isCanonical) {
          active.push(rel.colliderIdx);
          continue;
        }
        _mRel.multiplyMatrices(_mAnchorInv, col.boneToWorld);
        _mRel.decompose(_vPosRel, _qRel, _vScale);
        const disp = _vPosRel.distanceTo(rel.restRelPos);
        if (disp >= 0.015) {
          active.push(rel.colliderIdx);
          continue;
        }
        const dot = Math.min(1, Math.abs(_qRel.dot(rel.restRelQuat)));
        const angle = 2 * Math.acos(dot);
        if (angle >= 0.0872665) {
          active.push(rel.colliderIdx);
        }
      }
    }
  }

  function computeCurDirWorld(node: SimBoneNode, outDir: THREE.Vector3): void {
    node.bone.getWorldQuaternion(_qBoneW);
    outDir.copy(node.restDirInBoneLocal).applyQuaternion(_qBoneW).normalize();
  }

  function applyWorldDirectionToBone(
    node: SimBoneNode,
    targetDirW: THREE.Vector3,
    maxStepRad: number,
    fullSubtree = false,
    settings?: ClothSimSettings
  ): void {
    const usePose = Boolean(settings && usePoseBase(node, settings));
    const baseDirInParent = usePose ? node.poseBaseDirInParent : node.restDirInParent;
    const baseLocalQuat = usePose ? node.poseBaseLocalQuat : node.restLocalQuat;

    if (node.bone.parent) {
      node.bone.parent.getWorldQuaternion(_qParentW);
      _qParentInv.copy(_qParentW).invert();
      _vDirParent.copy(targetDirW).applyQuaternion(_qParentInv).normalize();
    } else {
      _vDirParent.copy(targetDirW).normalize();
    }

    const dotRest = Math.max(-1, Math.min(1, baseDirInParent.dot(_vDirParent)));
    if (dotRest < -0.9999) {
      _vFallbackAxis.set(1, 0, 0).cross(baseDirInParent);
      if (_vFallbackAxis.lengthSq() < 1e-6) {
        _vFallbackAxis.set(0, 0, 1).cross(baseDirInParent);
      }
      _vFallbackAxis.normalize();
      _qSwingParent.setFromAxisAngle(_vFallbackAxis, Math.PI);
    } else {
      _qSwingParent.setFromUnitVectors(baseDirInParent, _vDirParent);
    }

    const swingAngle = 2 * Math.acos(Math.min(1, Math.abs(_qSwingParent.w)));
    if (swingAngle > node.maxDeviationRad) {
      const t = node.maxDeviationRad / swingAngle;
      _qTargetLocal.identity();
      if (_qSwingParent.w < 0) _qSwingParent.set(-_qSwingParent.x, -_qSwingParent.y, -_qSwingParent.z, -_qSwingParent.w);
      _qSwingParent.copy(_qTargetLocal).slerp(_qSwingParent, t).normalize();
    }

    _qTargetLocal.copy(_qSwingParent).multiply(baseLocalQuat).normalize();

    if (maxStepRad > 0) {
      const dotCur = Math.min(1, Math.abs(node.bone.quaternion.dot(_qTargetLocal)));
      const curStepAngle = 2 * Math.acos(dotCur);
      if (curStepAngle < 1e-4) return;
      if (curStepAngle > maxStepRad) {
        _qTargetLocal
          .copy(node.bone.quaternion)
          .slerp(_qTargetLocal, maxStepRad / curStepAngle)
          .normalize();
      }
    }

    node.bone.quaternion.copy(_qTargetLocal);
    if (fullSubtree) {
      node.bone.updateMatrixWorld(true);
    } else {
      syncChainBoneWorldMatrix(node.bone);
    }
  }

  const _nodeNearbyCols: number[] = [];
  const _nodeSphereCenter = new THREE.Vector3();

  function gatherNodeNearbyColliders(
    headW: THREE.Vector3,
    curDirW: THREE.Vector3,
    segLen: number,
    activeCols: number[]
  ): number {
    _nodeNearbyCols.length = 0;
    _nodeSphereCenter.copy(headW).addScaledVector(curDirW, segLen * 0.5);
    const reach = segLen * 0.7 + 0.16;
    for (let i = 0; i < activeCols.length; i++) {
      const idx = activeCols[i];
      const col = colliders[idx];
      const maxD = col.radiusWorld + reach;
      if (_nodeSphereCenter.distanceToSquared(col.centerWorld) <= maxD * maxD) {
        _nodeNearbyCols.push(idx);
      }
    }
    return _nodeNearbyCols.length;
  }

  function findBestPushForPoint(
    ptWorld: THREE.Vector3,
    clearance: number,
    activeCols: number[],
    outPush: THREE.Vector3,
    currentBestPen: number
  ): number {
    let bestPen = currentBestPen;
    for (let i = 0; i < activeCols.length; i++) {
      const col = colliders[activeCols[i]];
      _vPtLocal.copy(ptWorld).applyMatrix4(col.worldToBone);
      const dx = _vPtLocal.x - col.centerLocal.x;
      const dy = _vPtLocal.y - col.centerLocal.y;
      const dz = _vPtLocal.z - col.centerLocal.z;
      const maxR = col.radiusLocal + 0.135;
      if (dx * dx + dy * dy + dz * dz > maxR * maxR) continue;

      if (queryNearestPoint(col.bvh, _vPtLocal.x, _vPtLocal.y, _vPtLocal.z, 0.13, _hit)) {
        _vHitWorld.set(_hit.cx, _hit.cy, _hit.cz).applyMatrix4(col.boneToWorld);
        const distSqW = ptWorld.distanceToSquared(_vHitWorld);
        if (distSqW < 0.13 * 0.13) {
          _vNormWorld.set(_hit.nx, _hit.ny, _hit.nz).applyMatrix3(col.boneToWorldNormal).normalize();
          const signed = _vC.subVectors(ptWorld, _vHitWorld).dot(_vNormWorld);
          if (signed < clearance) {
            const pen = clearance - signed;
            if (pen > bestPen) {
              bestPen = pen;
              outPush.copy(_vNormWorld).multiplyScalar(pen);
            }
          }
        }
      }
    }
    return bestPen;
  }

  function evaluateNodePush(
    node: SimBoneNode,
    headW: THREE.Vector3,
    curDirW: THREE.Vector3,
    marginMult: number,
    outPush: THREE.Vector3,
    fastStep = false
  ): number {
    const activeCols = anchorGroups[node.anchorGroupIdx].activeColliders;
    if (activeCols.length === 0) return 0;
    if (gatherNodeNearbyColliders(headW, curDirW, node.segLen, activeCols) === 0) {
      return 0;
    }

    let maxPen = 0;
    const nearby = _nodeNearbyCols;

    if (node.simChildren.length > 0) {
      for (let i = 0; i < node.simChildren.length; i++) {
        const child = node.simChildren[i];
        if (!child.tucked && child.restClearance > 0) {
          child.bone.getWorldPosition(_vPtWorld);
          maxPen = findBestPushForPoint(
            _vPtWorld,
            child.restClearance * marginMult,
            nearby,
            outPush,
            maxPen
          );
          if (!fastStep) {
            const cap = Math.min(2, child.sampleCount);
            for (let s = 0; s < cap; s++) {
              const off = s * 3;
              _vPtWorld
                .set(
                  child.sampleLocals[off],
                  child.sampleLocals[off + 1],
                  child.sampleLocals[off + 2]
                )
                .applyMatrix4(child.bone.matrixWorld);
              maxPen = findBestPushForPoint(
                _vPtWorld,
                child.sampleClearances[s] * marginMult,
                nearby,
                outPush,
                maxPen
              );
            }
          }
        }
      }
    } else if (!node.tipTucked && node.tipClearance > 0) {
      _vPtWorld.copy(headW).addScaledVector(curDirW, node.segLen);
      maxPen = findBestPushForPoint(
        _vPtWorld,
        node.tipClearance * marginMult,
        nearby,
        outPush,
        maxPen
      );
    }

    if (!node.tucked && node.restClearance > 0 && node.sampleCount > 0) {
      const requireDistal = node.simChildren.length > 0;
      const sampleStep = fastStep && node.sampleCount > 2 ? 2 : 1;
      for (let s = 0; s < node.sampleCount; s += sampleStep) {
        const off = s * 3;
        _vPtWorld
          .set(
            node.sampleLocals[off],
            node.sampleLocals[off + 1],
            node.sampleLocals[off + 2]
          )
          .applyMatrix4(node.bone.matrixWorld);
        if (requireDistal) {
          if (_vB.subVectors(_vPtWorld, headW).dot(curDirW) <= 0.008) continue;
        }
        maxPen = findBestPushForPoint(
          _vPtWorld,
          node.sampleClearances[s] * marginMult,
          nearby,
          outPush,
          maxPen
        );
      }
    }

    return maxPen;
  }

  function measurePenetrations(settings: ClothSimSettings): {
    count: number;
    maxPenMeters: number;
  } {
    let count = 0;
    let maxPen = 0;
    const marginMult = settings.collisionMargin;

    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i];
      if (!isNodeEnabled(node, settings) || node.tucked || node.restClearance <= 0) continue;
      const activeCols = anchorGroups[node.anchorGroupIdx].activeColliders;
      if (activeCols.length === 0) continue;

      node.bone.getWorldPosition(_vHead);
      computeCurDirWorld(node, _vCurDir);
      if (gatherNodeNearbyColliders(_vHead, _vCurDir, node.segLen, activeCols) === 0) {
        continue;
      }

      if (!node.tipTucked && node.tipClearance > 0) {
        _vPtWorld.copy(_vHead).addScaledVector(_vCurDir, node.segLen);
        const tipPen = findBestPushForPoint(
          _vPtWorld,
          node.tipClearance * marginMult,
          _nodeNearbyCols,
          _vBestPush,
          0
        );
        if (tipPen > 0.0005) {
          count++;
          if (tipPen > maxPen) maxPen = tipPen;
        }
      }

      for (let s = 0; s < node.sampleCount; s++) {
        const off = s * 3;
        _vPtWorld
          .set(
            node.sampleLocals[off],
            node.sampleLocals[off + 1],
            node.sampleLocals[off + 2]
          )
          .applyMatrix4(node.bone.matrixWorld);
        const pen = findBestPushForPoint(
          _vPtWorld,
          node.sampleClearances[s] * marginMult,
          _nodeNearbyCols,
          _vBestPush,
          0
        );
        if (pen > 0.0005) {
          count++;
          if (pen > maxPen) maxPen = pen;
        }
      }
    }
    return { count, maxPenMeters: maxPen };
  }

  function syncTipPositions(recordSettledTarget = false): void {
    accumulator = 0;
    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i];
      node.bone.getWorldPosition(_vHead);
      computeCurDirWorld(node, _vCurDir);
      node.curTipWorld.copy(_vHead).addScaledVector(_vCurDir, node.segLen);
      node.velWorld.set(0, 0, 0);
      node.prevSolvedQuat.copy(node.bone.quaternion);
      node.currSolvedQuat.copy(node.bone.quaternion);
      if (recordSettledTarget) {
        node.settledLocalQuat.copy(node.bone.quaternion);
        if (node.bone.parent) {
          node.bone.parent.getWorldQuaternion(_qParentW);
          _qParentInv.copy(_qParentW).invert();
          node.settledDirInParent.copy(_vCurDir).applyQuaternion(_qParentInv).normalize();
        } else {
          node.settledDirInParent.copy(_vCurDir);
        }
      }
    }
  }

  function runCollisionIterations(settings: ClothSimSettings, iterations: number): void {
    const marginMult = settings.collisionMargin;
    for (let it = 0; it < iterations; it++) {
      const stepBlend = it < 8 ? 0.78 : 0.55;
      for (let d = 0; d < depthLevels.length; d++) {
        const level = depthLevels[d];
        for (let ni = 0; ni < level.length; ni++) {
          const node = level[ni];
          if (!isNodeEnabled(node, settings)) continue;

          node.bone.getWorldPosition(_vHead);
          computeCurDirWorld(node, _vCurDir);
          _vBestPush.set(0, 0, 0);
          const maxPen = evaluateNodePush(node, _vHead, _vCurDir, marginMult, _vBestPush);

          if (maxPen > 0.0004) {
            if (node.restIsDown && _vBestPush.y > 0) {
              _vBestPush.y = 0;
            }
            _vTargetDir
              .copy(_vCurDir)
              .multiplyScalar(node.segLen)
              .addScaledVector(_vBestPush, stepBlend);
            if (_vTargetDir.lengthSq() > 1e-8) {
              _vTargetDir.normalize();
              if (node.restIsDown) clampDirectionDownY(_vTargetDir);
              applyWorldDirectionToBone(node, _vTargetDir, 0.25, true, settings);
            }
          }
        }

        // Azimuthal ring smoothing among sibling cloth chains
        if (it < iterations - 1) {
          for (let ni = 0; ni < level.length; ni++) {
            const node = level[ni];
            if (
              node.neighbors.length === 0 ||
              node.tucked ||
              !isNodeEnabled(node, settings)
            ) {
              continue;
            }
            computeCurDirWorld(node, _vCurDir);
            const curAngle = 2 * Math.acos(Math.min(1, Math.abs(node.bone.quaternion.dot(node.restLocalQuat))));

            _vAvgNbr.set(0, 0, 0);
            let nbrCount = 0;
            for (let k = 0; k < node.neighbors.length; k++) {
              const nbr = node.neighbors[k];
              if (nbr.tucked || !isNodeEnabled(nbr, settings)) continue;
              const nbrAngle = 2 * Math.acos(Math.min(1, Math.abs(nbr.bone.quaternion.dot(nbr.restLocalQuat))));
              if (nbrAngle > curAngle + 0.03) {
                computeCurDirWorld(nbr, _vNbrDir);
                _vAvgNbr.add(_vNbrDir);
                nbrCount++;
              }
            }
            if (nbrCount > 0 && _vAvgNbr.lengthSq() > 1e-8) {
              _vAvgNbr.normalize();
              _vTargetDir
                .copy(_vCurDir)
                .multiplyScalar(0.78)
                .addScaledVector(_vAvgNbr, 0.22)
                .normalize();
              if (node.restIsDown) clampDirectionDownY(_vTargetDir);
              applyWorldDirectionToBone(node, _vTargetDir, 0.2, true, settings);
            }
          }
        }
      }
    }
  }

  function capturePoseBaseForKeyed(): void {
    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i];
      if (keyedBones && keyedBones.has(node.name)) {
        node.poseBaseLocalQuat.copy(node.bone.quaternion);
        node.poseBaseDirInParent
          .copy(node.restDirInBoneLocal)
          .applyQuaternion(node.poseBaseLocalQuat)
          .normalize();
      } else {
        node.poseBaseLocalQuat.copy(node.restLocalQuat);
        node.poseBaseDirInParent.copy(node.restDirInParent);
      }
    }
  }

  function resetCategoryBones(settings: ClothSimSettings): void {
    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i];
      const baseQ = usePoseBase(node, settings) ? node.poseBaseLocalQuat : node.restLocalQuat;
      if (!isNodeEnabled(node, settings)) {
        if (!keyedBones || !keyedBones.has(node.name)) {
          node.bone.quaternion.copy(node.restLocalQuat);
        }
      } else {
        node.bone.quaternion.copy(baseQ);
      }
    }
    loaded.root.updateMatrixWorld(true);
  }

  function applyStaticHairGravityDrape(settings: ClothSimSettings): boolean {
    if (!settings.enabled || !settings.solveHair || settings.gravity <= 0.05) {
      return false;
    }
    const stiffFactor = 1 / (1 + settings.stiffness * 2.2);
    let anyDraped = false;
    for (let d = 0; d < depthLevels.length; d++) {
      const level = depthLevels[d];
      for (let ni = 0; ni < level.length; ni++) {
        const node = level[ni];
        if (node.category !== "hair" || !isNodeEnabled(node, settings)) continue;
        if (usePoseBase(node, settings) || node.restIsDown) continue;

        computeCurDirWorld(node, _vCurDir);
        const depthFactor = Math.min(1, 0.35 + node.depth * 0.28);
        const gravWeight = Math.min(0.92, settings.gravity * 0.78 * stiffFactor * depthFactor);
        _vTargetDir
          .copy(_vCurDir)
          .multiplyScalar(1 - gravWeight)
          .addScaledVector(_vDown, gravWeight);
        if (_vTargetDir.lengthSq() > 1e-8) {
          _vTargetDir.normalize();
          applyWorldDirectionToBone(node, _vTargetDir, 0, true, settings);
          anyDraped = true;
        }
      }
    }
    return anyDraped;
  }

  function computeColliderFingerprint(): number {
    let sum = 0;
    for (let i = 0; i < colliders.length; i++) {
      const e = colliders[i].bone.matrixWorld.elements;
      sum +=
        (e[12] * 1.13 + e[13] * 2.17 + e[14] * 3.31 + e[0] * 0.71 + e[5] * 1.37 + e[10] * 1.93) *
        (i + 1);
    }
    return sum;
  }

  function settlePose(settings: ClothSimSettings): ClothActorStats {
    const t0 = performance.now();
    loaded.root.updateMatrixWorld(true);
    updateColliderMatrices();

    // Only colliders that moved relative to anchor P push cloth during static pose settle
    updateActiveColliders(false);

    const before = measurePenetrations(settings);

    resetCategoryBones(settings);
    if (settings.enabled) {
      if (applyStaticHairGravityDrape(settings)) {
        updateActiveColliders(true);
      }
      runCollisionIterations(settings, 12);
    }
    loaded.root.updateMatrixWorld(true);
    syncTipPositions(true);
    lastStaticFingerprint = computeColliderFingerprint();

    const after = settings.enabled
      ? measurePenetrations(settings)
      : { count: before.count, maxPenMeters: before.maxPenMeters };

    stats.penetrationsBefore = before.count;
    stats.penetrationsAfter = after.count;
    stats.maxPenetrationMm = Math.round(after.maxPenMeters * 1000 * 10) / 10;
    stats.lastSolveMs = Math.round((performance.now() - t0) * 100) / 100;
    return { ...stats };
  }

  function restoreRestPose(): void {
    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i];
      if (keyedBones && keyedBones.has(node.name)) {
        if (node.category === "hair") {
          node.bone.quaternion.copy(node.poseBaseLocalQuat);
        }
        continue;
      }
      node.bone.quaternion.copy(node.restLocalQuat);
    }
    loaded.root.updateMatrixWorld(true);
    syncTipPositions(true);
    stats.penetrationsBefore = 0;
    stats.penetrationsAfter = 0;
    stats.maxPenetrationMm = 0;
    lastStaticFingerprint = computeColliderFingerprint();
  }

  function runFixedPhysicsSubstep(settings: ClothSimSettings): void {
    const hasWind = settings.windStrength > 0.01;
    // Skip idle fixed steps if no wind and all bones are settled at equilibrium velocity
    if (!hasWind) {
      let maxVelSq = 0;
      for (let i = 0; i < simNodes.length; i++) {
        const vSq = simNodes[i].velWorld.lengthSq();
        if (vSq > maxVelSq) maxVelSq = vSq;
      }
      if (maxVelSq < 1e-8) {
        const fp = computeColliderFingerprint();
        if (Number.isFinite(lastStaticFingerprint) && Math.abs(fp - lastStaticFingerprint) <= 1e-4) {
          for (let i = 0; i < simNodes.length; i++) {
            simNodes[i].prevSolvedQuat.copy(simNodes[i].currSolvedQuat);
          }
          return;
        }
        lastStaticFingerprint = fp;
      }
    }

    simTime += FIXED_DT;
    loaded.root.updateMatrixWorld(true);
    updateColliderMatrices();
    updateActiveColliders(hasWind || settings.gravity > 0.05);

    const dampFactor = Math.exp(-(2.5 + settings.damping * 14.0) * FIXED_DT);
    const springK = 18 + settings.stiffness * 95;
    const windRad = (settings.windDirectionDeg * Math.PI) / 180;
    const windBaseX = Math.cos(windRad) * settings.windStrength * 1.4;
    const windBaseZ = Math.sin(windRad) * settings.windStrength * 1.4;
    const marginMult = settings.collisionMargin;

    for (let d = 0; d < depthLevels.length; d++) {
      const level = depthLevels[d];
      for (let ni = 0; ni < level.length; ni++) {
        const node = level[ni];
        if (!isNodeEnabled(node, settings)) continue;

        node.prevSolvedQuat.copy(node.currSolvedQuat);
        node.bone.getWorldPosition(_vHead);

        // Spring pulls toward collision-free settled equilibrium direction, NOT clipping A-pose!
        if (node.bone.parent) {
          node.bone.parent.getWorldQuaternion(_qParentW);
          _vDesiredDir.copy(node.settledDirInParent).applyQuaternion(_qParentW).normalize();
        } else {
          _vDesiredDir.copy(node.settledDirInParent);
        }
        _vDesiredTip.copy(_vHead).addScaledVector(_vDesiredDir, node.segLen);

        computeCurDirWorld(node, _vCurDir);
        node.curTipWorld.copy(_vHead).addScaledVector(_vCurDir, node.segLen);

        // Gentle gravity sag only proportionally above settled posture or during active wind
        const gravScale = (1 - Math.abs(_vDesiredDir.y) * 0.55) * (hasWind ? 1.0 : 0.2);
        const accYGrav = -settings.gravity * 0.9 * gravScale;
        const gust =
          1 +
          Math.sin(simTime * 3.1 + node.phase) * settings.windTurbulence * 0.65 +
          Math.cos(simTime * 5.7 + node.phase * 1.7) * settings.windTurbulence * 0.35;
        const accWindX = windBaseX * gust;
        const accWindZ = windBaseZ * gust;
        const accWindY =
          Math.abs(settings.windStrength) *
          0.16 *
          Math.sin(simTime * 2.4 + node.phase) *
          settings.windTurbulence;

        const springX = (_vDesiredTip.x - node.curTipWorld.x) * springK;
        const springY = (_vDesiredTip.y - node.curTipWorld.y) * springK;
        const springZ = (_vDesiredTip.z - node.curTipWorld.z) * springK;

        node.velWorld.x += (accWindX + springX) * FIXED_DT;
        node.velWorld.y += (accYGrav + accWindY + springY) * FIXED_DT;
        node.velWorld.z += (accWindZ + springZ) * FIXED_DT;
        node.velWorld.multiplyScalar(dampFactor);

        if (!hasWind && node.velWorld.lengthSq() < 1e-6) {
          node.velWorld.set(0, 0, 0);
          node.currSolvedQuat.copy(node.bone.quaternion);
          continue;
        }

        const maxSpeed = Math.max(0.25, node.segLen * 6.0);
        if (node.velWorld.lengthSq() > maxSpeed * maxSpeed) {
          node.velWorld.setLength(maxSpeed);
        }

        node.curTipWorld.addScaledVector(node.velWorld, FIXED_DT);

        _vTargetDir.subVectors(node.curTipWorld, _vHead);
        if (_vTargetDir.lengthSq() > 1e-9) {
          _vTargetDir.normalize();
        } else {
          _vTargetDir.copy(_vDesiredDir);
        }
        if (node.restIsDown) clampDirectionDownY(_vTargetDir);
        applyWorldDirectionToBone(node, _vTargetDir, 0.08, false, settings);

        // Single fixed-step BVH collision push-out; full correction + strip inward velocity
        computeCurDirWorld(node, _vCurDir);
        _vBestPush.set(0, 0, 0);
        const maxPen = evaluateNodePush(node, _vHead, _vCurDir, marginMult, _vBestPush, true);
        if (maxPen > 0.0004) {
          if (node.restIsDown && _vBestPush.y > 0) {
            _vBestPush.y = 0;
          }
          const pushLenSq = _vBestPush.lengthSq();
          if (pushLenSq > 1e-10) {
            _vPushNorm.copy(_vBestPush).multiplyScalar(1 / Math.sqrt(pushLenSq));
            const vn = node.velWorld.dot(_vPushNorm);
            if (vn < 0) {
              node.velWorld.addScaledVector(_vPushNorm, -vn);
            }
            node.velWorld.multiplyScalar(0.5);
          }

          _vTargetDir
            .copy(_vCurDir)
            .multiplyScalar(node.segLen)
            .addScaledVector(_vBestPush, 1.0);
          if (_vTargetDir.lengthSq() > 1e-8) {
            _vTargetDir.normalize();
            if (node.restIsDown) clampDirectionDownY(_vTargetDir);
            applyWorldDirectionToBone(node, _vTargetDir, 0.09, false, settings);
          }
        }

        computeCurDirWorld(node, _vCurDir);
        node.curTipWorld.copy(_vHead).addScaledVector(_vCurDir, node.segLen);
      }

      // Mild lateral azimuthal ring smoothing inside fixed 60 Hz substep during wind
      if (hasWind) {
        for (let ni = 0; ni < level.length; ni++) {
          const node = level[ni];
          if (
            node.neighbors.length === 0 ||
            node.tucked ||
            !isNodeEnabled(node, settings)
          ) {
            continue;
          }
          node.bone.getWorldPosition(_vHead);
          computeCurDirWorld(node, _vCurDir);
          _vAvgNbr.set(0, 0, 0);
          let cnt = 0;
          for (let k = 0; k < node.neighbors.length; k++) {
            const nbr = node.neighbors[k];
            if (nbr.tucked || !isNodeEnabled(nbr, settings)) continue;
            computeCurDirWorld(nbr, _vNbrDir);
            _vAvgNbr.add(_vNbrDir);
            cnt++;
          }
          if (cnt > 0 && _vAvgNbr.lengthSq() > 1e-8) {
            _vAvgNbr.normalize();
            _vTargetDir.copy(_vCurDir).multiplyScalar(0.92).addScaledVector(_vAvgNbr, 0.08).normalize();
            if (node.restIsDown) clampDirectionDownY(_vTargetDir);
            applyWorldDirectionToBone(node, _vTargetDir, 0.06, false, settings);
            computeCurDirWorld(node, _vCurDir);
            node.curTipWorld.copy(_vHead).addScaledVector(_vCurDir, node.segLen);
          }
        }
      }

      for (let ni = 0; ni < level.length; ni++) {
        const node = level[ni];
        if (isNodeEnabled(node, settings)) {
          node.currSolvedQuat.copy(node.bone.quaternion);
        }
      }
    }
  }

  function step(dt: number, settings: ClothSimSettings, clipPlaying = false): void {
    if (!settings.enabled || settings.frozen || simNodes.length === 0) return;

    if (clipPlaying) {
      capturePoseBaseForKeyed();
      syncTipPositions(true);
      lastStaticFingerprint = NaN;
      return;
    }

    if (!settings.livePhysics) {
      const fp = computeColliderFingerprint();
      if (!Number.isFinite(lastStaticFingerprint) || Math.abs(fp - lastStaticFingerprint) > 1e-4) {
        lastStaticFingerprint = fp;
        loaded.root.updateMatrixWorld(true);
        updateColliderMatrices();
        updateActiveColliders(false);
        resetCategoryBones(settings);
        if (applyStaticHairGravityDrape(settings)) {
          updateActiveColliders(true);
        }
        runCollisionIterations(settings, 6);
        syncTipPositions(true);
      }
      return;
    }

    accumulator += Math.min(Math.max(dt, 0), 0.05);
    if (accumulator + 1e-6 >= FIXED_DT) {
      // Snap back to solved state before stepping physics cleanly from previous substep
      for (let i = 0; i < simNodes.length; i++) {
        const node = simNodes[i];
        if (isNodeEnabled(node, settings)) {
          node.bone.quaternion.copy(node.currSolvedQuat);
        }
      }
      let steps = 0;
      while (accumulator + 1e-6 >= FIXED_DT && steps < 2) {
        runFixedPhysicsSubstep(settings);
        accumulator = Math.max(0, accumulator - FIXED_DT);
        steps++;
      }
      if (accumulator >= FIXED_DT) {
        accumulator %= FIXED_DT;
      }
    }

    // Smooth 60Hz -> 240Hz quaternion slerp display interpolation
    const alpha = Math.max(0, Math.min(1, accumulator / FIXED_DT));
    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i];
      if (!isNodeEnabled(node, settings)) continue;
      node.bone.quaternion.copy(node.prevSolvedQuat).slerp(node.currSolvedQuat, alpha);
    }
  }

  return {
    stats,
    setKeyedBones: (boneNames: Iterable<string> | null) => {
      keyedBones = boneNames ? new Set(boneNames) : null;
      capturePoseBaseForKeyed();
    },
    settlePose,
    step,
    restoreRestPose,
    dispose: () => {
      colliders.length = 0;
      anchorGroups.length = 0;
      simNodes.length = 0;
      depthLevels.length = 0;
    },
  };
}
