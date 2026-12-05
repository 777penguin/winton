use serde::{Deserialize, Serialize};
use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;
use sysinfo::System;

pub const DATATOOL_GITHUB_URL: &str = "https://github.com/overtools/OWLib/releases";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverwatchCheckResult {
    pub found: bool,
    pub path: Option<String>,
    pub build_info: Option<String>,
    pub game_running: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataToolCheckResult {
    pub found: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub github_url: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DependencyStatus {
    pub overwatch: OverwatchCheckResult,
    pub datatool: DataToolCheckResult,
    pub all_ready: bool,
}

pub fn is_overwatch_running() -> bool {
    let mut sys = System::new_all();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes().values().any(|p| {
        let name = p.name().to_string_lossy().to_lowercase();
        name == "overwatch.exe" || name == "overwatch"
    })
}

pub fn validate_overwatch_dir(path_str: &str) -> OverwatchCheckResult {
    let root = Path::new(path_str.trim());
    let running = is_overwatch_running();

    if !root.exists() {
        return OverwatchCheckResult {
            found: false,
            path: Some(path_str.to_string()),
            build_info: None,
            game_running: running,
            message: "Selected folder does not exist.".to_string(),
        };
    }

    // Users sometimes select "_retail_" directly; normalize up if needed.
    let normalized = if root.file_name().and_then(|n| n.to_str()) == Some("_retail_") {
        root.parent().unwrap_or(root).to_path_buf()
    } else {
        root.to_path_buf()
    };

    let build_info_path = normalized.join(".build.info");
    let retail_dir = normalized.join("_retail_");
    let data_dir = normalized.join("data");

    if build_info_path.exists() && (retail_dir.exists() || data_dir.exists()) {
        let version_line = std::fs::read_to_string(&build_info_path)
            .ok()
            .and_then(|raw| raw.lines().nth(1).map(|s| s.to_string()))
            .and_then(|line| line.split('|').nth(12).map(|s| s.trim().to_string()))
            .filter(|s| !s.is_empty());

        return OverwatchCheckResult {
            found: true,
            path: Some(normalized.to_string_lossy().to_string()),
            build_info: version_line,
            game_running: running,
            message: if running {
                "Overwatch 2 detected, but Overwatch.exe is currently running (close it before extracting)."
                    .to_string()
            } else {
                "Valid Overwatch 2 installation detected.".to_string()
            },
        };
    }

    OverwatchCheckResult {
        found: false,
        path: Some(path_str.to_string()),
        build_info: None,
        game_running: running,
        message: "Missing .build.info or game data folders. Point to the main Overwatch folder."
            .to_string(),
    }
}

pub fn validate_datatool_exe(path_str: &str) -> DataToolCheckResult {
    let exe = Path::new(path_str.trim());
    if !exe.exists() || !exe.is_file() {
        return DataToolCheckResult {
            found: false,
            path: Some(path_str.to_string()),
            version: None,
            github_url: DATATOOL_GITHUB_URL.to_string(),
            message: "DataTool.exe not found at that location.".to_string(),
        };
    }

    let output = Command::new(exe).arg("--help").output();
    match output {
        Ok(out) => {
            let combined = format!(
                "{}\n{}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            );
            let version_line = combined
                .lines()
                .find(|l| l.contains("DataTool v"))
                .map(|l| l.replace("[Core]", "").trim().to_string());

            let looks_valid = version_line.is_some()
                || combined.contains("Usage: DataTool")
                || combined.contains("extract-unlocks");

            if looks_valid {
                DataToolCheckResult {
                    found: true,
                    path: Some(exe.to_string_lossy().to_string()),
                    version: version_line.or_else(|| Some("DataTool CLI".to_string())),
                    github_url: DATATOOL_GITHUB_URL.to_string(),
                    message: "DataTool verified and ready.".to_string(),
                }
            } else {
                DataToolCheckResult {
                    found: false,
                    path: Some(path_str.to_string()),
                    version: None,
                    github_url: DATATOOL_GITHUB_URL.to_string(),
                    message: "Selected executable did not respond like OverTools DataTool."
                        .to_string(),
                }
            }
        }
        Err(err) => DataToolCheckResult {
            found: false,
            path: Some(path_str.to_string()),
            version: None,
            github_url: DATATOOL_GITHUB_URL.to_string(),
            message: format!("Failed to execute DataTool: {err}"),
        },
    }
}

pub fn auto_detect_overwatch(saved_path: Option<&str>) -> OverwatchCheckResult {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = saved_path {
        candidates.push(PathBuf::from(p));
    }

    candidates.extend([
        PathBuf::from(r"C:\Program Files (x86)\Overwatch"),
        PathBuf::from(r"C:\Program Files\Overwatch"),
        PathBuf::from(r"D:\Overwatch"),
        PathBuf::from(r"D:\Games\Overwatch"),
        PathBuf::from(r"C:\Games\Overwatch"),
        PathBuf::from(r"E:\Overwatch"),
        PathBuf::from(r"C:\Program Files (x86)\Steam\steamapps\common\Overwatch"),
        PathBuf::from(r"D:\SteamLibrary\steamapps\common\Overwatch"),
    ]);

    for candidate in candidates {
        if candidate.exists() {
            let res = validate_overwatch_dir(&candidate.to_string_lossy());
            if res.found {
                return res;
            }
        }
    }

    OverwatchCheckResult {
        found: false,
        path: saved_path.map(|s| s.to_string()),
        build_info: None,
        game_running: is_overwatch_running(),
        message: "Overwatch 2 installation was not auto-detected. Browse to your Overwatch folder."
            .to_string(),
    }
}

pub fn auto_detect_datatool(saved_path: Option<&str>) -> DataToolCheckResult {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = saved_path {
        candidates.push(PathBuf::from(p));
    }

    if let Some(home) = dirs::home_dir() {
        candidates.push(home.join("Downloads").join("toolchain-release").join("DataTool.exe"));
        candidates.push(home.join("Downloads").join("DataTool").join("DataTool.exe"));
        candidates.push(home.join("Desktop").join("DataTool").join("DataTool.exe"));
    }

    if let Ok(path_var) = env::var("PATH") {
        for dir in env::split_paths(&path_var) {
            candidates.push(dir.join("DataTool.exe"));
        }
    }

    candidates.extend([
        PathBuf::from(r"C:\Tools\DataTool\DataTool.exe"),
        PathBuf::from(r"C:\DataTool\DataTool.exe"),
    ]);

    for candidate in candidates {
        if candidate.exists() {
            let res = validate_datatool_exe(&candidate.to_string_lossy());
            if res.found {
                return res;
            }
        }
    }

    DataToolCheckResult {
        found: false,
        path: saved_path.map(|s| s.to_string()),
        version: None,
        github_url: DATATOOL_GITHUB_URL.to_string(),
        message: "DataTool.exe was not found automatically. Download it from GitHub or locate it."
            .to_string(),
    }
}

pub fn detect_all_dependencies(
    saved_ow: Option<&str>,
    saved_dt: Option<&str>,
) -> DependencyStatus {
    let overwatch = auto_detect_overwatch(saved_ow);
    let datatool = auto_detect_datatool(saved_dt);
    let all_ready = overwatch.found && datatool.found;
    DependencyStatus {
        overwatch,
        datatool,
        all_ready,
    }
}
