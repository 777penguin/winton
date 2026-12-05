import * as THREE from "three";

const DDS_MAGIC = 0x20534444; // "DDS "
const DDPF_ALPHAPIXELS = 0x1;
const DDPF_FOURCC = 0x4;
const DDPF_RGB = 0x40;

function fourCC(s: string): number {
  return (
    s.charCodeAt(0) +
    (s.charCodeAt(1) << 8) +
    (s.charCodeAt(2) << 16) +
    (s.charCodeAt(3) << 24)
  );
}

const FOURCC_DXT1 = fourCC("DXT1");
const FOURCC_DXT3 = fourCC("DXT3");
const FOURCC_DXT5 = fourCC("DXT5");
const FOURCC_ATI1 = fourCC("ATI1");
const FOURCC_BC4U = fourCC("BC4U");
const FOURCC_BC4S = fourCC("BC4S");
const FOURCC_ATI2 = fourCC("ATI2");
const FOURCC_BC5U = fourCC("BC5U");
const FOURCC_BC5S = fourCC("BC5S");
const FOURCC_DX10 = fourCC("DX10");

interface DdsFormatInfo {
  compressed: boolean;
  threeFormat: THREE.CompressedPixelFormat | THREE.PixelFormat;
  blockBytes: number;
  isBgra?: boolean;
  isGrayscale?: boolean;
}

function resolveDx10Format(dxgiFormat: number): DdsFormatInfo {
  switch (dxgiFormat) {
    // BC1 (DXT1)
    case 70:
    case 71:
    case 72:
      return { compressed: true, threeFormat: THREE.RGBA_S3TC_DXT1_Format, blockBytes: 8 };
    // BC2 (DXT3)
    case 73:
    case 74:
    case 75:
      return { compressed: true, threeFormat: THREE.RGBA_S3TC_DXT3_Format, blockBytes: 16 };
    // BC3 (DXT5)
    case 76:
    case 77:
    case 78:
      return { compressed: true, threeFormat: THREE.RGBA_S3TC_DXT5_Format, blockBytes: 16 };
    // BC4
    case 79:
    case 80:
      return { compressed: true, threeFormat: THREE.RED_RGTC1_Format, blockBytes: 8 };
    case 81:
      return { compressed: true, threeFormat: THREE.SIGNED_RED_RGTC1_Format, blockBytes: 8 };
    // BC5
    case 82:
    case 83:
      return { compressed: true, threeFormat: THREE.RED_GREEN_RGTC2_Format, blockBytes: 16 };
    case 84:
      return { compressed: true, threeFormat: THREE.SIGNED_RED_GREEN_RGTC2_Format, blockBytes: 16 };
    // BC6H
    case 94:
    case 95:
      return { compressed: true, threeFormat: THREE.RGB_BPTC_UNSIGNED_Format, blockBytes: 16 };
    case 96:
      return { compressed: true, threeFormat: THREE.RGB_BPTC_SIGNED_Format, blockBytes: 16 };
    // BC7
    case 97:
    case 98:
    case 99:
      return { compressed: true, threeFormat: THREE.RGBA_BPTC_Format, blockBytes: 16 };
    // Uncompressed R8G8B8A8
    case 27:
    case 28:
    case 29:
    case 30:
    case 31:
    case 32:
      return { compressed: false, threeFormat: THREE.RGBAFormat, blockBytes: 4 };
    // Uncompressed B8G8R8A8 / B8G8R8X8
    case 87:
    case 88:
    case 90:
    case 91:
      return { compressed: false, threeFormat: THREE.RGBAFormat, blockBytes: 4, isBgra: true };
    // Single channel R8
    case 60:
    case 61:
    case 62:
      return { compressed: false, threeFormat: THREE.RGBAFormat, blockBytes: 1, isGrayscale: true };
    default:
      throw new Error(`Unsupported DXGI DDS format ${dxgiFormat}`);
  }
}

