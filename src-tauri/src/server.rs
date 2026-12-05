use crate::bundle::{
    pack_bundle_envelope, push_f32_slice, push_u16_slice, push_u32_slice, BundleDetailSlot,
    BundleEmpty, BundleBone, BundleMaterialDesc, BundleMeshDesc, BundlePart, SkinBundleHeader,
};
use crate::library::{scan_local_library_inner, LocalLibraryManifest};
use crate::owm::anim::{read_owanimclip, OWAnimClipData};
use crate::owm::entity::{read_owentity, OWEntityFile};
use crate::owm::material::{
    classify_shader_kind, is_collision_material_guid, read_owmat, unpack_f32, unpack_vec4_array,
    OWMATFile, OWMATMaterial,
};
use crate::owm::model::{read_owmdl, OWMDLFile};
use axum::{
    body::Bytes,
    extract::{Path as AxumPath, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, RwLock,
};
use tower_http::cors::{Any, CorsLayer};
use walkdir::WalkDir;

#[derive(Clone)]
pub struct AssetServerState {
    next_tex_id: Arc<AtomicU64>,
    tex_by_id: Arc<RwLock<HashMap<String, PathBuf>>>,
    id_by_path: Arc<RwLock<HashMap<PathBuf, String>>>,
}

impl AssetServerState {
    pub fn new() -> Self {
        Self {
            next_tex_id: Arc::new(AtomicU64::new(1)),
            tex_by_id: Arc::new(RwLock::new(HashMap::new())),
            id_by_path: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub(crate) fn register_texture(&self, path: &Path) -> Option<String> {
        let resolved = if path.exists() {
            path.to_path_buf()
        } else {
            let dds = path.with_extension("dds");
            if dds.exists() {
                dds
            } else {
                let png = path.with_extension("png");
                if png.exists() {
                    png
                } else {
                    return None;
                }
            }
        };

        let ext = resolved
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .filter(|s| s == "dds" || s == "png" || s == "jpg" || s == "jpeg")
            .unwrap_or_else(|| "png".to_string());

        if let Ok(guard) = self.id_by_path.read() {
            if let Some(existing) = guard.get(&resolved) {
                return Some(format!("/api/texture/{existing}.{ext}"));
            }
        }
        let id = format!(
            "t{}",
            self.next_tex_id.fetch_add(1, Ordering::Relaxed)
        );
        if let Ok(mut by_path) = self.id_by_path.write() {
            if let Some(existing) = by_path.get(&resolved) {
                return Some(format!("/api/texture/{existing}.{ext}"));
            }
            by_path.insert(resolved.clone(), id.clone());
        }
        if let Ok(mut by_id) = self.tex_by_id.write() {
            by_id.insert(id.clone(), resolved);
        }
        Some(format!("/api/texture/{id}.{ext}"))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LibraryQuery {
    root: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SkinBundleQuery {
    entity: String,
    #[serde(default = "default_true")]
    no_matless: bool,
    #[serde(default = "default_true")]
    include_children: bool,
    #[serde(default)]
    omit_cockpit: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AnimQuery {
    clip: String,
    #[serde(default)]
    entity: Option<String>,
    #[serde(default)]
    pose_dir: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThumbQuery {
    root: String,
    key: String,
}

fn map_texture_slot(key: u32) -> &'static str {
    match key {
        2903569922 => "albedo",
        378934698 | 562391268 => "normal",
        548341454 | 2018946191 | 3111105361 => "pbr",
        3335614873 => "ao",
        3166598269 => "emission",
        1482859648 | 1140682086 => "alpha",
        845901908 | 1557393490 => "clothMask",
        3610823797 | 3004687613 => "skinSss",
        1239794147 => "hairAlbedo",
        1117188170 => "hairRoughness",
        3761386704 => "hairAo",
        1841983198 => "hairMask",
        3523491283 => "hairGlow",
        3411049489 => "eyeColor",
        2762290483 => "eyeNormal",
        2454590718 => "eyeNormal2",
        861945942 => "eyeMask",
        67369114 => "glassColor",
        2955762069 => "glassDirt",
        229655782 => "glassNormal",
        1239777102 => "glassPbr",
        1493127177 => "glassEmission",
        3534623372 => "refractMask",
        250510254 => "detailMap",
        3989656707 => "decalVfx",
        1716930793 => "decalAlbedo",
        _ => "extra",
    }
}

fn detail_tex_index(key: u32) -> Option<usize> {
    match key {
        1268722198 => Some(0),
        1016601216 => Some(1),
        2777762618 => Some(2),
        3533077420 => Some(3),
        1290989071 => Some(4),
        1005969049 => Some(5),
        2734460707 => Some(6),
        3590045621 => Some(7),
        _ => None,
    }
}

fn build_material_desc(
    key_hex: String,
    mat: &OWMATMaterial,
    state: &AssetServerState,
) -> BundleMaterialDesc {
    let shader_kind = classify_shader_kind(mat).to_string();
    let mut textures = HashMap::new();
    let mut detail_slots = Vec::new();

    let detail_scales = unpack_vec4_array(mat.static_inputs.get(&4081294361));
    let detail_mults = unpack_vec4_array(mat.static_inputs.get(&3249912104));

    for tex in &mat.textures {
        let Some(url) = state.register_texture(&tex.path) else {
            continue;
        };
        if let Some(mut slot_idx) = detail_tex_index(tex.key) {
            if mat.shader == 43 && slot_idx > 0 {
                slot_idx -= 1;
            }
            let sc = detail_scales.get(slot_idx).copied().unwrap_or([10.0, 0.0, 0.0, 10.0]);
            let mult = detail_mults.get(slot_idx).map(|m| m[0]).unwrap_or(1.0);
            detail_slots.push(BundleDetailSlot {
                slot_index: slot_idx,
                tex_url: url,
                scale_u: if sc[0].abs() > 0.001 { sc[0] } else { 10.0 },
                scale_v: if sc[3].abs() > 0.001 { sc[3] } else { 10.0 },
                offset_u: sc[1],
                offset_v: sc[2],
                multiplier: mult,
            });
            continue;
        }
        let slot_name = map_texture_slot(tex.key);
        if slot_name == "extra" {
            textures.insert(format!("tex_{}", tex.key), url);
        } else {
            textures.entry(slot_name.to_string()).or_insert(url);
        }
    }

    let to_rgb = |vecs: Vec<[f32; 4]>| -> Vec<[f32; 3]> {
        vecs.into_iter().map(|v| [v[0], v[1], v[2]]).collect()
    };

    let hair_palette_lo = to_rgb(unpack_vec4_array(mat.static_inputs.get(&0x93D6AD3F)));
    let hair_palette_mid = to_rgb(unpack_vec4_array(mat.static_inputs.get(&0xEC2985D6)));
    let hair_palette_hi = to_rgb(unpack_vec4_array(mat.static_inputs.get(&0xE4D19DA9)));

    let emission_strength = unpack_f32(mat.static_inputs.get(&3250491852))
        .or_else(|| unpack_f32(mat.static_inputs.get(&2446772623)))
        .unwrap_or(1.0);
    let opacity = unpack_f32(mat.static_inputs.get(&565460110)).unwrap_or(1.0);

    BundleMaterialDesc {
        key_hex,
        guid: mat.guid.clone(),
        shader_id: mat.shader,
        shader_kind,
        textures,
        hair_palette_lo,
        hair_palette_mid,
        hair_palette_hi,
        emission_strength,
        opacity,
        detail_slots,
    }
}

fn collect_entity_recursive(
    entity_path: &Path,
    attachment: Option<String>,
    include_children: bool,
    visited: &mut HashSet<PathBuf>,
    out: &mut Vec<(OWEntityFile, OWMDLFile, Option<String>)>,
) {
    let canon = entity_path.to_path_buf();
    if !visited.insert(canon) || !entity_path.exists() {
        return;
    }

    if attachment.is_some() {
        let stem = entity_path
            .file_stem()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        if stem.starts_with("000000002B66")
            || stem.starts_with("Dynamite")
            || stem.starts_with("Coach Gun")
        {
            return;
        }
    }

    let Ok(ent) = read_owentity(entity_path) else {
        return;
    };

    if let Some(mdl_path) = &ent.model_path {
        if mdl_path.exists() {
            if let Ok(mdl) = read_owmdl(mdl_path) {
                let child_links = if include_children {
                    ent.children.clone()
                } else {
                    Vec::new()
                };
                out.push((ent, mdl, attachment));
                for ch in child_links {
                    if let Some(cp) = ch.entity_path {
                        collect_entity_recursive(&cp, ch.attachment, true, visited, out);
                    }
                }
                return;
            }
        }
    }

    if include_children {
        for ch in ent.children {
            if let Some(cp) = ch.entity_path {
                collect_entity_recursive(&cp, ch.attachment, true, visited, out);
            }
        }
    }
}

async fn api_health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "ok": true }))
}

async fn api_library(Query(q): Query<LibraryQuery>) -> Json<LocalLibraryManifest> {
    let manifest = tokio::task::spawn_blocking(move || scan_local_library_inner(&q.root))
        .await
        .unwrap_or_else(|_| LocalLibraryManifest {
            library_path: String::new(),
            heroes: Vec::new(),
        });
    Json(manifest)
}

fn resolve_pose_root_from_clip(clip_path: &Path) -> Option<PathBuf> {
    for anc in clip_path.ancestors() {
        let name = anc
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        if name.eq_ignore_ascii_case("Animations") {
            return anc.parent().map(|p| p.to_path_buf());
        }
    }
    clip_path.parent().map(|p| p.to_path_buf())
}

fn pick_best_clip_for_entity(
    clip_path: &Path,
    pose_dir: Option<&str>,
    entity_path: Option<&str>,
) -> Result<OWAnimClipData, String> {
    let Some(ent_str) = entity_path.filter(|s| !s.trim().is_empty()) else {
        return read_owanimclip(clip_path);
    };
    let Ok(ent) = read_owentity(Path::new(ent_str)) else {
        return read_owanimclip(clip_path);
    };
    let Some(mdl_path) = ent.model_path.as_ref() else {
        return read_owanimclip(clip_path);
    };
    let Ok(mdl) = read_owmdl(mdl_path) else {
        return read_owanimclip(clip_path);
    };
    let bone_set: HashSet<String> = mdl.bones.into_iter().map(|b| b.name).collect();
    if bone_set.is_empty() {
        return read_owanimclip(clip_path);
    }

    let search_root = pose_dir
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .filter(|p| p.exists())
        .or_else(|| resolve_pose_root_from_clip(clip_path))
        .unwrap_or_else(|| clip_path.to_path_buf());

    let anims_dir = search_root.join("Animations");
    let anims_scan = if anims_dir.exists() {
        anims_dir.clone()
    } else {
        search_root.clone()
    };

    let mut best: Option<((usize, u8, u64), OWAnimClipData)> = None;
    for entry in WalkDir::new(&anims_scan).into_iter().flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let p = entry.path();
        if !p
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("owanimclip"))
            .unwrap_or(false)
        {
            continue;
        }
        let Ok(parsed) = read_owanimclip(p) else {
            continue;
        };
        let hits = parsed
            .bones
            .iter()
            .filter(|b| bone_set.contains(&b.name))
            .count();
        let rel = p
            .parent()
            .and_then(|par| par.strip_prefix(&anims_scan).ok())
            .map(|r| r.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let prio = if rel == "0" || rel.starts_with("0/") || rel == "16" || rel.starts_with("16/") {
            1u8
        } else {
            0u8
        };
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let score = (hits, prio, size);
        if best.as_ref().map(|(bs, _)| score > *bs).unwrap_or(true) {
            best = Some((score, parsed));
        }
    }

    if let Some(((hits, _, _), data)) = best {
        if hits >= 5 {
            return Ok(data);
        }
        return Ok(OWAnimClipData {
            fps: data.fps,
            duration: data.duration,
            bones: Vec::new(),
        });
    }

    read_owanimclip(clip_path)
}

async fn api_anim(Query(q): Query<AnimQuery>) -> Result<Json<OWAnimClipData>, (StatusCode, String)> {
    let clip = tokio::task::spawn_blocking(move || {
        pick_best_clip_for_entity(
            Path::new(&q.clip),
            q.pose_dir.as_deref(),
            q.entity.as_deref(),
        )
    })
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
    .map_err(|e| (StatusCode::BAD_REQUEST, e))?;
    Ok(Json(clip))
}

fn sanitize_thumb_key(raw: &str) -> Option<String> {
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if clean.is_empty() || clean.len() > 120 {
        None
    } else {
        Some(clean)
    }
}

fn thumb_file_path(root: &str, key: &str) -> Result<PathBuf, StatusCode> {
    let root_path = Path::new(root);
    if root.trim().is_empty() || !root_path.exists() {
        return Err(StatusCode::BAD_REQUEST);
    }
    let safe_key = sanitize_thumb_key(key).ok_or(StatusCode::BAD_REQUEST)?;
    Ok(root_path
        .join(".winton-cache")
        .join("thumbs")
        .join(format!("{safe_key}.png")))
}

async fn api_get_thumb(Query(q): Query<ThumbQuery>) -> Result<Response, StatusCode> {
    let path = thumb_file_path(&q.root, &q.key)?;
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;
    Ok((
        [
            (header::CONTENT_TYPE, "image/png"),
            (header::CACHE_CONTROL, "no-cache"),
        ],
        bytes,
    )
        .into_response())
}

async fn api_post_thumb(
    Query(q): Query<ThumbQuery>,
    body: Bytes,
) -> Result<StatusCode, StatusCode> {
    if body.is_empty() || body.len() > 2 * 1024 * 1024 {
        return Err(StatusCode::BAD_REQUEST);
    }
    let path = thumb_file_path(&q.root, &q.key)?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }
    tokio::fs::write(&path, &body)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavedPoseMeta {
    id: String,
    name: String,
    hero_name: String,
    created_at: String,
    bone_count: usize,
}

fn pose_file_path(root: &str, key: &str) -> Result<PathBuf, StatusCode> {
    let root_path = Path::new(root);
    if root.trim().is_empty() || !root_path.exists() {
        return Err(StatusCode::BAD_REQUEST);
    }
    let safe_key = sanitize_thumb_key(key).ok_or(StatusCode::BAD_REQUEST)?;
    Ok(root_path
        .join(".winton-cache")
        .join("poses")
        .join(format!("{safe_key}.json")))
}

async fn api_list_poses(Query(q): Query<LibraryQuery>) -> Result<Json<Vec<SavedPoseMeta>>, StatusCode> {
    let root_path = PathBuf::from(&q.root);
    if q.root.trim().is_empty() || !root_path.exists() {
        return Err(StatusCode::BAD_REQUEST);
    }
    let dir = root_path.join(".winton-cache").join("poses");
    if !dir.exists() {
        return Ok(Json(Vec::new()));
    }

    let list = tokio::task::spawn_blocking(move || {
        let mut items: Vec<SavedPoseMeta> = Vec::new();
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for ent in entries.flatten() {
                let p = ent.path();
                if p.extension().and_then(|e| e.to_str()) != Some("json") {
                    continue;
                }
                let Ok(text) = std::fs::read_to_string(&p) else {
                    continue;
                };
                let Ok(val) = serde_json::from_str::<serde_json::Value>(&text) else {
                    continue;
                };
                let stem = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("pose")
                    .to_string();
                let id = val
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&stem)
                    .to_string();
                let name = val
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&id)
                    .to_string();
                let hero_name = val
                    .get("heroName")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown")
                    .to_string();
                let created_at = val
                    .get("createdAt")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let bone_count = val
                    .get("bones")
                    .and_then(|v| v.as_object())
                    .map(|m| m.len())
                    .unwrap_or(0);
                items.push(SavedPoseMeta {
                    id,
                    name,
                    hero_name,
                    created_at,
                    bone_count,
                });
            }
        }
        items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        items
    })
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(list))
}

