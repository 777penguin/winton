use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime};
use sysinfo::System;

const AES_URL: &str = "https://fortnite-api.com/v2/aes";
const USMAP_PRIMARY_URL: &str = "https://export-service.dillyapis.com/v1/mappings";
const USMAP_FALLBACK_URL: &str = "https://api.fortniteapi.com/v1/mappings";
const COSMETICS_BR_URL: &str = "https://fortnite-api.com/v2/cosmetics/br";

const AES_MAX_AGE_SECS: u64 = 6 * 3600;
const COSMETICS_MAX_AGE_SECS: u64 = 24 * 3600;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FortniteStatus {
    pub found: bool,
    pub path: Option<String>,
    pub paks_path: Option<String>,
    pub build_info: Option<String>,
    pub game_running: bool,
    pub cli_found: bool,
    pub cli_path: Option<String>,
    pub usmap_found: bool,
    pub usmap_path: Option<String>,
    pub aes_ready: bool,
    pub aes_key_count: usize,
    pub enabled: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FortniteStyleOption {
    pub id: String,
    pub name: String,
    pub channel: String,
    pub tag: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FortniteCatalogOutfit {
    pub id: String,
    pub name: String,
    pub description: String,
    pub rarity: String,
    pub set_name: Option<String>,
    pub icon_url: Option<String>,
    pub styles: Vec<FortniteStyleOption>,
    pub extracted: bool,
    pub manifest_path: Option<String>,
}

#[derive(Debug, Clone)]
pub struct AesKeySet {
    pub main_key: String,
    pub dynamic_keys: Vec<(String, String)>,
}

pub fn ue_cache_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Winton")
        .join("ue-cache")
}

pub fn is_fortnite_or_anticheat_running() -> bool {
    let mut sys = System::new_all();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes().values().any(|p| {
        let name = p.name().to_string_lossy().to_ascii_lowercase();
        name.contains("fortniteclient")
            || name.contains("fortnitelauncher")
            || name.contains("easyanticheat")
            || name.contains("beservice")
    })
}

fn is_file_stale(path: &Path, max_age_secs: u64) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return true;
    };
    let Ok(modified) = meta.modified() else {
        return true;
    };
    SystemTime::now()
        .duration_since(modified)
        .map(|d| d > Duration::from_secs(max_age_secs))
        .unwrap_or(true)
}

fn build_http_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(45))
        .user_agent("Winton/0.1")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))
}

pub fn normalize_fortnite_paths(raw: &str) -> Option<(PathBuf, PathBuf)> {
    let p = PathBuf::from(raw.trim());
    if !p.exists() {
        return None;
    }

    let paks_candidates = [
        p.clone(),
        p.join("Paks"),
        p.join("Content").join("Paks"),
        p.join("FortniteGame").join("Content").join("Paks"),
    ];

    for paks in paks_candidates {
        if has_pak_or_ucas(&paks) {
            let root = paks
                .parent()
                .and_then(|c| c.parent())
                .and_then(|fg| fg.parent())
                .map(|r| r.to_path_buf())
                .unwrap_or_else(|| p.clone());
            return Some((root, paks));
        }
    }
    None
}

fn has_pak_or_ucas(dir: &Path) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().any(|e| {
        e.path()
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("pak") || ext.eq_ignore_ascii_case("ucas"))
            .unwrap_or(false)
    })
}

fn scan_epic_launcher_fortnite() -> Option<(PathBuf, PathBuf, Option<String>)> {
    let program_data = std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".into());
    let manifests_dir = PathBuf::from(program_data)
        .join("Epic")
        .join("EpicGamesLauncher")
        .join("Data")
        .join("Manifests");
    if let Ok(entries) = fs::read_dir(&manifests_dir) {
        for ent in entries.flatten() {
            let p = ent.path();
            if p.extension().and_then(|e| e.to_str()) != Some("item") {
                continue;
            }
            let Ok(text) = fs::read_to_string(&p) else {
                continue;
            };
            let Ok(val) =
                serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}'))
            else {
                continue;
            };
            let app_name = val
                .get("AppName")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            let display = val
                .get("DisplayName")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if app_name.eq_ignore_ascii_case("Fortnite") || display.eq_ignore_ascii_case("Fortnite")
            {
                if let Some(loc) = val.get("InstallLocation").and_then(|v| v.as_str()) {
                    if let Some((root, paks)) = normalize_fortnite_paths(loc) {
                        let ver = val
                            .get("AppVersionString")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        return Some((root, paks, ver));
                    }
                }
            }
        }
    }

    for cand in [
        r"C:\Program Files\Epic Games\Fortnite",
        r"D:\Program Files\Epic Games\Fortnite",
        r"D:\Epic Games\Fortnite",
        r"E:\Epic Games\Fortnite",
    ] {
        if let Some((root, paks)) = normalize_fortnite_paths(cand) {
            return Some((root, paks, None));
        }
    }
    None
}

