use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VideoSettings {
    pub fullscreen: bool,
    pub resolution_scale: f32,
    pub antialias: bool,
    pub tone_mapping: String,
    pub exposure: f32,
    pub env_intensity: f32,
    pub show_grid: bool,
    pub show_pedestal: bool,
    pub animated_background: bool,
}

impl Default for VideoSettings {
    fn default() -> Self {
        Self {
            fullscreen: false,
            resolution_scale: 1.0,
            antialias: true,
            tone_mapping: "aces".to_string(),
            exposure: 1.05,
            env_intensity: 0.85,
            show_grid: true,
            show_pedestal: true,
            animated_background: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ControlSettings {
    pub orbit_speed: f32,
    pub zoom_speed: f32,
    pub pan_speed: f32,
    pub enable_damping: bool,
    pub damping_factor: f32,
    pub invert_zoom: bool,
    pub navigation_preset: String,
}

impl Default for ControlSettings {
    fn default() -> Self {
        Self {
            orbit_speed: 1.0,
            zoom_speed: 1.0,
            pan_speed: 1.0,
            enable_damping: true,
            damping_factor: 0.06,
            invert_zoom: false,
            navigation_preset: "winton".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExportSettings {
    pub format: String,
    pub quality: u32,
    pub resolution: String,
    pub transparent_bg: bool,
    pub output_dir: String,
    pub filename_template: String,
}

impl Default for ExportSettings {
    fn default() -> Self {
        Self {
            format: "png".to_string(),
            quality: 95,
            resolution: "4k".to_string(),
            transparent_bg: false,
            output_dir: String::new(),
            filename_template: "{hero}_{skin}_{pose}_{timestamp}".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct WintonConfig {
    pub overwatch_path: Option<String>,
    pub datatool_path: Option<String>,
    pub fortnite_path: Option<String>,
    pub ue_cli_path: Option<String>,
    pub fortnite_usmap_path: Option<String>,
    pub fortnite_enabled: bool,
    pub library_path: String,
    pub setup_completed: bool,
    pub startup_screen: String,
    pub theme_id: String,
    pub custom_accent: String,
    pub deduplicate_textures: bool,
    pub trim_audio: bool,
    pub fast_dds_textures: bool,
    pub video: VideoSettings,
    pub controls: ControlSettings,
    pub export: ExportSettings,
}

impl Default for WintonConfig {
    fn default() -> Self {
        let default_lib = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Winton")
            .join("Library");

        Self {
            overwatch_path: None,
            datatool_path: None,
            fortnite_path: None,
            ue_cli_path: None,
            fortnite_usmap_path: None,
            fortnite_enabled: false,
            library_path: default_lib.to_string_lossy().to_string(),
            setup_completed: false,
            startup_screen: "studio".to_string(),
            theme_id: "obsidian-silver".to_string(),
            custom_accent: "#e4e4e7".to_string(),
            deduplicate_textures: true,
            trim_audio: true,
            fast_dds_textures: true,
            video: VideoSettings::default(),
            controls: ControlSettings::default(),
            export: ExportSettings::default(),
        }
    }
}

pub fn config_file_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Winton")
        .join("config.json")
}

pub fn load_config_inner() -> WintonConfig {
    let path = config_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(parsed) = serde_json::from_str::<WintonConfig>(&raw) {
            return parsed;
        }
    }
    WintonConfig::default()
}

pub fn save_config_inner(config: &WintonConfig) -> Result<(), String> {
    let path = config_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write config: {e}"))?;
    Ok(())
}
