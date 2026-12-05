use byteorder::{LittleEndian, ReadBytesExt};
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};

pub struct BinReader<'a> {
    cursor: Cursor<&'a [u8]>,
    pub root_dir: PathBuf,
}

impl<'a> BinReader<'a> {
    pub fn new(bytes: &'a [u8], file_path: &Path) -> Self {
        let root_dir = file_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .to_path_buf();
        Self {
            cursor: Cursor::new(bytes),
            root_dir,
        }
    }

    pub fn read_u8(&mut self) -> Result<u8, String> {
        self.cursor
            .read_u8()
            .map_err(|e| format!("Unexpected EOF reading u8: {e}"))
    }

    pub fn read_i8(&mut self) -> Result<i8, String> {
        self.cursor
            .read_i8()
            .map_err(|e| format!("Unexpected EOF reading i8: {e}"))
    }

    pub fn read_u16(&mut self) -> Result<u16, String> {
        self.cursor
            .read_u16::<LittleEndian>()
            .map_err(|e| format!("Unexpected EOF reading u16: {e}"))
    }

    pub fn read_i16(&mut self) -> Result<i16, String> {
        self.cursor
            .read_i16::<LittleEndian>()
            .map_err(|e| format!("Unexpected EOF reading i16: {e}"))
    }

    pub fn read_u32(&mut self) -> Result<u32, String> {
        self.cursor
            .read_u32::<LittleEndian>()
            .map_err(|e| format!("Unexpected EOF reading u32: {e}"))
    }

    pub fn read_i32(&mut self) -> Result<i32, String> {
        self.cursor
            .read_i32::<LittleEndian>()
            .map_err(|e| format!("Unexpected EOF reading i32: {e}"))
    }

    pub fn read_u64(&mut self) -> Result<u64, String> {
        self.cursor
            .read_u64::<LittleEndian>()
            .map_err(|e| format!("Unexpected EOF reading u64: {e}"))
    }

    pub fn read_f32(&mut self) -> Result<f32, String> {
        self.cursor
            .read_f32::<LittleEndian>()
            .map_err(|e| format!("Unexpected EOF reading f32: {e}"))
    }

    pub fn read_vec2(&mut self) -> Result<[f32; 2], String> {
        Ok([self.read_f32()?, self.read_f32()?])
    }

    pub fn read_vec3(&mut self) -> Result<[f32; 3], String> {
        Ok([self.read_f32()?, self.read_f32()?, self.read_f32()?])
    }

    pub fn read_vec4(&mut self) -> Result<[f32; 4], String> {
        Ok([
            self.read_f32()?,
            self.read_f32()?,
            self.read_f32()?,
            self.read_f32()?,
        ])
    }

    pub fn read_bytes(&mut self, len: usize) -> Result<Vec<u8>, String> {
        let mut buf = vec![0u8; len];
        self.cursor
            .read_exact(&mut buf)
            .map_err(|e| format!("Unexpected EOF reading {len} bytes: {e}"))?;
        Ok(buf)
    }

    /// Matches io_scene_owm BinaryUtil.readString:
    /// lb1 = u8; if lb1 > 128 { lb2 = u8; len = (lb1 % 128) + lb2 * 128 } else { len = lb1 }
    /// "null" returns None.
    pub fn read_ow_string(&mut self) -> Result<Option<String>, String> {
        let lb1 = self.read_u8()? as usize;
        let lb2 = if lb1 > 128 {
            self.read_u8()? as usize
        } else {
            0
        };
        let len = (lb1 % 128) + (lb2 * 128);
        if len == 0 {
            return Ok(Some(String::new()));
        }
        let bytes = self.read_bytes(len)?;
        let s = String::from_utf8_lossy(&bytes).to_string();
        if s == "null" {
            Ok(None)
        } else {
            Ok(Some(s))
        }
    }

    pub fn read_ow_string_or_empty(&mut self) -> Result<String, String> {
        Ok(self.read_ow_string()?.unwrap_or_default())
    }
}

pub fn normalize_separators(raw: &str) -> String {
    raw.replace('\\', "/").replace('/', std::path::MAIN_SEPARATOR_STR)
}

pub fn clean_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push(comp);
                }
            }
            _ => out.push(comp),
        }
    }
    out
}

pub fn resolve_rel_path(base_dir: &Path, raw_rel: &str) -> PathBuf {
    let norm = normalize_separators(raw_rel);
    let p = Path::new(&norm);
    if p.is_absolute() {
        clean_path(p)
    } else {
        clean_path(&base_dir.join(p))
    }
}
