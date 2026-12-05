use crate::owm::binary::{resolve_rel_path, BinReader};
use crate::owm::bone_util::get_bone_name;
use glam::{EulerRot, Mat4, Quat, Vec3};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct OWMDLBone {
    pub name: String,
    pub parent: i16,
    pub local_pos: [f32; 3],
    pub local_quat: [f32; 4],
    pub local_scale: [f32; 3],
    pub inverse_bind_matrix: [f32; 16],
}

#[derive(Debug, Clone)]
pub struct OWMDLMesh {
    pub name: String,
    pub material_key: u64,
    pub uv_count: u8,
    pub positions: Vec<[f32; 3]>,
    pub normals: Vec<[f32; 3]>,
    pub uvs: Vec<Vec<[f32; 2]>>,
    pub skin_indices: Vec<[u16; 4]>,
    pub skin_weights: Vec<[f32; 4]>,
    pub indices: Vec<u32>,
    pub has_skinning: bool,
    pub is_origin_weapon: bool,
}

#[derive(Debug, Clone)]
pub struct OWMDLEmpty {
    pub name: String,
    pub hardpoint: String,
    pub position: [f32; 3],
    pub rotation: [f32; 4],
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct OWMDLFile {
    pub file_path: PathBuf,
    pub name: String,
    pub guid: u32,
    pub material_path: Option<PathBuf>,
    pub bones: Vec<OWMDLBone>,
    pub meshes: Vec<OWMDLMesh>,
    pub empties: Vec<OWMDLEmpty>,
}

/// Convert Blender Z-up mesh coordinates to Three.js Y-up via R_x(-90 deg):
/// (x, y, z) -> (x, z, -y)
#[inline]
fn zup_to_yup(v: [f32; 3]) -> [f32; 3] {
    [v[0], v[2], -v[1]]
}

#[inline]
fn normalize3(v: [f32; 3]) -> [f32; 3] {
    let len = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if len > 1e-6 {
        [v[0] / len, v[1] / len, v[2] / len]
    } else {
        [0.0, 1.0, 0.0]
    }
}

pub fn read_owmdl(path: &Path) -> Result<OWMDLFile, String> {
    let bytes =
        fs::read(path).map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    let mut r = BinReader::new(&bytes, path);

    let major = r.read_u16()?;
    let minor = r.read_u16()?;
    if major < 2 {
        return Err(format!("Unsupported OW1 .owmdl v{major}.{minor}"));
    }

    let mat_raw = r.read_ow_string()?;
    let material_path = mat_raw
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(|s| resolve_rel_path(&r.root_dir, s));

    let name = r.read_ow_string_or_empty()?;
    let guid = r.read_u32()?;
    let bone_count = r.read_u16()? as usize;
    let mesh_count = r.read_u32()? as usize;
    let empty_count = r.read_u32()? as usize;

    // 1. Read refPoseBones (stored as parent-local Y-up transforms in .owmdl)
    let mut local_mats = Vec::with_capacity(bone_count);
    let mut raw_bones = Vec::with_capacity(bone_count);
    for _ in 0..bone_count {
        let raw_name = r.read_ow_string_or_empty()?;
        let bname = get_bone_name(&raw_name);
        let parent = r.read_i16()?;
        let pos = r.read_vec3()?;
        let scale = r.read_vec3()?;
        let rot = r.read_vec3()?;
        let local_m = Mat4::from_translation(Vec3::from_array(pos))
            * Mat4::from_euler(EulerRot::ZYX, rot[2], rot[1], rot[0])
            * Mat4::from_scale(Vec3::from_array(scale));
        local_mats.push(local_m);
        raw_bones.push((bname, parent));
    }

    fn resolve_world(
        idx: usize,
        raw_bones: &[(String, i16)],
        local_mats: &[Mat4],
        cache: &mut [Option<Mat4>],
        visiting: &mut [bool],
    ) -> Mat4 {
        if let Some(m) = cache[idx] {
            return m;
        }
        if visiting[idx] {
            return local_mats[idx];
        }
        visiting[idx] = true;
        let parent = raw_bones[idx].1;
        let world_m = if parent >= 0 && (parent as usize) < raw_bones.len() && (parent as usize) != idx {
            resolve_world(parent as usize, raw_bones, local_mats, cache, visiting) * local_mats[idx]
        } else {
            local_mats[idx]
        };
        visiting[idx] = false;
        cache[idx] = Some(world_m);
        world_m
    }

    let mut world_cache = vec![None; bone_count];
    let mut visiting = vec![false; bone_count];
    let mut world_mats = Vec::with_capacity(bone_count);
    for i in 0..bone_count {
        world_mats.push(resolve_world(
            i,
            &raw_bones,
            &local_mats,
            &mut world_cache,
            &mut visiting,
        ));
    }

    let mut bones = Vec::with_capacity(bone_count);
    for (i, (bname, parent)) in raw_bones.into_iter().enumerate() {
        let (l_scale, l_rot, l_pos) = local_mats[i].to_scale_rotation_translation();
        let inv_bind = world_mats[i].inverse().to_cols_array();
        bones.push(OWMDLBone {
            name: bname,
            parent,
            local_pos: l_pos.to_array(),
            local_quat: [l_rot.x, l_rot.y, l_rot.z, l_rot.w],
            local_scale: l_scale.to_array(),
            inverse_bind_matrix: inv_bind,
        });
    }

    // 2. Read Meshes
    let mut meshes = Vec::with_capacity(mesh_count);
    for _ in 0..mesh_count {
        let mname = r.read_ow_string_or_empty()?;
        let material_key = r.read_u64()?;
        let uv_count = r.read_u8()?;
        let vert_count = r.read_u32()? as usize;
        let tri_count = r.read_u32()? as usize;
        let bone_data_count = r.read_i8()?;

        let mut positions = Vec::with_capacity(vert_count);
        let mut min_y = f32::INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        for _ in 0..vert_count {
            let p = zup_to_yup(r.read_vec3()?);
            min_y = min_y.min(p[1]);
            max_y = max_y.max(p[1]);
            positions.push(p);
        }

        let mut normals = Vec::with_capacity(vert_count);
        for _ in 0..vert_count {
            normals.push(normalize3(zup_to_yup(r.read_vec3()?)));
        }

        // Skip tangents (vertexCount * 4 * f32) — Three.js computes or uses normal map directly
        let _ = r.read_bytes(vert_count * 16)?;

        let mut uvs = Vec::with_capacity(uv_count as usize);
        for _ in 0..uv_count {
            let mut layer = Vec::with_capacity(vert_count);
            for _ in 0..vert_count {
                layer.push(r.read_vec2()?);
            }
            uvs.push(layer);
        }

        let bdc = bone_data_count.max(0) as usize;
        let has_skinning = bdc > 0 && bone_count > 0;
        let mut skin_indices = Vec::new();
        let mut skin_weights = Vec::new();

        if bdc > 0 {
            let mut raw_idx = Vec::with_capacity(vert_count * bdc);
            for _ in 0..(vert_count * bdc) {
                raw_idx.push(r.read_i16()?);
            }
            let mut raw_wgt = Vec::with_capacity(vert_count * bdc);
            for _ in 0..(vert_count * bdc) {
                raw_wgt.push(r.read_f32()?);
            }

            if has_skinning {
                skin_indices.reserve(vert_count);
                skin_weights.reserve(vert_count);
                for v in 0..vert_count {
                    let base = v * bdc;
                    let mut pairs: Vec<(u16, f32)> = (0..bdc)
                        .filter_map(|k| {
                            let idx = raw_idx[base + k];
                            let w = raw_wgt[base + k];
                            if idx >= 0 && (idx as usize) < bone_count && w > 0.0 {
                                Some((idx as u16, w))
                            } else {
                                None
                            }
                        })
                        .collect();
                    pairs.sort_by(|a, b| b.1.total_cmp(&a.1));
                    pairs.truncate(4);

                    let sum: f32 = pairs.iter().map(|p| p.1).sum();
                    let mut si = [0u16; 4];
                    let mut sw = [0.0f32; 4];
                    if sum > 1e-6 {
                        for (k, (idx, w)) in pairs.into_iter().enumerate() {
                            si[k] = idx;
                            sw[k] = w / sum;
                        }
                    } else {
                        sw[0] = 1.0;
                    }
                    skin_indices.push(si);
                    skin_weights.push(sw);
                }
            }
        }

        // Skip rawColor1 & rawColor2 (2 * vert_count * 16 bytes)
        let _ = r.read_bytes(vert_count * 32)?;

        let mut indices = Vec::with_capacity(tri_count * 3);
        for _ in 0..(tri_count * 3) {
            indices.push(r.read_u32()?);
        }

        // Origin-parked weapon heuristic (A-Pose weapons sit near/below Y=0)
        let is_origin_weapon = vert_count > 0 && min_y < -0.04 && max_y < 0.38;

        meshes.push(OWMDLMesh {
            name: mname,
            material_key,
            uv_count,
            positions,
            normals,
            uvs,
            skin_indices,
            skin_weights,
            indices,
            has_skinning,
            is_origin_weapon,
        });
    }

    // 3. Read Empties / Hardpoints (convert model-space pos/rot into parent bone-local space)
    let mut empties = Vec::with_capacity(empty_count);
    for _ in 0..empty_count {
        let ename = r.read_ow_string_or_empty()?;
        let hp_raw = r.read_ow_string_or_empty()?;
        let hp_name = get_bone_name(&hp_raw);
        let pos = r.read_vec3()?;
        let rot = r.read_vec4()?;
        let q = Quat::from_xyzw(rot[0], rot[1], rot[2], rot[3]).normalize();
        let empty_world = Mat4::from_rotation_translation(q, Vec3::from_array(pos));
        let (local_pos, local_q) = if let Some(b_idx) = bones.iter().position(|b| b.name == hp_name)
        {
            let local_m = world_mats[b_idx].inverse() * empty_world;
            let (_, lq, lp) = local_m.to_scale_rotation_translation();
            (lp.to_array(), [lq.x, lq.y, lq.z, lq.w])
        } else {
            (pos, [q.x, q.y, q.z, q.w])
        };
        empties.push(OWMDLEmpty {
            name: ename,
            hardpoint: hp_name,
            position: local_pos,
            rotation: local_q,
        });
    }

    Ok(OWMDLFile {
        file_path: path.to_path_buf(),
        name,
        guid,
        material_path,
        bones,
        meshes,
        empties,
    })
}
