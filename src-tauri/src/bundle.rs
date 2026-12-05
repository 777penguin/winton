use serde::Serialize;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BundleDetailSlot {
    pub(crate) slot_index: usize,
    pub(crate) tex_url: String,
    pub(crate) scale_u: f32,
    pub(crate) scale_v: f32,
    pub(crate) offset_u: f32,
    pub(crate) offset_v: f32,
    pub(crate) multiplier: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BundleMaterialDesc {
    pub(crate) key_hex: String,
    pub(crate) guid: String,
    pub(crate) shader_id: u32,
    pub(crate) shader_kind: String,
    pub(crate) textures: HashMap<String, String>,
    pub(crate) hair_palette_lo: Vec<[f32; 3]>,
    pub(crate) hair_palette_mid: Vec<[f32; 3]>,
    pub(crate) hair_palette_hi: Vec<[f32; 3]>,
    pub(crate) emission_strength: f32,
    pub(crate) opacity: f32,
    pub(crate) detail_slots: Vec<BundleDetailSlot>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BundleBone {
    pub(crate) name: String,
    pub(crate) parent: i16,
    pub(crate) local_pos: [f32; 3],
    pub(crate) local_quat: [f32; 4],
    pub(crate) local_scale: [f32; 3],
    pub(crate) inverse_bind_matrix: [f32; 16],
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BundleEmpty {
    pub(crate) name: String,
    pub(crate) hardpoint: String,
    pub(crate) position: [f32; 3],
    pub(crate) rotation: [f32; 4],
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BundleMeshDesc {
    pub(crate) name: String,
    pub(crate) material_key_hex: String,
    pub(crate) has_skinning: bool,
    pub(crate) is_origin_weapon: bool,
    pub(crate) vertex_count: usize,
    pub(crate) index_count: usize,
    pub(crate) uv_count: u8,
    pub(crate) pos_offset: usize,
    pub(crate) norm_offset: usize,
    pub(crate) uv0_offset: Option<usize>,
    pub(crate) uv1_offset: Option<usize>,
    pub(crate) skin_idx_offset: Option<usize>,
    pub(crate) skin_wgt_offset: Option<usize>,
    pub(crate) idx_offset: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BundlePart {
    pub(crate) name: String,
    pub(crate) attachment: Option<String>,
    pub(crate) bones: Vec<BundleBone>,
    pub(crate) empties: Vec<BundleEmpty>,
    pub(crate) meshes: Vec<BundleMeshDesc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SkinBundleHeader {
    pub(crate) materials: HashMap<String, BundleMaterialDesc>,
    pub(crate) parts: Vec<BundlePart>,
}

fn push_bytes_aligned(payload: &mut Vec<u8>, bytes: &[u8]) -> usize {
    while payload.len() % 4 != 0 {
        payload.push(0);
    }
    let off = payload.len();
    payload.extend_from_slice(bytes);
    off
}

pub(crate) fn push_f32_slice(payload: &mut Vec<u8>, data: &[f32]) -> usize {
    let byte_slice = unsafe {
        std::slice::from_raw_parts(data.as_ptr() as *const u8, std::mem::size_of_val(data))
    };
    push_bytes_aligned(payload, byte_slice)
}

pub(crate) fn push_u16_slice(payload: &mut Vec<u8>, data: &[u16]) -> usize {
    let byte_slice = unsafe {
        std::slice::from_raw_parts(data.as_ptr() as *const u8, std::mem::size_of_val(data))
    };
    push_bytes_aligned(payload, byte_slice)
}

pub(crate) fn push_u32_slice(payload: &mut Vec<u8>, data: &[u32]) -> usize {
    let byte_slice = unsafe {
        std::slice::from_raw_parts(data.as_ptr() as *const u8, std::mem::size_of_val(data))
    };
    push_bytes_aligned(payload, byte_slice)
}

/// Packs a `SkinBundleHeader` and 4-byte-aligned binary geometry payload into Winton's
/// `[u32 header_len][header_json][0..3 pad][payload]` wire envelope.
pub(crate) fn pack_bundle_envelope(
    header: &SkinBundleHeader,
    payload: &[u8],
) -> Result<Vec<u8>, String> {
    let header_bytes =
        serde_json::to_vec(header).map_err(|e| format!("JSON serialize error: {e}"))?;
    let header_len = header_bytes.len() as u32;
    let pad = (4 - (header_bytes.len() % 4)) % 4;
    let mut envelope = Vec::with_capacity(4 + header_bytes.len() + pad + payload.len());
    envelope.extend_from_slice(&header_len.to_le_bytes());
    envelope.extend_from_slice(&header_bytes);
    envelope.resize(envelope.len() + pad, 0);
    envelope.extend_from_slice(payload);
    Ok(envelope)
}