pub fn resolve_ue_cli_path(custom: Option<&str>) -> Option<PathBuf> {
    if let Some(raw) = custom.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(raw);
        if p.is_file() {
            return Some(p);
        }
    }
    let local = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    let candidates = [
        local.join("Winton").join("Tools").join("WintonUECli").join("CUE4Parse.CLI.exe"),
        local.join("Winton").join("Tools").join("WintonUECli").join("cue4parse.exe"),
        local.join("Winton").join("Tools").join("CUE4ParseCLI").join("cue4parse.exe"),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

fn is_valid_usmap(path: &Path) -> bool {
    let Ok(mut f) = fs::File::open(path) else {
        return false;
    };
    use std::io::Read;
    let mut magic = [0u8; 2];
    f.read_exact(&mut magic).is_ok() && magic == [0xC4, 0x30]
}

pub fn resolve_usmap_path(custom: Option<&str>, sync_if_missing: bool) -> Option<PathBuf> {
    if let Some(raw) = custom.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(raw);
        if p.is_file() && is_valid_usmap(&p) {
            return Some(p);
        }
    }
    let cached = ue_cache_dir().join("fortnite.usmap");
    if cached.is_file() && is_valid_usmap(&cached) && !sync_if_missing {
        return Some(cached);
    }
    if sync_if_missing {
        let _ = download_usmap(&cached);
    }
    if cached.is_file() && is_valid_usmap(&cached) {
        Some(cached)
    } else {
        None
    }
}

fn download_usmap(dest: &Path) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create ue-cache dir: {e}"))?;
    }
    let client = build_http_client()?;
    for url in [USMAP_PRIMARY_URL, USMAP_FALLBACK_URL] {
        let Ok(resp) = client.get(url).send() else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(bytes) = resp.bytes() else {
            continue;
        };
        if bytes.len() > 1024 && bytes[0] == 0xC4 && bytes[1] == 0x30 {
            fs::write(dest, &bytes).map_err(|e| format!("Failed to write usmap: {e}"))?;
            return Ok(());
        }
        // Some mapping APIs return JSON array of [{ "url": "..." }]
        if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&bytes) {
            let nested_url = json
                .as_array()
                .and_then(|arr| arr.first())
                .and_then(|item| item.get("url"))
                .and_then(|u| u.as_str())
                .or_else(|| json.get("url").and_then(|u| u.as_str()));
            if let Some(dl_url) = nested_url {
                if let Ok(dl_resp) = client.get(dl_url).send() {
                    if let Ok(dl_bytes) = dl_resp.bytes() {
                        if dl_bytes.len() > 1024 && dl_bytes[0] == 0xC4 && dl_bytes[1] == 0x30 {
                            fs::write(dest, &dl_bytes)
                                .map_err(|e| format!("Failed to write usmap: {e}"))?;
                            return Ok(());
                        }
                    }
                }
            }
        }
    }
    Err("Failed to download valid fortnite.usmap mappings".to_string())
}

pub fn load_aes_keys(force_sync: bool) -> Result<AesKeySet, String> {
    let cache_path = ue_cache_dir().join("aes.json");
    if force_sync || is_file_stale(&cache_path, AES_MAX_AGE_SECS) {
        if let Some(parent) = cache_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(client) = build_http_client() {
            if let Ok(resp) = client.get(AES_URL).send() {
                if resp.status().is_success() {
                    if let Ok(text) = resp.text() {
                        let _ = fs::write(&cache_path, text);
                    }
                }
            }
        }
    }

    let raw = fs::read_to_string(&cache_path)
        .map_err(|e| format!("AES cache missing at {}: {e}", cache_path.display()))?;
    let val: serde_json::Value = serde_json::from_str(raw.trim_start_matches('\u{feff}'))
        .map_err(|e| format!("Invalid aes.json: {e}"))?;
    let data = val.get("data").unwrap_or(&val);
    let main_key = data
        .get("mainKey")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "AES JSON missing data.mainKey".to_string())?
        .to_string();

    let mut dynamic_keys = Vec::new();
    if let Some(arr) = data.get("dynamicKeys").and_then(|v| v.as_array()) {
        for item in arr {
            let guid = item
                .get("pakGuid")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .unwrap_or_default();
            let key = item
                .get("key")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .unwrap_or_default();
            if !guid.is_empty() && !key.is_empty() {
                dynamic_keys.push((guid.to_string(), key.to_string()));
            }
        }
    }

    Ok(AesKeySet {
        main_key,
        dynamic_keys,
    })
}

