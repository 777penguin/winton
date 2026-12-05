export interface NearestHit {
  hit: boolean;
  distSq: number;
  cx: number;
  cy: number;
  cz: number;
  nx: number;
  ny: number;
  nz: number;
}

export function createEmptyNearestHit(): NearestHit {
  return {
    hit: false,
    distSq: Infinity,
    cx: 0,
    cy: 0,
    cz: 0,
    nx: 0,
    ny: 1,
    nz: 0,
  };
}

export interface BoneLocalBvh {
  triCount: number;
  tris: Float32Array;
  normals: Float32Array;
  nodeBounds: Float32Array;
  nodeMeta: Int32Array;
  stack: Int32Array;
}

const LEAF_TRI_LIMIT = 8;
const BVH_STACK_CAP = 64;

function computeTriBounds(
  triPositions: number[],
  triCount: number,
  triMinX: Float32Array,
  triMinY: Float32Array,
  triMinZ: Float32Array,
  triMaxX: Float32Array,
  triMaxY: Float32Array,
  triMaxZ: Float32Array,
  centX: Float32Array,
  centY: Float32Array,
  centZ: Float32Array
): void {
  for (let i = 0; i < triCount; i++) {
    const o = i * 9;
    const ax = triPositions[o];
    const ay = triPositions[o + 1];
    const az = triPositions[o + 2];
    const bx = triPositions[o + 3];
    const by = triPositions[o + 4];
    const bz = triPositions[o + 5];
    const cx = triPositions[o + 6];
    const cy = triPositions[o + 7];
    const cz = triPositions[o + 8];

    triMinX[i] = Math.min(ax, bx, cx);
    triMinY[i] = Math.min(ay, by, cy);
    triMinZ[i] = Math.min(az, bz, cz);
    triMaxX[i] = Math.max(ax, bx, cx);
    triMaxY[i] = Math.max(ay, by, cy);
    triMaxZ[i] = Math.max(az, bz, cz);

    centX[i] = (ax + bx + cx) * (1 / 3);
    centY[i] = (ay + by + cy) * (1 / 3);
    centZ[i] = (az + bz + cz) * (1 / 3);
  }
}

function partitionMedian(
  indices: Int32Array,
  centroids: Float32Array,
  start: number,
  end: number,
  k: number
): void {
  let left = start;
  let right = end - 1;
  while (left < right) {
    const pivotIdx = (left + right) >> 1;
    const pivotVal = centroids[indices[pivotIdx]];
    let i = left;
    let j = right;
    while (i <= j) {
      while (centroids[indices[i]] < pivotVal) i++;
      while (centroids[indices[j]] > pivotVal) j--;
      if (i <= j) {
        const tmp = indices[i];
        indices[i] = indices[j];
        indices[j] = tmp;
        i++;
        j--;
      }
    }
    if (j < k) left = i;
    if (k < i) right = j;
  }
}

