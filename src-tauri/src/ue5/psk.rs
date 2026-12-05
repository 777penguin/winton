use crate::bundle::BundleBone;
use byteorder::{LittleEndian, ReadBytesExt};
use glam::{Mat4, Quat, Vec3};
use std::collections::HashMap;
use std::io::{Cursor, Read};
use std::path::Path;

#[derive(Debug, Clone)]
pub struct PskBone {
    pub raw_name: String,
    pub name: String,
    pub parent: i16,
    pub local_pos: [f32; 3],
    pub local_quat: [f32; 4],
}

#[derive(Debug, Clone)]
pub struct PskMaterial {
    pub name: String,
}

#[derive(Debug, Clone)]
pub struct PskSubmesh {
    pub material_index: usize,
    pub material_name: String,
    pub positions: Vec<[f32; 3]>,
    pub normals: Vec<[f32; 3]>,
    pub uv0: Vec<[f32; 2]>,
    pub uv1: Option<Vec<[f32; 2]>>,
    pub skin_indices: Vec<[u16; 4]>,
    pub skin_weights: Vec<[f32; 4]>,
    pub indices: Vec<u32>,
    pub has_skinning: bool,
}

#[derive(Debug, Clone)]
pub struct ParsedPsk {
    pub bones: Vec<PskBone>,
    pub submeshes: Vec<PskSubmesh>,
}

#[derive(Debug, Clone)]
pub struct MergedPskSubmesh {
    pub part_tag: String,
    pub submesh: PskSubmesh,
}

#[derive(Debug, Clone)]
pub struct MergedPskRig {
    pub bones: Vec<BundleBone>,
    pub submeshes: Vec<MergedPskSubmesh>,
}

#[derive(Debug, Clone, Copy)]
struct RawWedge {
    point_idx: usize,
    uv: [f32; 2],
    mat_idx: u8,
}

#[derive(Debug, Clone, Copy)]
struct RawFace {
    w0: usize,
    w1: usize,
    w2: usize,
    mat_idx: u8,
}

#[derive(Debug, Clone, Copy)]
struct RawWeight {
    weight: f32,
    point_idx: i32,
    bone_idx: i32,
}

#[derive(Debug, Clone)]
struct RawBone {
    raw_name: String,
    parent_index: i32,
    q: [f32; 4],
    pos: [f32; 3],
}

/// Maps UE5 / Fortnite bone names to Winton canonical names while leaving cloth/facial bones intact.
pub fn canonicalize_fortnite_bone_name(raw: &str) -> String {
    match raw.to_ascii_lowercase().as_str() {
        "pelvis" => "Pelvis",
        "spine_01" => "Spine_1",
        "spine_03" => "Spine_2",
        "spine_05" => "Spine_3",
        "neck_01" => "Neck",
        "head" => "Head",
        "clavicle_l" => "Clavicle_L",
        "clavicle_r" => "Clavicle_R",
        "upperarm_l" => "Arm_L",
        "upperarm_r" => "Arm_R",
        "lowerarm_l" => "Elbow_L",
        "lowerarm_r" => "Elbow_R",
        "hand_l" => "Wrist_L",
        "hand_r" => "Wrist_R",
        "thigh_l" => "Thigh_L",
        "thigh_r" => "Thigh_R",
        "calf_l" => "Knee_L",
        "calf_r" => "Knee_R",
        "foot_l" => "Foot_L",
        "foot_r" => "Foot_R",
        "ball_l" => "Toe_L",
        "ball_r" => "Toe_R",
        "jaw" => "Jaw",
        "facial_l_eye" | "eye_l" => "Eyeball_L",
        "facial_r_eye" | "eye_r" => "Eyeball_R",
        _ => return raw.to_string(),
    }
    .to_string()
}

#[inline]
pub fn zup_cm_to_yup_m(p: [f32; 3]) -> [f32; 3] {
    [p[0] * 0.01, p[2] * 0.01, -p[1] * 0.01]
}

#[inline]
fn zup_norm_to_yup(n: [f32; 3]) -> [f32; 3] {
    let v = Vec3::new(n[0], n[2], -n[1]);
    if v.length_squared() > 1e-8 {
        v.normalize().to_array()
    } else {
        [0.0, 1.0, 0.0]
    }
}