pub fn detect_fortnite_status_inner(
    fortnite_path: Option<&str>,
    ue_cli_path: Option<&str>,
    usmap_path: Option<&str>,
    fortnite_enabled: bool,
    sync_metadata: bool,
) -> FortniteStatus {
    let game_running = is_fortnite_or_anticheat_running();

    let (found, root_path, paks_path, build_info) =
        if let Some(raw) = fortnite_path.map(str::trim).filter(|s| !s.is_empty()) {
            match normalize_fortnite_paths(raw) {
                Some((root, paks)) => (true, Some(root), Some(paks), None),
                None => (false, Some(PathBuf::from(raw)), None, None),
            }
        } else if let Some((root, paks, ver)) = scan_epic_launcher_fortnite() {
            (true, Some(root), Some(paks), ver)
        } else {
            (false, None, None, None)
        };

    let resolved_cli = resolve_ue_cli_path(ue_cli_path);
    let resolved_usmap = if sync_metadata {
        let cached = ue_cache_dir().join("fortnite.usmap");
        let _ = download_usmap(&cached);
        resolve_usmap_path(usmap_path, false)
    } else {
        resolve_usmap_path(usmap_path, false)
    };

    let aes_res = load_aes_keys(sync_metadata);
    let (aes_ready, aes_key_count) = match &aes_res {
        Ok(keys) => (true, 1 + keys.dynamic_keys.len()),
        Err(_) => (false, 0),
    };

    let cli_found = resolved_cli.is_some();
    let usmap_found = resolved_usmap.is_some();

    let message = if !found {
        "Fortnite installation not detected. Select your Fortnite or Paks folder.".to_string()
    } else if game_running {
        "Fortnite or Anti-Cheat is running; close it before extracting assets.".to_string()
    } else if !cli_found {
        "Fortnite found, but CUE4Parse.CLI.exe was not found.".to_string()
    } else if !usmap_found {
        "Fortnite found, but fortnite.usmap mappings are missing (sync metadata to download)."
            .to_string()
    } else if !aes_ready {
        "Fortnite found, but AES keys are not cached yet (sync metadata to download).".to_string()
    } else {
        format!("Fortnite UE5 ready ({aes_key_count} AES keys).")
    };

    FortniteStatus {
        found,
        path: root_path.map(|p| p.to_string_lossy().to_string()),
        paks_path: paks_path.map(|p| p.to_string_lossy().to_string()),
        build_info,
        game_running,
        cli_found,
        cli_path: resolved_cli.map(|p| p.to_string_lossy().to_string()),
        usmap_found,
        usmap_path: resolved_usmap.map(|p| p.to_string_lossy().to_string()),
        aes_ready,
        aes_key_count,
        enabled: fortnite_enabled,
        message,
    }
}

/// Converts an Unreal virtual asset path (`/Game/...`, `/BRCosmetics/...`, `/<Plugin>/...`)
/// into a container path or wildcard pattern suitable for `CUE4Parse.CLI -c`.
pub fn virtual_path_to_container_pattern(asset_path: &str) -> Option<String> {
    let trimmed = asset_path.trim();
    if trimmed.is_empty() || !trimmed.starts_with('/') {
        return None;
    }

    let without_obj = match (trimmed.rfind('/'), trimmed.rfind('.')) {
        (Some(slash), Some(dot)) if dot > slash => &trimmed[..dot],
        _ => trimmed,
    };
    let clean = without_obj.trim_start_matches('/');
    let (mount, rest) = clean.split_once('/')?;
    if rest.is_empty() {
        return None;
    }

    if mount.eq_ignore_ascii_case("Game") {
        Some(format!("FortniteGame/Content/{rest}.uasset"))
    } else if mount.eq_ignore_ascii_case("BRCosmetics") {
        Some(format!(
            "FortniteGame/Plugins/GameFeatures/BRCosmetics/Content/{rest}.uasset"
        ))
    } else {
        Some(format!("*/{mount}/Content/{rest}.uasset"))
    }
}