export async function loadDdsTexture(url: string, srgb: boolean): Promise<THREE.Texture> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch DDS texture (${res.status}): ${url}`);
  }
  const buffer = await res.arrayBuffer();
  const header = new Int32Array(buffer, 0, 32);

  if (header[0] !== DDS_MAGIC) {
    throw new Error(`Invalid DDS magic in ${url}`);
  }

  const height = header[3];
  const width = header[4];
  const mipMapCount = Math.max(1, header[7]);
  const pfFlags = header[20];
  const fourCCVal = header[21];

  let dataOffset = header[1] + 4; // 128 bytes
  let info: DdsFormatInfo | null = null;

  if ((pfFlags & DDPF_FOURCC) !== 0) {
    if (fourCCVal === FOURCC_DX10) {
      const view = new DataView(buffer, dataOffset, 20);
      const dxgiFormat = view.getUint32(0, true);
      dataOffset += 20;
      info = resolveDx10Format(dxgiFormat);
    } else if (fourCCVal === FOURCC_DXT1) {
      info = { compressed: true, threeFormat: THREE.RGBA_S3TC_DXT1_Format, blockBytes: 8 };
    } else if (fourCCVal === FOURCC_DXT3) {
      info = { compressed: true, threeFormat: THREE.RGBA_S3TC_DXT3_Format, blockBytes: 16 };
    } else if (fourCCVal === FOURCC_DXT5) {
      info = { compressed: true, threeFormat: THREE.RGBA_S3TC_DXT5_Format, blockBytes: 16 };
    } else if (fourCCVal === FOURCC_ATI1 || fourCCVal === FOURCC_BC4U) {
      info = { compressed: true, threeFormat: THREE.RED_RGTC1_Format, blockBytes: 8 };
    } else if (fourCCVal === FOURCC_BC4S) {
      info = { compressed: true, threeFormat: THREE.SIGNED_RED_RGTC1_Format, blockBytes: 8 };
    } else if (fourCCVal === FOURCC_ATI2 || fourCCVal === FOURCC_BC5U) {
      info = { compressed: true, threeFormat: THREE.RED_GREEN_RGTC2_Format, blockBytes: 16 };
    } else if (fourCCVal === FOURCC_BC5S) {
      info = { compressed: true, threeFormat: THREE.SIGNED_RED_GREEN_RGTC2_Format, blockBytes: 16 };
    } else {
      throw new Error(`Unsupported DDS FourCC 0x${(fourCCVal >>> 0).toString(16)}`);
    }
  } else if ((pfFlags & DDPF_RGB) !== 0 && header[22] === 32) {
    const rMask = header[23] >>> 0;
    const isBgra = rMask === 0x00ff0000;
    info = { compressed: false, threeFormat: THREE.RGBAFormat, blockBytes: 4, isBgra };
  } else {
    throw new Error(`Unsupported uncompressed DDS flags 0x${pfFlags.toString(16)} (${pfFlags & DDPF_ALPHAPIXELS})`);
  }

  if (info.compressed) {
    const mipmaps: Array<{ data: Uint8Array; width: number; height: number }> = [];
    let w = width;
    let h = height;
    let off = dataOffset;

    for (let i = 0; i < mipMapCount; i++) {
      const blocksX = Math.max(1, Math.floor((w + 3) / 4));
      const blocksY = Math.max(1, Math.floor((h + 3) / 4));
      const byteLen = blocksX * blocksY * info.blockBytes;
      if (off + byteLen > buffer.byteLength) break;

      const data = new Uint8Array(buffer, off, byteLen);
      mipmaps.push({ data, width: w, height: h });
      off += byteLen;
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }

    const tex = new THREE.CompressedTexture(
      mipmaps as unknown as ImageData[],
      width,
      height,
      info.threeFormat as THREE.CompressedPixelFormat
    );
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.flipY = false;
    tex.minFilter = mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.userData.isDds = true;
    tex.needsUpdate = true;
    return tex;
  }

  // Uncompressed RGBA8 / BGRA8 / R8 DataTexture fallback
  const pixelCount = width * height;
  const rgba = new Uint8Array(pixelCount * 4);
  if (info.isGrayscale) {
    const src = new Uint8Array(buffer, dataOffset, pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      const v = src[i];
      rgba[i * 4] = v;
      rgba[i * 4 + 1] = v;
      rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = 255;
    }
  } else {
    const src = new Uint8Array(buffer, dataOffset, pixelCount * 4);
    if (info.isBgra) {
      for (let i = 0; i < pixelCount * 4; i += 4) {
        rgba[i] = src[i + 2];
        rgba[i + 1] = src[i + 1];
        rgba[i + 2] = src[i];
        rgba[i + 3] = src[i + 3];
      }
    } else {
      rgba.set(src);
    }
  }

  const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.userData.isDds = true;
  tex.needsUpdate = true;
  return tex;
}
