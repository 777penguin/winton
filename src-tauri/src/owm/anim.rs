use crate::owm::binary::BinReader;
use crate::owm::bone_util::get_bone_name;
use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OWAnimKeyframe {
    pub frame: u32,
    pub data: Vec<f32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OWAnimBoneTracks {
    pub name: String,
    pub positions: Vec<OWAnimKeyframe>,
    pub rotations: Vec<OWAnimKeyframe>,
    pub scales: Vec<OWAnimKeyframe>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OWAnimClipData {
    pub fps: f32,
    pub duration: u32,
    pub bones: Vec<OWAnimBoneTracks>,
}

fn read_track(r: &mut BinReader) -> Result<(u32, Vec<OWAnimKeyframe>), String> {
    let track_type = r.read_u32()?;
    let keyframe_count = r.read_u32()? as usize;
    let component_count = r.read_u32()? as usize;

    let mut keyframes = Vec::with_capacity(keyframe_count);
    for _ in 0..keyframe_count {
        let frame = r.read_u32()?;
        let mut data = Vec::with_capacity(component_count);
        for _ in 0..component_count {
            data.push(r.read_f32()?);
        }
        keyframes.push(OWAnimKeyframe { frame, data });
    }
    Ok((track_type, keyframes))
}

pub fn read_owanimclip(path: &Path) -> Result<OWAnimClipData, String> {
    let bytes =
        fs::read(path).map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    let mut r = BinReader::new(&bytes, path);

    let major = r.read_u16()?;
    let minor = r.read_u16()?;
    if major < 2 {
        return Err(format!("Unsupported OW1 .owanimclip v{major}.{minor}"));
    }

    let bone_count = r.read_u32()? as usize;
    let fps = r.read_f32()?;
    let duration = r.read_u32()?;

    let mut bones = Vec::with_capacity(bone_count);
    for _ in 0..bone_count {
        let raw_name = r.read_ow_string_or_empty()?;
        let name = get_bone_name(&raw_name);
        let track_count = r.read_u32()? as usize;

        let mut positions = Vec::new();
        let mut rotations = Vec::new();
        let mut scales = Vec::new();

        for _ in 0..track_count {
            let (t_type, kfs) = read_track(&mut r)?;
            match t_type {
                0 => positions = kfs,
                1 => rotations = kfs,
                2 => scales = kfs,
                _ => {}
            }
        }

        bones.push(OWAnimBoneTracks {
            name,
            positions,
            rotations,
            scales,
        });
    }

    Ok(OWAnimClipData {
        fps: if fps > 0.0 { fps } else { 30.0 },
        duration,
        bones,
    })
}
