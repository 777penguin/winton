mod bundle;
mod config;
mod datatool;
mod deps;
mod hardware;
mod library;
mod owm;
mod server;
mod ue5;

use config::{load_config_inner, save_config_inner, WintonConfig};
use datatool::{
    discover_catalog_inner, extract_single_unlock_inner, run_extraction_queue, CatalogHero,
    ExtractionRequest, SingleUnlockRequest,
};
use deps::{
    auto_detect_datatool, auto_detect_overwatch, detect_all_dependencies, validate_datatool_exe,
    validate_overwatch_dir, DataToolCheckResult, DependencyStatus, OverwatchCheckResult,
};
use hardware::{collect_hardware_info, HardwareInfo};
use library::{scan_local_library_inner, LocalLibraryManifest};
use ue5::cli::{
    detect_fortnite_status_inner, discover_fortnite_catalog_inner, FortniteCatalogOutfit,
    FortniteStatus,
};
use ue5::{extract_fortnite_outfit_inner, FortniteExtractRequest};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

struct ExtractionState {
    cancel_flag: Mutex<Option<Arc<AtomicBool>>>,
}

struct AssetServerInfo {
    url: String,
}

#[tauri::command]
fn load_config() -> WintonConfig {
    load_config_inner()
}

#[tauri::command]
fn save_config(config: WintonConfig) -> Result<(), String> {
    save_config_inner(&config)
}

#[tauri::command]
async fn get_hardware_info(library_path: Option<String>) -> Result<HardwareInfo, String> {
    tokio::task::spawn_blocking(move || collect_hardware_info(library_path.as_deref()))
        .await
        .map_err(|e| format!("Hardware scan failed: {e}"))
}

#[tauri::command]
async fn detect_dependencies(
    overwatch_path: Option<String>,
    datatool_path: Option<String>,
) -> Result<DependencyStatus, String> {
    tokio::task::spawn_blocking(move || {
        detect_all_dependencies(overwatch_path.as_deref(), datatool_path.as_deref())
    })
    .await
    .map_err(|e| format!("Dependency detection failed: {e}"))
}

#[tauri::command]
async fn validate_overwatch_path(path: String) -> Result<OverwatchCheckResult, String> {
    tokio::task::spawn_blocking(move || {
        if path.trim().is_empty() {
            auto_detect_overwatch(None)
        } else {
            validate_overwatch_dir(&path)
        }
    })
    .await
    .map_err(|e| format!("Overwatch validation failed: {e}"))
}

#[tauri::command]
async fn validate_datatool_path(path: String) -> Result<DataToolCheckResult, String> {
    tokio::task::spawn_blocking(move || {
        if path.trim().is_empty() {
            auto_detect_datatool(None)
        } else {
            validate_datatool_exe(&path)
        }
    })
    .await
    .map_err(|e| format!("DataTool validation failed: {e}"))
}

#[tauri::command]
async fn discover_catalog(
    overwatch_path: String,
    datatool_path: String,
    library_path: String,
) -> Result<Vec<CatalogHero>, String> {
    tokio::task::spawn_blocking(move || {
        discover_catalog_inner(&overwatch_path, &datatool_path, &library_path)
    })
    .await
    .map_err(|e| format!("Catalog discovery failed: {e}"))?
}

#[tauri::command]
async fn start_extraction_queue(
    app: AppHandle,
    state: State<'_, ExtractionState>,
    request: ExtractionRequest,
) -> Result<String, String> {
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut guard = state
            .cancel_flag
            .lock()
            .map_err(|_| "Lock error".to_string())?;
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::Relaxed);
        }
        *guard = Some(cancel_flag.clone());
    }

    let run_id = Uuid::new_v4().to_string();
    let run_id_ret = run_id.clone();

    tokio::task::spawn_blocking(move || {
        run_extraction_queue(app, request, cancel_flag, run_id);
    });

    Ok(run_id_ret)
}