pub fn virtual_path_wildcard_fallback(asset_path: &str) -> Option<String> {
    let trimmed = asset_path.trim();
    let without_obj = match (trimmed.rfind('/'), trimmed.rfind('.')) {
        (Some(slash), Some(dot)) if dot > slash => &trimmed[..dot],
        _ => trimmed,
    };
    let clean = without_obj.trim_start_matches('/');
    let (_, rest) = clean.split_once('/')?;
    if rest.is_empty() {
        None
    } else {
        Some(format!("*{rest}.uasset"))
    }
}

pub fn run_cue4parse_pkg_list(
    cli_path: &Path,
    paks_dir: &Path,
    out_dir: &Path,
    usmap_path: &Path,
    aes: &AesKeySet,
    patterns: &[String],
    extra_args: &[&str],
) -> Result<(), String> {
    if patterns.is_empty() {
        return Ok(());
    }
    fs::create_dir_all(out_dir)
        .map_err(|e| format!("Failed to create CUE4Parse out dir: {e}"))?;
    let pkg_list_path = out_dir.join("_pkg_list.txt");
    let mut unique: Vec<String> = Vec::with_capacity(patterns.len());
    let mut seen = HashSet::new();
    for p in patterns {
        if seen.insert(p.to_ascii_lowercase()) {
            unique.push(p.clone());
        }
    }
    fs::write(&pkg_list_path, unique.join("\n"))
        .map_err(|e| format!("Failed to write package list: {e}"))?;

    run_cue4parse_raw(
        cli_path,
        paks_dir,
        out_dir,
        usmap_path,
        aes,
        &["-c", &pkg_list_path.to_string_lossy()],
        extra_args,
    )
}

pub fn run_cue4parse_pattern(
    cli_path: &Path,
    paks_dir: &Path,
    out_dir: &Path,
    usmap_path: &Path,
    aes: &AesKeySet,
    pattern: &str,
    extra_args: &[&str],
) -> Result<(), String> {
    fs::create_dir_all(out_dir)
        .map_err(|e| format!("Failed to create CUE4Parse out dir: {e}"))?;
    run_cue4parse_raw(
        cli_path,
        paks_dir,
        out_dir,
        usmap_path,
        aes,
        &["-p", pattern],
        extra_args,
    )
}

fn run_cue4parse_raw(
    cli_path: &Path,
    paks_dir: &Path,
    out_dir: &Path,
    usmap_path: &Path,
    aes: &AesKeySet,
    filter_args: &[&str],
    extra_args: &[&str],
) -> Result<(), String> {
    let mut cmd = Command::new(cli_path);
    cmd.arg("-i")
        .arg(paks_dir)
        .arg("-o")
        .arg(out_dir)
        .arg("-m")
        .arg(usmap_path)
        .arg("-g")
        .arg("GAME_UE6_0")
        .arg("-k")
        .arg(&aes.main_key);

    for (guid, key) in &aes.dynamic_keys {
        cmd.arg("-k").arg(format!("{guid}:{key}"));
    }

    for arg in filter_args {
        cmd.arg(arg);
    }
    for arg in extra_args {
        cmd.arg(arg);
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to execute CUE4Parse.CLI: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        return Err(format!(
            "CUE4Parse.CLI failed ({}): {}\n{}",
            output.status,
            stderr.trim(),
            stdout.trim()
        ));
    }
    Ok(())
}

