pub mod anim;
pub mod binary;
pub mod bone_util;
pub mod entity;
pub mod material;
pub mod model;

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn parses_real_juno_ow2_assets_if_present() {
        let lib_path = r"C:\Users\Penguin\AppData\Local\Winton\Library";
        if !Path::new(lib_path).exists() {
            return;
        }

        let manifest = crate::library::scan_local_library_inner(lib_path);
        let Some(juno) = manifest.heroes.iter().find(|h| h.id == "juno") else {
            return;
        };
        assert!(!juno.skins.is_empty(), "Juno should have extracted skins");
        assert!(!juno.poses.is_empty(), "Juno should have extracted poses");

        let ow_skin = juno
            .skins
            .iter()
            .find(|s| s.id == "overwatch")
            .unwrap_or(&juno.skins[0]);
        let ent = entity::read_owentity(Path::new(&ow_skin.entity_path)).expect("parse owentity");
        let mdl_path = ent.model_path.expect("model_path");
        let mdl = model::read_owmdl(&mdl_path).expect("parse owmdl");
        assert!(mdl.bones.len() > 200);
        assert!(mdl.meshes.len() > 10);

        let head = mdl
            .bones
            .iter()
            .find(|b| b.name == "Head")
            .expect("Head bone");
        let head_world = glam::Mat4::from_cols_array(&head.inverse_bind_matrix).inverse();
        let head_y = head_world.w_axis.y;
        assert!(head_y > 1.35 && head_y < 1.65, "unexpected Head.y={head_y}");

        let foot_l = mdl
            .bones
            .iter()
            .find(|b| b.name == "Foot_L")
            .expect("Foot_L bone");
        let foot_world = glam::Mat4::from_cols_array(&foot_l.inverse_bind_matrix).inverse();
        let foot_y = foot_world.w_axis.y;
        assert!(foot_y > 0.02 && foot_y < 0.25, "unexpected Foot_L.y={foot_y}");

        let mut min_y = f32::INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        for m in &mdl.meshes {
            for p in &m.positions {
                min_y = min_y.min(p[1]);
                max_y = max_y.max(p[1]);
            }
        }
        assert!(max_y > 1.3 && max_y < 2.2, "unexpected height max_y={max_y}");
        assert!(min_y > -0.5 && min_y < 0.5, "unexpected min_y={min_y}");

        if let Some(look_path) = ent.model_look_path {
            let mat = material::read_owmat(&look_path).expect("parse owmat look");
            match mat {
                material::OWMATFile::ModelLook(map) => {
                    assert!(!map.is_empty());
                    let matched_meshes = mdl
                        .meshes
                        .iter()
                        .filter(|m| map.contains_key(&m.material_key))
                        .count();
                    let matless_meshes = mdl.meshes.len().saturating_sub(matched_meshes);
                    assert!(
                        matched_meshes >= 10,
                        "expected >=10 matched meshes in ModelLook, got {matched_meshes}"
                    );
                    assert!(
                        matless_meshes >= 1,
                        "expected >=1 matless variant submesh in raw .owmdl, got {matless_meshes}"
                    );
                }
                material::OWMATFile::Material(_) => {}
            }
        }

        if let Some(heroic) = juno
            .poses
            .iter()
            .find(|p| p.name.eq_ignore_ascii_case("Heroic"))
            .or_else(|| juno.poses.first())
        {
            let clip = anim::read_owanimclip(Path::new(&heroic.clip_path))
                .expect("parse owanimclip");
            assert!(clip.bones.len() > 150);
        }
    }

    #[test]
    fn parses_dva_ow1_and_ow2_models_if_present() {
        let lib_path = r"C:\Users\Penguin\AppData\Local\Winton\Library";
        let dva_root = Path::new(lib_path).join("Heroes").join("D.Va").join("Skin").join("Overwatch");
        if !dva_root.exists() {
            return;
        }

        let manifest = crate::library::scan_local_library_inner(lib_path);
        let dva = manifest
            .heroes
            .iter()
            .find(|h| h.name.eq_ignore_ascii_case("D.Va"))
            .expect("D.Va discovered in library");

        for skin_name in ["Overwatch", "Overwatch Classic"] {
            let skin = dva
                .skins
                .iter()
                .find(|s| s.name == skin_name)
                .unwrap_or_else(|| panic!("Missing D.Va {skin_name} skin entry"));
            let variant_tuples: Vec<(&str, bool)> = skin
                .variants
                .iter()
                .map(|v| (v.id.as_str(), v.omit_cockpit))
                .collect();
            assert_eq!(
                variant_tuples,
                vec![("pilot", false), ("mech", true), ("mech-cockpit", false)],
                "Unexpected variants for D.Va {skin_name}"
            );

            let pilot_ep = Path::new(&skin.variants[0].entity_path);
            let mech_ep = Path::new(&skin.variants[1].entity_path);
            let pilot_ent = entity::read_owentity(pilot_ep).expect("parse pilot entity");
            let mech_ent = entity::read_owentity(mech_ep).expect("parse mech entity");

            let pilot_mdl = model::read_owmdl(
                pilot_ent.model_path.as_ref().expect("pilot model_path"),
            )
            .expect("parse pilot owmdl");
            let mech_mdl = model::read_owmdl(
                mech_ent.model_path.as_ref().expect("mech model_path"),
            )
            .expect("parse mech owmdl");

            assert!(pilot_mdl.bones.len() > 200, "D.Va Pilot bone count too low");
            assert!(!pilot_mdl.meshes.is_empty(), "D.Va Pilot should have meshes");
            assert!(!pilot_ent.children.is_empty(), "D.Va Pilot should have Light Gun child");
            let child_ent_path = pilot_ent.children[0]
                .entity_path
                .as_ref()
                .expect("child gun entity_path");
            let child_ent = entity::read_owentity(child_ent_path)
                .expect("parse child gun owentity");
            let child_mdl_path = child_ent
                .model_path
                .as_ref()
                .expect("child gun model_path");
            let child_mdl = model::read_owmdl(child_mdl_path).expect("parse child gun owmdl");
            assert!(!child_mdl.meshes.is_empty(), "D.Va Light Gun child should have meshes");

            assert!(mech_mdl.bones.len() > 100, "D.Va Mech bone count too low");
            assert!(!mech_mdl.meshes.is_empty(), "D.Va Mech should have meshes");

            let pilot_look = pilot_ent
                .model_look_path
                .as_ref()
                .or(pilot_mdl.material_path.as_ref())
                .expect("pilot look_path");
            let mech_look = mech_ent
                .model_look_path
                .as_ref()
                .or(mech_mdl.material_path.as_ref())
                .expect("mech look_path");

            let pilot_mats = match material::read_owmat(pilot_look).expect("pilot owmat") {
                material::OWMATFile::ModelLook(m) => m,
                _ => panic!("Expected ModelLook for pilot"),
            };
            let mech_mats = match material::read_owmat(mech_look).expect("mech owmat") {
                material::OWMATFile::ModelLook(m) => m,
                _ => panic!("Expected ModelLook for mech"),
            };

            let pilot_non_decal_guids: std::collections::HashSet<&str> = pilot_mats
                .values()
                .filter(|m| m.shader != 34)
                .map(|m| m.guid.as_str())
                .collect();
            let cockpit_mesh_count = mech_mdl
                .meshes
                .iter()
                .filter(|mesh| {
                    mech_mats
                        .get(&mesh.material_key)
                        .map(|m| pilot_non_decal_guids.contains(m.guid.as_str()))
                        .unwrap_or(false)
                })
                .count();
            assert!(
                cockpit_mesh_count > 0,
                "D.Va {skin_name} MEKA-2025 should share non-decal cockpit torso meshes with Pilot"
            );
        }

        let heroic = dva
            .poses
            .iter()
            .find(|p| p.name.eq_ignore_ascii_case("Heroic"))
            .expect("D.Va Heroic pose entry");
        assert!(!heroic.pose_dir.is_empty(), "D.Va Heroic pose_dir must be populated");
        let clip_count = walkdir::WalkDir::new(&heroic.pose_dir)
            .into_iter()
            .flatten()
            .filter(|e| e.path().extension().and_then(|x| x.to_str()) == Some("owanimclip"))
            .count();
        assert!(
            clip_count >= 2,
            "D.Va Heroic pose_dir should contain rig-specific clips (found {clip_count})"
        );
    }
}
