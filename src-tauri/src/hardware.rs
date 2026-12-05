use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;
use sysinfo::{Disks, System};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareInfo {
    pub cpu_name: String,
    pub physical_cores: usize,
    pub logical_threads: usize,
    pub total_ram_gb: f64,
    pub available_ram_gb: f64,
    pub gpu_name: String,
    pub library_free_gb: f64,
    pub recommended_concurrency: usize,
}

fn detect_windows_gpu() -> String {
    #[cfg(target_os = "windows")]
    {
        let output = Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name",
            ])
            .output();

        if let Ok(out) = output {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                let gpus: Vec<String> = text
                    .lines()
                    .map(|l| l.trim().to_string())
                    .filter(|l| !l.is_empty())
                    .collect();
                if let Some(discrete) = gpus.iter().find(|g| {
                    let lower = g.to_lowercase();
                    lower.contains("nvidia") || lower.contains("rtx") || lower.contains("radeon rx") || lower.contains("arc")
                }) {
                    return discrete.clone();
                }
                if let Some(first) = gpus.into_iter().next() {
                    return first;
                }
            }
        }
    }
    "Dedicated / WebGPU Adapter".to_string()
}

pub fn collect_hardware_info(library_path: Option<&str>) -> HardwareInfo {
    let mut sys = System::new_all();
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let cpu_name = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown CPU".to_string());

    let physical_cores = sys.physical_core_count().unwrap_or(4);
    let logical_threads = sys.cpus().len().max(physical_cores);
    let total_ram_gb = (sys.total_memory() as f64) / 1_073_741_824.0;
    let available_ram_gb = (sys.available_memory() as f64) / 1_073_741_824.0;

    let disks = Disks::new_with_refreshed_list();
    let target_path = library_path
        .map(Path::new)
        .filter(|p| p.exists())
        .unwrap_or_else(|| Path::new("C:\\"));

    let mut best_mount_len = 0usize;
    let mut library_free_gb = 0.0f64;
    let target_norm = target_path.to_string_lossy().to_lowercase();

    for disk in &disks {
        let mount = disk.mount_point().to_string_lossy().to_lowercase();
        if target_norm.starts_with(&mount) && mount.len() >= best_mount_len {
            best_mount_len = mount.len();
            library_free_gb = (disk.available_space() as f64) / 1_073_741_824.0;
        }
    }

    if best_mount_len == 0 {
        if let Some(first_disk) = disks.first() {
            library_free_gb = (first_disk.available_space() as f64) / 1_073_741_824.0;
        }
    }

    let recommended_concurrency = (logical_threads / 2).clamp(2, 16);

    HardwareInfo {
        cpu_name,
        physical_cores,
        logical_threads,
        total_ram_gb: (total_ram_gb * 10.0).round() / 10.0,
        available_ram_gb: (available_ram_gb * 10.0).round() / 10.0,
        gpu_name: detect_windows_gpu(),
        library_free_gb: (library_free_gb * 10.0).round() / 10.0,
        recommended_concurrency,
    }
}
