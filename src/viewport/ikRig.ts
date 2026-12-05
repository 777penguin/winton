import * as THREE from "three";
import { LineBasicNodeMaterial, MeshBasicNodeMaterial } from "three/webgpu";
import type {
  RigBoneSummary,
  RigDensity,
  RigHandleKind,
  RigHandleSide,
  RigHandleSummary,
  SavedPoseData,
} from "../types";

export interface PostureParams {
  leanPitch: number; // deg (+ forward, - back)
  leanRoll: number; // deg (+ right, - left)
  twistYaw: number; // deg (+ left, - right)
  headPitch: number;
  headYaw: number;
  headRoll: number;
}

export interface RigHandleDef {
  id: string;
  label: string;
  boneName: string;
  bone: THREE.Bone;
  kind: RigHandleKind;
  side: RigHandleSide;
  tier: RigDensity;
  limbId?: "hand_l" | "hand_r" | "foot_l" | "foot_r";
  rootJoint?: THREE.Bone;
  midJoint?: THREE.Bone;
  clavicleBone?: THREE.Bone;
  defaultPoleLocalDir?: THREE.Vector3;
  visualMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
}

interface BonePoseState {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

type PoseSnapshot = Map<string, BonePoseState>;

export interface OverlaySyncState {
  camera: THREE.Camera;
  density: RigDensity;
  selectedHandleId: string | null;
  selectedBoneName: string | null;
  hoveredHandleId: string | null;
  draggingHandleId: string | null;
  pinFeet: boolean;
  pinHands: boolean;
}

export interface ActorRigController {
  actorId: string;
  handles: RigHandleDef[];
  handleSummaries: RigHandleSummary[];
  hitMeshes: THREE.Mesh[];
  allBones: Map<string, THREE.Bone>;
  boneCatalog: RigBoneSummary[];
  overlayGroup: THREE.Group;
  getBone: (boneName: string) => THREE.Bone | undefined;
  getHandle: (handleId: string) => RigHandleDef | undefined;
  captureBaseIfEmpty: () => void;
  resetBaseSnapshot: () => void;
  pushUndoSnapshot: () => void;
  beginStroke: (handleId: string | null, pinFeet: boolean, pinHands: boolean) => void;
  endStroke: () => void;
  solveHandleToWorldTarget: (
    handleId: string,
    targetWorldPos: THREE.Vector3,
    opts: { pinFeet: boolean; pinHands: boolean }
  ) => void;
  applyBoneWorldQuaternion: (boneName: string, worldQuat: THREE.Quaternion) => void;
  beginPostureAdjust: (pinFeet: boolean, pinHands: boolean) => void;
  applyPostureDelta: (
    params: PostureParams,
    opts: { pinFeet: boolean; pinHands: boolean }
  ) => void;
  exportPoseData: (name: string, heroName: string) => SavedPoseData;
  applyPoseData: (pose: SavedPoseData, currentHeroName: string) => void;
  undo: () => boolean;
  resetToBase: () => boolean;
  updateEyeFollow: (cameraWorldPos: THREE.Vector3, enabled: boolean, dt: number) => void;
  syncOverlay: (state: OverlaySyncState) => void;
  dispose: () => void;
}

const CANONICAL_CORE_BONES = new Set([
  "Pelvis",
  "Hips",
  "Spine_1",
  "Spine_2",
  "Spine_3",
  "Neck",
  "Head",
  "Clavicle_L",
  "Arm_L",
  "Elbow_L",
  "Wrist_L",
  "Weapon_L",
  "Clavicle_R",
  "Arm_R",
  "Elbow_R",
  "Wrist_R",
  "Weapon_R",
  "Thigh_L",
  "Knee_L",
  "Foot_L",
  "Toe_L",
  "Thigh_R",
  "Knee_R",
  "Foot_R",
  "Toe_R",
]);

const CANONICAL_FACE_BONES = new Set([
  "Jaw",
  "Eyeball_L",
  "Eyeball_R",
  "UpperLids_L",
  "UpperLids_R",
  "LowerLids_L",
  "LowerLids_R",
]);

const SKELETON_LINE_PAIRS: Array<[string, string]> = [
  ["Pelvis", "Spine_1"],
  ["Spine_1", "Spine_2"],
  ["Spine_2", "Spine_3"],
  ["Spine_3", "Neck"],
  ["Spine_2", "Neck"],
  ["Neck", "Head"],
  ["Spine_3", "Clavicle_L"],
  ["Spine_2", "Clavicle_L"],
  ["Spine_1", "Clavicle_L"],
  ["Clavicle_L", "Arm_L"],
  ["Arm_L", "Elbow_L"],
  ["Elbow_L", "Wrist_L"],
  ["Wrist_L", "Weapon_L"],
  ["Spine_3", "Clavicle_R"],
  ["Spine_2", "Clavicle_R"],
  ["Spine_1", "Clavicle_R"],
  ["Clavicle_R", "Arm_R"],
  ["Arm_R", "Elbow_R"],
  ["Elbow_R", "Wrist_R"],
  ["Wrist_R", "Weapon_R"],
  ["Pelvis", "Hips"],
  ["Hips", "Thigh_L"],
  ["Pelvis", "Thigh_L"],
  ["Thigh_L", "Knee_L"],
  ["Knee_L", "Foot_L"],
  ["Foot_L", "Toe_L"],
  ["Hips", "Thigh_R"],
  ["Pelvis", "Thigh_R"],
  ["Thigh_R", "Knee_R"],
  ["Knee_R", "Foot_R"],
  ["Foot_R", "Toe_R"],
];

function classifyBoneGroup(name: string): RigBoneSummary["group"] {
  if (CANONICAL_CORE_BONES.has(name)) {
    if (name.includes("Wrist") || name.includes("Weapon")) return "hands";
    return "core";
  }
  if (CANONICAL_FACE_BONES.has(name)) return "face";
  return "extras";
}

function isDescendantOf(child: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = child.parent;
  while (curr) {
    if (curr === ancestor) return true;
    curr = curr.parent;
  }
  return false;
}

function colorForHandle(kind: RigHandleKind, side: RigHandleSide): THREE.Color {
  if (kind === "root") return new THREE.Color("#f59e0b");
  if (kind === "spine" || kind === "head") return new THREE.Color("#e2e8f0");
  if (kind === "pole") return new THREE.Color("#2dd4bf");
  if (kind === "fk") return new THREE.Color("#a78bfa");
  if (side === "left") return new THREE.Color("#38bdf8");
  if (side === "right") return new THREE.Color("#fb7185");
  return new THREE.Color("#e2e8f0");
}

function snapshotBones(bones: Map<string, THREE.Bone>): PoseSnapshot {
  const map: PoseSnapshot = new Map();
  for (const [name, bone] of bones.entries()) {
    map.set(name, {
      pos: bone.position.clone(),
      quat: bone.quaternion.clone(),
    });
  }
  return map;
}

function restoreSnapshot(bones: Map<string, THREE.Bone>, snap: PoseSnapshot): void {
  for (const [name, state] of snap.entries()) {
    const bone = bones.get(name);
    if (!bone) continue;
    bone.position.copy(state.pos);
    bone.quaternion.copy(state.quat);
  }
}

export function createActorRigController(
  actorId: string,
  actorRoot: THREE.Group,
  skeleton: THREE.Skeleton
): ActorRigController {
  const allBones = new Map<string, THREE.Bone>();
  for (const bone of skeleton.bones) {
    if (!allBones.has(bone.name)) {
      allBones.set(bone.name, bone);
    }
  }

  const boneCatalog: RigBoneSummary[] = Array.from(allBones.keys())
    .sort((a, b) => {
      const ga = classifyBoneGroup(a);
      const gb = classifyBoneGroup(b);
      const order = { core: 0, hands: 1, face: 2, extras: 3 };
      if (order[ga] !== order[gb]) return order[ga] - order[gb];
      return a.localeCompare(b);
    })
    .map((name) => ({ name, group: classifyBoneGroup(name) }));

  const overlayGroup = new THREE.Group();
  overlayGroup.name = `Winton_RigOverlay_${actorId}`;
  overlayGroup.visible = false;

  const sphereGeo = new THREE.SphereGeometry(1, 14, 10);
  const hitGeo = new THREE.SphereGeometry(1, 10, 8);
  const hitMat = new MeshBasicNodeMaterial({
    color: new THREE.Color("#ffffff"),
    transparent: true,
    opacity: 0.0,
    depthTest: false,
    depthWrite: false,
  });

  const handles: RigHandleDef[] = [];
  const handleById = new Map<string, RigHandleDef>();
  const hitMeshes: THREE.Mesh[] = [];

  const registerHandle = (def: Omit<RigHandleDef, "visualMesh" | "hitMesh">) => {
    const mat = new MeshBasicNodeMaterial({
      color: colorForHandle(def.kind, def.side),
      transparent: true,
      opacity: 0.38,
      depthTest: false,
      depthWrite: false,
    });
    const visualMesh = new THREE.Mesh(sphereGeo, mat);
    visualMesh.name = `RigVis_${def.id}`;
    visualMesh.renderOrder = 999;

    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.name = `RigHit_${def.id}`;
    hitMesh.renderOrder = 999;
    hitMesh.userData.rigHandleId = def.id;
    hitMesh.userData.actorId = actorId;

    overlayGroup.add(visualMesh, hitMesh);
    hitMeshes.push(hitMesh);

    const full: RigHandleDef = { ...def, visualMesh, hitMesh };
    handles.push(full);
    handleById.set(def.id, full);
  };

  // Ordered bottom-to-top spine chain
  const spineChain: THREE.Bone[] = [];
  for (const sName of ["Spine_1", "Spine_2", "Spine_3"]) {
    const sb = allBones.get(sName);
    if (sb) spineChain.push(sb);
  }
  const neckBone = allBones.get("Neck");
  const headBone = allBones.get("Head");
  const pelvis = allBones.get("Pelvis") ?? allBones.get("Hips");

  // Bind-time parent-space basis for anatomical eye look-at tracking (OW2 + Fortnite Eyeball_L/R)
  interface EyeTrackerEntry {
    name: string;
    bone: THREE.Bone;
    fwdInParent: THREE.Vector3;
    upInParent: THREE.Vector3;
    rightInParent: THREE.Vector3;
    baseLocalQuat: THREE.Quaternion | null;
  }
  const eyeTrackers: EyeTrackerEntry[] = [];
  {
    actorRoot.updateMatrixWorld(true);
    const rootWorldQ = actorRoot.getWorldQuaternion(new THREE.Quaternion());
    const actorFwdW = new THREE.Vector3(0, 0, 1).applyQuaternion(rootWorldQ).normalize();
    const actorUpW = new THREE.Vector3(0, 1, 0).applyQuaternion(rootWorldQ).normalize();
    const pWorldQ = new THREE.Quaternion();
    for (const eyeName of ["Eyeball_L", "Eyeball_R"]) {
      const eyeBone = allBones.get(eyeName);
      if (!eyeBone) continue;
      if (eyeBone.parent) {
        eyeBone.parent.getWorldQuaternion(pWorldQ).invert();
      } else {
        pWorldQ.identity();
      }
      const fwdInParent = actorFwdW.clone().applyQuaternion(pWorldQ).normalize();
      const upInParent = actorUpW.clone().applyQuaternion(pWorldQ);
      upInParent.addScaledVector(fwdInParent, -upInParent.dot(fwdInParent)).normalize();
      const rightInParent = new THREE.Vector3().crossVectors(upInParent, fwdInParent).normalize();
      eyeTrackers.push({
        name: eyeName,
        bone: eyeBone,
        fwdInParent,
        upInParent,
        rightInParent,
        baseLocalQuat: null,
      });
    }
  }
  let eyeFollowWasActive = false;
  const _eyeCamLocal = new THREE.Vector3();
  const _eyeParentInvMat = new THREE.Matrix4();
  const _eyeToCam = new THREE.Vector3();
  const _eyeClampedDir = new THREE.Vector3();
  const _eyeDeltaQ = new THREE.Quaternion();
  const _eyeTargetQ = new THREE.Quaternion();

  // --- Essential Handles (Clean 7-point rig) ---
  if (pelvis) {
    registerHandle({
      id: "pelvis",
      label: "Pelvis (Root)",
      boneName: pelvis.name,
      bone: pelvis,
      kind: "root",
      side: "center",
      tier: "essential",
    });
  }

  const chestBone = allBones.get("Spine_3") ?? allBones.get("Spine_2") ?? allBones.get("Spine_1");
  if (chestBone) {
    registerHandle({
      id: "chest",
      label: "Chest (Torso Bend)",
      boneName: chestBone.name,
      bone: chestBone,
      kind: "spine",
      side: "center",
      tier: "essential",
    });
  }

  if (headBone) {
    registerHandle({
      id: "head",
      label: "Head (Look Aim)",
      boneName: headBone.name,
      bone: headBone,
      kind: "head",
      side: "center",
      tier: "essential",
    });
  }

  // Arms
  for (const [sideTag, sideLabel, armSide] of [
    ["l", "L", "left"],
    ["r", "R", "right"],
  ] as const) {
    const wrist = allBones.get(`Wrist_${sideLabel}`);
    const elbow = allBones.get(`Elbow_${sideLabel}`);
    const arm = allBones.get(`Arm_${sideLabel}`);
    const clavicle = allBones.get(`Clavicle_${sideLabel}`);
    const poleDir = new THREE.Vector3(
      armSide === "left" ? 0.32 : -0.32,
      -0.14,
      -1.0
    ).normalize();

    if (wrist && elbow && arm && isDescendantOf(wrist, elbow) && isDescendantOf(elbow, arm)) {
      registerHandle({
        id: `hand_${sideTag}`,
        label: `${sideLabel} Hand`,
        boneName: wrist.name,
        bone: wrist,
        kind: "limb_ik",
        side: armSide,
        tier: "essential",
        limbId: `hand_${sideTag}`,
        rootJoint: arm,
        midJoint: elbow,
        clavicleBone: clavicle,
        defaultPoleLocalDir: poleDir.clone(),
      });

      registerHandle({
        id: `elbow_${sideTag}`,
        label: `${sideLabel} Elbow Pole`,
        boneName: elbow.name,
        bone: elbow,
        kind: "pole",
        side: armSide,
        tier: "full",
        limbId: `hand_${sideTag}`,
        rootJoint: arm,
        midJoint: elbow,
        defaultPoleLocalDir: poleDir.clone(),
      });
    } else if (wrist) {
      registerHandle({
        id: `hand_${sideTag}`,
        label: `${sideLabel} Hand (Rotate)`,
        boneName: wrist.name,
        bone: wrist,
        kind: "fk",
        side: armSide,
        tier: "essential",
      });
    }

    if (clavicle) {
      registerHandle({
        id: `shoulder_${sideTag}`,
        label: `${sideLabel} Clavicle (Rotate)`,
        boneName: clavicle.name,
        bone: clavicle,
        kind: "fk",
        side: armSide,
        tier: "full",
      });
    }
  }

  // Legs
  for (const [sideTag, sideLabel, legSide] of [
    ["l", "L", "left"],
    ["r", "R", "right"],
  ] as const) {
    const foot = allBones.get(`Foot_${sideLabel}`);
    const knee = allBones.get(`Knee_${sideLabel}`);
    const thigh = allBones.get(`Thigh_${sideLabel}`);
    const toe = allBones.get(`Toe_${sideLabel}`);
    const poleDir = new THREE.Vector3(0, 0.04, 1.0).normalize();

    if (foot && knee && thigh && isDescendantOf(foot, knee) && isDescendantOf(knee, thigh)) {
      registerHandle({
        id: `foot_${sideTag}`,
        label: `${sideLabel} Foot`,
        boneName: foot.name,
        bone: foot,
        kind: "limb_ik",
        side: legSide,
        tier: "essential",
        limbId: `foot_${sideTag}`,
        rootJoint: thigh,
        midJoint: knee,
        defaultPoleLocalDir: poleDir.clone(),
      });

      registerHandle({
        id: `knee_${sideTag}`,
        label: `${sideLabel} Knee Pole`,
        boneName: knee.name,
        bone: knee,
        kind: "pole",
        side: legSide,
        tier: "full",
        limbId: `foot_${sideTag}`,
        rootJoint: thigh,
        midJoint: knee,
        defaultPoleLocalDir: poleDir.clone(),
      });
    } else if (foot) {
      registerHandle({
        id: `foot_${sideTag}`,
        label: `${sideLabel} Foot (Rotate)`,
        boneName: foot.name,
        bone: foot,
        kind: "fk",
        side: legSide,
        tier: "essential",
      });
    }

    if (toe) {
      registerHandle({
        id: `toe_${sideTag}`,
        label: `${sideLabel} Toe (Rotate)`,
        boneName: toe.name,
        bone: toe,
        kind: "fk",
        side: legSide,
        tier: "full",
      });
    }
  }

  // Full Rig Extra Spine / Neck / Weapon FK Handles
  const waist = allBones.get("Spine_1");
  if (waist && chestBone && waist !== chestBone) {
    registerHandle({
      id: "waist",
      label: "Lower Spine (Rotate)",
      boneName: waist.name,
      bone: waist,
      kind: "fk",
      side: "center",
      tier: "full",
    });
  }
  const midSpine = allBones.get("Spine_2");
  if (midSpine && chestBone && midSpine !== chestBone) {
    registerHandle({
      id: "mid_spine",
      label: "Mid Spine (Rotate)",
      boneName: midSpine.name,
      bone: midSpine,
      kind: "fk",
      side: "center",
      tier: "full",
    });
  }
  if (neckBone) {
    registerHandle({
      id: "neck",
      label: "Neck (Rotate)",
      boneName: neckBone.name,
      bone: neckBone,
      kind: "fk",
      side: "center",
      tier: "full",
    });
  }
  for (const [sideTag, sideLabel, wpSide] of [
    ["l", "L", "left"],
    ["r", "R", "right"],
  ] as const) {
    const wp = allBones.get(`Weapon_${sideLabel}`);
    if (wp) {
      registerHandle({
        id: `weapon_${sideTag}`,
        label: `${sideLabel} Weapon (Rotate)`,
        boneName: wp.name,
        bone: wp,
        kind: "fk",
        side: wpSide,
        tier: "full",
      });
    }
  }

  // Skeleton Line Guide
  const validLinePairs: Array<[THREE.Bone, THREE.Bone]> = [];
  const usedPairs = new Set<string>();
  for (const [aName, bName] of SKELETON_LINE_PAIRS) {
    const a = allBones.get(aName);
    const b = allBones.get(bName);
    if (!a || !b) continue;
    const key = `${aName}->${bName}`;
    if (usedPairs.has(key)) continue;
    usedPairs.add(key);
    validLinePairs.push([a, b]);
  }

  const linePositions = new Float32Array(Math.max(1, validLinePairs.length * 6));
  const lineGeo = new THREE.BufferGeometry();
  const lineAttr = new THREE.BufferAttribute(linePositions, 3);
  lineAttr.setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute("position", lineAttr);
  const lineMat = new LineBasicNodeMaterial({
    color: new THREE.Color("#cbd5e1"),
    transparent: true,
    opacity: 0.2,
    depthTest: false,
    depthWrite: false,
  });
  const lineSegments = new THREE.LineSegments(lineGeo, lineMat);
  lineSegments.renderOrder = 998;
  lineSegments.frustumCulled = false;
  if (validLinePairs.length > 0) {
    overlayGroup.add(lineSegments);
  }

  let baseSnapshot: PoseSnapshot | null = null;
  let postureSnapshot: PoseSnapshot | null = null;
  const undoStack: PoseSnapshot[] = [];
  const pinnedTargets = new Map<string, THREE.Vector3>();
  const posturePinnedTargets = new Map<string, THREE.Vector3>();
  const limbPoleOverrides = new Map<string, THREE.Vector3>();

  // Stroke-start caches to prevent iterative twist drift & spine buckling
  const strokeBoneQuats = new Map<string, THREE.Quaternion>();
  const strokePivotWorld = new THREE.Vector3();
  const strokeDirWorld = new THREE.Vector3(0, 1, 0);
  const strokePoleLockedEff = new THREE.Vector3();
  let activeStrokeHandleId: string | null = null;

  // Scratch vectors & quaternions
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpU = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const tmpPole = new THREE.Vector3();
  const tmpBTarget = new THREE.Vector3();
  const tmpAxis = new THREE.Vector3();
  const tmpDeltaQ = new THREE.Quaternion();
  const tmpWorldQ = new THREE.Quaternion();
  const tmpParentWorldQ = new THREE.Quaternion();
  const tmpActorWorldQ = new THREE.Quaternion();
  const tmpInvActorWorldQ = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();

  const applyWorldRotation = (bone: THREE.Bone, deltaWorldQuat: THREE.Quaternion) => {
    bone.getWorldQuaternion(tmpWorldQ);
    if (bone.parent) {
      bone.parent.getWorldQuaternion(tmpParentWorldQ);
      bone.quaternion
        .copy(tmpParentWorldQ.invert().multiply(deltaWorldQuat).multiply(tmpWorldQ))
        .normalize();
    } else {
      bone.quaternion.copy(deltaWorldQuat).multiply(tmpWorldQ).normalize();
    }
    bone.updateMatrixWorld(true);
  };

  const rotateBoneFromTo = (
    bone: THREE.Bone,
    fromDirWorld: THREE.Vector3,
    toDirWorld: THREE.Vector3,
    fraction = 1.0,
    maxAngleRad = Math.PI
  ) => {
    const dot = THREE.MathUtils.clamp(fromDirWorld.dot(toDirWorld), -1, 1);
    if (dot > 0.99999) return;
    tmpDeltaQ.setFromUnitVectors(fromDirWorld, toDirWorld);
    const fullAngle = 2 * Math.acos(THREE.MathUtils.clamp(tmpDeltaQ.w, -1, 1));
    if (fullAngle < 1e-4) return;
    const clampedAngle = Math.min(maxAngleRad, fullAngle * fraction);
    const sinHalf = Math.sqrt(Math.max(0, 1 - tmpDeltaQ.w * tmpDeltaQ.w));
    if (sinHalf < 1e-6) return;
    tmpAxis.set(tmpDeltaQ.x / sinHalf, tmpDeltaQ.y / sinHalf, tmpDeltaQ.z / sinHalf);
    tmpDeltaQ.setFromAxisAngle(tmpAxis, clampedAngle);
    applyWorldRotation(bone, tmpDeltaQ);
  };

  const solveTwoBoneAnalytic = (
    limbHandle: RigHandleDef,
    targetWorldPos: THREE.Vector3,
    allowClavicleFollow: boolean
  ) => {
    const rootJoint = limbHandle.rootJoint;
    const midJoint = limbHandle.midJoint;
    const effBone = limbHandle.bone;
    if (!rootJoint || !midJoint) return;

    // Optional gentle clavicle follow-through on extended arm reaches (relative to stroke start)
    if (allowClavicleFollow && limbHandle.clavicleBone) {
      const clav = limbHandle.clavicleBone;
      const startQ = strokeBoneQuats.get(clav.name);
      if (startQ) {
        clav.quaternion.copy(startQ);
        clav.updateMatrixWorld(true);
      }
      rootJoint.getWorldPosition(tmpA);
      midJoint.getWorldPosition(tmpB);
      effBone.getWorldPosition(tmpC);
      const maxReach = tmpA.distanceTo(tmpB) + tmpB.distanceTo(tmpC);
      const distToTarget = tmpA.distanceTo(targetWorldPos);
      if (maxReach > 1e-4 && distToTarget > maxReach * 0.80) {
        clav.getWorldPosition(tmpU);
        const curDir = tmpA.clone().sub(tmpU);
        const tgtDir = targetWorldPos.clone().sub(tmpU);
        if (curDir.lengthSq() > 1e-6 && tgtDir.lengthSq() > 1e-6) {
          curDir.normalize();
          tgtDir.normalize();
          const reachRatio = THREE.MathUtils.clamp(
            (distToTarget - maxReach * 0.80) / (maxReach * 0.35),
            0,
            1
          );
          rotateBoneFromTo(clav, curDir, tgtDir, 0.28 * reachRatio, 0.28);
        }
      }
    }

    rootJoint.getWorldPosition(tmpA);
    midJoint.getWorldPosition(tmpB);
    effBone.getWorldPosition(tmpC);

    const len1 = tmpA.distanceTo(tmpB);
    const len2 = tmpB.distanceTo(tmpC);
    if (len1 < 1e-4 || len2 < 1e-4) return;

    tmpU.subVectors(targetWorldPos, tmpA);
    const rawDist = tmpU.length();
    if (rawDist < 1e-4) return;
    tmpU.divideScalar(rawDist);

    const minDist = Math.abs(len1 - len2) + 0.015;
    const maxDist = (len1 + len2) * 0.996;
    const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

    const cosA = THREE.MathUtils.clamp(
      (len1 * len1 + d * d - len2 * len2) / (2 * len1 * d),
      -1,
      1
    );
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    // Resolve bend plane orthogonal to root->target axis
    actorRoot.getWorldQuaternion(tmpActorWorldQ);
    const customLocalPole = limbHandle.limbId
      ? limbPoleOverrides.get(limbHandle.limbId)
      : undefined;
    if (customLocalPole) {
      tmpPole.copy(customLocalPole).applyQuaternion(tmpActorWorldQ).normalize();
    } else if (limbHandle.defaultPoleLocalDir) {
      tmpPole.copy(limbHandle.defaultPoleLocalDir).applyQuaternion(tmpActorWorldQ).normalize();
    } else {
      tmpPole.set(0, 0, 1);
    }

    tmpPole.addScaledVector(tmpU, -tmpPole.dot(tmpU));
    if (tmpPole.lengthSq() < 1e-5) {
      tmpPole.subVectors(tmpB, tmpA);
      tmpPole.addScaledVector(tmpU, -tmpPole.dot(tmpU));
      if (tmpPole.lengthSq() < 1e-5) {
        tmpPole.set(0, 1, 0).cross(tmpU);
        if (tmpPole.lengthSq() < 1e-5) tmpPole.set(1, 0, 0).cross(tmpU);
      }
    }
    tmpPole.normalize();

    tmpBTarget
      .copy(tmpA)
      .addScaledVector(tmpU, len1 * cosA)
      .addScaledVector(tmpPole, len1 * sinA);

    // 1. Align upper limb segment (rootJoint -> midJoint)
    tmpV.subVectors(tmpB, tmpA);
    const targetUpperDir = tmpBTarget.clone().sub(tmpA);
    if (tmpV.lengthSq() > 1e-7 && targetUpperDir.lengthSq() > 1e-7) {
      rotateBoneFromTo(rootJoint, tmpV.normalize(), targetUpperDir.normalize(), 1.0, Math.PI);
    }

    // 2. Align lower limb segment (midJoint -> effector) directly toward target
    midJoint.getWorldPosition(tmpB);
    effBone.getWorldPosition(tmpC);
    tmpV.subVectors(tmpC, tmpB);
    const targetLowerDir = targetWorldPos.clone().sub(tmpB);
    if (tmpV.lengthSq() > 1e-7 && targetLowerDir.lengthSq() > 1e-7) {
      rotateBoneFromTo(midJoint, tmpV.normalize(), targetLowerDir.normalize(), 1.0, Math.PI);
    }
  };

  const enforcePinnedLimbs = (pinFeet: boolean, pinHands: boolean) => {
    const ids: string[] = [];
    if (pinFeet) ids.push("foot_l", "foot_r");
    if (pinHands) ids.push("hand_l", "hand_r");
    for (const pid of ids) {
      const target = pinnedTargets.get(pid);
      const h = handleById.get(pid);
      if (target && h && h.kind === "limb_ik") {
        solveTwoBoneAnalytic(h, target, false);
      }
    }
  };

  const captureBaseIfEmpty = () => {
    if (!baseSnapshot) {
      baseSnapshot = snapshotBones(allBones);
    }
  };

  const resetBaseSnapshot = () => {
    baseSnapshot = null;
    postureSnapshot = null;
    undoStack.length = 0;
    limbPoleOverrides.clear();
    for (const et of eyeTrackers) {
      et.baseLocalQuat = null;
    }
  };

  const pushUndoSnapshot = () => {
    captureBaseIfEmpty();
    undoStack.push(snapshotBones(allBones));
    if (undoStack.length > 35) {
      undoStack.shift();
    }
  };

  const beginStroke = (handleId: string | null, pinFeet: boolean, pinHands: boolean) => {
    actorRoot.updateMatrixWorld(true);
    activeStrokeHandleId = handleId;
    if (
      handleId === "chest" ||
      handleId === "head" ||
      handleId === "waist" ||
      handleId === "mid_spine" ||
      handleId === "neck"
    ) {
      postureSnapshot = null;
      posturePinnedTargets.clear();
    }
    strokeBoneQuats.clear();
    for (const [name, bone] of allBones.entries()) {
      strokeBoneQuats.set(name, bone.quaternion.clone());
    }

    pinnedTargets.clear();
    const pinIds: string[] = [];
    if (pinFeet) pinIds.push("foot_l", "foot_r");
    if (pinHands) pinIds.push("hand_l", "hand_r");
    for (const id of pinIds) {
      const h = handleById.get(id);
      if (h) {
        pinnedTargets.set(id, h.bone.getWorldPosition(new THREE.Vector3()));
      }
    }

    if (handleId === "chest" && chestBone) {
      const pivot = spineChain[0] ?? pelvis ?? actorRoot;
      pivot.getWorldPosition(strokePivotWorld);
      chestBone.getWorldPosition(tmpC);
      strokeDirWorld.subVectors(tmpC, strokePivotWorld);
      if (strokeDirWorld.lengthSq() > 1e-6) strokeDirWorld.normalize();
      else strokeDirWorld.set(0, 1, 0);
    } else if (handleId === "head" && headBone) {
      const pivot = neckBone ?? chestBone ?? actorRoot;
      pivot.getWorldPosition(strokePivotWorld);
      headBone.getWorldPosition(tmpC);
      strokeDirWorld.subVectors(tmpC, strokePivotWorld);
      if (strokeDirWorld.lengthSq() > 1e-6) strokeDirWorld.normalize();
      else strokeDirWorld.set(0, 1, 0);
    }

    if (handleId) {
      const h = handleById.get(handleId);
      if (h?.kind === "pole" && h.limbId) {
        const effHandle = handleById.get(h.limbId);
        if (effHandle) {
          effHandle.bone.getWorldPosition(strokePoleLockedEff);
        }
      }
    }
  };

  const endStroke = () => {
    activeStrokeHandleId = null;
  };

  const solveHandleToWorldTarget = (
    handleId: string,
    targetWorldPos: THREE.Vector3,
    opts: { pinFeet: boolean; pinHands: boolean }
  ) => {
    const handle = handleById.get(handleId);
    if (!handle) return;

    if (handle.kind === "root") {
      if (handle.bone.parent) {
        handle.bone.parent.updateMatrixWorld(true);
        tmpV.copy(targetWorldPos);
        handle.bone.parent.worldToLocal(tmpV);
        handle.bone.position.copy(tmpV);
      } else {
        handle.bone.position.copy(targetWorldPos);
      }
      actorRoot.updateMatrixWorld(true);
      enforcePinnedLimbs(opts.pinFeet, opts.pinHands);
      actorRoot.updateMatrixWorld(true);
      return;
    }

    if (handle.kind === "limb_ik") {
      const allowClavicle = handleId === "hand_l" || handleId === "hand_r";
      solveTwoBoneAnalytic(handle, targetWorldPos, allowClavicle);
      actorRoot.updateMatrixWorld(true);
      return;
    }

    if (handle.kind === "pole" && handle.limbId && handle.rootJoint) {
      const effHandle = handleById.get(handle.limbId);
      if (!effHandle) return;
      handle.rootJoint.getWorldPosition(tmpA);
      tmpAxis.subVectors(strokePoleLockedEff, tmpA);
      if (tmpAxis.lengthSq() < 1e-6) return;
      tmpAxis.normalize();

      tmpPole.subVectors(targetWorldPos, tmpA);
      tmpPole.addScaledVector(tmpAxis, -tmpPole.dot(tmpAxis));
      if (tmpPole.lengthSq() > 1e-5) {
        tmpPole.normalize();
        actorRoot.getWorldQuaternion(tmpActorWorldQ);
        tmpInvActorWorldQ.copy(tmpActorWorldQ).invert();
        limbPoleOverrides.set(
          handle.limbId,
          tmpPole.clone().applyQuaternion(tmpInvActorWorldQ).normalize()
        );
        solveTwoBoneAnalytic(effHandle, strokePoleLockedEff, false);
        actorRoot.updateMatrixWorld(true);
      }
      return;
    }

    if (handle.kind === "spine" && spineChain.length > 0) {
      // Restore spine bones to stroke start before applying distributed curvature
      for (const sb of spineChain) {
        const q = strokeBoneQuats.get(sb.name);
        if (q) sb.quaternion.copy(q);
      }
      actorRoot.updateMatrixWorld(true);

      tmpU.subVectors(targetWorldPos, strokePivotWorld);
      if (tmpU.lengthSq() > 1e-5) {
        tmpU.normalize();
        const weights =
          spineChain.length >= 3
            ? [0.34, 0.34, 0.32]
            : spineChain.length === 2
              ? [0.52, 0.48]
              : [1.0];
        for (let i = 0; i < spineChain.length; i++) {
          const w = weights[i] ?? 0.3;
          rotateBoneFromTo(spineChain[i], strokeDirWorld, tmpU, w, 0.90 * w);
        }
      }
      if (opts.pinHands) {
        enforcePinnedLimbs(false, true);
      }
      actorRoot.updateMatrixWorld(true);
      return;
    }

    if (handle.kind === "head" && headBone) {
      if (neckBone) {
        const q = strokeBoneQuats.get(neckBone.name);
        if (q) neckBone.quaternion.copy(q);
      }
      const qh = strokeBoneQuats.get(headBone.name);
      if (qh) headBone.quaternion.copy(qh);
      actorRoot.updateMatrixWorld(true);

      tmpU.subVectors(targetWorldPos, strokePivotWorld);
      if (tmpU.lengthSq() > 1e-5) {
        tmpU.normalize();
        if (neckBone) {
          rotateBoneFromTo(neckBone, strokeDirWorld, tmpU, 0.38, 0.34);
          rotateBoneFromTo(headBone, strokeDirWorld, tmpU, 0.62, 0.56);
        } else {
          rotateBoneFromTo(headBone, strokeDirWorld, tmpU, 1.0, 0.85);
        }
      }
      actorRoot.updateMatrixWorld(true);
    }
  };

  const applyBoneWorldQuaternion = (boneName: string, worldQuat: THREE.Quaternion) => {
    const bone = allBones.get(boneName);
    if (!bone) return;
    if (
      boneName === "Spine_1" ||
      boneName === "Spine_2" ||
      boneName === "Spine_3" ||
      boneName === "Neck" ||
      boneName === "Head"
    ) {
      postureSnapshot = null;
      posturePinnedTargets.clear();
    }
    if (bone.parent) {
      bone.parent.getWorldQuaternion(tmpParentWorldQ);
      bone.quaternion.copy(tmpParentWorldQ.invert().multiply(worldQuat)).normalize();
    } else {
      bone.quaternion.copy(worldQuat).normalize();
    }
    actorRoot.updateMatrixWorld(true);
  };

  const beginPostureAdjust = (pinFeet: boolean, pinHands: boolean) => {
    pushUndoSnapshot();
    if (!postureSnapshot) {
      postureSnapshot = snapshotBones(allBones);
      actorRoot.updateMatrixWorld(true);
      posturePinnedTargets.clear();
      const ids: string[] = [];
      if (pinFeet) ids.push("foot_l", "foot_r");
      if (pinHands) ids.push("hand_l", "hand_r");
      for (const id of ids) {
        const h = handleById.get(id);
        if (h) posturePinnedTargets.set(id, h.bone.getWorldPosition(new THREE.Vector3()));
      }
    }
  };

  const applyPostureDelta = (
    params: PostureParams,
    opts: { pinFeet: boolean; pinHands: boolean }
  ) => {
    if (!postureSnapshot) {
      beginPostureAdjust(opts.pinFeet, opts.pinHands);
    }
    if (postureSnapshot) {
      for (const sb of spineChain) {
        const s = postureSnapshot.get(sb.name);
        if (s) sb.quaternion.copy(s.quat);
      }
      if (neckBone) {
        const s = postureSnapshot.get(neckBone.name);
        if (s) neckBone.quaternion.copy(s.quat);
      }
      if (headBone) {
        const s = postureSnapshot.get(headBone.name);
        if (s) headBone.quaternion.copy(s.quat);
      }
    }
    actorRoot.updateMatrixWorld(true);
    actorRoot.getWorldQuaternion(tmpActorWorldQ);

    const degToRad = Math.PI / 180;
    // Distribute spine pitch, roll, yaw smoothly across Spine_1 / Spine_2 / Spine_3
    if (spineChain.length > 0) {
      const weights =
        spineChain.length >= 3
          ? [0.34, 0.34, 0.32]
          : spineChain.length === 2
            ? [0.52, 0.48]
            : [1.0];
      for (let i = 0; i < spineChain.length; i++) {
        const w = weights[i] ?? 0.33;
        tmpEuler.set(
          params.leanPitch * degToRad * w,
          params.twistYaw * degToRad * w,
          -params.leanRoll * degToRad * w,
          "YXZ"
        );
        tmpDeltaQ.setFromEuler(tmpEuler);
        const worldQ = tmpActorWorldQ.clone().multiply(tmpDeltaQ).multiply(tmpActorWorldQ.clone().invert());
        applyWorldRotation(spineChain[i], worldQ);
      }
    }

    if (headBone || neckBone) {
      const targets: Array<[THREE.Bone, number]> = [];
      if (neckBone && headBone) {
        targets.push([neckBone, 0.36], [headBone, 0.64]);
      } else if (headBone) {
        targets.push([headBone, 1.0]);
      }
      for (const [b, w] of targets) {
        tmpEuler.set(
          params.headPitch * degToRad * w,
          params.headYaw * degToRad * w,
          -params.headRoll * degToRad * w,
          "YXZ"
        );
        tmpDeltaQ.setFromEuler(tmpEuler);
        const worldQ = tmpActorWorldQ.clone().multiply(tmpDeltaQ).multiply(tmpActorWorldQ.clone().invert());
        applyWorldRotation(b, worldQ);
      }
    }

    const pinIds: string[] = [];
    if (opts.pinFeet) pinIds.push("foot_l", "foot_r");
    if (opts.pinHands) pinIds.push("hand_l", "hand_r");
    for (const pid of pinIds) {
      const target = posturePinnedTargets.get(pid);
      const h = handleById.get(pid);
      if (target && h && h.kind === "limb_ik") {
        solveTwoBoneAnalytic(h, target, false);
      }
    }
    actorRoot.updateMatrixWorld(true);
  };

  const exportPoseData = (name: string, heroName: string): SavedPoseData => {
    const bones: Record<string, [number, number, number, number]> = {};
    for (const [bName, bone] of allBones.entries()) {
      bones[bName] = [
        Number(bone.quaternion.x.toFixed(6)),
        Number(bone.quaternion.y.toFixed(6)),
        Number(bone.quaternion.z.toFixed(6)),
        Number(bone.quaternion.w.toFixed(6)),
      ];
    }
    const cleanName = name.trim() || `${heroName} Custom Pose`;
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "pose";
    const id = `${slug}-${Date.now().toString(36)}`;
    const pelvisPos = pelvis
      ? ([
          Number(pelvis.position.x.toFixed(5)),
          Number(pelvis.position.y.toFixed(5)),
          Number(pelvis.position.z.toFixed(5)),
        ] as [number, number, number])
      : undefined;

    return {
      id,
      name: cleanName,
      heroName,
      createdAt: new Date().toISOString(),
      boneCount: Object.keys(bones).length,
      pelvisPos,
      bones,
    };
  };

  const applyPoseData = (pose: SavedPoseData, currentHeroName: string) => {
    pushUndoSnapshot();
    if (
      pose.pelvisPos &&
      pelvis &&
      pose.heroName.toLowerCase() === currentHeroName.toLowerCase()
    ) {
      pelvis.position.set(pose.pelvisPos[0], pose.pelvisPos[1], pose.pelvisPos[2]);
    }
    for (const [bName, q] of Object.entries(pose.bones)) {
      const bone = allBones.get(bName);
      if (!bone || q.length < 4) continue;
      bone.quaternion.set(q[0], q[1], q[2], q[3]).normalize();
    }
    limbPoleOverrides.clear();
    postureSnapshot = null;
    posturePinnedTargets.clear();
    for (const et of eyeTrackers) {
      et.baseLocalQuat = null;
    }
    actorRoot.updateMatrixWorld(true);
  };

  const undo = (): boolean => {
    const snap = undoStack.pop();
    if (!snap) return false;
    restoreSnapshot(allBones, snap);
    postureSnapshot = null;
    posturePinnedTargets.clear();
    actorRoot.updateMatrixWorld(true);
    return true;
  };

  const resetToBase = (): boolean => {
    if (!baseSnapshot) return false;
    undoStack.push(snapshotBones(allBones));
    restoreSnapshot(allBones, baseSnapshot);
    limbPoleOverrides.clear();
    postureSnapshot = null;
    posturePinnedTargets.clear();
    for (const et of eyeTrackers) {
      et.baseLocalQuat = null;
    }
    actorRoot.updateMatrixWorld(true);
    return true;
  };

  const updateEyeFollow = (cameraWorldPos: THREE.Vector3, enabled: boolean, dt: number) => {
    if (eyeTrackers.length === 0) return;

    if (!enabled) {
      if (eyeFollowWasActive) {
        for (const et of eyeTrackers) {
          if (et.baseLocalQuat) {
            et.bone.quaternion.copy(et.baseLocalQuat);
            et.baseLocalQuat = null;
          }
        }
        actorRoot.updateMatrixWorld(true);
        eyeFollowWasActive = false;
      }
      return;
    }

    const MAX_YAW_RAD = THREE.MathUtils.degToRad(28);
    const MAX_PITCH_RAD = THREE.MathUtils.degToRad(20);
    const alpha = !eyeFollowWasActive ? 1.0 : 1 - Math.exp(-18 * Math.min(Math.max(dt, 0.001), 0.05));

    for (const et of eyeTrackers) {
      if (!et.baseLocalQuat) {
        et.baseLocalQuat = et.bone.quaternion.clone();
      }
      if (et.bone.parent) {
        et.bone.parent.updateWorldMatrix(true, false);
        _eyeParentInvMat.copy(et.bone.parent.matrixWorld).invert();
        _eyeCamLocal.copy(cameraWorldPos).applyMatrix4(_eyeParentInvMat);
      } else {
        _eyeCamLocal.copy(cameraWorldPos);
      }

      _eyeToCam.subVectors(_eyeCamLocal, et.bone.position);
      if (_eyeToCam.lengthSq() < 1e-6) continue;
      _eyeToCam.normalize();

      const f = _eyeToCam.dot(et.fwdInParent);
      const r = _eyeToCam.dot(et.rightInParent);
      const u = _eyeToCam.dot(et.upInParent);

      // Smoothly return eyes to neutral when orbiting behind the head
      const frontWeight = THREE.MathUtils.smoothstep(f, -0.15, 0.25);
      const yaw = THREE.MathUtils.clamp(Math.atan2(r, Math.max(0.05, f)), -MAX_YAW_RAD, MAX_YAW_RAD) * frontWeight;
      const pitch = THREE.MathUtils.clamp(Math.atan2(u, Math.hypot(r, Math.max(0.05, f))), -MAX_PITCH_RAD, MAX_PITCH_RAD) * frontWeight;

      const cosPitch = Math.cos(pitch);
      _eyeClampedDir
        .set(0, 0, 0)
        .addScaledVector(et.fwdInParent, Math.cos(yaw) * cosPitch)
        .addScaledVector(et.rightInParent, Math.sin(yaw) * cosPitch)
        .addScaledVector(et.upInParent, Math.sin(pitch))
        .normalize();

      _eyeDeltaQ.setFromUnitVectors(et.fwdInParent, _eyeClampedDir);
      _eyeTargetQ.copy(_eyeDeltaQ).multiply(et.baseLocalQuat).normalize();

      if (alpha >= 0.999) {
        et.bone.quaternion.copy(_eyeTargetQ);
      } else {
        et.bone.quaternion.slerp(_eyeTargetQ, alpha);
      }
      et.bone.updateMatrixWorld(true);
    }

    eyeFollowWasActive = true;
  };

  const syncOverlay = ({
    camera,
    density,
    selectedHandleId,
    selectedBoneName,
    hoveredHandleId,
    draggingHandleId,
    pinFeet,
    pinHands,
  }: OverlaySyncState) => {
    actorRoot.updateMatrixWorld(true);
    const camPos = camera.getWorldPosition(tmpA);
    const activeDrag = draggingHandleId ?? activeStrokeHandleId;

    for (const h of handles) {
      const allowedByTier = density === "full" || h.tier === "essential";
      h.visualMesh.visible = allowedByTier;
      h.hitMesh.visible = allowedByTier;
      if (!allowedByTier) continue;

      h.bone.getWorldPosition(h.visualMesh.position);
      h.hitMesh.position.copy(h.visualMesh.position);

      const dist = camPos.distanceTo(h.visualMesh.position);
      const isSelected =
        h.id === selectedHandleId || (selectedBoneName !== null && h.boneName === selectedBoneName);
      const isHovered = h.id === hoveredHandleId;
      const isDraggingThis = activeDrag !== null && h.id === activeDrag;
      const isPinned =
        (pinFeet && (h.id === "foot_l" || h.id === "foot_r")) ||
        (pinHands && (h.id === "hand_l" || h.id === "hand_r"));

      const tierMul = h.tier === "full" ? 0.72 : 1.0;
      const baseVisScale = THREE.MathUtils.clamp(dist * 0.0085, 0.007, 0.036) * tierMul;
      const hitScale = THREE.MathUtils.clamp(baseVisScale * 2.5, 0.024, 0.085);

      const stateScaleMul = isDraggingThis || isSelected ? 1.35 : isHovered ? 1.25 : 1.0;
      h.visualMesh.scale.setScalar(baseVisScale * stateScaleMul);
      h.hitMesh.scale.setScalar(hitScale);

      const mat = h.visualMesh.material as MeshBasicNodeMaterial;
      if (isDraggingThis || isSelected) {
        mat.color.set("#ffffff");
        mat.opacity = 0.92;
      } else if (activeDrag !== null) {
        mat.color.copy(colorForHandle(h.kind, h.side));
        mat.opacity = 0.14;
      } else if (isHovered) {
        mat.color.set("#ffffff");
        mat.opacity = 0.84;
      } else if (isPinned) {
        mat.color.set("#34d399");
        mat.opacity = 0.62;
      } else {
        mat.color.copy(colorForHandle(h.kind, h.side));
        mat.opacity = 0.38;
      }
    }

    if (validLinePairs.length > 0) {
      lineMat.opacity = activeDrag !== null ? 0.08 : density === "full" ? 0.24 : 0.16;
      let ptr = 0;
      for (const [a, b] of validLinePairs) {
        a.getWorldPosition(tmpB);
        linePositions[ptr++] = tmpB.x;
        linePositions[ptr++] = tmpB.y;
        linePositions[ptr++] = tmpB.z;
        b.getWorldPosition(tmpB);
        linePositions[ptr++] = tmpB.x;
        linePositions[ptr++] = tmpB.y;
        linePositions[ptr++] = tmpB.z;
      }
      lineAttr.needsUpdate = true;
    }
  };

  const dispose = () => {
    sphereGeo.dispose();
    hitGeo.dispose();
    hitMat.dispose();
    for (const h of handles) {
      (h.visualMesh.material as THREE.Material).dispose();
    }
    lineGeo.dispose();
    lineMat.dispose();
  };

  const handleSummaries: RigHandleSummary[] = handles.map((h) => ({
    id: h.id,
    label: h.label,
    boneName: h.boneName,
    kind: h.kind,
    side: h.side,
    tier: h.tier,
  }));

  return {
    actorId,
    handles,
    handleSummaries,
    hitMeshes,
    allBones,
    boneCatalog,
    overlayGroup,
    getBone: (name) => allBones.get(name),
    getHandle: (id) => handleById.get(id),
    captureBaseIfEmpty,
    resetBaseSnapshot,
    pushUndoSnapshot,
    beginStroke,
    endStroke,
    solveHandleToWorldTarget,
    applyBoneWorldQuaternion,
    beginPostureAdjust,
    applyPostureDelta,
    exportPoseData,
    applyPoseData,
    undo,
    resetToBase,
    updateEyeFollow,
    syncOverlay,
    dispose,
  };
}