fn read_fixed_ascii(cur: &mut Cursor<&[u8]>, len: usize) -> Result<String, String> {
    let mut buf = vec![0u8; len];
    cur.read_exact(&mut buf)
        .map_err(|e| format!("Failed to read ASCII field: {e}"))?;
    let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
    Ok(String::from_utf8_lossy(&buf[..end]).trim().to_string())
}

fn read_f32_3(cur: &mut Cursor<&[u8]>) -> Result<[f32; 3], String> {
    let x = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
    let y = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
    let z = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
    Ok([x, y, z])
}

fn read_f32_4(cur: &mut Cursor<&[u8]>) -> Result<[f32; 4], String> {
    let x = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
    let y = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
    let z = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
    let w = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
    Ok([x, y, z, w])
}

fn skip_trailing(cur: &mut Cursor<&[u8]>, data_size: usize, consumed: usize) -> Result<(), String> {
    if data_size > consumed {
        let extra = (data_size - consumed) as i64;
        cur.set_position((cur.position() as i64 + extra) as u64);
    }
    Ok(())
}

pub fn read_psk(path: &Path) -> Result<ParsedPsk, String> {
    let bytes =
        std::fs::read(path).map_err(|e| format!("Failed to read PSK {}: {e}", path.display()))?;
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("mesh")
        .to_string();
    parse_psk_bytes(&bytes, &name)
}

