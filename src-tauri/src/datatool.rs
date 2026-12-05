use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use tauri::{AppHandle, Emitter};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSkin {
    pub id: String,
    pub name: String,
    pub category: String,
    pub rarity: String,
    pub is_mythic: bool,
    pub extracted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogHero {
    pub id: String,
    pub name: String,
    pub role: String,
    pub skins: Vec<CatalogSkin>,
    pub weapon_count: usize,
    pub victory_pose_count: usize,
    pub emote_count: usize,
    #[serde(default)]
    pub highlight_intro_count: usize,
    pub extracted_skins: usize,
    pub status: String, // "ready" | "partial" | "not_extracted"
    pub estimated_mb_per_skin: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeroExtractionTarget {
    pub hero_name: String,
    pub hero_id: String,
    pub skin_names: Option<Vec<String>>,
    pub include_weapons: bool,
    pub include_victory_poses: bool,
    pub include_emotes: bool,
    #[serde(default)]
    pub include_highlight_intros: bool,
    #[serde(default)]
    pub expected_skins: usize,
    #[serde(default)]
    pub expected_victory_poses: usize,
    #[serde(default)]
    pub expected_emotes: usize,
    #[serde(default)]
    pub expected_highlight_intros: usize,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractionRequest {
    pub overwatch_path: String,
    pub datatool_path: String,
    pub library_path: String,
    pub deduplicate_textures: bool,
    pub trim_audio: bool,
    #[serde(default = "default_true")]
    pub fast_dds_textures: bool,
    pub heroes: Vec<HeroExtractionTarget>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SingleUnlockRequest {
    pub overwatch_path: String,
    pub datatool_path: String,
    pub library_path: String,
    pub hero_name: String,
    pub unlock_type: String,
    pub unlock_name: String,
    pub deduplicate_textures: bool,
    pub trim_audio: bool,
    #[serde(default = "default_true")]
    pub fast_dds_textures: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractionProgressEvent {
    pub run_id: String,
    pub hero_id: String,
    pub hero_name: String,
    pub stage: String, // "queued" | "extracting" | "indexing" | "cleaning" | "ready" | "error" | "cancelled"
    pub hero_index: usize,
    pub total_heroes: usize,
    pub hero_percent: f64,
    pub overall_percent: f64,
    pub completed_steps: usize,
    pub total_steps: usize,
    pub status_label: String,
    pub eta_seconds: Option<u64>,
    pub log_line: Option<String>,
    pub finished: bool,
    pub error: Option<String>,
}

fn slugify(input: &str) -> String {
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

fn infer_role(hero_name: &str, raw_role: Option<&str>) -> String {
    if let Some(r) = raw_role {
        let lower = r.to_lowercase();
        if lower.contains("tank") {
            return "tank".to_string();
        }
        if lower.contains("damage") || lower.contains("offense") || lower.contains("defense") {
            return "damage".to_string();
        }
        if lower.contains("support") {
            return "support".to_string();
        }
    }

    match hero_name.to_lowercase().as_str() {
        "d.va" | "doomfist" | "hazard" | "junker queen" | "mauga" | "orisa" | "ramattra"
        | "reinhardt" | "roadhog" | "sigma" | "winston" | "wrecking ball" | "zarya"
        | "domina" => "tank".to_string(),
        "ana" | "baptiste" | "brigitte" | "illari" | "juno" | "kiriko" | "lifeweaver"
        | "lúcio" | "lucio" | "mercy" | "moira" | "zenyatta" => "support".to_string(),
        _ => "damage".to_string(),
    }
}

fn build_info_stamp(overwatch_path: &str) -> String {
    let bi = Path::new(overwatch_path).join(".build.info");
    if let Ok(meta) = fs::metadata(&bi) {
        let size = meta.len();
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        return format!("{size}-{mtime}");
    }
    "unknown".to_string()
}

fn scan_extracted_skins(library_path: &Path, hero_name: &str) -> HashSet<String> {
    let mut found = HashSet::new();
    let skin_root = library_path.join("Heroes").join(hero_name).join("Skin");
    if !skin_root.exists() {
        return found;
    }

    if let Ok(categories) = fs::read_dir(&skin_root) {
        for cat in categories.flatten() {
            if !cat.path().is_dir() {
                continue;
            }
            if let Ok(skins) = fs::read_dir(cat.path()) {
                for skin in skins.flatten() {
                    if skin.path().is_dir() {
                        found.insert(slugify(&skin.file_name().to_string_lossy()));
                    }
                }
            }
        }
    }
    found
}

fn extract_str(obj: &Value, keys: &[&str]) -> Option<String> {
    for k in keys {
        if let Some(v) = obj.get(*k) {
            if let Some(s) = v.as_str() {
                let t = s.trim();
                if !t.is_empty() {
                    return Some(t.to_string());
                }
            }
        }
    }
    None
}

fn extract_category(obj: &Value) -> Option<String> {
    if let Some(arr) = obj.get("Categories").and_then(|v| v.as_array()) {
        for entry in arr {
            if let Some(s) = entry.as_str() {
                let t = s.trim();
                if !t.is_empty() {
                    return Some(t.to_string());
                }
            }
        }
    }
    extract_str(obj, &["Category", "Event", "category"])
}

fn parse_heroes_json(raw: &str) -> Vec<(String, String)> {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let mut results = Vec::new();

    if let Some(map) = val.as_object() {
        for (key, item) in map {
            if item.get("IsHero").and_then(|v| v.as_bool()) == Some(false) {
                continue;
            }
            let name = extract_str(item, &["Name", "name"]).unwrap_or_else(|| key.clone());
            let role = extract_str(item, &["Class", "Category", "Role", "role"]);
            let inferred = infer_role(&name, role.as_deref());
            results.push((name, inferred));
        }
    } else if let Some(arr) = val.as_array() {
        for item in arr {
            if item.get("IsHero").and_then(|v| v.as_bool()) == Some(false) {
                continue;
            }
            if let Some(name) = extract_str(item, &["Name", "name"]) {
                let role = extract_str(item, &["Class", "Category", "Role", "role"]);
                let inferred = infer_role(&name, role.as_deref());
                results.push((name, inferred));
            }
        }
    }

    results.sort_by(|a, b| a.0.cmp(&b.0));
    results
}

fn collect_unlock_entries(node: &Value, out: &mut Vec<Value>) {
    match node {
        Value::Array(arr) => {
            for item in arr {
                collect_unlock_entries(item, out);
            }
        }
        Value::Object(map) => {
            if map.contains_key("Name") && (map.contains_key("Type") || map.contains_key("Rarity"))
            {
                out.push(node.clone());
            } else {
                for v in map.values() {
                    collect_unlock_entries(v, out);
                }
            }
        }
        _ => {}
    }
}

pub fn discover_catalog_inner(
    overwatch_path: &str,
    datatool_path: &str,
    library_path: &str,
) -> Result<Vec<CatalogHero>, String> {
    let lib_root = Path::new(library_path);
    let cache_dir = lib_root.join(".winton-cache");
    fs::create_dir_all(&cache_dir).map_err(|e| format!("Failed to create cache dir: {e}"))?;

    let stamp = build_info_stamp(overwatch_path);
    let stamp_file = cache_dir.join("build.stamp");
    let heroes_json_path = cache_dir.join("heroes.json");
    let unlocks_json_path = cache_dir.join("unlocks.json");

    let cache_valid = fs::read_to_string(&stamp_file)
        .map(|s| s.trim() == stamp)
        .unwrap_or(false)
        && heroes_json_path.exists()
        && unlocks_json_path.exists();

    if !cache_valid {
        let h_out_arg = format!("--out={}", heroes_json_path.to_string_lossy());
        let h_out = Command::new(datatool_path)
            .args([overwatch_path, "list-heroes", "--json", &h_out_arg])
            .output()
            .map_err(|e| format!("Failed to run DataTool list-heroes: {e}"))?;

        if !heroes_json_path.exists() {
            return Err(format!(
                "DataTool list-heroes did not produce {}: {}{}",
                heroes_json_path.display(),
                String::from_utf8_lossy(&h_out.stderr),
                String::from_utf8_lossy(&h_out.stdout)
            ));
        }

        let u_out_arg = format!("--out={}", unlocks_json_path.to_string_lossy());
        let u_out = Command::new(datatool_path)
            .args([overwatch_path, "list-unlocks", "--json", &u_out_arg])
            .output()
            .map_err(|e| format!("Failed to run DataTool list-unlocks: {e}"))?;

        if !unlocks_json_path.exists() {
            return Err(format!(
                "DataTool list-unlocks did not produce {}: {}{}",
                unlocks_json_path.display(),
                String::from_utf8_lossy(&u_out.stderr),
                String::from_utf8_lossy(&u_out.stdout)
            ));
        }

        let _ = fs::write(&stamp_file, &stamp);
    }

    let heroes_raw = fs::read_to_string(&heroes_json_path)
        .map_err(|e| format!("Failed to read cached heroes.json: {e}"))?;
    let unlocks_raw = fs::read_to_string(&unlocks_json_path)
        .map_err(|e| format!("Failed to read cached unlocks.json: {e}"))?;

    let hero_list = parse_heroes_json(&heroes_raw);
    let unlocks_val: Value = serde_json::from_str(&unlocks_raw).unwrap_or(Value::Null);

    let mut hero_map: HashMap<String, CatalogHero> = HashMap::new();
    for (name, role) in &hero_list {
        let id = slugify(name);
        hero_map.insert(
            name.to_lowercase(),
            CatalogHero {
                id,
                name: name.clone(),
                role: role.clone(),
                skins: Vec::new(),
                weapon_count: 1,
                victory_pose_count: 0,
                emote_count: 0,
                highlight_intro_count: 0,
                extracted_skins: 0,
                status: "not_extracted".to_string(),
                estimated_mb_per_skin: 68.0,
            },
        );
    }

    if let Some(root_obj) = unlocks_val.as_object() {
        for (hero_key, hero_unlocks) in root_obj {
            let clean_key = hero_key.trim().to_lowercase();
            let entry = hero_map.entry(clean_key).or_insert_with(|| CatalogHero {
                id: slugify(hero_key),
                name: hero_key.clone(),
                role: infer_role(hero_key, None),
                skins: Vec::new(),
                weapon_count: 1,
                victory_pose_count: 0,
                emote_count: 0,
                highlight_intro_count: 0,
                extracted_skins: 0,
                status: "not_extracted".to_string(),
                estimated_mb_per_skin: 68.0,
            });

            let mut items = Vec::new();
            collect_unlock_entries(hero_unlocks, &mut items);

            let mut seen_skins = HashSet::new();
            for item in items {
                let u_type = extract_str(&item, &["Type", "type"]).unwrap_or_default();
                let u_name = extract_str(&item, &["Name", "name"]).unwrap_or_default();
                if u_name.is_empty() {
                    continue;
                }
                let lower_type = u_type.to_lowercase();
                if lower_type == "skin" || (lower_type.contains("skin") && !lower_type.contains("weapon")) {
                    let s_id = slugify(&u_name);
                    if seen_skins.insert(s_id.clone()) {
                        let rarity = extract_str(&item, &["Rarity", "rarity"])
                            .unwrap_or_else(|| "Common".to_string());
                        let is_mythic = rarity.to_lowercase().contains("mythic");
                        let category =
                            extract_category(&item).unwrap_or_else(|| "Hero Gallery".to_string());
                        entry.skins.push(CatalogSkin {
                            id: s_id,
                            name: u_name,
                            category,
                            rarity,
                            is_mythic,
                            extracted: false,
                        });
                    }
                } else if lower_type.contains("victory") {
                    entry.victory_pose_count += 1;
                } else if lower_type.contains("highlight") {
                    entry.highlight_intro_count += 1;
                } else if lower_type.contains("emote") {
                    entry.emote_count += 1;
                } else if lower_type.contains("weapon") {
                    entry.weapon_count += 1;
                }
            }
        }
    }

    let mut heroes: Vec<CatalogHero> = hero_map
        .into_values()
        .filter(|h| !h.skins.is_empty())
        .collect();

    for hero in &mut heroes {
        let extracted_set = scan_extracted_skins(lib_root, &hero.name);
        let mut extracted_count = 0usize;
        for skin in &mut hero.skins {
            if extracted_set.contains(&skin.id) {
                skin.extracted = true;
                extracted_count += 1;
            }
        }
        hero.skins.sort_by(|a, b| {
            if a.id == "overwatch" {
                std::cmp::Ordering::Less
            } else if b.id == "overwatch" {
                std::cmp::Ordering::Greater
            } else {
                a.name.cmp(&b.name)
            }
        });
        hero.extracted_skins = extracted_count;
        hero.status = if extracted_count == 0 {
            "not_extracted".to_string()
        } else if extracted_count >= hero.skins.len() {
            "ready".to_string()
        } else {
            "partial".to_string()
        };
    }

    heroes.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(heroes)
}

fn trim_ogg_files(hero_dir: &Path) -> usize {
    let mut removed = 0usize;
    if !hero_dir.exists() {
        return 0;
    }
    for entry in WalkDir::new(hero_dir).into_iter().flatten() {
        if entry.file_type().is_file() {
            if let Some(ext) = entry.path().extension().and_then(|e| e.to_str()) {
                if ext.eq_ignore_ascii_case("ogg") && fs::remove_file(entry.path()).is_ok() {
                    removed += 1;
                }
            }
        }
    }
    removed
}

struct HeroWorkPlan {
    total_units: f64,
    expected_skins: usize,
    total_steps: usize,
}

fn build_hero_plan(target: &HeroExtractionTarget, trim_audio: bool) -> HeroWorkPlan {
    let expected_skins = target
        .skin_names
        .as_ref()
        .filter(|s| !s.is_empty())
        .map(|s| s.len())
        .unwrap_or(target.expected_skins)
        .max(1);
    let expected_poses = if target.include_victory_poses {
        target.expected_victory_poses
    } else {
        0
    };
    let expected_emotes = if target.include_emotes {
        target.expected_emotes
    } else {
        0
    };
    let expected_intros = if target.include_highlight_intros {
        target.expected_highlight_intros
    } else {
        0
    };

    let init_units = 0.5;
    let skin_units = 3.0 * (expected_skins as f64);
    let pose_units = 0.25 * ((expected_poses + expected_intros) as f64);
    let emote_units = 0.25 * (expected_emotes as f64);
    let post_units = if trim_audio { 1.0 } else { 0.4 };
    let total_units = init_units + skin_units + pose_units + emote_units + post_units;

    let total_steps = 1
        + expected_skins * 3
        + expected_poses
        + expected_intros
        + expected_emotes
        + if trim_audio { 2 } else { 1 };

    HeroWorkPlan {
        total_units,
        expected_skins,
        total_steps,
    }
}

pub fn extract_single_unlock_inner(
    req: SingleUnlockRequest,
) -> Result<crate::library::LocalLibraryManifest, String> {
    let lib_root = PathBuf::from(&req.library_path);
    fs::create_dir_all(&lib_root)
        .map_err(|e| format!("Failed to create library folder: {e}"))?;

    let mut args: Vec<String> = vec![
        req.overwatch_path.clone(),
        "extract-unlocks".to_string(),
        req.library_path.clone(),
    ];
    if req.deduplicate_textures {
        args.push("-0".to_string());
    }
    if req.fast_dds_textures {
        args.push("--convert-textures-type=dds".to_string());
    }
    if req.trim_audio {
        args.push("--raw-sound".to_string());
    }
    args.push(format!(
        "{}|{}={}",
        req.hero_name, req.unlock_type, req.unlock_name
    ));

    let out = Command::new(&req.datatool_path)
        .args(&args)
        .output()
        .map_err(|e| format!("Failed to start DataTool: {e}"))?;

    if !out.status.success() {
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        if combined.contains("being used by another process")
            || combined.contains("Is Overwatch is running")
        {
            return Err(
                "Overwatch 2 or Battle.net is locking game files. Close OW2 briefly to stream new assets."
                    .to_string(),
            );
        }
        return Err(format!(
            "DataTool exited with {:?}: {}",
            out.status.code(),
            combined.lines().take(6).collect::<Vec<_>>().join(" | ")
        ));
    }

    if req.trim_audio {
        let hero_dir = lib_root.join("Heroes").join(&req.hero_name);
        let _ = trim_ogg_files(&hero_dir);
    }

    Ok(crate::library::scan_local_library_inner(&req.library_path))
}

pub fn run_extraction_queue(
    app: AppHandle,
    req: ExtractionRequest,
    cancel_flag: Arc<AtomicBool>,
    run_id: String,
) {
    let total_heroes = req.heroes.len();
    if total_heroes == 0 {
        return;
    }

    let lib_root = PathBuf::from(&req.library_path);
    let _ = fs::create_dir_all(&lib_root);
    let start_all = std::time::Instant::now();

    let plans: Vec<HeroWorkPlan> = req
        .heroes
        .iter()
        .map(|t| build_hero_plan(t, req.trim_audio))
        .collect();
    let queue_total_units: f64 = plans.iter().map(|p| p.total_units).sum::<f64>().max(1.0);
    let queue_total_steps: usize = plans.iter().map(|p| p.total_steps).sum::<usize>().max(1);
    let expected_total_skins: usize = plans.iter().map(|p| p.expected_skins).sum::<usize>().max(1);

    let compute_eta = |completed_units: f64| -> Option<u64> {
        let pct = (completed_units / queue_total_units) * 100.0;
        if pct < 2.0 || completed_units <= 0.0 {
            return None;
        }
        let elapsed = start_all.elapsed().as_secs_f64();
        let remaining = (queue_total_units - completed_units).max(0.0);
        Some(((elapsed * remaining) / completed_units).round() as u64)
    };

    // Single DataTool invocation across ALL selected heroes pays CASC init only once
    let mut args: Vec<String> = vec![
        req.overwatch_path.clone(),
        "extract-unlocks".to_string(),
        req.library_path.clone(),
    ];
    if req.deduplicate_textures {
        args.push("-0".to_string());
    }
    if req.fast_dds_textures {
        args.push("--convert-textures-type=dds".to_string());
    }
    if req.trim_audio {
        args.push("--raw-sound".to_string());
    }

    for target in &req.heroes {
        match &target.skin_names {
            Some(skins) if !skins.is_empty() => {
                for skin in skins {
                    args.push(format!("{}|Skin={}", target.hero_name, skin));
                }
            }
            _ => {
                args.push(format!("{}|Skin=*", target.hero_name));
            }
        }
        if target.include_victory_poses {
            args.push(format!("{}|VictoryPose=*", target.hero_name));
        }
        if target.include_highlight_intros {
            args.push(format!("{}|HighlightIntro=*", target.hero_name));
        }
        if target.include_emotes {
            args.push(format!("{}|Emote=*", target.hero_name));
        }
    }

    let first = &req.heroes[0];
    let _ = app.emit(
        "winton://extract-progress",
        ExtractionProgressEvent {
            run_id: run_id.clone(),
            hero_id: first.hero_id.clone(),
            hero_name: first.hero_name.clone(),
            stage: "extracting".to_string(),
            hero_index: 0,
            total_heroes,
            hero_percent: 2.0,
            overall_percent: 1.0,
            completed_steps: 0,
            total_steps: queue_total_steps,
            status_label: format!(
                "Single-batch extracting {} hero(es){}...",
                total_heroes,
                if req.fast_dds_textures { " (Fast GPU DDS)" } else { "" }
            ),
            eta_seconds: None,
            log_line: Some(format!(
                "Starting single-process DataTool batch for {total_heroes} hero(es)"
            )),
            finished: false,
            error: None,
        },
    );

    let spawn_res = Command::new(&req.datatool_path)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();

    match spawn_res {
        Ok(mut child) => {
            let stderr_handle = child.stderr.take().map(|err_pipe| {
                std::thread::spawn(move || {
                    let r = BufReader::new(err_pipe);
                    r.lines().map_while(Result::ok).collect::<Vec<String>>()
                })
            });

            let mut overall_units = 0.0f64;
            let mut completed_steps = 0usize;
            let mut seen_skins = 0usize;
            let mut seen_clips = 0usize;
            let mut current_skin = String::new();
            let mut current_skin_units = 0.0f64;
            let mut last_status = "Initializing Overwatch 2 CASC (once for whole batch)...".to_string();
            let mut active_idx = 0usize;

            let mut skin_cum_counts = Vec::with_capacity(total_heroes);
            let mut acc = 0usize;
            for p in &plans {
                acc += p.expected_skins;
                skin_cum_counts.push(acc);
            }

            if let Some(stdout) = child.stdout.take() {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    if cancel_flag.load(Ordering::Relaxed) {
                        let _ = child.kill();
                        break;
                    }
                    let trimmed = line.trim().to_string();
                    if trimmed.is_empty() {
                        continue;
                    }

                    if trimmed.contains("[CASC] Initializing") {
                        overall_units = overall_units.max(0.8);
                        completed_steps = completed_steps.max(1);
                        last_status = "Initializing Overwatch 2 CASC (single startup)...".to_string();
                    } else if trimmed.contains("[CASC] Ready") {
                        overall_units = overall_units.max(2.0);
                        completed_steps = completed_steps.max(2);
                        last_status = format!("CASC ready — streaming {total_heroes} hero(es)...");
                    } else if let Some(pose_name) = trimmed.strip_prefix("Extracting pose ") {
                        seen_clips += 1;
                        overall_units = (overall_units + 0.25).min(queue_total_units * 0.92);
                        completed_steps += 1;
                        last_status = format!("Pose #{seen_clips}: {}", pose_name.trim());
                    } else if let Some(emote_name) = trimmed.strip_prefix("Extracting emote ") {
                        seen_clips += 1;
                        overall_units = (overall_units + 0.25).min(queue_total_units * 0.92);
                        completed_steps += 1;
                        last_status = format!("Emote #{seen_clips}: {}", emote_name.trim());
                    } else if let Some(intro_name) = trimmed.strip_prefix("Extracting highlight intro ") {
                        seen_clips += 1;
                        overall_units = (overall_units + 0.25).min(queue_total_units * 0.92);
                        completed_steps += 1;
                        last_status = format!("Highlight Intro #{seen_clips}: {}", intro_name.trim());
                    } else if let Some(skin_name) = trimmed.strip_prefix("Extracting skin ") {
                        if !current_skin.is_empty() && current_skin_units < 3.0 {
                            overall_units = (overall_units + (3.0 - current_skin_units))
                                .min(queue_total_units * 0.92);
                        }
                        seen_skins += 1;
                        current_skin = skin_name.trim().to_string();
                        current_skin_units = 0.0;
                        active_idx = skin_cum_counts
                            .iter()
                            .position(|&c| seen_skins <= c)
                            .unwrap_or(total_heroes - 1);
                        last_status = format!(
                            "{} · Skin {}/{}: {}",
                            req.heroes[active_idx].hero_name,
                            seen_skins,
                            expected_total_skins.max(seen_skins),
                            current_skin
                        );
                    } else if trimmed == "Finding" && !current_skin.is_empty() {
                        let delta = (0.75 - current_skin_units).max(0.0);
                        current_skin_units = 0.75;
                        overall_units = (overall_units + delta).min(queue_total_units * 0.92);
                        completed_steps += 1;
                        last_status = format!(
                            "{} · Skin {}/{}: {} (Finding assets)",
                            req.heroes[active_idx].hero_name,
                            seen_skins,
                            expected_total_skins.max(seen_skins),
                            current_skin
                        );
                    } else if trimmed == "Saving" && !current_skin.is_empty() {
                        let delta = (2.0 - current_skin_units).max(0.0);
                        current_skin_units = 2.0;
                        overall_units = (overall_units + delta).min(queue_total_units * 0.92);
                        completed_steps += 1;
                        last_status = format!(
                            "{} · Skin {}/{}: {} ({})",
                            req.heroes[active_idx].hero_name,
                            seen_skins,
                            expected_total_skins.max(seen_skins),
                            current_skin,
                            if req.fast_dds_textures { "Saving DDS + models" } else { "Saving PNG + models" }
                        );
                    } else if trimmed == "Done" && !current_skin.is_empty() {
                        let delta = (3.0 - current_skin_units).max(0.0);
                        current_skin_units = 3.0;
                        overall_units = (overall_units + delta).min(queue_total_units * 0.92);
                        completed_steps += 1;
                        last_status = format!(
                            "{} · Skin {}/{}: {} (Saved)",
                            req.heroes[active_idx].hero_name,
                            seen_skins,
                            expected_total_skins.max(seen_skins),
                            current_skin
                        );
                    }

                    let pct = ((overall_units / queue_total_units) * 100.0).clamp(1.0, 95.0);
                    let active_hero = &req.heroes[active_idx];
                    let _ = app.emit(
                        "winton://extract-progress",
                        ExtractionProgressEvent {
                            run_id: run_id.clone(),
                            hero_id: active_hero.hero_id.clone(),
                            hero_name: active_hero.hero_name.clone(),
                            stage: "extracting".to_string(),
                            hero_index: active_idx,
                            total_heroes,
                            hero_percent: pct,
                            overall_percent: pct,
                            completed_steps: completed_steps.min(queue_total_steps),
                            total_steps: queue_total_steps,
                            status_label: last_status.clone(),
                            eta_seconds: compute_eta(overall_units),
                            log_line: Some(trimmed),
                            finished: false,
                            error: None,
                        },
                    );
                }
            }

            let status = child.wait();
            let stderr_lines = stderr_handle
                .and_then(|h| h.join().ok())
                .unwrap_or_default();

            if cancel_flag.load(Ordering::Relaxed) {
                let active_hero = &req.heroes[active_idx];
                let _ = app.emit(
                    "winton://extract-progress",
                    ExtractionProgressEvent {
                        run_id,
                        hero_id: active_hero.hero_id.clone(),
                        hero_name: active_hero.hero_name.clone(),
                        stage: "cancelled".to_string(),
                        hero_index: active_idx,
                        total_heroes,
                        hero_percent: 0.0,
                        overall_percent: ((overall_units / queue_total_units) * 100.0).clamp(0.0, 100.0),
                        completed_steps: completed_steps.min(queue_total_steps),
                        total_steps: queue_total_steps,
                        status_label: "Extraction cancelled by user.".to_string(),
                        eta_seconds: None,
                        log_line: Some("Queue cancelled.".to_string()),
                        finished: true,
                        error: None,
                    },
                );
                return;
            }

            if let Ok(exit) = status {
                if !exit.success() {
                    let err_detail = stderr_lines
                        .into_iter()
                        .take(4)
                        .collect::<Vec<_>>()
                        .join(" | ");
                    let last = &req.heroes[total_heroes - 1];
                    let _ = app.emit(
                        "winton://extract-progress",
                        ExtractionProgressEvent {
                            run_id,
                            hero_id: last.hero_id.clone(),
                            hero_name: last.hero_name.clone(),
                            stage: "error".to_string(),
                            hero_index: total_heroes - 1,
                            total_heroes,
                            hero_percent: 100.0,
                            overall_percent: 100.0,
                            completed_steps: queue_total_steps,
                            total_steps: queue_total_steps,
                            status_label: format!("DataTool batch failed (exit {:?})", exit.code()),
                            eta_seconds: None,
                            log_line: if err_detail.is_empty() { None } else { Some(err_detail.clone()) },
                            finished: true,
                            error: Some(if err_detail.is_empty() {
                                "DataTool exited with a non-zero code.".to_string()
                            } else {
                                err_detail
                            }),
                        },
                    );
                    return;
                }
            }

            if req.trim_audio {
                for target in &req.heroes {
                    let hero_dir = lib_root.join("Heroes").join(&target.hero_name);
                    let removed = trim_ogg_files(&hero_dir);
                    if removed > 0 {
                        let _ = app.emit(
                            "winton://extract-progress",
                            ExtractionProgressEvent {
                                run_id: run_id.clone(),
                                hero_id: target.hero_id.clone(),
                                hero_name: target.hero_name.clone(),
                                stage: "cleaning".to_string(),
                                hero_index: total_heroes - 1,
                                total_heroes,
                                hero_percent: 96.0,
                                overall_percent: 96.0,
                                completed_steps: queue_total_steps.saturating_sub(1),
                                total_steps: queue_total_steps,
                                status_label: format!(
                                    "Trimmed {removed} unused .ogg audio files for {}",
                                    target.hero_name
                                ),
                                eta_seconds: Some(1),
                                log_line: Some(format!(
                                    "Trimmed {removed} .ogg files from {}",
                                    target.hero_name
                                )),
                                finished: false,
                                error: None,
                            },
                        );
                    }
                }
            }

            let _ = crate::library::scan_local_library_inner(&req.library_path);
            for (idx, target) in req.heroes.iter().enumerate() {
                let finished = idx + 1 == total_heroes;
                let _ = app.emit(
                    "winton://extract-progress",
                    ExtractionProgressEvent {
                        run_id: run_id.clone(),
                        hero_id: target.hero_id.clone(),
                        hero_name: target.hero_name.clone(),
                        stage: "ready".to_string(),
                        hero_index: idx,
                        total_heroes,
                        hero_percent: 100.0,
                        overall_percent: 100.0,
                        completed_steps: queue_total_steps,
                        total_steps: queue_total_steps,
                        status_label: if finished {
                            format!("All {total_heroes} selected hero(es) extracted and ready.")
                        } else {
                            format!("{} ready!", target.hero_name)
                        },
                        eta_seconds: if finished { Some(0) } else { None },
                        log_line: Some(format!("Completed {}", target.hero_name)),
                        finished,
                        error: None,
                    },
                );
            }
        }
        Err(err) => {
            let last = &req.heroes[total_heroes - 1];
            let _ = app.emit(
                "winton://extract-progress",
                ExtractionProgressEvent {
                    run_id,
                    hero_id: last.hero_id.clone(),
                    hero_name: last.hero_name.clone(),
                    stage: "error".to_string(),
                    hero_index: total_heroes - 1,
                    total_heroes,
                    hero_percent: 100.0,
                    overall_percent: 100.0,
                    completed_steps: queue_total_steps,
                    total_steps: queue_total_steps,
                    status_label: format!("Failed to spawn DataTool: {err}"),
                    eta_seconds: None,
                    log_line: Some(err.to_string()),
                    finished: true,
                    error: Some(err.to_string()),
                },
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovers_live_ow2_catalog_if_installed() {
        let ow = r"C:\Program Files (x86)\Overwatch";
        let dt = r"C:\Users\Penguin\Downloads\toolchain-release\DataTool.exe";
        if !Path::new(ow).exists() || !Path::new(dt).exists() {
            return;
        }
        let lib = std::env::temp_dir().join("winton-catalog-test");
        let heroes = discover_catalog_inner(ow, dt, &lib.to_string_lossy())
            .expect("discover_catalog_inner failed");
        assert!(heroes.len() >= 30, "expected >=30 heroes, got {}", heroes.len());
        let juno = heroes.iter().find(|h| h.name == "Juno").expect("Juno missing");
        assert_eq!(juno.role, "support");
        assert!(!juno.skins.is_empty());
        let winston = heroes.iter().find(|h| h.name == "Winston").expect("Winston missing");
        assert_eq!(winston.role, "tank");
        assert!(!winston.skins.is_empty());
        let _ = fs::remove_dir_all(&lib);
    }
}