#[derive(Deserialize)]
struct CosmeticsApiResponse {
    data: Vec<CosmeticBrItem>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CosmeticBrItem {
    id: String,
    name: Option<String>,
    description: Option<String>,
    #[serde(rename = "type")]
    item_type: Option<CosmeticTypeValue>,
    rarity: Option<CosmeticTypeValue>,
    set: Option<CosmeticSetInfo>,
    images: Option<CosmeticImages>,
    variants: Option<Vec<CosmeticVariantGroup>>,
}

#[derive(Deserialize)]
struct CosmeticTypeValue {
    value: Option<String>,
    #[serde(rename = "displayValue")]
    display_value: Option<String>,
}

#[derive(Deserialize)]
struct CosmeticSetInfo {
    value: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CosmeticImages {
    icon: Option<String>,
    small_icon: Option<String>,
}

#[derive(Deserialize)]
struct CosmeticVariantGroup {
    channel: Option<String>,
    options: Option<Vec<CosmeticVariantOption>>,
}

#[derive(Deserialize)]
struct CosmeticVariantOption {
    tag: Option<String>,
    name: Option<String>,
}

pub fn discover_fortnite_catalog_inner(
    library_path: &str,
    force_refresh: bool,
) -> Result<Vec<FortniteCatalogOutfit>, String> {
    let cache_path = ue_cache_dir().join("cosmetics_br.json");
    if force_refresh || is_file_stale(&cache_path, COSMETICS_MAX_AGE_SECS) {
        if let Some(parent) = cache_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create ue-cache dir: {e}"))?;
        }
        let client = build_http_client()?;
        let resp = client
            .get(COSMETICS_BR_URL)
            .send()
            .map_err(|e| format!("Failed to fetch Fortnite cosmetics: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!(
                "Fortnite cosmetics API returned HTTP {}",
                resp.status()
            ));
        }
        let text = resp
            .text()
            .map_err(|e| format!("Failed to read Fortnite cosmetics body: {e}"))?;
        fs::write(&cache_path, text)
            .map_err(|e| format!("Failed to write cosmetics cache: {e}"))?;
    }

    let raw = fs::read_to_string(&cache_path)
        .map_err(|e| format!("Failed to read cosmetics_br.json: {e}"))?;
    let parsed: CosmeticsApiResponse = serde_json::from_str(raw.trim_start_matches('\u{feff}'))
        .map_err(|e| format!("Failed to parse cosmetics_br.json: {e}"))?;

    let extracted_by_id = index_extracted_outfit_manifests(Path::new(library_path));

    let mut outfits = Vec::new();
    for item in parsed.data {
        let is_outfit = item
            .item_type
            .as_ref()
            .and_then(|t| t.value.as_deref())
            .map(|v| v.eq_ignore_ascii_case("outfit"))
            .unwrap_or(false);
        if !is_outfit {
            continue;
        }

        let name = item.name.unwrap_or_else(|| item.id.clone());
        let description = item.description.unwrap_or_default();
        let rarity = item
            .rarity
            .and_then(|r| r.display_value.or(r.value))
            .unwrap_or_else(|| "Common".to_string());
        let set_name = item.set.and_then(|s| s.value).filter(|s| !s.is_empty());
        let icon_url = item.images.and_then(|img| img.icon.or(img.small_icon));

        let mut styles = Vec::new();
        if let Some(groups) = item.variants {
            for grp in groups {
                let channel = grp.channel.unwrap_or_else(|| "Style".to_string());
                for opt in grp.options.unwrap_or_default() {
                    let tag = opt.tag.unwrap_or_default();
                    let opt_name = opt.name.unwrap_or_else(|| tag.clone());
                    let id = if tag.is_empty() {
                        opt_name.to_ascii_lowercase()
                    } else {
                        tag.clone()
                    };
                    styles.push(FortniteStyleOption {
                        id,
                        name: opt_name,
                        channel: channel.clone(),
                        tag,
                    });
                }
            }
        }

        let manifest_path = extracted_by_id.get(&item.id.to_ascii_lowercase()).cloned();
        outfits.push(FortniteCatalogOutfit {
            id: item.id,
            name,
            description,
            rarity,
            set_name,
            icon_url,
            styles,
            extracted: manifest_path.is_some(),
            manifest_path,
        });
    }

    outfits.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(outfits)
}

fn index_extracted_outfit_manifests(library_root: &Path) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let outfits_dir = library_root.join("Fortnite").join("Outfits");
    let Ok(entries) = fs::read_dir(&outfits_dir) else {
        return map;
    };
    for ent in entries.flatten() {
        if !ent.path().is_dir() {
            continue;
        }
        let mf = ent.path().join("outfit.fnmanifest.json");
        if !mf.is_file() {
            continue;
        }
        if let Ok(text) = fs::read_to_string(&mf) {
            if let Ok(val) =
                serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}'))
            {
                if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                    map.insert(id.to_ascii_lowercase(), mf.to_string_lossy().to_string());
                }
            }
        }
    }
    map
}