export function buildBoneLocalBvh(
  triPositions: number[],
  triNormals: number[]
): BoneLocalBvh | null {
  if (triPositions.length < 9 || triNormals.length < 3) return null;
  const triCount = Math.min(
    Math.floor(triPositions.length / 9),
    Math.floor(triNormals.length / 3)
  );
  if (triCount <= 0) return null;

  const triMinX = new Float32Array(triCount);
  const triMinY = new Float32Array(triCount);
  const triMinZ = new Float32Array(triCount);
  const triMaxX = new Float32Array(triCount);
  const triMaxY = new Float32Array(triCount);
  const triMaxZ = new Float32Array(triCount);
  const centX = new Float32Array(triCount);
  const centY = new Float32Array(triCount);
  const centZ = new Float32Array(triCount);

  computeTriBounds(
    triPositions,
    triCount,
    triMinX,
    triMinY,
    triMinZ,
    triMaxX,
    triMaxY,
    triMaxZ,
    centX,
    centY,
    centZ
  );

  const indices = new Int32Array(triCount);
  for (let i = 0; i < triCount; i++) indices[i] = i;

  const maxNodes = Math.max(2, triCount * 2);
  const rawBounds = new Float32Array(maxNodes * 6);
  const rawMeta = new Int32Array(maxNodes * 2);
  let nodeCursor = 0;

  function buildNode(start: number, end: number): number {
    const nodeIdx = nodeCursor++;
    const bOff = nodeIdx * 6;
    const mOff = nodeIdx * 2;

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    let cMinX = Infinity;
    let cMinY = Infinity;
    let cMinZ = Infinity;
    let cMaxX = -Infinity;
    let cMaxY = -Infinity;
    let cMaxZ = -Infinity;

    for (let i = start; i < end; i++) {
      const t = indices[i];
      if (triMinX[t] < minX) minX = triMinX[t];
      if (triMinY[t] < minY) minY = triMinY[t];
      if (triMinZ[t] < minZ) minZ = triMinZ[t];
      if (triMaxX[t] > maxX) maxX = triMaxX[t];
      if (triMaxY[t] > maxY) maxY = triMaxY[t];
      if (triMaxZ[t] > maxZ) maxZ = triMaxZ[t];

      const cx = centX[t];
      const cy = centY[t];
      const cz = centZ[t];
      if (cx < cMinX) cMinX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cz < cMinZ) cMinZ = cz;
      if (cx > cMaxX) cMaxX = cx;
      if (cy > cMaxY) cMaxY = cy;
      if (cz > cMaxZ) cMaxZ = cz;
    }

    rawBounds[bOff] = minX;
    rawBounds[bOff + 1] = minY;
    rawBounds[bOff + 2] = minZ;
    rawBounds[bOff + 3] = maxX;
    rawBounds[bOff + 4] = maxY;
    rawBounds[bOff + 5] = maxZ;

    const count = end - start;
    if (count <= LEAF_TRI_LIMIT) {
      rawMeta[mOff] = start;
      rawMeta[mOff + 1] = -count;
      return nodeIdx;
    }

    const extX = cMaxX - cMinX;
    const extY = cMaxY - cMinY;
    const extZ = cMaxZ - cMinZ;
    const mid = (start + end) >> 1;

    if (extX >= extY && extX >= extZ) {
      if (extX > 1e-6) partitionMedian(indices, centX, start, end, mid);
    } else if (extY >= extZ) {
      if (extY > 1e-6) partitionMedian(indices, centY, start, end, mid);
    } else {
      if (extZ > 1e-6) partitionMedian(indices, centZ, start, end, mid);
    }

    const leftIdx = buildNode(start, mid);
    const rightIdx = buildNode(mid, end);
    rawMeta[mOff] = leftIdx;
    rawMeta[mOff + 1] = rightIdx;
    return nodeIdx;
  }

  buildNode(0, triCount);

  const tris = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 3);
  for (let i = 0; i < triCount; i++) {
    const src = indices[i];
    const srcPos = src * 9;
    const dstPos = i * 9;
    for (let k = 0; k < 9; k++) tris[dstPos + k] = triPositions[srcPos + k];
    const srcNorm = src * 3;
    const dstNorm = i * 3;
    normals[dstNorm] = triNormals[srcNorm];
    normals[dstNorm + 1] = triNormals[srcNorm + 1];
    normals[dstNorm + 2] = triNormals[srcNorm + 2];
  }

  return {
    triCount,
    tris,
    normals,
    nodeBounds: rawBounds.slice(0, nodeCursor * 6),
    nodeMeta: rawMeta.slice(0, nodeCursor * 2),
    stack: new Int32Array(BVH_STACK_CAP),
  };
}

function aabbDistSq(
  bounds: Float32Array,
  offset: number,
  px: number,
  py: number,
  pz: number
): number {
  let d2 = 0;
  const minX = bounds[offset];
  const maxX = bounds[offset + 3];
  if (px < minX) {
    const d = minX - px;
    d2 += d * d;
  } else if (px > maxX) {
    const d = px - maxX;
    d2 += d * d;
  }

  const minY = bounds[offset + 1];
  const maxY = bounds[offset + 4];
  if (py < minY) {
    const d = minY - py;
    d2 += d * d;
  } else if (py > maxY) {
    const d = py - maxY;
    d2 += d * d;
  }

  const minZ = bounds[offset + 2];
  const maxZ = bounds[offset + 5];
  if (pz < minZ) {
    const d = minZ - pz;
    d2 += d * d;
  } else if (pz > maxZ) {
    const d = pz - maxZ;
    d2 += d * d;
  }
  return d2;
}

