use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalModelVariant {
    pub id: String,
    pub label: String,
    pub entity_path: String,
    pub include_children: bool,
    pub omit_cockpit: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalSkinEntry {
    pub id: String,
    pub name: String,
    pub category: String,
    pub is_mythic: bool,
    pub variant_name: Option<String>,
    pub icon_url: Option<String>,
    pub entity_path: String,
    pub variants: Vec<LocalModelVariant>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPoseEntry {
    pub id: String,
    pub name: String,
    pub category: String,
    pub kind: String, // "victory_pose" | "emote"
    pub clip_path: String,
    pub pose_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalHeroEntry {
    pub id: String,
    pub name: String,
    pub role: String,
    pub game: String,
    pub skins: Vec<LocalSkinEntry>,
    pub poses: Vec<LocalPoseEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalLibraryManifest {
    pub library_path: String,
    pub heroes: Vec<LocalHeroEntry>,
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

fn infer_role(hero_name: &str) -> &'static str {
    match hero_name.to_lowercase().as_str() {
        "d.va" | "doomfist" | "hazard" | "junker queen" | "mauga" | "orisa" | "ramattra"
        | "reinhardt" | "roadhog" | "sigma" | "winston" | "wrecking ball" | "zarya"
        | "domina" => "tank",
        "ana" | "baptiste" | "brigitte" | "illari" | "juno" | "kiriko" | "lifeweaver"
        | "lúcio" | "lucio" | "mercy" | "moira" | "zenyatta" => "support",
        _ => "damage",
    }
}

fn resolve_skin_entities(
    hero_name: &str,
    entities_dir: &Path,
) -> Option<(PathBuf, Vec<LocalModelVariant>)> {
    let gp3p = entities_dir.join("Gameplay3P").join("Gameplay3P.owentity");
    if hero_name.eq_ignore_ascii_case("D.Va") {
        let mut mech = entities_dir.join("MEKA-2025").join("MEKA-2025.owentity");
        if !mech.exists() {
            if let Ok(entries) = fs::read_dir(entities_dir) {
                for ent in entries.flatten() {
                    let name = ent.file_name().to_string_lossy().to_string();
                    if name.to_uppercase().contains("MEKA") {
                        let cand = ent.path().join(format!("{name}.owentity"));
                        if cand.exists() {
                            mech = cand;
                            break;
                        }
                    }
                }
            }
        }

        let mut variants = Vec::new();
        if gp3p.exists() {
            variants.push(LocalModelVariant {
                id: "pilot".to_string(),
                label: "Pilot".to_string(),
                entity_path: gp3p.to_string_lossy().to_string(),
                include_children: true,
                omit_cockpit: false,
            });
        }
        if mech.exists() {
            let mech_str = mech.to_string_lossy().to_string();
            variants.push(LocalModelVariant {
                id: "mech".to_string(),
                label: "Mech".to_string(),
                entity_path: mech_str.clone(),
                include_children: true,
                omit_cockpit: true,
            });
            variants.push(LocalModelVariant {
                id: "mech-cockpit".to_string(),
                label: "Mech + Cockpit".to_string(),
                entity_path: mech_str,
                include_children: true,
                omit_cockpit: false,
            });
        }

        let primary = if gp3p.exists() {
            gp3p
        } else if mech.exists() {
            mech
        } else {
            return None;
        };
        return Some((primary, variants));
    }

    if gp3p.exists() {
        return Some((gp3p, Vec::new()));
    }
    None
}

fn find_best_owanimclip(pose_dir: &Path) -> Option<PathBuf> {
    let anim_root = pose_dir.join("Animations");
    let search_root = if anim_root.exists() {
        anim_root
    } else {
        pose_dir.to_path_buf()
    };
    if !search_root.exists() {
        return None;
    }

    let mut primary: Vec<(u64, PathBuf)> = Vec::new();
    let mut fallback: Vec<(u64, PathBuf)> = Vec::new();

    for entry in WalkDir::new(&search_root).into_iter().flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("owanimclip"))
            .unwrap_or(false)
        {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            let rel = path
                .parent()
                .and_then(|p| p.strip_prefix(&search_root).ok())
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_default();

            if rel == "0" || rel.starts_with("0/") || rel == "16" || rel.starts_with("16/") {
                primary.push((size, path.to_path_buf()));
            } else {
                fallback.push((size, path.to_path_buf()));
            }
        }
    }

    let mut list = if !primary.is_empty() { primary } else { fallback };
    list.sort_by(|a, b| b.0.cmp(&a.0));
    list.into_iter().next().map(|(_, p)| p)
}

fn scan_poses(hero_dir: &Path, folder_name: &str, kind: &str) -> Vec<LocalPoseEntry> {
    let mut poses = Vec::new();
    let root = hero_dir.join(folder_name);
    if !root.exists() {
        return poses;
    }

    if let Ok(cats) = fs::read_dir(&root) {
        for cat in cats.flatten() {
            if !cat.path().is_dir() {
                continue;
            }
            let cat_name = cat.file_name().to_string_lossy().replace('_', ":");
            if let Ok(items) = fs::read_dir(cat.path()) {
                for item in items.flatten() {
                    if !item.path().is_dir() {
                        continue;
                    }
                    let pose_name = item.file_name().to_string_lossy().to_string();
                    if let Some(clip) = find_best_owanimclip(&item.path()) {
                        poses.push(LocalPoseEntry {
                            id: slugify(&format!("{kind}-{pose_name}")),
                            name: pose_name,
                            category: cat_name.clone(),
                            kind: kind.to_string(),
                            clip_path: clip.to_string_lossy().to_string(),
                            pose_dir: item.path().to_string_lossy().to_string(),
                        });
                    }
                }
            }
        }
    }

    poses.sort_by(|a, b| {
        if a.name.eq_ignore_ascii_case("Heroic") {
            std::cmp::Ordering::Less
        } else if b.name.eq_ignore_ascii_case("Heroic") {
            std::cmp::Ordering::Greater
        } else {
            a.name.cmp(&b.name)
        }
    });
    poses
}

pub fn scan_local_library_inner(library_path: &str) -> LocalLibraryManifest {
    let root = Path::new(library_path);
    let heroes_root = root.join("Heroes");
    let mut heroes = Vec::new();

    if let Ok(hero_dirs) = fs::read_dir(&heroes_root) {
        for hero_entry in hero_dirs.flatten() {
            if !hero_entry.path().is_dir() {
                continue;
            }
            let hero_name = hero_entry.file_name().to_string_lossy().to_string();
            let skin_root = hero_entry.path().join("Skin");
            let mut skins = Vec::new();

            if let Ok(cats) = fs::read_dir(&skin_root) {
                for cat in cats.flatten() {
                    if !cat.path().is_dir() {
                        continue;
                    }
                    let cat_name = cat.file_name().to_string_lossy().replace('_', ":");
                    if let Ok(skin_dirs) = fs::read_dir(cat.path()) {
                        for skin_dir in skin_dirs.flatten() {
                            if !skin_dir.path().is_dir() {
                                continue;
                            }
                            let skin_name = skin_dir.file_name().to_string_lossy().to_string();
                            let direct_entities = skin_dir.path().join("Entities");
                            if direct_entities.exists() {
                                if let Some((ent_path, model_variants)) =
                                    resolve_skin_entities(&hero_name, &direct_entities)
                                {
                                    skins.push(LocalSkinEntry {
                                        id: slugify(&skin_name),
                                        name: skin_name,
                                        category: cat_name.clone(),
                                        is_mythic: false,
                                        variant_name: None,
                                        icon_url: None,
                                        entity_path: ent_path.to_string_lossy().to_string(),
                                        variants: model_variants,
                                    });
                                }
                            } else if let Ok(variants) = fs::read_dir(skin_dir.path()) {
                                for var_entry in variants.flatten() {
                                    if !var_entry.path().is_dir() {
                                        continue;
                                    }
                                    let var_name =
                                        var_entry.file_name().to_string_lossy().to_string();
                                    if matches!(
                                        var_name.as_str(),
                                        "Models" | "Effects" | "GUI" | "Sound"
                                    ) {
                                        continue;
                                    }
                                    let var_entities = var_entry.path().join("Entities");
                                    if let Some((ent_path, model_variants)) =
                                        resolve_skin_entities(&hero_name, &var_entities)
                                    {
                                        skins.push(LocalSkinEntry {
                                            id: slugify(&format!("{skin_name}-{var_name}")),
                                            name: format!("{skin_name} ({var_name})"),
                                            category: "Mythic".to_string(),
                                            is_mythic: true,
                                            variant_name: Some(var_name),
                                            icon_url: None,
                                            entity_path: ent_path.to_string_lossy().to_string(),
                                            variants: model_variants,
                                        });
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
            }

            skins.sort_by(|a, b| {
                if a.id == "overwatch" {
                    std::cmp::Ordering::Less
                } else if b.id == "overwatch" {
                    std::cmp::Ordering::Greater
                } else {
                    a.name.cmp(&b.name)
                }
            });

            if !skins.is_empty() {
                let mut poses = scan_poses(&hero_entry.path(), "VictoryPose", "victory_pose");
                poses.extend(scan_poses(&hero_entry.path(), "HighlightIntro", "highlight_intro"));
                poses.extend(scan_poses(&hero_entry.path(), "Emote", "emote"));
                heroes.push(LocalHeroEntry {
                    id: slugify(&hero_name),
                    name: hero_name.clone(),
                    role: infer_role(&hero_name).to_string(),
                    game: "ow2".to_string(),
                    skins,
                    poses,
                });
            }
        }
    }

    for outfit in crate::ue5::scan_fortnite_library_outfits(root) {
        let mut variants = Vec::with_capacity(outfit.styles.len());
        let has_default = outfit.styles.iter().any(|s| s.is_default);
        if !outfit.styles.is_empty() && !has_default {
            variants.push(LocalModelVariant {
                id: "default".to_string(),
                label: "Default".to_string(),
                entity_path: outfit.manifest_path.clone(),
                include_children: true,
                omit_cockpit: false,
            });
        }
        for st in &outfit.styles {
            let entity_path = if st.is_default {
                outfit.manifest_path.clone()
            } else {
                format!("{}#{}", outfit.manifest_path, st.id)
            };
            variants.push(LocalModelVariant {
                id: st.id.clone(),
                label: st.label.clone(),
                entity_path,
                include_children: true,
                omit_cockpit: false,
            });
        }

        heroes.push(LocalHeroEntry {
            id: slugify(&outfit.id),
            name: outfit.name.clone(),
            role: "outfit".to_string(),
            game: "fortnite".to_string(),
            skins: vec![LocalSkinEntry {
                id: slugify(&outfit.id),
                name: outfit.name,
                category: outfit.rarity,
                is_mythic: false,
                variant_name: None,
                icon_url: outfit.icon_url,
                entity_path: outfit.manifest_path,
                variants,
            }],
            poses: Vec::new(),
        });
    }

    heroes.sort_by(|a, b| a.name.cmp(&b.name));
    LocalLibraryManifest {
        library_path: library_path.to_string(),
        heroes,
    }
}