pub fn parse_psk_bytes(bytes: &[u8], name: &str) -> Result<ParsedPsk, String> {
    let total_len = bytes.len() as u64;
    let mut cur = Cursor::new(bytes);

    let mut points: Vec<[f32; 3]> = Vec::new();
    let mut vtx_norms: Vec<[f32; 3]> = Vec::new();
    let mut wedges: Vec<RawWedge> = Vec::new();
    let mut extra_uv1: Vec<[f32; 2]> = Vec::new();
    let mut faces: Vec<RawFace> = Vec::new();
    let mut materials: Vec<PskMaterial> = Vec::new();
    let mut raw_bones: Vec<RawBone> = Vec::new();
    let mut raw_weights: Vec<RawWeight> = Vec::new();

    while cur.position() + 32 <= total_len {
        let chunk_id = read_fixed_ascii(&mut cur, 20)?;
        let _type_flag = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())?;
        let data_size = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())? as usize;
        let data_count = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())? as usize;

        let payload_bytes = data_size.saturating_mul(data_count) as u64;
        if cur.position() + payload_bytes > total_len {
            return Err(format!(
                "Truncated PSK chunk '{chunk_id}' in {name} (need {payload_bytes} bytes)"
            ));
        }
        let chunk_end = cur.position() + payload_bytes;

        match chunk_id.as_str() {
            "ACTRHEAD" => {}
            "PNTS0000" => {
                points.reserve(data_count);
                for _ in 0..data_count {
                    let p = read_f32_3(&mut cur)?;
                    points.push(zup_cm_to_yup_m(p));
                    skip_trailing(&mut cur, data_size, 12)?;
                }
            }
            "VTXNORMS" => {
                vtx_norms.reserve(data_count);
                for _ in 0..data_count {
                    let n = read_f32_3(&mut cur)?;
                    vtx_norms.push(zup_norm_to_yup(n));
                    skip_trailing(&mut cur, data_size, 12)?;
                }
            }
            "VTXW0000" | "VTXW3200" => {
                let is_32 = chunk_id == "VTXW3200";
                wedges.reserve(data_count);
                for _ in 0..data_count {
                    let point_idx = if is_32 {
                        cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())? as usize
                    } else {
                        let pid = cur.read_u16::<LittleEndian>().map_err(|e| e.to_string())? as usize;
                        let _pad = cur.read_u16::<LittleEndian>().map_err(|e| e.to_string())?;
                        pid
                    };
                    let u = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let v = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let mat_idx = cur.read_u8().map_err(|e| e.to_string())?;
                    let _reserved = cur.read_u8().map_err(|e| e.to_string())?;
                    let _pad = cur.read_u16::<LittleEndian>().map_err(|e| e.to_string())?;
                    wedges.push(RawWedge {
                        point_idx,
                        uv: [u, 1.0 - v],
                        mat_idx,
                    });
                    skip_trailing(&mut cur, data_size, 16)?;
                }
            }
            "EXTRAUVS" | "EXTRAUV0" if extra_uv1.is_empty() => {
                extra_uv1.reserve(data_count);
                for _ in 0..data_count {
                    let u = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let v = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
                    extra_uv1.push([u, 1.0 - v]);
                    skip_trailing(&mut cur, data_size, 8)?;
                }
            }
            "FACE0000" | "FACE3200" => {
                let is_32 = chunk_id == "FACE3200";
                faces.reserve(data_count);
                for _ in 0..data_count {
                    let (w0, w1, w2, consumed) = if is_32 {
                        let a = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())? as usize;
                        let b = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())? as usize;
                        let c = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())? as usize;
                        (a, b, c, 18usize)
                    } else {
                        let a = cur.read_u16::<LittleEndian>().map_err(|e| e.to_string())? as usize;
                        let b = cur.read_u16::<LittleEndian>().map_err(|e| e.to_string())? as usize;
                        let c = cur.read_u16::<LittleEndian>().map_err(|e| e.to_string())? as usize;
                        (a, b, c, 12usize)
                    };
                    let mat_idx = cur.read_u8().map_err(|e| e.to_string())?;
                    let _aux_mat = cur.read_u8().map_err(|e| e.to_string())?;
                    let _smoothing = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())?;
                    faces.push(RawFace {
                        w0,
                        w1,
                        w2,
                        mat_idx,
                    });
                    skip_trailing(&mut cur, data_size, consumed)?;
                }
            }
            "MATT0000" => {
                materials.reserve(data_count);
                for _ in 0..data_count {
                    let mat_name = read_fixed_ascii(&mut cur, 64)?;
                    materials.push(PskMaterial { name: mat_name });
                    skip_trailing(&mut cur, data_size, 64)?;
                }
            }
            "REFSKELT" | "REFSKEL0" => {
                raw_bones.reserve(data_count);
                for _ in 0..data_count {
                    let bname = read_fixed_ascii(&mut cur, 64)?;
                    let _flags = cur.read_u32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let _num_children = cur.read_i32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let parent_index = cur.read_i32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let q = read_f32_4(&mut cur)?;
                    let pos = read_f32_3(&mut cur)?;
                    let _length = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let _size = read_f32_3(&mut cur)?;
                    raw_bones.push(RawBone {
                        raw_name: bname,
                        parent_index,
                        q,
                        pos,
                    });
                    skip_trailing(&mut cur, data_size, 120)?;
                }
            }
            "RAWWEIGHTS" | "RAWW0000" => {
                raw_weights.reserve(data_count);
                for _ in 0..data_count {
                    let weight = cur.read_f32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let point_idx = cur.read_i32::<LittleEndian>().map_err(|e| e.to_string())?;
                    let bone_idx = cur.read_i32::<LittleEndian>().map_err(|e| e.to_string())?;
                    raw_weights.push(RawWeight {
                        weight,
                        point_idx,
                        bone_idx,
                    });
                    skip_trailing(&mut cur, data_size, 12)?;
                }
            }
            _ => {}
        }

        cur.set_position(chunk_end);
    }

    let bones = convert_actorx_bones(&raw_bones);
    let (point_skin_idx, point_skin_wgt) =
        build_point_skin_weights(points.len(), bones.len(), &raw_weights);
    let has_skinning = !bones.is_empty() && !raw_weights.is_empty();
    let has_vtx_norms = !vtx_norms.is_empty() && vtx_norms.len() == wedges.len();
    let smooth_point_norms = if has_vtx_norms {
        Vec::new()
    } else {
        compute_smooth_point_normals(&points, &wedges, &faces)
    };
    let has_uv1 = !extra_uv1.is_empty() && extra_uv1.len() == wedges.len();

    let submeshes = build_submeshes(
        &points,
        &wedges,
        &faces,
        &materials,
        &vtx_norms,
        &smooth_point_norms,
        has_vtx_norms,
        &extra_uv1,
        has_uv1,
        &point_skin_idx,
        &point_skin_wgt,
        has_skinning,
    );

    Ok(ParsedPsk { bones, submeshes })
}