async fn api_get_pose_item(Query(q): Query<ThumbQuery>) -> Result<Response, StatusCode> {
    let path = pose_file_path(&q.root, &q.key)?;
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;
    Ok((
        [
            (header::CONTENT_TYPE, "application/json"),
            (header::CACHE_CONTROL, "no-cache"),
        ],
        bytes,
    )
        .into_response())
}

async fn api_post_pose_item(
    Query(q): Query<ThumbQuery>,
    body: Bytes,
) -> Result<StatusCode, StatusCode> {
    if body.is_empty() || body.len() > 2 * 1024 * 1024 {
        return Err(StatusCode::BAD_REQUEST);
    }
    if serde_json::from_slice::<serde_json::Value>(&body).is_err() {
        return Err(StatusCode::BAD_REQUEST);
    }
    let path = pose_file_path(&q.root, &q.key)?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }
    tokio::fs::write(&path, &body)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn api_delete_pose_item(Query(q): Query<ThumbQuery>) -> Result<StatusCode, StatusCode> {
    let path = pose_file_path(&q.root, &q.key)?;
    if path.exists() {
        tokio::fs::remove_file(&path)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn api_texture(
    State(state): State<AssetServerState>,
    AxumPath(id): AxumPath<String>,
) -> Result<Response, StatusCode> {
    let clean_id = id.split('.').next().unwrap_or(&id);
    let path = {
        let guard = state
            .tex_by_id
            .read()
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        guard.get(clean_id).cloned()
    }
    .ok_or(StatusCode::NOT_FOUND)?;

    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let mime = match ext.as_str() {
        "dds" => "image/vnd-ms.dds",
        "jpg" | "jpeg" => "image/jpeg",
        _ => "image/png",
    };

    Ok((
        [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        bytes,
    )
        .into_response())
}

fn load_pilot_non_decal_material_guids(primary_ent_path: &Path) -> HashSet<String> {
    let mut guids = HashSet::new();
    let is_gp3p = primary_ent_path
        .file_stem()
        .and_then(|s| s.to_str())
        .map(|s| s.eq_ignore_ascii_case("Gameplay3P"))
        .unwrap_or(false);
    if is_gp3p {
        return guids;
    }

    let Some(gp3p_ent) = primary_ent_path
        .parent()
        .and_then(|p| p.parent())
        .map(|d| d.join("Gameplay3P").join("Gameplay3P.owentity"))
    else {
        return guids;
    };
    if !gp3p_ent.exists() {
        return guids;
    }

    if let Ok(ent) = read_owentity(&gp3p_ent) {
        let look = ent.model_look_path.as_ref().or_else(|| None);
        let fallback_look = ent
            .model_path
            .as_ref()
            .and_then(|mp| read_owmdl(mp).ok().and_then(|m| m.material_path));
        if let Some(lp) = look.or(fallback_look.as_ref()) {
            if let Ok(OWMATFile::ModelLook(map)) = read_owmat(lp) {
                for mat in map.values() {
                    // Exclude decal sheets (`shader == 34`) which may be shared on armor/hull markings
                    if mat.shader != 34 {
                        guids.insert(mat.guid.clone());
                    }
                }
            }
        }
    }
    guids
}

async fn api_skin_bundle(
    State(state): State<AssetServerState>,
    Query(q): Query<SkinBundleQuery>,
) -> Result<Response, (StatusCode, String)> {
    let built = tokio::task::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let (entity_file, style_id) = match q.entity.split_once('#') {
            Some((f, s)) => (f, Some(s)),
            None => (q.entity.as_str(), None),
        };
        if entity_file.to_ascii_lowercase().ends_with(".fnmanifest.json") {
            return crate::ue5::build_fortnite_skin_bundle(
                Path::new(entity_file),
                style_id,
                |p| state.register_texture(p),
            );
        }

        let ent_path = Path::new(entity_file);
        let pilot_mat_guids = load_pilot_non_decal_material_guids(ent_path);
        let mut visited = HashSet::new();
        let mut loaded = Vec::new();
        collect_entity_recursive(ent_path, None, q.include_children, &mut visited, &mut loaded);
        if loaded.is_empty() {
            return Err(format!("No readable .owmdl found for {}", q.entity));
        }

        let mut materials_map: HashMap<String, BundleMaterialDesc> = HashMap::new();
        let mut parts = Vec::with_capacity(loaded.len());
        let mut payload = Vec::with_capacity(2 * 1024 * 1024);

        for (part_idx, (ent, mdl, attachment)) in loaded.into_iter().enumerate() {
            let look_path = ent.model_look_path.as_ref().or(mdl.material_path.as_ref());
            let mut look_materials: HashMap<u64, OWMATMaterial> = HashMap::new();
            if let Some(lp) = look_path {
                if lp.exists() {
                    if let Ok(mat_file) = read_owmat(lp) {
                        match mat_file {
                            OWMATFile::ModelLook(m) => look_materials = m,
                            OWMATFile::Material(m) => {
                                look_materials.insert(0, m);
                            }
                        }
                    }
                }
            }

            let mut mesh_descs = Vec::new();
            for mesh in mdl.meshes {
                let mat_opt = look_materials.get(&mesh.material_key);
                if q.no_matless && mat_opt.is_none() {
                    continue;
                }
                let mut mesh_name = mesh.name;
                if let Some(mat) = mat_opt {
                    if is_collision_material_guid(&mat.guid) {
                        continue;
                    }
                    if part_idx == 0 && !pilot_mat_guids.is_empty() && pilot_mat_guids.contains(&mat.guid) {
                        if q.omit_cockpit {
                            continue;
                        }
                        mesh_name = format!("[Cockpit] {mesh_name}");
                    }
                }
                if part_idx > 0 {
                    mesh_name = format!("[Prop] {mesh_name}");
                }

                let key_hex = format!("{:016X}", mesh.material_key);
                if let Some(mat) = mat_opt {
                    if !materials_map.contains_key(&key_hex) {
                        materials_map.insert(
                            key_hex.clone(),
                            build_material_desc(key_hex.clone(), mat, &state),
                        );
                    }
                }

                let vert_count = mesh.positions.len();
                let pos_flat: Vec<f32> = mesh.positions.into_iter().flatten().collect();
                let norm_flat: Vec<f32> = mesh.normals.into_iter().flatten().collect();
                let pos_offset = push_f32_slice(&mut payload, &pos_flat);
                let norm_offset = push_f32_slice(&mut payload, &norm_flat);

                let uv0_offset = mesh.uvs.first().map(|u| {
                    let flat: Vec<f32> = u.iter().flat_map(|v| *v).collect();
                    push_f32_slice(&mut payload, &flat)
                });
                let uv1_offset = mesh.uvs.get(1).map(|u| {
                    let flat: Vec<f32> = u.iter().flat_map(|v| *v).collect();
                    push_f32_slice(&mut payload, &flat)
                });

                let (skin_idx_offset, skin_wgt_offset) = if mesh.has_skinning {
                    let idx_flat: Vec<u16> = mesh.skin_indices.into_iter().flatten().collect();
                    let wgt_flat: Vec<f32> = mesh.skin_weights.into_iter().flatten().collect();
                    (
                        Some(push_u16_slice(&mut payload, &idx_flat)),
                        Some(push_f32_slice(&mut payload, &wgt_flat)),
                    )
                } else {
                    (None, None)
                };

                let index_count = mesh.indices.len();
                let idx_offset = push_u32_slice(&mut payload, &mesh.indices);

                mesh_descs.push(BundleMeshDesc {
                    name: mesh_name,
                    material_key_hex: key_hex,
                    has_skinning: mesh.has_skinning,
                    is_origin_weapon: mesh.is_origin_weapon,
                    vertex_count: vert_count,
                    index_count,
                    uv_count: mesh.uv_count,
                    pos_offset,
                    norm_offset,
                    uv0_offset,
                    uv1_offset,
                    skin_idx_offset,
                    skin_wgt_offset,
                    idx_offset,
                });
            }

            let bones = mdl
                .bones
                .into_iter()
                .map(|b| BundleBone {
                    name: b.name,
                    parent: b.parent,
                    local_pos: b.local_pos,
                    local_quat: b.local_quat,
                    local_scale: b.local_scale,
                    inverse_bind_matrix: b.inverse_bind_matrix,
                })
                .collect();

            let empties = mdl
                .empties
                .into_iter()
                .map(|e| BundleEmpty {
                    name: e.name,
                    hardpoint: e.hardpoint,
                    position: e.position,
                    rotation: e.rotation,
                })
                .collect();

            parts.push(BundlePart {
                name: mdl.name,
                attachment,
                bones,
                empties,
                meshes: mesh_descs,
            });
        }

        let header = SkinBundleHeader {
            materials: materials_map,
            parts,
        };
        pack_bundle_envelope(&header, &payload)
    })
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
    .map_err(|e| (StatusCode::BAD_REQUEST, e))?;

    Ok((
        [(header::CONTENT_TYPE, "application/octet-stream")],
        built,
    )
        .into_response())
}

pub fn spawn_asset_server() -> String {
    let state = AssetServerState::new();
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/api/health", get(api_health))
        .route("/api/library", get(api_library))
        .route("/api/skin/bundle", get(api_skin_bundle))
        .route("/api/anim", get(api_anim))
        .route("/api/texture/{id}", get(api_texture))
        .route("/api/thumb", get(api_get_thumb).post(api_post_thumb))
        .route("/api/poses", get(api_list_poses))
        .route(
            "/api/poses/item",
            get(api_get_pose_item)
                .post(api_post_pose_item)
                .delete(api_delete_pose_item),
        )
        .with_state(state)
        .layer(cors);

    let std_listener = std::net::TcpListener::bind("127.0.0.1:0")
        .expect("Failed to bind local Winton asset server");
    std_listener
        .set_nonblocking(true)
        .expect("Failed to set nonblocking listener");
    let port = std_listener.local_addr().unwrap().port();
    let url = format!("http://127.0.0.1:{port}");

    tauri::async_runtime::spawn(async move {
        let listener = tokio::net::TcpListener::from_std(std_listener)
            .expect("Failed to convert TcpListener");
        let _ = axum::serve(listener, app).await;
    });

    url
}
