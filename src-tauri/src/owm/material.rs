use crate::owm::binary::{resolve_rel_path, BinReader};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct OWMATTexture {
    pub path: PathBuf,
    pub key: u32,
}

#[derive(Debug, Clone)]
pub struct OWMATMaterial {
    pub guid: String,
    pub shader: u32,
    pub textures: Vec<OWMATTexture>,
    pub static_inputs: HashMap<u32, Vec<u8>>,
}

#[derive(Debug, Clone)]
pub enum OWMATFile {
    Material(OWMATMaterial),
    ModelLook(HashMap<u64, OWMATMaterial>),
}

pub fn is_collision_material_guid(guid: &str) -> bool {
    let upper = guid.to_uppercase();
    matches!(
        upper.as_str(),
        "0000000034A0"
            | "000000002DD4"
            | "000000002D77"
            | "0000000034A2"
            | "000000000796"
            | "000000000005"
            | "000000000794"
            | "0000000048EF"
            | "0000000034A3"
            | "000000000797"
            | "0000000007A2"
            | "0000000007A0"
            | "0000000007C0"
            | "0000000007A1"
    )
}

fn read_single_material(path: &Path, r: &mut BinReader) -> Result<OWMATMaterial, String> {
    let texture_count = r.read_u64()? as usize;
    let static_input_count = r.read_u64()? as usize;
    let shader = r.read_u32()?;

    let mut textures = Vec::with_capacity(texture_count);
    for _ in 0..texture_count {
        let tex_raw = r.read_ow_string_or_empty()?;
        let key = r.read_u32()?;
        if !tex_raw.is_empty() {
            textures.push(OWMATTexture {
                path: resolve_rel_path(&r.root_dir, &tex_raw),
                key,
            });
        }
    }

    let mut static_inputs = HashMap::with_capacity(static_input_count);
    for _ in 0..static_input_count {
        let input_hash = r.read_u32()?;
        let data_len = r.read_u32()? as usize;
        let data = r.read_bytes(data_len)?;
        static_inputs.insert(input_hash, data);
    }

    let guid = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();

    Ok(OWMATMaterial {
        guid,
        shader,
        textures,
        static_inputs,
    })
}

pub fn read_owmat(path: &Path) -> Result<OWMATFile, String> {
    let bytes =
        fs::read(path).map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    let mut r = BinReader::new(&bytes, path);

    let major = r.read_u16()?;
    let minor = r.read_u16()?;
    let mat_type = r.read_u32()?;

    if major < 3 {
        return Err(format!("Unsupported OW1 .owmat v{major}.{minor}"));
    }

    if mat_type == 0 {
        Ok(OWMATFile::Material(read_single_material(path, &mut r)?))
    } else if mat_type == 1 {
        let count = r.read_u64()? as usize;
        let mut map = HashMap::with_capacity(count);
        for _ in 0..count {
            let key = r.read_u64()?;
            let rel = r.read_ow_string_or_empty()?;
            if !rel.is_empty() {
                // OWMaterialReader joins rel against the ModelLook file path itself (..\..\Materials\...)
                let mut mat_path = resolve_rel_path(path, &rel);
                if !mat_path.exists() {
                    mat_path = resolve_rel_path(&r.root_dir, &rel);
                }
                if let Ok(OWMATFile::Material(mat)) = read_owmat(&mat_path) {
                    map.insert(key, mat);
                }
            }
        }
        Ok(OWMATFile::ModelLook(map))
    } else {
        Err(format!("Unknown .owmat type {mat_type}"))
    }
}

pub fn unpack_f32(bytes: Option<&Vec<u8>>) -> Option<f32> {
    let b = bytes?;
    if b.len() >= 4 {
        Some(f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    } else {
        None
    }
}

pub fn unpack_vec4_array(bytes: Option<&Vec<u8>>) -> Vec<[f32; 4]> {
    let Some(b) = bytes else {
        return Vec::new();
    };
    let count = b.len() / 16;
    let mut out = Vec::with_capacity(count);
    for i in 0..count {
        let off = i * 16;
        out.push([
            f32::from_le_bytes([b[off], b[off + 1], b[off + 2], b[off + 3]]),
            f32::from_le_bytes([b[off + 4], b[off + 5], b[off + 6], b[off + 7]]),
            f32::from_le_bytes([b[off + 8], b[off + 9], b[off + 10], b[off + 11]]),
            f32::from_le_bytes([b[off + 12], b[off + 13], b[off + 14], b[off + 15]]),
        ]);
    }
    out
}

pub fn classify_shader_kind(mat: &OWMATMaterial) -> &'static str {
    let has_tex = |k: u32| mat.textures.iter().any(|t| t.key == k);
    match mat.shader {
        51 => {
            if has_tex(4101268840) {
                "ow2_hair"
            } else {
                "ow1_hair"
            }
        }
        43 | 167 => {
            if mat.static_inputs.contains_key(&4081294361) || has_tex(3610823797) {
                "ow2_skin"
            } else {
                "ow1_skin"
            }
        }
        217 => "ow2_detail",
        221 => "ow2_eye",
        38 => "glass",
        54 => "refractive",
        34 | 56 => "decal",
        44 => "cloth",
        _ => "basic",
    }
}
