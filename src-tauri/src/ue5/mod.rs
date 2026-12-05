pub mod cli;
pub mod psk;

use crate::bundle::{
    pack_bundle_envelope, push_f32_slice, push_u16_slice, push_u32_slice, BundleMaterialDesc,
    BundleMeshDesc, BundlePart, SkinBundleHeader,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FortniteExtractRequest {
    pub fortnite_path: String,
    pub ue_cli_path: String,
    pub usmap_path: String,
    pub library_path: String,
    pub outfit_id: String,
    pub outfit_name: String,
    pub icon_url: Option<String>,
    pub rarity: Option<String>,
    pub set_name: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ScannedFortniteStyle {
    pub id: String,
    pub label: String,
    pub is_default: bool,
}

#[derive(Debug, Clone)]
pub struct ScannedFortniteOutfit {
    pub id: String,
    pub name: String,
    pub rarity: String,
    pub icon_url: Option<String>,
    pub manifest_path: String,
    pub styles: Vec<ScannedFortniteStyle>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FnMaterialOverride {
    index: usize,
    material_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FnPartManifest {
    slot: String,
    name: String,
    psk_rel_path: String,
    material_overrides: Vec<FnMaterialOverride>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FnVariantMaterialSwap {
    material_to_swap: String,
    override_index: Option<usize>,
    override_material_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FnStyleManifest {
    id: String,
    name: String,
    channel: String,
    is_default: bool,
    variant_parts: Vec<FnPartManifest>,
    variant_materials: Vec<FnVariantMaterialSwap>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FnMaterialManifest {
    name: String,
    shader_kind: String,
    textures: HashMap<String, String>,
    hair_palette_lo: Vec<[f32; 3]>,
    hair_palette_mid: Vec<[f32; 3]>,
    hair_palette_hi: Vec<[f32; 3]>,
    emission_strength: f32,
    opacity: f32,
}

const CURRENT_MANIFEST_VERSION: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FnOutfitManifest {
    #[serde(default)]
    manifest_version: u32,
    id: String,
    name: String,
    rarity: String,
    set_name: Option<String>,
    icon_url: Option<String>,
    base_parts: Vec<FnPartManifest>,
    styles: Vec<FnStyleManifest>,
    materials: HashMap<String, FnMaterialManifest>,
}

pub fn slugify_ue5(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_dash = false;
    for ch in input.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }
    out.trim_end_matches('-').to_string()
}

fn asset_stem(asset_path: &str) -> String {
    let without_obj = match (asset_path.rfind('/'), asset_path.rfind('.')) {
        (Some(slash), Some(dot)) if dot > slash => &asset_path[..dot],
        _ => asset_path,
    };
    without_obj
        .rsplit('/')
        .next()
        .unwrap_or(without_obj)
        .trim()
        .to_string()
}

fn slot_sort_order(slot: &str) -> u8 {
    match slot {
        "Body" => 0,
        "Head" => 1,
        "Hat" => 2,
        "Face" => 3,
        _ => 4,
    }
}

pub fn scan_fortnite_library_outfits(library_root: &Path) -> Vec<ScannedFortniteOutfit> {
    let outfits_dir = library_root.join("Fortnite").join("Outfits");
    let Ok(entries) = fs::read_dir(&outfits_dir) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for ent in entries.flatten() {
        if !ent.path().is_dir() {
            continue;
        }
        let mf_path = ent.path().join("outfit.fnmanifest.json");
        if !mf_path.is_file() {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&mf_path) else {
            continue;
        };
        let Ok(mf) = serde_json::from_str::<FnOutfitManifest>(&raw) else {
            continue;
        };
        let styles = mf
            .styles
            .into_iter()
            .map(|s| ScannedFortniteStyle {
                id: s.id,
                label: s.name,
                is_default: s.is_default,
            })
            .collect();
        out.push(ScannedFortniteOutfit {
            id: mf.id,
            name: mf.name,
            rarity: mf.rarity,
            icon_url: mf.icon_url,
            manifest_path: mf_path.to_string_lossy().to_string(),
            styles,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

#[derive(Default)]
struct ParsedVariantOption {
    id: String,
    name: String,
    channel: String,
    is_default: bool,
    variant_parts: Vec<String>,
    variant_materials: Vec<(String, Option<usize>, String)>,
}

struct ParsedPartInfo {
    slot: String,
    name: String,
    skeletal_mesh: String,
    material_overrides: Vec<(usize, String)>,
}

fn read_json_exports(path: &Path) -> Vec<serde_json::Value> {
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(raw.trim_start_matches('\u{feff}'))
    else {
        return Vec::new();
    };
    match val {
        serde_json::Value::Array(arr) => arr,
        obj @ serde_json::Value::Object(_) => vec![obj],
        _ => Vec::new(),
    }
}

fn collect_json_files(dir: &Path) -> Vec<PathBuf> {
    WalkDir::new(dir)
        .into_iter()
        .flatten()
        .filter(|e| {
            e.file_type().is_file()
                && e.path()
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|s| s.eq_ignore_ascii_case("json"))
                    .unwrap_or(false)
        })
        .map(|e| e.into_path())
        .collect()
}

fn extract_asset_path_list(val: Option<&serde_json::Value>) -> Vec<String> {
    let Some(arr) = val.and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|item| {
            item.get("AssetPathName")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty() && s != "None")
        })
        .collect()
}

fn extract_variant_name(opt: &serde_json::Value) -> String {
    let vn = opt.get("VariantName");
    vn.and_then(|v| v.get("LocalizedString"))
        .and_then(|v| v.as_str())
        .or_else(|| vn.and_then(|v| v.get("SourceString")).and_then(|v| v.as_str()))
        .or_else(|| vn.and_then(|v| v.as_str()))
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Default")
        .to_string()
}

fn parse_variant_exports(exports: &[serde_json::Value], out: &mut Vec<ParsedVariantOption>) {
    for exp in exports {
        let typ = exp.get("Type").and_then(|v| v.as_str()).unwrap_or_default();
        let Some(props) = exp.get("Properties") else {
            continue;
        };
        let channel = props
            .get("VariantChannelName")
            .and_then(|v| v.get("LocalizedString").or_else(|| v.get("SourceString")))
            .and_then(|v| v.as_str())
            .or_else(|| {
                props
                    .get("VariantChannelTag")
                    .and_then(|v| v.get("TagName"))
                    .and_then(|v| v.as_str())
            })
            .unwrap_or("Style")
            .to_string();

        let options_val = if typ.contains("CharacterPartVariant") || props.get("PartOptions").is_some()
        {
            props.get("PartOptions")
        } else if typ.contains("MaterialVariant") || props.get("MaterialOptions").is_some() {
            props.get("MaterialOptions")
        } else {
            None
        };

        let Some(opts) = options_val.and_then(|v| v.as_array()) else {
            continue;
        };

        for opt in opts {
            let name = extract_variant_name(opt);
            let tag = opt
                .get("CustomizationVariantTag")
                .and_then(|v| v.get("TagName"))
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            let is_default = opt
                .get("bIsDefault")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let variant_parts = extract_asset_path_list(opt.get("VariantParts"));

            let mut variant_materials = Vec::new();
            if let Some(mats) = opt.get("VariantMaterials").and_then(|v| v.as_array()) {
                for m in mats {
                    let swap = m
                        .get("MaterialToSwap")
                        .and_then(|v| v.get("AssetPathName"))
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    let ov_idx = m
                        .get("MaterialOverrideIndex")
                        .and_then(|v| v.as_u64())
                        .map(|n| n as usize);
                    let override_mat = m
                        .get("OverrideMaterial")
                        .and_then(|v| v.get("AssetPathName"))
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    if !override_mat.is_empty() && override_mat != "None" {
                        variant_materials.push((swap, ov_idx, override_mat));
                    }
                }
            }

            if variant_parts.is_empty() && variant_materials.is_empty() && !is_default {
                continue;
            }
            let id = if !tag.is_empty() {
                tag
            } else {
                slugify_ue5(&format!("{channel}-{name}"))
            };
            out.push(ParsedVariantOption {
                id,
                name,
                channel: channel.clone(),
                is_default,
                variant_parts,
                variant_materials,
            });
        }
    }
}

fn classify_part_slot(raw_type: &str, name_hint: &str) -> Option<&'static str> {
    let lower = raw_type.to_ascii_lowercase();
    let name_lower = name_hint.to_ascii_lowercase();
    for excluded in [
        "backpack", "backbling", "pickaxe", "charm", "glider", "wrap", "dance", "emote",
    ] {
        if lower.contains(excluded) || name_lower.contains(excluded) {
            return None;
        }
    }
    if lower.contains("body") {
        Some("Body")
    } else if lower.contains("head") {
        Some("Head")
    } else if lower.contains("hat") {
        Some("Hat")
    } else if lower.contains("face") {
        Some("Face")
    } else if lower.contains("miscortail") || lower.contains("misc") || lower.contains("tail") {
        Some("Extra")
    } else if name_lower.contains("_body_") {
        Some("Body")
    } else if name_lower.contains("_head_") {
        Some("Head")
    } else if name_lower.contains("_hat_") {
        Some("Hat")
    } else if name_lower.contains("_face_") {
        Some("Face")
    } else {
        Some("Extra")
    }
}

fn parse_custom_character_part(exports: &[serde_json::Value], file_stem: &str) -> Option<ParsedPartInfo> {
    for exp in exports {
        let typ = exp.get("Type").and_then(|v| v.as_str()).unwrap_or_default();
        if !typ.contains("CustomCharacterPart") {
            continue;
        }
        let props = exp.get("Properties")?;
        let raw_type = props
            .get("CharacterPartType")
            .and_then(|v| v.as_str())
            .or_else(|| {
                props
                    .get("CosmeticPortGroupID")
                    .and_then(|g| g.get("PartTypeTags"))
                    .and_then(|t| t.as_array())
                    .and_then(|a| a.first())
                    .and_then(|v| v.get("TagName"))
                    .and_then(|v| v.as_str())
            })
            .unwrap_or_default();

        let slot = classify_part_slot(raw_type, file_stem)?;
        let skeletal_mesh = props
            .get("SkeletalMesh")
            .or_else(|| props.get("MasterSkeletalMesh"))
            .and_then(|v| v.get("AssetPathName"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "None")?
            .to_string();

        let mut material_overrides = Vec::new();
        if let Some(ovs) = props.get("MaterialOverrides").and_then(|v| v.as_array()) {
            for ov in ovs {
                let idx = ov
                    .get("MaterialOverrideIndex")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0) as usize;
                if let Some(mat_path) = ov
                    .get("OverrideMaterial")
                    .and_then(|v| v.get("AssetPathName"))
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty() && *s != "None")
                {
                    material_overrides.push((idx, mat_path.to_string()));
                }
            }
        }

        let name = exp
            .get("Name")
            .and_then(|v| v.as_str())
            .unwrap_or(file_stem)
            .to_string();

        return Some(ParsedPartInfo {
            slot: slot.to_string(),
            name,
            skeletal_mesh,
            material_overrides,
        });
    }
    None
}

fn dump_missing_jsons(
    asset_paths: &[String],
    cli_path: &Path,
    paks_dir: &Path,
    out_dir: &Path,
    usmap_path: &Path,
    aes: &cli::AesKeySet,
) -> Result<(), String> {
    let patterns: Vec<String> = asset_paths
        .iter()
        .filter_map(|p| cli::virtual_path_to_container_pattern(p))
        .collect();
    if patterns.is_empty() {
        return Ok(());
    }
    cli::run_cue4parse_pkg_list(
        cli_path,
        paks_dir,
        out_dir,
        usmap_path,
        aes,
        &patterns,
        &["-f", "json", "-y"],
    )?;

    let existing_stems: HashSet<String> = collect_json_files(out_dir)
        .into_iter()
        .filter_map(|p| {
            p.file_stem()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
        })
        .collect();

    let fallback_patterns: Vec<String> = asset_paths
        .iter()
        .filter(|p| !existing_stems.contains(&asset_stem(p).to_ascii_lowercase()))
        .filter_map(|p| cli::virtual_path_wildcard_fallback(p))
        .collect();

    if !fallback_patterns.is_empty() {
        cli::run_cue4parse_pkg_list(
            cli_path,
            paks_dir,
            out_dir,
            usmap_path,
            aes,
            &fallback_patterns,
            &["-f", "json", "-y"],
        )?;
    }
    Ok(())
}

struct ExportedFileIndex {
    psk_by_stem: HashMap<String, String>,
    png_by_stem: HashMap<String, String>,
    png_by_rel_lower: HashMap<String, String>,
    mat_jsons: Vec<PathBuf>,
}

fn build_exported_index(files_root: &Path) -> ExportedFileIndex {
    let mut psk_by_stem = HashMap::new();
    let mut png_by_stem = HashMap::new();
    let mut png_by_rel_lower = HashMap::new();
    let mut mat_jsons = Vec::new();

    for ent in WalkDir::new(files_root).into_iter().flatten() {
        if !ent.file_type().is_file() {
            continue;
        }
        let path = ent.path();
        let rel = path
            .strip_prefix(files_root)
            .map(|r| r.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();

        match ext.as_str() {
            "psk" => {
                psk_by_stem.entry(stem).or_insert(rel);
            }
            "png" => {
                png_by_rel_lower.insert(rel.to_ascii_lowercase(), rel.clone());
                png_by_stem.entry(stem).or_insert(rel);
            }
            "json" => {
                mat_jsons.push(path.to_path_buf());
            }
            _ => {}
        }
    }

    ExportedFileIndex {
        psk_by_stem,
        png_by_stem,
        png_by_rel_lower,
        mat_jsons,
    }
}

fn resolve_exported_png(idx: &ExportedFileIndex, obj_path: &str, obj_name: &str) -> Option<String> {
    if let Some(pattern) = cli::virtual_path_to_container_pattern(obj_path) {
        let rel_png = pattern
            .trim_start_matches("*/")
            .strip_suffix(".uasset")
            .map(|s| format!("{s}.png").to_ascii_lowercase());
        if let Some(rp) = rel_png {
            if let Some(found) = idx.png_by_rel_lower.get(&rp) {
                return Some(found.clone());
            }
            for (k, v) in &idx.png_by_rel_lower {
                if k.ends_with(&rp) {
                    return Some(v.clone());
                }
            }
        }
    }

    let stem = asset_stem(if !obj_path.is_empty() { obj_path } else { obj_name })
        .to_ascii_lowercase();
    idx.png_by_stem
        .get(&stem)
        .or_else(|| {
            let alt = obj_name
                .split('\'')
                .nth(1)
                .map(|s| asset_stem(s).to_ascii_lowercase())
                .unwrap_or_default();
            idx.png_by_stem.get(&alt)
        })
        .cloned()
}

fn is_non_emissive_mask_texture(path_or_name: &str) -> bool {
    let s = asset_stem(path_or_name).to_ascii_lowercase();
    let full = path_or_name.to_ascii_lowercase();
    s.ends_with("_fx")
        || s.ends_with("_m")
        || s.ends_with("_mask")
        || s.ends_with("_s")
        || s.ends_with("_srm")
        || s.ends_with("_n")
        || s.ends_with("_dfl")
        || s.ends_with("_stt")
        || s.ends_with("_cl")
        || s.ends_with("_cs")
        || s.ends_with("_strands")
        || s.ends_with("_tangent")
        || full.contains("blackmask")
        || full.contains("fuzz_mask")
        || full.contains("thinfilm")
        || full.contains("slowfield_grid")
}

fn is_thinfilm_texture(path_or_name: &str) -> bool {
    path_or_name.to_ascii_lowercase().contains("thinfilm")
}

fn is_color_map_misbound_as_srm(path_or_name: &str) -> bool {
    let s = asset_stem(path_or_name).to_ascii_lowercase();
    s.ends_with("_cl") || s.ends_with("_cs") || s.ends_with("_d") || s.ends_with("_dfl")
}

fn map_ue5_explicit_slot(
    param_name: &str,
    path_hint: &str,
    emissive_disabled: bool,
) -> Option<&'static str> {
    let p = param_name.trim().to_ascii_lowercase();
    if p.starts_with("pm_") {
        return None;
    }
    match p.as_str() {
        "color_lit_map" => Some("diffuse"),
        "color_shaded_map" => Some("shaded"),
        "stt_map" => Some("stt"),
        "dfl_map" => Some("dfl"),
        "fx_map" | "techartmask" => Some("fx"),
        "hair mask" | "hair_mask" => Some("hairMask"),
        "diffuse" | "albedo" | "basecolor" | "base color" | "diffuse_map" | "diffusemap" => {
            if is_thinfilm_texture(path_hint) {
                None
            } else {
                Some("diffuse")
            }
        }
        "normals" | "normal" | "normalmap" | "normal_map" => Some("normal"),
        "specularmasks" | "specular masks" | "specular_masks" | "srm" | "srm_map" | "s" => {
            if is_color_map_misbound_as_srm(path_hint) {
                None
            } else {
                Some("srm")
            }
        }
        "mask" | "m" => Some("mask"),
        "opacity" | "opacitymask" | "opacity_mask" | "alpha" => Some("opacity"),
        "emissive" | "emission" | "emissive_map" | "emissivemap" | "emissive texture" => {
            if emissive_disabled || is_non_emissive_mask_texture(path_hint) {
                None
            } else {
                Some("emissive")
            }
        }
        _ => None,
    }
}

fn map_ue5_pm_fallback_slot(
    param_name: &str,
    path_hint: &str,
    emissive_disabled: bool,
    has_color_lit_map: bool,
) -> Option<&'static str> {
    let p = param_name.trim().to_ascii_lowercase();
    match p.as_str() {
        "pm_diffuse" => {
            let s = asset_stem(path_hint).to_ascii_lowercase();
            if is_thinfilm_texture(path_hint) || (has_color_lit_map && s.ends_with("_cs")) {
                None
            } else {
                Some("diffuse")
            }
        }
        "pm_normals" => Some("normal"),
        "pm_specularmasks" => {
            if is_color_map_misbound_as_srm(path_hint) {
                None
            } else {
                Some("srm")
            }
        }
        "pm_emissive" => {
            if emissive_disabled || is_non_emissive_mask_texture(path_hint) {
                None
            } else {
                Some("emissive")
            }
        }
        _ => {
            let h = asset_stem(path_hint).to_ascii_lowercase();
            if h.ends_with("_cl") {
                Some("diffuse")
            } else if h.ends_with("_cs") {
                Some("shaded")
            } else if h.ends_with("_stt") {
                Some("stt")
            } else if h.ends_with("_dfl") {
                Some("dfl")
            } else if h.ends_with("_d") && !is_thinfilm_texture(path_hint) {
                Some("diffuse")
            } else if h.ends_with("_n") && !p.contains("strands") {
                Some("normal")
            } else if h.ends_with("_s") || h.ends_with("_srm") {
                Some("srm")
            } else if h.ends_with("_m") {
                Some("mask")
            } else if h.ends_with("_e") && !emissive_disabled {
                Some("emissive")
            } else {
                None
            }
        }
    }
}

fn classify_ue5_shader_kind(
    mat_name: &str,
    shading_model: &str,
    blend_mode: &str,
    textures: &HashMap<String, String>,
    scalar_keys: &[String],
    is_anime_master: bool,
) -> String {
    let n = mat_name.to_ascii_lowercase();
    let sm = shading_model.to_ascii_lowercase();
    let bm = blend_mode.to_ascii_lowercase();
    let has_emissive = textures.contains_key("emissive");

    if is_anime_master
        || textures.contains_key("shaded")
        || textures.contains_key("stt")
        || textures.contains_key("dfl")
        || n.contains("toon")
        || n.contains("cel")
        || n.contains("anime")
    {
        return "ue5_toon".to_string();
    }

    // MSM_Eye is 9 (8 is MSM_Cloth)
    let is_eye = sm == "9"
        || sm.contains("msm_eye")
        || n.contains("eyeball")
        || n.contains("_eye")
        || n.contains("eye_")
        || n.contains("cornea")
        || n.contains("iris");
    if is_eye {
        return "ue5_eye".to_string();
    }

    let has_hair_scalar = scalar_keys.iter().any(|k| {
        let kl = k.to_ascii_lowercase();
        kl.starts_with("hair_") || kl.starts_with("paint_hair_")
    });
    if sm == "7"
        || sm.contains("hair")
        || n.contains("_hair")
        || n.contains("hair_")
        || n.contains("eyelash")
        || n.contains("brow")
        || textures.contains_key("hairMask")
        || has_hair_scalar
    {
        return "ue5_hair".to_string();
    }

    if sm == "2" || sm == "3" || sm == "5" || sm.contains("subsurface") || sm.contains("skin") {
        return "ue5_skin".to_string();
    }

    let is_translucent = bm == "2"
        || bm == "3"
        || bm == "4"
        || bm.contains("translucent")
        || bm.contains("additive")
        || sm == "10"
        || sm.contains("thintranslucent");
    if is_translucent {
        if bm == "3"
            || bm.contains("additive")
            || n.contains("vfx")
            || n.contains("fx_")
            || n.contains("holo")
            || (has_emissive && n.contains("glow"))
        {
            return "ue5_vfx".to_string();
        }
        return "ue5_glass".to_string();
    }

    if n.contains("glass") || n.contains("visor") || n.contains("lens") || n.contains("goggle") {
        return "ue5_glass".to_string();
    }
    "ue5_pbr".to_string()
}

fn value_as_string(v: Option<&serde_json::Value>) -> String {
    match v {
        Some(serde_json::Value::String(s)) => s.clone(),
        Some(serde_json::Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn bind_ue5_texture_entries(
    entries: &[(&str, &str, &str)],
    idx: &ExportedFileIndex,
    emissive_disabled: bool,
    textures: &mut HashMap<String, String>,
) {
    let has_color_lit_map = entries
        .iter()
        .any(|(param, _, _)| param.trim().eq_ignore_ascii_case("color_lit_map"));

    for &(param, obj_path, obj_name) in entries {
        if let Some(slot) = map_ue5_explicit_slot(param, obj_path, emissive_disabled) {
            if let Some(rel) = resolve_exported_png(idx, obj_path, obj_name) {
                textures.insert(slot.to_string(), rel);
            }
        }
    }

    for &(param, obj_path, obj_name) in entries {
        if let Some(slot) =
            map_ue5_pm_fallback_slot(param, obj_path, emissive_disabled, has_color_lit_map)
        {
            if !textures.contains_key(slot) {
                if let Some(rel) = resolve_exported_png(idx, obj_path, obj_name) {
                    textures.insert(slot.to_string(), rel);
                }
            }
        }
    }
}

fn parse_material_json(path: &Path, idx: &ExportedFileIndex) -> Option<FnMaterialManifest> {
    let raw = fs::read_to_string(path).ok()?;
    let val: serde_json::Value =
        serde_json::from_str(raw.trim_start_matches('\u{feff}')).ok()?;
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Material")
        .to_string();
    let is_anime_master = raw.contains("Anime_Master_Material") || raw.contains("VT_InverseLUT");

    let mut textures = HashMap::new();
    let mut emission_strength = 1.0f32;
    let mut opacity = 1.0f32;
    let mut hair_lo = Vec::new();
    let mut hair_mid = Vec::new();
    let mut hair_hi = Vec::new();
    let mut scalar_keys = Vec::new();

    if let Some(obj) = val.as_object() {
        if obj.contains_key("Textures") || obj.contains_key("ShadingModel") {
            let shading = value_as_string(obj.get("ShadingModel"));
            let blend = value_as_string(obj.get("BlendMode"));
            let emissive_disabled = obj
                .get("Switches")
                .and_then(|s| s.as_object())
                .and_then(|m| {
                    m.get("UseEmissive")
                        .or_else(|| m.get("useEmissive"))
                        .and_then(|v| v.as_bool())
                })
                == Some(false);

            if let Some(tex_map) = obj.get("Textures").and_then(|v| v.as_object()) {
                let entries: Vec<(&str, &str, &str)> = tex_map
                    .iter()
                    .map(|(param, tv)| {
                        let obj_path = tv
                            .get("ObjectPath")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default();
                        let obj_name = tv
                            .get("ObjectName")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default();
                        (param.as_str(), obj_path, obj_name)
                    })
                    .collect();
                bind_ue5_texture_entries(&entries, idx, emissive_disabled, &mut textures);
            }

            if let Some(scalars) = obj.get("Scalars").and_then(|v| v.as_object()) {
                for (k, sv) in scalars {
                    scalar_keys.push(k.clone());
                    let Some(num) = sv.as_f64().map(|n| n as f32) else {
                        continue;
                    };
                    let kl = k.to_ascii_lowercase();
                    if kl.contains("emissive")
                        && (kl.contains("mult") || kl.contains("bright") || kl.contains("inten"))
                    {
                        emission_strength = num;
                    } else if kl == "opacity" || kl == "opacitymultiplier" {
                        opacity = num;
                    }
                }
            }

            if let Some(colors) = obj.get("Colors").and_then(|v| v.as_object()) {
                collect_hair_colors_from_map(colors, &mut hair_lo, &mut hair_mid, &mut hair_hi);
            }

            let shader_kind = classify_ue5_shader_kind(
                &stem,
                &shading,
                &blend,
                &textures,
                &scalar_keys,
                is_anime_master,
            );
            return Some(FnMaterialManifest {
                name: stem,
                shader_kind,
                textures,
                hair_palette_lo: hair_lo,
                hair_palette_mid: hair_mid,
                hair_palette_hi: hair_hi,
                emission_strength,
                opacity,
            });
        }
    }

    // Fallback: raw MaterialInstanceConstant export array
    let exports = match val {
        serde_json::Value::Array(arr) => arr,
        obj @ serde_json::Value::Object(_) => vec![obj],
        _ => return None,
    };
    let mic = exports.iter().find(|e| {
        e.get("Type")
            .and_then(|v| v.as_str())
            .map(|t| t.contains("Material"))
            .unwrap_or(false)
    })?;
    let props = mic.get("Properties")?;

    if let Some(tpv) = props.get("TextureParameterValues").and_then(|v| v.as_array()) {
        let mut owned_entries: Vec<(String, String, String)> = Vec::new();
        for item in tpv {
            let param = item
                .get("ParameterInfo")
                .and_then(|p| p.get("Name"))
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            let tv = item.get("ParameterValue");
            let obj_path = tv
                .and_then(|v| v.get("ObjectPath"))
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            let obj_name = tv
                .and_then(|v| v.get("ObjectName"))
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            owned_entries.push((param, obj_path, obj_name));
        }
        let borrowed: Vec<(&str, &str, &str)> = owned_entries
            .iter()
            .map(|(p, op, on)| (p.as_str(), op.as_str(), on.as_str()))
            .collect();
        bind_ue5_texture_entries(&borrowed, idx, false, &mut textures);
    }

    if let Some(spv) = props.get("ScalarParameterValues").and_then(|v| v.as_array()) {
        for item in spv {
            let raw_param = item
                .get("ParameterInfo")
                .and_then(|p| p.get("Name"))
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            let param = raw_param.to_ascii_lowercase();
            scalar_keys.push(raw_param);
            if let Some(num) = item.get("ParameterValue").and_then(|v| v.as_f64()).map(|n| n as f32) {
                if param.contains("emissive") && (param.contains("mult") || param.contains("bright")) {
                    emission_strength = num;
                } else if param == "opacity" || param == "opacitymultiplier" {
                    opacity = num;
                }
            }
        }
    }

    let base_ov = props.get("BasePropertyOverrides");
    let shading = value_as_string(base_ov.and_then(|b| b.get("ShadingModel")));
    let blend = value_as_string(base_ov.and_then(|b| b.get("BlendMode")));
    let shader_kind = classify_ue5_shader_kind(
        &stem,
        &shading,
        &blend,
        &textures,
        &scalar_keys,
        is_anime_master,
    );

    Some(FnMaterialManifest {
        name: stem,
        shader_kind,
        textures,
        hair_palette_lo: hair_lo,
        hair_palette_mid: hair_mid,
        hair_palette_hi: hair_hi,
        emission_strength,
        opacity,
    })
}

fn collect_hair_colors_from_map(
    colors: &serde_json::Map<String, serde_json::Value>,
    lo: &mut Vec<[f32; 3]>,
    mid: &mut Vec<[f32; 3]>,
    hi: &mut Vec<[f32; 3]>,
) {
    for (k, cv) in colors {
        let kl = k.to_ascii_lowercase();
        let Some(r) = cv.get("R").and_then(|v| v.as_f64()).map(|n| n as f32) else {
            continue;
        };
        let g = cv.get("G").and_then(|v| v.as_f64()).map(|n| n as f32).unwrap_or(0.0);
        let b = cv.get("B").and_then(|v| v.as_f64()).map(|n| n as f32).unwrap_or(0.0);
        if kl.contains("root") || kl.contains("dark") {
            lo.push([r, g, b]);
        } else if kl.contains("tip") || kl.contains("highlight") || kl.contains("hi") {
            hi.push([r, g, b]);
        } else if kl.contains("hair") || kl.contains("diffusetint") {
            mid.push([r, g, b]);
        }
    }
}

pub fn extract_fortnite_outfit_inner(req: FortniteExtractRequest) -> Result<String, String> {
    if cli::is_fortnite_or_anticheat_running() {
        return Err(
            "Fortnite or Anti-Cheat is running; close the game before extracting assets."
                .to_string(),
        );
    }

    let (_, paks_dir) = cli::normalize_fortnite_paths(&req.fortnite_path)
        .ok_or_else(|| format!("Invalid Fortnite folder: {}", req.fortnite_path))?;
    let cli_path = cli::resolve_ue_cli_path(Some(&req.ue_cli_path))
        .ok_or_else(|| "CUE4Parse.CLI.exe not found.".to_string())?;
    let usmap_path = cli::resolve_usmap_path(Some(&req.usmap_path), true)
        .ok_or_else(|| "fortnite.usmap mappings not found.".to_string())?;
    let aes = cli::load_aes_keys(false)?;

    let slug = slugify_ue5(&format!("{}-{}", req.outfit_name, req.outfit_id));
    let outfit_dir = Path::new(&req.library_path)
        .join("Fortnite")
        .join("Outfits")
        .join(if slug.is_empty() {
            req.outfit_id.to_ascii_lowercase()
        } else {
            slug
        });
    let pass1_dir = outfit_dir.join("tmp_pass1");
    let files_dir = outfit_dir.join("files");
    if pass1_dir.exists() {
        let _ = fs::remove_dir_all(&pass1_dir);
    }
    fs::create_dir_all(&pass1_dir).map_err(|e| format!("Failed to create tmp_pass1: {e}"))?;
    fs::create_dir_all(&files_dir).map_err(|e| format!("Failed to create files dir: {e}"))?;

    // Pass 1: Locate AthenaCharacterItemDefinition + embedded variants
    let pattern = format!("*{}.uasset", req.outfit_id.trim());
    cli::run_cue4parse_pattern(
        &cli_path,
        &paks_dir,
        &pass1_dir,
        &usmap_path,
        &aes,
        &pattern,
        &["-f", "json", "-y"],
    )?;

    let mut base_part_paths = Vec::new();
    let mut hero_def_paths = Vec::new();
    let mut variants = Vec::new();

    for jf in collect_json_files(&pass1_dir) {
        let exports = read_json_exports(&jf);
        parse_variant_exports(&exports, &mut variants);
        for exp in &exports {
            let typ = exp.get("Type").and_then(|v| v.as_str()).unwrap_or_default();
            if !typ.contains("AthenaCharacterItemDefinition") {
                continue;
            }
            let Some(props) = exp.get("Properties") else {
                continue;
            };
            base_part_paths.extend(extract_asset_path_list(props.get("BaseCharacterParts")));
            if let Some(hd) = props
                .get("HeroDefinition")
                .and_then(|v| v.get("AssetPathName"))
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty() && *s != "None")
            {
                hero_def_paths.push(hd.to_string());
            }
        }
    }

    // Fallback via HeroDefinition -> FortHeroType -> Specializations -> CharacterParts
    if base_part_paths.is_empty() && !hero_def_paths.is_empty() {
        dump_missing_jsons(&hero_def_paths, &cli_path, &paks_dir, &pass1_dir, &usmap_path, &aes)?;
        let mut spec_paths = Vec::new();
        for jf in collect_json_files(&pass1_dir) {
            for exp in read_json_exports(&jf) {
                if exp
                    .get("Type")
                    .and_then(|v| v.as_str())
                    .map(|t| t.contains("FortHeroType"))
                    .unwrap_or(false)
                {
                    if let Some(props) = exp.get("Properties") {
                        spec_paths.extend(extract_asset_path_list(props.get("Specializations")));
                    }
                }
            }
        }
        if !spec_paths.is_empty() {
            dump_missing_jsons(&spec_paths, &cli_path, &paks_dir, &pass1_dir, &usmap_path, &aes)?;
            for jf in collect_json_files(&pass1_dir) {
                for exp in read_json_exports(&jf) {
                    if exp
                        .get("Type")
                        .and_then(|v| v.as_str())
                        .map(|t| t.contains("FortHeroSpecialization"))
                        .unwrap_or(false)
                    {
                        if let Some(props) = exp.get("Properties") {
                            base_part_paths
                                .extend(extract_asset_path_list(props.get("CharacterParts")));
                        }
                    }
                }
            }
        }
    }

    // Pass 1b: Dump CustomCharacterPart JSONs (base + variant parts)
    let mut all_part_paths = base_part_paths.clone();
    for v in &variants {
        all_part_paths.extend(v.variant_parts.clone());
    }
    if all_part_paths.is_empty() {
        return Err(format!(
            "No BaseCharacterParts or HeroDefinition parts found for {}",
            req.outfit_id
        ));
    }
    dump_missing_jsons(&all_part_paths, &cli_path, &paks_dir, &pass1_dir, &usmap_path, &aes)?;

    let mut parts_by_stem: HashMap<String, ParsedPartInfo> = HashMap::new();
    for jf in collect_json_files(&pass1_dir) {
        let stem = jf
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        let exports = read_json_exports(&jf);
        if let Some(info) = parse_custom_character_part(&exports, &stem) {
            parts_by_stem.insert(stem, info);
        }
    }

    // Pass 2: Export SkeletalMeshes + OverrideMaterials + 2K PNGs
    let mut pass2_assets = Vec::new();
    for p in &all_part_paths {
        let stem = asset_stem(p).to_ascii_lowercase();
        if let Some(info) = parts_by_stem.get(&stem) {
            pass2_assets.push(info.skeletal_mesh.clone());
            for (_, ov_mat) in &info.material_overrides {
                pass2_assets.push(ov_mat.clone());
            }
        }
    }
    for v in &variants {
        for (_, _, ov_mat) in &v.variant_materials {
            pass2_assets.push(ov_mat.clone());
        }
    }

    let pass2_patterns: Vec<String> = pass2_assets
        .iter()
        .filter_map(|p| cli::virtual_path_to_container_pattern(p))
        .collect();
    if pass2_patterns.is_empty() {
        return Err(format!(
            "No valid SkeletalMesh assets resolved for {}",
            req.outfit_id
        ));
    }

    let pass2_flags = [
        "-f",
        "auto",
        "--mesh-format",
        "ActorX",
        "--texture-format",
        "Png",
        "--export-materials",
        "-y",
    ];
    cli::run_cue4parse_pkg_list(
        &cli_path,
        &paks_dir,
        &files_dir,
        &usmap_path,
        &aes,
        &pass2_patterns,
        &pass2_flags,
    )?;

    let mut exp_idx = build_exported_index(&files_dir);
    let missing_fallbacks: Vec<String> = pass2_assets
        .iter()
        .filter(|p| {
            let st = asset_stem(p).to_ascii_lowercase();
            !exp_idx.psk_by_stem.contains_key(&st)
                && !exp_idx
                    .mat_jsons
                    .iter()
                    .any(|mj| mj.file_stem().and_then(|s| s.to_str()).map(|s| s.eq_ignore_ascii_case(&st)).unwrap_or(false))
        })
        .filter_map(|p| cli::virtual_path_wildcard_fallback(p))
        .collect();
    if !missing_fallbacks.is_empty() {
        cli::run_cue4parse_pkg_list(
            &cli_path,
            &paks_dir,
            &files_dir,
            &usmap_path,
            &aes,
            &missing_fallbacks,
            &pass2_flags,
        )?;
        exp_idx = build_exported_index(&files_dir);
    }

    let mut materials = HashMap::new();
    for mj in &exp_idx.mat_jsons {
        if let Some(parsed_mat) = parse_material_json(mj, &exp_idx) {
            materials.insert(parsed_mat.name.to_ascii_lowercase(), parsed_mat);
        }
    }

    let resolve_part_manifest = |asset_path: &str| -> Option<FnPartManifest> {
        let stem = asset_stem(asset_path).to_ascii_lowercase();
        let info = parts_by_stem.get(&stem)?;
        let sk_stem = asset_stem(&info.skeletal_mesh).to_ascii_lowercase();
        let psk_rel_path = exp_idx.psk_by_stem.get(&sk_stem)?.clone();
        let material_overrides = info
            .material_overrides
            .iter()
            .map(|(idx, mp)| FnMaterialOverride {
                index: *idx,
                material_key: asset_stem(mp).to_ascii_lowercase(),
            })
            .collect();
        Some(FnPartManifest {
            slot: info.slot.clone(),
            name: info.name.clone(),
            psk_rel_path,
            material_overrides,
        })
    };

    let base_parts: Vec<FnPartManifest> = base_part_paths
        .iter()
        .filter_map(|p| resolve_part_manifest(p))
        .collect();
    if base_parts.is_empty() {
        return Err(format!(
            "Export completed, but no .psk meshes were resolved for {}",
            req.outfit_id
        ));
    }

    let styles: Vec<FnStyleManifest> = variants
        .into_iter()
        .map(|v| FnStyleManifest {
            id: v.id,
            name: v.name,
            channel: v.channel,
            is_default: v.is_default,
            variant_parts: v
                .variant_parts
                .iter()
                .filter_map(|p| resolve_part_manifest(p))
                .collect(),
            variant_materials: v
                .variant_materials
                .into_iter()
                .map(|(swap, idx, ov)| FnVariantMaterialSwap {
                    material_to_swap: asset_stem(&swap).to_ascii_lowercase(),
                    override_index: idx,
                    override_material_key: asset_stem(&ov).to_ascii_lowercase(),
                })
                .collect(),
        })
        .collect();

    let manifest = FnOutfitManifest {
        manifest_version: CURRENT_MANIFEST_VERSION,
        id: req.outfit_id,
        name: req.outfit_name,
        rarity: req.rarity.unwrap_or_else(|| "Rare".to_string()),
        set_name: req.set_name,
        icon_url: req.icon_url,
        base_parts,
        styles,
        materials,
    };

    let manifest_path = outfit_dir.join("outfit.fnmanifest.json");
    let json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("Failed to serialize outfit manifest: {e}"))?;
    fs::write(&manifest_path, json)
        .map_err(|e| format!("Failed to write outfit manifest: {e}"))?;

    let _ = fs::remove_dir_all(&pass1_dir);
    let _ = fs::remove_file(files_dir.join("_pkg_list.txt"));

    Ok(manifest_path.to_string_lossy().to_string())
}

pub(crate) fn build_fortnite_skin_bundle<F>(
    manifest_path: &Path,
    style_id: Option<&str>,
    mut register_tex: F,
) -> Result<Vec<u8>, String>
where
    F: FnMut(&Path) -> Option<String>,
{
    let raw = fs::read_to_string(manifest_path)
        .map_err(|e| format!("Failed to read {}: {e}", manifest_path.display()))?;
    let mut mf: FnOutfitManifest = serde_json::from_str(raw.trim_start_matches('\u{feff}'))
        .map_err(|e| format!("Invalid {}: {e}", manifest_path.display()))?;

    let outfit_dir = manifest_path
        .parent()
        .ok_or_else(|| "Manifest has no parent directory".to_string())?;
    let files_dir = outfit_dir.join("files");

    if mf.manifest_version < CURRENT_MANIFEST_VERSION && files_dir.is_dir() {
        let exp_idx = build_exported_index(&files_dir);
        let mut refreshed = HashMap::new();
        for mj in &exp_idx.mat_jsons {
            if let Some(parsed_mat) = parse_material_json(mj, &exp_idx) {
                refreshed.insert(parsed_mat.name.to_ascii_lowercase(), parsed_mat);
            }
        }
        if !refreshed.is_empty() {
            mf.materials = refreshed;
            mf.manifest_version = CURRENT_MANIFEST_VERSION;
            if let Ok(updated) = serde_json::to_string_pretty(&mf) {
                let _ = fs::write(manifest_path, updated);
            }
        }
    }

    let active_style = style_id.and_then(|sid| {
        mf.styles
            .iter()
            .find(|s| s.id.eq_ignore_ascii_case(sid) || s.name.eq_ignore_ascii_case(sid))
    });

    let mut active_parts = mf.base_parts.clone();
    let mut style_mat_swaps: Vec<FnVariantMaterialSwap> = Vec::new();
    if let Some(st) = active_style {
        if !st.variant_parts.is_empty() {
            let overridden_slots: HashSet<&str> =
                st.variant_parts.iter().map(|p| p.slot.as_str()).collect();
            active_parts.retain(|p| !overridden_slots.contains(p.slot.as_str()));
            active_parts.extend(st.variant_parts.iter().cloned());
        }
        style_mat_swaps = st.variant_materials.clone();
    }

    active_parts.sort_by_key(|p| slot_sort_order(&p.slot));
    if active_parts.is_empty() {
        return Err(format!("No active parts in {}", manifest_path.display()));
    }

    let mut parsed_parts = Vec::with_capacity(active_parts.len());
    let mut part_overrides: Vec<HashMap<usize, String>> = Vec::with_capacity(active_parts.len());
    for part in &active_parts {
        let psk_path = files_dir.join(&part.psk_rel_path);
        let parsed = psk::read_psk(&psk_path)?;
        let ov_map: HashMap<usize, String> = part
            .material_overrides
            .iter()
            .map(|o| (o.index, o.material_key.clone()))
            .collect();
        part_overrides.push(ov_map);
        parsed_parts.push((part.slot.clone(), parsed));
    }

    // Build per-submesh material key before merging moves submeshes into flat list
    let mut submesh_mat_keys: Vec<String> = Vec::new();
    for (p_idx, (_, parsed)) in parsed_parts.iter().enumerate() {
        let ov_map = &part_overrides[p_idx];
        for sub in &parsed.submeshes {
            let base_key = sub.material_name.to_ascii_lowercase();
            let mut active_key = ov_map
                .get(&sub.material_index)
                .cloned()
                .unwrap_or_else(|| base_key.clone());

            for swap in &style_mat_swaps {
                let matches_name = !swap.material_to_swap.is_empty()
                    && (swap.material_to_swap == base_key || swap.material_to_swap == active_key);
                let matches_idx = swap.material_to_swap.is_empty()
                    && swap.override_index == Some(sub.material_index);
                if matches_name || matches_idx {
                    active_key = swap.override_material_key.clone();
                }
            }
            submesh_mat_keys.push(active_key);
        }
    }

    let merged = psk::merge_modular_psks(parsed_parts);
    let mut materials_map: HashMap<String, BundleMaterialDesc> = HashMap::new();
    let mut payload = Vec::with_capacity(2 * 1024 * 1024);
    let mut mesh_descs = Vec::with_capacity(merged.submeshes.len());

    for (idx, msub) in merged.submeshes.into_iter().enumerate() {
        let sub = msub.submesh;
        let mat_key = submesh_mat_keys
            .get(idx)
            .cloned()
            .unwrap_or_else(|| sub.material_name.to_ascii_lowercase());
        let key_hex = format!("FN_{:08X}_{}", idx, mat_key);

        if !materials_map.contains_key(&key_hex) {
            let desc = build_ue5_material_desc(
                key_hex.clone(),
                &mat_key,
                mf.materials.get(&mat_key),
                &files_dir,
                &mut register_tex,
            );
            materials_map.insert(key_hex.clone(), desc);
        }

        let vert_count = sub.positions.len();
        let pos_flat: Vec<f32> = sub.positions.into_iter().flatten().collect();
        let norm_flat: Vec<f32> = sub.normals.into_iter().flatten().collect();
        let pos_offset = push_f32_slice(&mut payload, &pos_flat);
        let norm_offset = push_f32_slice(&mut payload, &norm_flat);

        let uv0_flat: Vec<f32> = sub.uv0.into_iter().flatten().collect();
        let uv0_offset = Some(push_f32_slice(&mut payload, &uv0_flat));
        let uv1_offset = sub.uv1.map(|u1| {
            let flat: Vec<f32> = u1.into_iter().flatten().collect();
            push_f32_slice(&mut payload, &flat)
        });
        let uv_count = if uv1_offset.is_some() { 2 } else { 1 };

        let (skin_idx_offset, skin_wgt_offset) = if sub.has_skinning {
            let idx_flat: Vec<u16> = sub.skin_indices.into_iter().flatten().collect();
            let wgt_flat: Vec<f32> = sub.skin_weights.into_iter().flatten().collect();
            (
                Some(push_u16_slice(&mut payload, &idx_flat)),
                Some(push_f32_slice(&mut payload, &wgt_flat)),
            )
        } else {
            (None, None)
        };

        let index_count = sub.indices.len();
        let idx_offset = push_u32_slice(&mut payload, &sub.indices);

        mesh_descs.push(BundleMeshDesc {
            name: format!("[{}] {}", msub.part_tag, sub.material_name),
            material_key_hex: key_hex,
            has_skinning: sub.has_skinning,
            is_origin_weapon: false,
            vertex_count: vert_count,
            index_count,
            uv_count,
            pos_offset,
            norm_offset,
            uv0_offset,
            uv1_offset,
            skin_idx_offset,
            skin_wgt_offset,
            idx_offset,
        });
    }

    let header = SkinBundleHeader {
        materials: materials_map,
        parts: vec![BundlePart {
            name: mf.name,
            attachment: None,
            bones: merged.bones,
            empties: Vec::new(),
            meshes: mesh_descs,
        }],
    };
    pack_bundle_envelope(&header, &payload)
}

fn build_ue5_material_desc<F>(
    key_hex: String,
    mat_key: &str,
    mat_opt: Option<&FnMaterialManifest>,
    files_dir: &Path,
    register_tex: &mut F,
) -> BundleMaterialDesc
where
    F: FnMut(&Path) -> Option<String>,
{
    let Some(mat) = mat_opt else {
        return BundleMaterialDesc {
            key_hex,
            guid: mat_key.to_string(),
            shader_id: 0,
            shader_kind: "ue5_pbr".to_string(),
            textures: HashMap::new(),
            hair_palette_lo: Vec::new(),
            hair_palette_mid: Vec::new(),
            hair_palette_hi: Vec::new(),
            emission_strength: 1.0,
            opacity: 1.0,
            detail_slots: Vec::new(),
        };
    };

    let mut textures = HashMap::new();
    for (slot, rel_path) in &mat.textures {
        let abs = files_dir.join(rel_path);
        if let Some(url) = register_tex(&abs) {
            textures.insert(slot.clone(), url);
        }
    }

    BundleMaterialDesc {
        key_hex,
        guid: mat.name.clone(),
        shader_id: 0,
        shader_kind: mat.shader_kind.clone(),
        textures,
        hair_palette_lo: mat.hair_palette_lo.clone(),
        hair_palette_mid: mat.hair_palette_mid.clone(),
        hair_palette_hi: mat.hair_palette_hi.clone(),
        emission_strength: mat.emission_strength,
        opacity: mat.opacity,
        detail_slots: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::cli::{virtual_path_to_container_pattern, virtual_path_wildcard_fallback};

    #[test]
    fn converts_virtual_paths_to_container_patterns() {
        assert_eq!(
            virtual_path_to_container_pattern(
                "/Game/Characters/Player/Female/Medium/Bodies/F_MED.F_MED"
            )
            .as_deref(),
            Some("FortniteGame/Content/Characters/Player/Female/Medium/Bodies/F_MED.uasset")
        );
        assert_eq!(
            virtual_path_to_container_pattern(
                "/BRCosmetics/Athena/Items/Cosmetics/Characters/CID_397.CID_397"
            )
            .as_deref(),
            Some(
                "FortniteGame/Plugins/GameFeatures/BRCosmetics/Content/Athena/Items/Cosmetics/Characters/CID_397.uasset"
            )
        );
        assert_eq!(
            virtual_path_to_container_pattern("/SparksCosmetics/Characters/Foo.Foo").as_deref(),
            Some("*/SparksCosmetics/Content/Characters/Foo.uasset")
        );
        assert_eq!(
            virtual_path_wildcard_fallback("/SparksCosmetics/Characters/Foo.Foo").as_deref(),
            Some("*Characters/Foo.uasset")
        );
    }

    #[test]
    #[ignore]
    fn live_extract_aura_smoke() {
        let status = super::cli::detect_fortnite_status_inner(None, None, None, true, false);
        assert!(status.found, "Fortnite install not found: {}", status.message);
        assert!(status.cli_found, "UE CLI not found: {}", status.message);
        assert!(status.usmap_found, "usmap not found: {}", status.message);
        assert!(status.aes_ready, "AES not ready: {}", status.message);
        assert!(!status.game_running, "Fortnite/EAC is running");

        let temp_lib = std::env::temp_dir().join("winton-live-fn-test");
        let _ = std::fs::remove_dir_all(&temp_lib);
        std::fs::create_dir_all(&temp_lib).unwrap();

        let catalog =
            super::cli::discover_fortnite_catalog_inner(&temp_lib.to_string_lossy(), false)
                .expect("Catalog load failed");
        let aura = catalog
            .into_iter()
            .find(|c| c.id.eq_ignore_ascii_case("CID_397_Athena_Commando_F_TreasureHunterFashion"))
            .expect("Aura missing from catalog");

        let req = super::FortniteExtractRequest {
            fortnite_path: status.path.clone().unwrap(),
            ue_cli_path: status.cli_path.clone().unwrap(),
            usmap_path: status.usmap_path.clone().unwrap(),
            library_path: temp_lib.to_string_lossy().to_string(),
            outfit_id: aura.id.clone(),
            outfit_name: aura.name.clone(),
            icon_url: aura.icon_url.clone(),
            rarity: Some(aura.rarity.clone()),
            set_name: aura.set_name.clone(),
        };

        let mf_path_str =
            super::extract_fortnite_outfit_inner(req).expect("Aura extraction failed");
        let mf_path = std::path::PathBuf::from(&mf_path_str);
        assert!(mf_path.is_file(), "Manifest missing at {}", mf_path.display());

        let mut registered = Vec::new();
        let envelope = super::build_fortnite_skin_bundle(&mf_path, None, |p| {
            assert!(p.is_file(), "Texture missing on disk: {}", p.display());
            let name = p.file_name().unwrap().to_string_lossy().to_string();
            registered.push(name.clone());
            Some(format!("/api/texture/{name}"))
        })
        .expect("Bundle build failed");

        assert!(envelope.len() > 1000, "Bundle unexpectedly small");
        let header_len = u32::from_le_bytes(envelope[0..4].try_into().unwrap()) as usize;
        let header: serde_json::Value =
            serde_json::from_slice(&envelope[4..4 + header_len]).expect("Invalid header JSON");
        let parts = header["parts"].as_array().unwrap();
        assert_eq!(parts.len(), 1);
        let meshes = parts[0]["meshes"].as_array().unwrap();
        let bones = parts[0]["bones"].as_array().unwrap();
        assert!(meshes.len() >= 3, "Expected >=3 meshes, got {}", meshes.len());

        let bone_names: std::collections::HashSet<&str> = bones
            .iter()
            .filter_map(|b| b["name"].as_str())
            .collect();
        for req_bone in ["Pelvis", "Head", "Arm_L", "Arm_R", "Thigh_L", "Foot_L"] {
            assert!(
                bone_names.contains(req_bone),
                "Missing canonical bone {req_bone}"
            );
        }
        assert!(
            !registered.is_empty(),
            "Expected registered PNG textures on Aura"
        );
        eprintln!(
            "Live Aura OK: {} meshes, {} bones, {} textures, {} bundle bytes",
            meshes.len(),
            bones.len(),
            registered.len(),
            envelope.len()
        );
        let _ = std::fs::remove_dir_all(&temp_lib);
    }

    #[test]
    fn parses_hair_and_anime_cel_materials_without_mask_misbinding() {
        let dir = std::env::temp_dir().join("winton-ue5-mat-unit");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        let mut png_by_stem = std::collections::HashMap::new();
        for name in [
            "T_OutletVerve_FaceAcc_D",
            "T_OutletVerve_FaceAcc_N",
            "T_OutletVerve_FaceAcc_S",
            "T_OutletVerve_FaceAcc_M",
            "T_OutletVerve_FaceAcc_Strands",
            "T_OutletVerve_Body_FX",
            "T_ThornedEden_FaceAcc_ThinFilm_color",
            "T_OutletVerve_Early_Head_CL",
            "T_OutletVerve_Early_Head_CS",
            "T_OutletVerve_Early_Head_STT",
            "T_OutletVerve_Early_Head_DFL",
            "T_OutletVerve_Early_Head_N",
        ] {
            png_by_stem.insert(name.to_ascii_lowercase(), format!("{name}.png"));
        }
        let idx = super::ExportedFileIndex {
            psk_by_stem: std::collections::HashMap::new(),
            mat_jsons: Vec::new(),
            png_by_stem,
            png_by_rel_lower: std::collections::HashMap::new(),
        };

        let hair_json_path = dir.join("MI_OutletVerve_FaceAcc.json");
        std::fs::write(
            &hair_json_path,
            r#"{
              "BlendMode": 0,
              "ShadingModel": 14,
              "Textures": {
                "PM_Diffuse": { "ObjectName": "Texture2D'T_ThornedEden_FaceAcc_ThinFilm_color'", "ObjectPath": "/BRCosmetics/X/T_ThornedEden_FaceAcc_ThinFilm_color.0" },
                "Diffuse": { "ObjectName": "Texture2D'T_OutletVerve_FaceAcc_D'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_FaceAcc_D.0" },
                "Mask": { "ObjectName": "Texture2D'T_OutletVerve_FaceAcc_M'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_FaceAcc_M.0" },
                "Hair Mask": { "ObjectName": "Texture2D'T_OutletVerve_FaceAcc_Strands'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_FaceAcc_Strands.0" },
                "PM_Emissive": { "ObjectName": "Texture2D'T_OutletVerve_Body_FX'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Body_FX.0" },
                "Emissive": { "ObjectName": "Texture2D'T_OutletVerve_Body_FX'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Body_FX.0" },
                "Normals": { "ObjectName": "Texture2D'T_OutletVerve_FaceAcc_N'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_FaceAcc_N.0" },
                "SRM": { "ObjectName": "Texture2D'T_OutletVerve_FaceAcc_S'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_FaceAcc_S.0" }
              },
              "Scalars": { "Hair_Metallic": 0.422 }
            }"#,
        )
        .unwrap();
        let hair_mat = super::parse_material_json(&hair_json_path, &idx).unwrap();
        assert_eq!(hair_mat.shader_kind, "ue5_hair");
        assert_eq!(
            hair_mat.textures.get("diffuse").map(String::as_str),
            Some("T_OutletVerve_FaceAcc_D.png")
        );
        assert_eq!(
            hair_mat.textures.get("mask").map(String::as_str),
            Some("T_OutletVerve_FaceAcc_M.png")
        );
        assert_eq!(
            hair_mat.textures.get("hairMask").map(String::as_str),
            Some("T_OutletVerve_FaceAcc_Strands.png")
        );
        assert!(!hair_mat.textures.contains_key("emissive"));

        let cel_json_path = dir.join("MI_OutletVerve_Early_Head.json");
        std::fs::write(
            &cel_json_path,
            r#"{
              "BlendMode": 0,
              "ShadingModel": 8,
              "Textures": {
                "PM_Diffuse": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_CS'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_CS.0" },
                "Color_Lit_Map": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_CL'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_CL.0" },
                "Color_Shaded_Map": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_CS'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_CS.0" },
                "STT_Map": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_STT'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_STT.0" },
                "DFL_Map": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_DFL'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_DFL.0" },
                "Normals": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_N'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_N.0" },
                "PM_SpecularMasks": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_CL'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_CL.0" },
                "SRM_Map": { "ObjectName": "Texture2D'T_OutletVerve_Early_Head_CL'", "ObjectPath": "/BRCosmetics/X/T_OutletVerve_Early_Head_CL.0" }
              }
            }"#,
        )
        .unwrap();
        let cel_mat = super::parse_material_json(&cel_json_path, &idx).unwrap();
        assert_eq!(cel_mat.shader_kind, "ue5_toon");
        assert_eq!(
            cel_mat.textures.get("diffuse").map(String::as_str),
            Some("T_OutletVerve_Early_Head_CL.png")
        );
        assert_eq!(
            cel_mat.textures.get("shaded").map(String::as_str),
            Some("T_OutletVerve_Early_Head_CS.png")
        );
        assert_eq!(
            cel_mat.textures.get("stt").map(String::as_str),
            Some("T_OutletVerve_Early_Head_STT.png")
        );
        assert_eq!(
            cel_mat.textures.get("dfl").map(String::as_str),
            Some("T_OutletVerve_Early_Head_DFL.png")
        );
        assert!(!cel_mat.textures.contains_key("srm"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    #[ignore]
    fn live_verify_fernet_upgrade() {
        let local = dirs::data_local_dir().unwrap();
        let mf_path = local
            .join("Winton")
            .join("Library")
            .join("Fortnite")
            .join("Outfits")
            .join("fernet-character-outletverve")
            .join("outfit.fnmanifest.json");
        assert!(mf_path.is_file(), "Fernet manifest missing: {}", mf_path.display());

        // 1. Default style
        let env_def = super::build_fortnite_skin_bundle(&mf_path, None, |p| {
            Some(p.file_name().unwrap().to_string_lossy().to_string())
        })
        .expect("Default Fernet bundle failed");
        let hlen = u32::from_le_bytes(env_def[0..4].try_into().unwrap()) as usize;
        let hdr: serde_json::Value = serde_json::from_slice(&env_def[4..4 + hlen]).unwrap();
        let mats = hdr["materials"].as_object().unwrap();
        let faceacc = mats
            .values()
            .find(|m| m["guid"].as_str().unwrap_or("").eq_ignore_ascii_case("MI_OutletVerve_FaceAcc"))
            .expect("Missing MI_OutletVerve_FaceAcc");
        assert_eq!(faceacc["shaderKind"].as_str(), Some("ue5_hair"));
        assert!(faceacc["textures"].get("emissive").is_none());
        assert!(faceacc["textures"]["mask"].as_str().unwrap().contains("FaceAcc_M"));

        // 2. Cel style
        let env_cel =
            super::build_fortnite_skin_bundle(&mf_path, Some("Cosmetics.Variant.Property.Mat2"), |p| {
                Some(p.file_name().unwrap().to_string_lossy().to_string())
            })
            .expect("Cel Fernet bundle failed");
        let hlen_c = u32::from_le_bytes(env_cel[0..4].try_into().unwrap()) as usize;
        let hdr_c: serde_json::Value = serde_json::from_slice(&env_cel[4..4 + hlen_c]).unwrap();
        let mats_c = hdr_c["materials"].as_object().unwrap();
        let cel_head = mats_c
            .values()
            .find(|m| {
                m["guid"]
                    .as_str()
                    .unwrap_or("")
                    .eq_ignore_ascii_case("MI_OutletVerve_Early_Head")
            })
            .expect("Missing MI_OutletVerve_Early_Head");
        assert_eq!(cel_head["shaderKind"].as_str(), Some("ue5_toon"));
        assert!(cel_head["textures"]["diffuse"].as_str().unwrap().contains("_CL"));
        assert!(cel_head["textures"]["shaded"].as_str().unwrap().contains("_CS"));
        assert!(cel_head["textures"].get("srm").is_none());

        eprintln!("Live Fernet upgrade verified OK (Default + Cel)!");
    }
}