#[tauri::command]
fn cancel_extraction(state: State<'_, ExtractionState>) -> Result<(), String> {
    let guard = state
        .cancel_flag
        .lock()
        .map_err(|_| "Lock error".to_string())?;
    if let Some(flag) = guard.as_ref() {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn get_asset_server_url(state: State<'_, AssetServerInfo>) -> String {
    state.url.clone()
}

#[tauri::command]
async fn scan_local_library(library_path: String) -> Result<LocalLibraryManifest, String> {
    tokio::task::spawn_blocking(move || scan_local_library_inner(&library_path))
        .await
        .map_err(|e| format!("Library scan failed: {e}"))
}

#[tauri::command]
async fn extract_single_unlock(req: SingleUnlockRequest) -> Result<LocalLibraryManifest, String> {
    tokio::task::spawn_blocking(move || extract_single_unlock_inner(req))
        .await
        .map_err(|e| format!("Single unlock extraction failed: {e}"))?
}

#[tauri::command]
async fn detect_fortnite_status(
    fortnite_path: Option<String>,
    ue_cli_path: Option<String>,
    usmap_path: Option<String>,
    fortnite_enabled: bool,
    sync_metadata: Option<bool>,
) -> Result<FortniteStatus, String> {
    tokio::task::spawn_blocking(move || {
        detect_fortnite_status_inner(
            fortnite_path.as_deref(),
            ue_cli_path.as_deref(),
            usmap_path.as_deref(),
            fortnite_enabled,
            sync_metadata.unwrap_or(false),
        )
    })
    .await
    .map_err(|e| format!("Fortnite status check failed: {e}"))
}

#[tauri::command]
async fn sync_fortnite_metadata(
    fortnite_path: Option<String>,
    ue_cli_path: Option<String>,
    usmap_path: Option<String>,
    fortnite_enabled: bool,
) -> Result<FortniteStatus, String> {
    tokio::task::spawn_blocking(move || {
        detect_fortnite_status_inner(
            fortnite_path.as_deref(),
            ue_cli_path.as_deref(),
            usmap_path.as_deref(),
            fortnite_enabled,
            true,
        )
    })
    .await
    .map_err(|e| format!("Fortnite metadata sync failed: {e}"))
}

#[tauri::command]
async fn discover_fortnite_catalog(
    library_path: String,
    force_refresh: Option<bool>,
) -> Result<Vec<FortniteCatalogOutfit>, String> {
    tokio::task::spawn_blocking(move || {
        discover_fortnite_catalog_inner(&library_path, force_refresh.unwrap_or(false))
    })
    .await
    .map_err(|e| format!("Fortnite catalog discovery failed: {e}"))?
}

#[tauri::command]
async fn extract_fortnite_outfit(
    req: FortniteExtractRequest,
) -> Result<LocalLibraryManifest, String> {
    let library_path = req.library_path.clone();
    tokio::task::spawn_blocking(move || {
        extract_fortnite_outfit_inner(req)?;
        Ok::<LocalLibraryManifest, String>(scan_local_library_inner(&library_path))
    })
    .await
    .map_err(|e| format!("Fortnite outfit extraction failed: {e}"))?
}

#[tauri::command]
fn default_captures_dir() -> String {
    let dir = dirs::picture_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("Winton");
    let _ = std::fs::create_dir_all(&dir);
    dir.to_string_lossy().to_string()
}

#[tauri::command]
fn default_scenes_dir() -> String {
    let dir = dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("Winton")
        .join("Scenes");
    let _ = std::fs::create_dir_all(&dir);
    dir.to_string_lossy().to_string()
}

#[tauri::command]
fn save_scene_file(path: String, json: String) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Scene file path is empty".to_string());
    }
    let out = std::path::PathBuf::from(trimmed);
    if let Some(parent) = out.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create scene folder: {e}"))?;
    }
    std::fs::write(&out, json.as_bytes())
        .map_err(|e| format!("Failed to write scene file: {e}"))?;
    Ok(out.to_string_lossy().to_string())
}

#[tauri::command]
fn read_scene_file(path: String) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Scene file path is empty".to_string());
    }
    std::fs::read_to_string(trimmed).map_err(|e| format!("Failed to read scene file: {e}"))
}

fn percent_decode_header(input: &str) -> Result<String, String> {
    let raw = input.as_bytes();
    let mut out = Vec::with_capacity(raw.len());
    let mut i = 0;
    while i < raw.len() {
        if raw[i] == b'%' {
            if i + 2 >= raw.len() {
                return Err("Malformed percent escape in x-winton-path header".to_string());
            }
            let hex = std::str::from_utf8(&raw[i + 1..i + 3])
                .map_err(|_| "Invalid UTF-8 in x-winton-path header".to_string())?;
            let byte = u8::from_str_radix(hex, 16)
                .map_err(|_| "Invalid hex escape in x-winton-path header".to_string())?;
            out.push(byte);
            i += 3;
        } else {
            out.push(raw[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "Decoded capture path is not valid UTF-8".to_string())
}

#[tauri::command]
fn save_capture_image(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let raw_path = request
        .headers()
        .get("x-winton-path")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| "Missing x-winton-path capture header".to_string())?;
    let decoded = percent_decode_header(raw_path)?;
    let trimmed = decoded.trim();
    if trimmed.is_empty() {
        return Err("Capture output path is empty".to_string());
    }
    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(raw) => raw.as_slice(),
        tauri::ipc::InvokeBody::Json(_) => {
            return Err("Expected binary payload for capture image".to_string());
        }
    };
    if bytes.is_empty() {
        return Err("Capture image buffer is empty".to_string());
    }
    let out = std::path::PathBuf::from(trimmed);
    if let Some(parent) = out.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create capture folder: {e}"))?;
    }
    std::fs::write(&out, bytes)
        .map_err(|e| format!("Failed to write capture image: {e}"))?;
    Ok(out.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(ExtractionState {
            cancel_flag: Mutex::new(None),
        })
        .setup(|app| {
            let url = server::spawn_asset_server();
            app.manage(AssetServerInfo { url });
            if load_config_inner().video.fullscreen {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.set_fullscreen(true);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_config,
            save_config,
            get_hardware_info,
            detect_dependencies,
            validate_overwatch_path,
            validate_datatool_path,
            discover_catalog,
            start_extraction_queue,
            cancel_extraction,
            get_asset_server_url,
            scan_local_library,
            extract_single_unlock,
            detect_fortnite_status,
            sync_fortnite_metadata,
            discover_fortnite_catalog,
            extract_fortnite_outfit,
            default_captures_dir,
            save_capture_image,
            default_scenes_dir,
            save_scene_file,
            read_scene_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Winton");
}