fn convert_actorx_bones(raw_bones: &[RawBone]) -> Vec<PskBone> {
    let r_x90 = Quat::from_rotation_x(-std::f32::consts::FRAC_PI_2);
    let mut out = Vec::with_capacity(raw_bones.len());
    for (i, rb) in raw_bones.iter().enumerate() {
        let is_root = i == 0 || rb.parent_index < 0;
        let parent = if is_root { -1 } else { rb.parent_index as i16 };

        let (local_pos, local_quat) = if is_root {
            let q_raw = normalize_quat(Quat::from_xyzw(rb.q[0], rb.q[1], rb.q[2], rb.q[3]));
            let lp = (r_x90 * (Vec3::from_array(rb.pos) * 0.01)).to_array();
            let lq = normalize_quat(r_x90 * q_raw);
            (lp, [lq.x, lq.y, lq.z, lq.w])
        } else {
            let q_conj = normalize_quat(Quat::from_xyzw(-rb.q[0], -rb.q[1], -rb.q[2], rb.q[3]));
            let lp = (Vec3::from_array(rb.pos) * 0.01).to_array();
            (lp, [q_conj.x, q_conj.y, q_conj.z, q_conj.w])
        };

        out.push(PskBone {
            raw_name: rb.raw_name.clone(),
            name: canonicalize_fortnite_bone_name(&rb.raw_name),
            parent,
            local_pos,
            local_quat,
        });
    }
    out
}

#[inline]
fn normalize_quat(q: Quat) -> Quat {
    if q.length_squared() > 1e-8 {
        q.normalize()
    } else {
        Quat::IDENTITY
    }
}

fn build_point_skin_weights(
    point_count: usize,
    bone_count: usize,
    raw_weights: &[RawWeight],
) -> (Vec<[u16; 4]>, Vec<[f32; 4]>) {
    let mut grouped: Vec<Vec<(u16, f32)>> = vec![Vec::new(); point_count];
    for rw in raw_weights {
        if rw.point_idx < 0 || rw.bone_idx < 0 || rw.weight <= 0.0 {
            continue;
        }
        let pid = rw.point_idx as usize;
        let bid = rw.bone_idx as usize;
        if pid < point_count && bid < bone_count {
            grouped[pid].push((bid as u16, rw.weight));
        }
    }

    let mut skin_idx = Vec::with_capacity(point_count);
    let mut skin_wgt = Vec::with_capacity(point_count);
    for mut pairs in grouped {
        pairs.sort_by(|a, b| b.1.total_cmp(&a.1));
        pairs.truncate(4);
        let sum: f32 = pairs.iter().map(|p| p.1).sum();
        let mut si = [0u16; 4];
        let mut sw = [0.0f32; 4];
        if sum > 1e-6 {
            for (k, (b, w)) in pairs.into_iter().enumerate() {
                si[k] = b;
                sw[k] = w / sum;
            }
        } else {
            sw[0] = 1.0;
        }
        skin_idx.push(si);
        skin_wgt.push(sw);
    }
    (skin_idx, skin_wgt)
}

fn compute_smooth_point_normals(
    points: &[[f32; 3]],
    wedges: &[RawWedge],
    faces: &[RawFace],
) -> Vec<[f32; 3]> {
    let mut accum = vec![Vec3::ZERO; points.len()];
    for f in faces {
        let (Some(w0), Some(w1), Some(w2)) =
            (wedges.get(f.w0), wedges.get(f.w2), wedges.get(f.w1))
        else {
            continue;
        };
        let (Some(&p0), Some(&p1), Some(&p2)) = (
            points.get(w0.point_idx),
            points.get(w1.point_idx),
            points.get(w2.point_idx),
        ) else {
            continue;
        };
        let v0 = Vec3::from_array(p0);
        let v1 = Vec3::from_array(p1);
        let v2 = Vec3::from_array(p2);
        let face_n = (v1 - v0).cross(v2 - v0);
        accum[w0.point_idx] += face_n;
        accum[w1.point_idx] += face_n;
        accum[w2.point_idx] += face_n;
    }

    accum
        .into_iter()
        .map(|v| {
            if v.length_squared() > 1e-10 {
                v.normalize().to_array()
            } else {
                [0.0, 1.0, 0.0]
            }
        })
        .collect()
}

