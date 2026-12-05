use crate::owm::binary::{clean_path, normalize_separators, BinReader};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct OWEntityChild {
    pub entity_path: Option<PathBuf>,
    pub attachment: Option<String>,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct OWEntityFile {
    pub file_path: PathBuf,
    pub major: u16,
    pub minor: u16,
    pub guid: String,
    pub model_path: Option<PathBuf>,
    pub model_look_path: Option<PathBuf>,
    pub children: Vec<OWEntityChild>,
}

fn build_asset_path(
    ent_root: &Path,
    rel_root: &str,
    folder: &str,
    sub_folder: Option<&str>,
    orig_ext: &str,
    target_ext: &str,
    filename: &str,
) -> PathBuf {
    let clean_name = filename.replace(orig_ext, "");
    let mut p = ent_root.join(normalize_separators(rel_root)).join(folder);
    if let Some(sub) = sub_folder {
        p = p.join(sub);
    }
    p.push(format!("{clean_name}{target_ext}"));
    clean_path(&p)
}

pub fn read_owentity(path: &Path) -> Result<OWEntityFile, String> {
    let bytes =
        fs::read(path).map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    let mut r = BinReader::new(&bytes, path);

    let _magic = r.read_ow_string_or_empty()?;
    let major = r.read_u16()?;
    let minor = r.read_u16()?;
    if major < 2 {
        return Err(format!("Unsupported OW1 .owentity v{major}.{minor}"));
    }

    let guid = r.read_ow_string_or_empty()?;
    let model_guid = r.read_ow_string()?;
    let _effect_guid = r.read_ow_string()?;
    let _idx = r.read_u32()?;
    let _model_idx = r.read_u32()?;
    let _effect_idx = r.read_u32()?;
    let child_count = r.read_i32()?.max(0) as usize;

    let mut raw_children = Vec::with_capacity(child_count);
    for _ in 0..child_count {
        let child_file = r.read_ow_string()?;
        let _hardpoint = r.read_u64()?;
        let _var = r.read_u64()?;
        let _hp_index = r.read_u32()?;
        let _var_index = r.read_u32()?;
        let attachment = r.read_ow_string()?;
        raw_children.push((child_file, attachment));
    }

    let mut model_look_guid: Option<String> = None;
    let mut rel_path = String::from("../..");
    if major >= 2 && minor >= 1 {
        model_look_guid = r.read_ow_string()?;
        if let Some(rp) = r.read_ow_string()? {
            if !rp.is_empty() {
                rel_path = rp;
            }
        }
    }

    let ent_root = path.parent().unwrap_or_else(|| Path::new("."));
    let model_path = model_guid.as_deref().filter(|s| !s.is_empty()).map(|mg| {
        let with_ext = build_asset_path(ent_root, &rel_path, "Models", Some(mg), ".00C", ".owmdl", mg);
        if with_ext.exists() {
            with_ext
        } else {
            let no_ext = mg.replace(".00C", "");
            build_asset_path(ent_root, &rel_path, "Models", Some(&no_ext), ".00C", ".owmdl", mg)
        }
    });

    let model_look_path = model_look_guid
        .as_deref()
        .filter(|s| !s.is_empty())
        .and_then(|ml| {
            model_path.as_ref().and_then(|mp| {
                mp.parent().map(|model_dir| {
                    build_asset_path(model_dir, "", "ModelLooks", None, ".01A", ".owmat", ml)
                })
            })
        });

    let children = raw_children
        .into_iter()
        .map(|(cf, att)| {
            let child_path = cf.as_deref().filter(|s| !s.is_empty()).map(|c| {
                build_asset_path(ent_root, "../..", "Entities", Some(c), "", ".owentity", c)
            });
            OWEntityChild {
                entity_path: child_path,
                attachment: att,
            }
        })
        .collect();

    Ok(OWEntityFile {
        file_path: path.to_path_buf(),
        major,
        minor,
        guid,
        model_path,
        model_look_path,
        children,
    })
}