function closestPointOnTriangle(
  tris: Float32Array,
  normals: Float32Array,
  triIndex: number,
  px: number,
  py: number,
  pz: number,
  out: NearestHit
): void {
  const o = triIndex * 9;
  const ax = tris[o];
  const ay = tris[o + 1];
  const az = tris[o + 2];
  const bx = tris[o + 3];
  const by = tris[o + 4];
  const bz = tris[o + 5];
  const cx = tris[o + 6];
  const cy = tris[o + 7];
  const cz = tris[o + 8];

  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;

  let qpx: number;
  let qpy: number;
  let qpz: number;

  if (d1 <= 0 && d2 <= 0) {
    qpx = ax;
    qpy = ay;
    qpz = az;
  } else {
    const bpx = px - bx;
    const bpy = py - by;
    const bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) {
      qpx = bx;
      qpy = by;
      qpz = bz;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        qpx = ax + v * abx;
        qpy = ay + v * aby;
        qpz = az + v * abz;
      } else {
        const cpx = px - cx;
        const cpy = py - cy;
        const cpz = pz - cz;
        const d5 = abx * cpx + aby * cpy + abz * cpz;
        const d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) {
          qpx = cx;
          qpy = cy;
          qpz = cz;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            qpx = ax + w * acx;
            qpy = ay + w * acy;
            qpz = az + w * acz;
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              qpx = bx + w * (cx - bx);
              qpy = by + w * (cy - by);
              qpz = bz + w * (cz - bz);
            } else {
              const denom = 1 / (va + vb + vc);
              const v = vb * denom;
              const w = vc * denom;
              qpx = ax + abx * v + acx * w;
              qpy = ay + aby * v + acy * w;
              qpz = az + abz * v + acz * w;
            }
          }
        }
      }
    }
  }

  const dx = px - qpx;
  const dy = py - qpy;
  const dz = pz - qpz;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq < out.distSq) {
    out.hit = true;
    out.distSq = distSq;
    out.cx = qpx;
    out.cy = qpy;
    out.cz = qpz;
    const nOff = triIndex * 3;
    out.nx = normals[nOff];
    out.ny = normals[nOff + 1];
    out.nz = normals[nOff + 2];
  }
}

export function queryNearestPoint(
  bvh: BoneLocalBvh,
  px: number,
  py: number,
  pz: number,
  maxDist: number,
  out: NearestHit
): boolean {
  const maxDistSq = maxDist * maxDist;
  out.hit = false;
  out.distSq = maxDistSq;

  const bounds = bvh.nodeBounds;
  if (aabbDistSq(bounds, 0, px, py, pz) >= out.distSq) {
    return false;
  }

  const meta = bvh.nodeMeta;
  const tris = bvh.tris;
  const normals = bvh.normals;
  const stack = bvh.stack;
  let sp = 0;
  stack[sp++] = 0;

  while (sp > 0) {
    const node = stack[--sp];
    if (aabbDistSq(bounds, node * 6, px, py, pz) >= out.distSq) {
      continue;
    }

    const mOff = node * 2;
    const meta0 = meta[mOff];
    const meta1 = meta[mOff + 1];

    if (meta1 < 0) {
      const triStart = meta0;
      const triEnd = triStart - meta1;
      for (let t = triStart; t < triEnd; t++) {
        closestPointOnTriangle(tris, normals, t, px, py, pz, out);
      }
    } else {
      const dL = aabbDistSq(bounds, meta0 * 6, px, py, pz);
      const dR = aabbDistSq(bounds, meta1 * 6, px, py, pz);
      const best = out.distSq;
      if (dL < dR) {
        if (dR < best && sp < BVH_STACK_CAP) stack[sp++] = meta1;
        if (dL < best && sp < BVH_STACK_CAP) stack[sp++] = meta0;
      } else {
        if (dL < best && sp < BVH_STACK_CAP) stack[sp++] = meta0;
        if (dR < best && sp < BVH_STACK_CAP) stack[sp++] = meta1;
      }
    }
  }

  return out.hit;
}