#[allow(clippy::too_many_arguments)]
fn build_submeshes(
    points: &[[f32; 3]],
    wedges: &[RawWedge],
    faces: &[RawFace],
    materials: &[PskMaterial],
    vtx_norms: &[[f32; 3]],
    smooth_point_norms: &[[f32; 3]],
    has_vtx_norms: bool,
    extra_uv1: &[[f32; 2]],
    has_uv1: bool,
    point_skin_idx: &[[u16; 4]],
    point_skin_wgt: &[[f32; 4]],
    has_skinning: bool,
) -> Vec<PskSubmesh> {
    let mut faces_by_mat: HashMap<usize, Vec<&RawFace>> = HashMap::new();
    for f in faces {
        let mat_idx = wedges
            .get(f.w0)
            .map(|w| w.mat_idx)
            .unwrap_or(f.mat_idx) as usize;
        faces_by_mat.entry(mat_idx).or_default().push(f);
    }

    let mut mat_keys: Vec<usize> = faces_by_mat.keys().copied().collect();
    mat_keys.sort_unstable();

    let mut submeshes = Vec::with_capacity(mat_keys.len());
    for mat_idx in mat_keys {
        let group_faces = &faces_by_mat[&mat_idx];
        let mut positions = Vec::with_capacity(group_faces.len() * 3);
        let mut normals = Vec::with_capacity(group_faces.len() * 3);
        let mut uv0 = Vec::with_capacity(group_faces.len() * 3);
        let mut uv1 = if has_uv1 {
            Some(Vec::with_capacity(group_faces.len() * 3))
        } else {
            None
        };
        let mut skin_indices = if has_skinning {
            Vec::with_capacity(group_faces.len() * 3)
        } else {
            Vec::new()
        };
        let mut skin_weights = if has_skinning {
            Vec::with_capacity(group_faces.len() * 3)
        } else {
            Vec::new()
        };
        let mut indices = Vec::with_capacity(group_faces.len() * 3);
        let mut wedge_remap: HashMap<usize, u32> = HashMap::new();

        for f in group_faces {
            // Reverse winding (w0, w2, w1) so UE LH triangles face outward in Three.js RH.
            for &wedge_idx in &[f.w0, f.w2, f.w1] {
                if let Some(&local_idx) = wedge_remap.get(&wedge_idx) {
                    indices.push(local_idx);
                    continue;
                }
                let Some(wedge) = wedges.get(wedge_idx) else {
                    continue;
                };
                let pid = wedge.point_idx;
                let pos = points.get(pid).copied().unwrap_or([0.0, 0.0, 0.0]);
                let norm = if has_vtx_norms {
                    vtx_norms.get(wedge_idx).copied().unwrap_or([0.0, 1.0, 0.0])
                } else {
                    smooth_point_norms
                        .get(pid)
                        .copied()
                        .unwrap_or([0.0, 1.0, 0.0])
                };

                let local_idx = positions.len() as u32;
                wedge_remap.insert(wedge_idx, local_idx);
                positions.push(pos);
                normals.push(norm);
                uv0.push(wedge.uv);
                if let Some(ref mut u1) = uv1 {
                    u1.push(extra_uv1.get(wedge_idx).copied().unwrap_or(wedge.uv));
                }
                if has_skinning {
                    skin_indices.push(point_skin_idx.get(pid).copied().unwrap_or([0, 0, 0, 0]));
                    skin_weights.push(
                        point_skin_wgt
                            .get(pid)
                            .copied()
                            .unwrap_or([1.0, 0.0, 0.0, 0.0]),
                    );
                }
                indices.push(local_idx);
            }
        }

        if indices.is_empty() {
            continue;
        }
        let mat_name = materials
            .get(mat_idx)
            .map(|m| m.name.clone())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("material_{mat_idx}"));

        submeshes.push(PskSubmesh {
            material_index: mat_idx,
            material_name: mat_name,
            positions,
            normals,
            uv0,
            uv1,
            skin_indices,
            skin_weights,
            indices,
            has_skinning,
        });
    }
    submeshes
}

/// Merges modular Fortnite `.psk` parts (`Body`, `Head`, `Hat`, `Face`, `Extra`) into one
/// Master-Pose skeleton, appending part-only bones (facial / cloth) and remapping skin indices.
pub fn merge_modular_psks(parts: Vec<(String, ParsedPsk)>) -> MergedPskRig {
    if parts.is_empty() {
        return MergedPskRig {
            bones: Vec::new(),
            submeshes: Vec::new(),
        };
    }

    struct DraftBone {
        name: String,
        parent: i16,
        local_pos: [f32; 3],
        local_quat: [f32; 4],
    }

    let mut draft_bones: Vec<DraftBone> = Vec::new();
    let mut raw_lower_to_master: HashMap<String, u16> = HashMap::new();
    let mut merged_submeshes: Vec<MergedPskSubmesh> = Vec::new();

    for (part_tag, psk) in parts {
        let mut part_to_master = vec![0u16; psk.bones.len()];
        let mut added_indices: Vec<(usize, usize)> = Vec::new();

        for (b_idx, b) in psk.bones.iter().enumerate() {
            let key = b.raw_name.to_ascii_lowercase();
            if let Some(&m_idx) = raw_lower_to_master.get(&key) {
                part_to_master[b_idx] = m_idx;
            } else {
                let m_idx = draft_bones.len() as u16;
                raw_lower_to_master.insert(key, m_idx);
                part_to_master[b_idx] = m_idx;
                draft_bones.push(DraftBone {
                    name: b.name.clone(),
                    parent: -1,
                    local_pos: b.local_pos,
                    local_quat: b.local_quat,
                });
                added_indices.push((b_idx, m_idx as usize));
            }
        }

        for (b_idx, m_idx) in added_indices {
            let p_idx = psk.bones[b_idx].parent;
            let master_parent = if p_idx >= 0 && (p_idx as usize) < part_to_master.len() {
                part_to_master[p_idx as usize] as i16
            } else {
                -1
            };
            draft_bones[m_idx].parent = master_parent;
        }

        for mut submesh in psk.submeshes {
            if submesh.has_skinning {
                for si in &mut submesh.skin_indices {
                    for slot in si.iter_mut() {
                        if (*slot as usize) < part_to_master.len() {
                            *slot = part_to_master[*slot as usize];
                        } else {
                            *slot = 0;
                        }
                    }
                }
            }
            merged_submeshes.push(MergedPskSubmesh {
                part_tag: part_tag.clone(),
                submesh,
            });
        }
    }

    let local_mats: Vec<Mat4> = draft_bones
        .iter()
        .map(|b| {
            let q = normalize_quat(Quat::from_xyzw(
                b.local_quat[0],
                b.local_quat[1],
                b.local_quat[2],
                b.local_quat[3],
            ));
            Mat4::from_rotation_translation(q, Vec3::from_array(b.local_pos))
        })
        .collect();

    let parents: Vec<i16> = draft_bones.iter().map(|b| b.parent).collect();
    let world_mats = resolve_world_bind_mats(&parents, &local_mats);

    let bones = draft_bones
        .into_iter()
        .enumerate()
        .map(|(i, b)| BundleBone {
            name: b.name,
            parent: b.parent,
            local_pos: b.local_pos,
            local_quat: b.local_quat,
            local_scale: [1.0, 1.0, 1.0],
            inverse_bind_matrix: world_mats[i].inverse().to_cols_array(),
        })
        .collect();

    MergedPskRig {
        bones,
        submeshes: merged_submeshes,
    }
}

fn resolve_world_bind_mats(parents: &[i16], local_mats: &[Mat4]) -> Vec<Mat4> {
    fn resolve(
        idx: usize,
        parents: &[i16],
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
        let p = parents[idx];
        let m = if p >= 0 && (p as usize) < parents.len() && (p as usize) != idx {
            resolve(p as usize, parents, local_mats, cache, visiting) * local_mats[idx]
        } else {
            local_mats[idx]
        };
        visiting[idx] = false;
        cache[idx] = Some(m);
        m
    }

    let n = parents.len();
    let mut cache = vec![None; n];
    let mut visiting = vec![false; n];
    (0..n)
        .map(|i| resolve(i, parents, local_mats, &mut cache, &mut visiting))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn push_chunk_header(buf: &mut Vec<u8>, id: &str, data_size: u32, data_count: u32) {
        let mut id_bytes = [0u8; 20];
        let raw = id.as_bytes();
        let copy_len = raw.len().min(20);
        id_bytes[..copy_len].copy_from_slice(&raw[..copy_len]);
        buf.extend_from_slice(&id_bytes);
        buf.extend_from_slice(&1999_08_01u32.to_le_bytes());
        buf.extend_from_slice(&data_size.to_le_bytes());
        buf.extend_from_slice(&data_count.to_le_bytes());
    }

    fn build_synthetic_psk(
        bones: &[(&str, i32, [f32; 4], [f32; 3])],
        points: &[[f32; 3]],
        wedges: &[(u16, f32, f32, u8)],
        faces: &[(u16, u16, u16, u8)],
        mats: &[&str],
        weights: &[(f32, i32, i32)],
    ) -> Vec<u8> {
        let mut buf = Vec::new();
        push_chunk_header(&mut buf, "ACTRHEAD", 0, 0);

        push_chunk_header(&mut buf, "PNTS0000", 12, points.len() as u32);
        for p in points {
            for &c in p {
                buf.extend_from_slice(&c.to_le_bytes());
            }
        }

        push_chunk_header(&mut buf, "VTXW0000", 16, wedges.len() as u32);
        for &(pid, u, v, mat) in wedges {
            buf.extend_from_slice(&pid.to_le_bytes());
            buf.extend_from_slice(&0u16.to_le_bytes());
            buf.extend_from_slice(&u.to_le_bytes());
            buf.extend_from_slice(&v.to_le_bytes());
            buf.push(mat);
            buf.push(0u8);
            buf.extend_from_slice(&0u16.to_le_bytes());
        }

        push_chunk_header(&mut buf, "FACE0000", 12, faces.len() as u32);
        for &(w0, w1, w2, mat) in faces {
            buf.extend_from_slice(&w0.to_le_bytes());
            buf.extend_from_slice(&w1.to_le_bytes());
            buf.extend_from_slice(&w2.to_le_bytes());
            buf.push(mat);
            buf.push(0u8);
            buf.extend_from_slice(&0u32.to_le_bytes());
        }

        push_chunk_header(&mut buf, "MATT0000", 88, mats.len() as u32);
        for &m in mats {
            let mut mb = [0u8; 64];
            let raw = m.as_bytes();
            mb[..raw.len().min(64)].copy_from_slice(&raw[..raw.len().min(64)]);
            buf.extend_from_slice(&mb);
            buf.extend_from_slice(&[0u8; 24]);
        }

        push_chunk_header(&mut buf, "REFSKELT", 120, bones.len() as u32);
        for &(name, parent, q, pos) in bones {
            let mut nb = [0u8; 64];
            let raw = name.as_bytes();
            nb[..raw.len().min(64)].copy_from_slice(&raw[..raw.len().min(64)]);
            buf.extend_from_slice(&nb);
            buf.extend_from_slice(&0u32.to_le_bytes());
            buf.extend_from_slice(&0i32.to_le_bytes());
            buf.extend_from_slice(&parent.to_le_bytes());
            for &c in &q {
                buf.extend_from_slice(&c.to_le_bytes());
            }
            for &c in &pos {
                buf.extend_from_slice(&c.to_le_bytes());
            }
            buf.extend_from_slice(&1.0f32.to_le_bytes());
            buf.extend_from_slice(&[0u8; 12]);
        }

        push_chunk_header(&mut buf, "RAWWEIGHTS", 12, weights.len() as u32);
        for &(w, pid, bid) in weights {
            buf.extend_from_slice(&w.to_le_bytes());
            buf.extend_from_slice(&pid.to_le_bytes());
            buf.extend_from_slice(&bid.to_le_bytes());
        }

        buf
    }

    #[test]
    fn parses_points_winding_uv_flip_weights_and_fk() {
        let q_child = Quat::from_rotation_z(0.5);
        let raw_bytes = build_synthetic_psk(
            &[
                ("root", -1, [0.0, 0.0, 0.0, 1.0], [0.0, 0.0, 0.0]),
                (
                    "pelvis",
                    0,
                    [-q_child.x, -q_child.y, -q_child.z, q_child.w],
                    [0.0, 0.0, 100.0],
                ),
            ],
            &[[0.0, 0.0, 0.0], [100.0, 0.0, 0.0], [0.0, 200.0, 0.0]],
            &[
                (0, 0.1, 0.25, 0),
                (1, 0.9, 0.75, 0),
                (2, 0.5, 0.0, 0),
            ],
            &[(0, 1, 2, 0)],
            &["M_Body"],
            &[
                (0.2, 0, 0),
                (0.5, 0, 1),
                (0.3, 0, 1),
                (0.4, 0, 0),
                (0.6, 0, 1),
            ],
        );

        let parsed = parse_psk_bytes(&raw_bytes, "test").expect("parse");
        assert_eq!(parsed.bones.len(), 2);
        assert_eq!(parsed.bones[0].parent, -1);
        assert_eq!(parsed.bones[1].name, "Pelvis");
        // Child bone local_pos is in cm -> m without axis swap (rotation sits on root R_x(-90))
        assert!((parsed.bones[1].local_pos[2] - 1.0).abs() < 1e-5);
        // Child bone conjugated quaternion restores q_child
        assert!((parsed.bones[1].local_quat[2] - q_child.z).abs() < 1e-5);
        assert!((parsed.bones[1].local_quat[3] - q_child.w).abs() < 1e-5);

        assert_eq!(parsed.submeshes.len(), 1);
        let sub = &parsed.submeshes[0];
        assert_eq!(sub.material_name, "M_Body");
        // Reversed winding (w0, w2, w1) -> vertex 1 is point 2 ([0, 200, 0] -> [0, 0, -2.0])
        assert_eq!(sub.indices, vec![0, 1, 2]);
        assert!((sub.positions[1][2] - (-2.0)).abs() < 1e-5);
        // UV V-flip: 1.0 - 0.0 = 1.0, 1.0 - 0.75 = 0.25
        assert!((sub.uv0[1][1] - 1.0).abs() < 1e-5);
        assert!((sub.uv0[2][1] - 0.25).abs() < 1e-5);
        // Top-4 weights normalized to 1.0 (0.6, 0.5, 0.4, 0.3 => sum 1.8)
        let w_sum: f32 = sub.skin_weights[0].iter().sum();
        assert!((w_sum - 1.0).abs() < 1e-5);
        assert_eq!(sub.skin_indices[0][0], 1);
        assert!((sub.skin_weights[0][0] - (0.6 / 1.8)).abs() < 1e-5);
    }

    #[test]
    fn merges_modular_psks_and_remaps_head_bones() {
        let body_bytes = build_synthetic_psk(
            &[
                ("root", -1, [0.0, 0.0, 0.0, 1.0], [0.0, 0.0, 0.0]),
                ("head", 0, [0.0, 0.0, 0.0, 1.0], [0.0, 0.0, 160.0]),
            ],
            &[[0.0, 0.0, 100.0], [10.0, 0.0, 100.0], [0.0, 10.0, 100.0]],
            &[(0, 0.0, 0.0, 0), (1, 1.0, 0.0, 0), (2, 0.0, 1.0, 0)],
            &[(0, 1, 2, 0)],
            &["M_Body"],
            &[(1.0, 0, 1), (1.0, 1, 1), (1.0, 2, 1)],
        );
        let head_bytes = build_synthetic_psk(
            &[
                ("root", -1, [0.0, 0.0, 0.0, 1.0], [0.0, 0.0, 0.0]),
                ("head", 0, [0.0, 0.0, 0.0, 1.0], [0.0, 0.0, 160.0]),
                ("FACIAL_L_Eye", 1, [0.0, 0.0, 0.0, 1.0], [3.0, 8.0, 5.0]),
            ],
            &[[0.0, 0.0, 165.0], [5.0, 0.0, 165.0], [0.0, 5.0, 165.0]],
            &[(0, 0.0, 0.0, 0), (1, 1.0, 0.0, 0), (2, 0.0, 1.0, 0)],
            &[(0, 1, 2, 0)],
            &["M_Head"],
            &[(1.0, 0, 2), (1.0, 1, 2), (1.0, 2, 2)],
        );

        let body = parse_psk_bytes(&body_bytes, "body").unwrap();
        let head = parse_psk_bytes(&head_bytes, "head").unwrap();
        let merged = merge_modular_psks(vec![
            ("Body".to_string(), body),
            ("Head".to_string(), head),
        ]);

        assert_eq!(merged.bones.len(), 3);
        assert_eq!(merged.bones[1].name, "Head");
        assert_eq!(merged.bones[2].name, "Eyeball_L");
        assert_eq!(merged.bones[2].parent, 1);
        assert_eq!(merged.submeshes.len(), 2);
        assert_eq!(merged.submeshes[1].part_tag, "Head");
        assert_eq!(merged.submeshes[1].submesh.skin_indices[0][0], 2);

        // Verify world bind matrix of Eyeball_L matches root(-90deg X) -> head(0,0,1.6) -> eye(0.03,0.08,0.05)
        let ibm = Mat4::from_cols_array(&merged.bones[2].inverse_bind_matrix);
        let world = ibm.inverse();
        let eye_pos = world.transform_point3(Vec3::ZERO);
        // R_x(-90)(0.03, 0.08, 1.65) = (0.03, 1.65, -0.08)
        assert!((eye_pos.x - 0.03).abs() < 1e-4);
        assert!((eye_pos.y - 1.65).abs() < 1e-4);
        assert!((eye_pos.z - (-0.08)).abs() < 1e-4);
    }
}
