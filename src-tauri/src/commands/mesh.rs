use std::{
    fs::File,
    io::{BufReader, BufWriter, Write},
    path::Path,
};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeshAsset {
    pub name: String,
    pub format: String,
    pub vertices: Vec<[f32; 3]>,
    pub indices: Vec<u32>,
}

fn load_obj(path: &Path) -> Result<MeshAsset, String> {
    let (models, _) = tobj::load_obj(path, &tobj::LoadOptions { triangulate: true, single_index: true, ..Default::default() })
        .map_err(|error| format!("OBJ import failed: {error}"))?;
    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    for model in models {
        let base = vertices.len() as u32;
        for position in model.mesh.positions.chunks_exact(3) {
            vertices.push([position[0], position[1], position[2]]);
        }
        indices.extend(model.mesh.indices.into_iter().map(|index| base + index));
    }
    if vertices.is_empty() {
        return Err("The OBJ file contains no mesh vertices.".into());
    }
    Ok(MeshAsset {
        name: path.file_stem().and_then(|name| name.to_str()).unwrap_or("Imported OBJ").to_string(),
        format: "obj".into(),
        vertices,
        indices,
    })
}

fn load_stl(path: &Path) -> Result<MeshAsset, String> {
    let file = File::open(path).map_err(|error| format!("Could not open STL file: {error}"))?;
    let mesh = stl_io::read_stl(&mut BufReader::new(file))
        .map_err(|error| format!("STL import failed: {error}"))?;
    let vertices = mesh.vertices.iter().map(|v| [v[0], v[1], v[2]]).collect::<Vec<_>>();
    let indices = mesh.faces.iter().flat_map(|face| face.vertices.iter().map(|index| *index as u32)).collect::<Vec<_>>();
    if vertices.is_empty() || indices.is_empty() {
        return Err("The STL file contains no triangle mesh.".into());
    }
    Ok(MeshAsset {
        name: path.file_stem().and_then(|name| name.to_str()).unwrap_or("Imported STL").to_string(),
        format: "stl".into(),
        vertices,
        indices,
    })
}

fn load_gltf(path: &Path) -> Result<MeshAsset, String> {
    let (document, buffers, _) = gltf::import(path)
        .map_err(|error| format!("glTF/GLB import failed: {error}"))?;
    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    for mesh in document.meshes() {
        for primitive in mesh.primitives() {
            if primitive.mode() != gltf::mesh::Mode::Triangles { continue; }
            let reader = primitive.reader(|buffer| Some(&buffers[buffer.index()].0));
            let Some(positions) = reader.read_positions() else { continue };
            let base = vertices.len() as u32;
            vertices.extend(positions.map(|position| [position[0], position[1], position[2]]));
            if let Some(mesh_indices) = reader.read_indices() {
                indices.extend(mesh_indices.into_u32().map(|index| base + index));
            } else {
                let count = vertices.len() as u32 - base;
                indices.extend(base..base + count);
            }
        }
    }
    if vertices.is_empty() {
        return Err("The glTF/GLB file contains no supported triangle mesh primitives.".into());
    }
    Ok(MeshAsset {
        name: path.file_stem().and_then(|name| name.to_str()).unwrap_or("Imported glTF").to_string(),
        format: "glb".into(),
        vertices,
        indices,
    })
}

#[tauri::command]
pub fn import_mesh(path: String) -> Result<MeshAsset, String> {
    let source = Path::new(&path);
    let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
    match extension.as_str() {
        "obj" => load_obj(source),
        "stl" => load_stl(source),
        "glb" | "gltf" => load_gltf(source),
        _ => Err(format!("Unsupported 3D format: .{extension}. Supported formats are OBJ, GLB, glTF and STL.")),
    }
}

#[tauri::command]
pub fn export_mesh(
    path: String,
    vertices: Vec<[f32; 3]>,
    indices: Vec<u32>,
) -> Result<(), String> {
    if vertices.is_empty() {
        return Err("There is no geometry to export.".into());
    }
    let target = Path::new(&path);
    let extension = target.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
    match extension.as_str() {
        "obj" => {
            let file = File::create(target).map_err(|error| format!("Could not create OBJ file: {error}"))?;
            let mut writer = BufWriter::new(file);
            for vertex in &vertices {
                writeln!(writer, "v {} {} {}", vertex[0], vertex[1], vertex[2]).map_err(|error| error.to_string())?;
            }
            let faces = if indices.is_empty() {
                (0..vertices.len() as u32).collect::<Vec<_>>()
            } else {
                indices
            };
            for triangle in faces.chunks_exact(3) {
                let a = triangle[0] as usize + 1;
                let b = triangle[1] as usize + 1;
                let c = triangle[2] as usize + 1;
                if a > vertices.len() || b > vertices.len() || c > vertices.len() {
                    return Err("Mesh index references a vertex outside the geometry.".into());
                }
                writeln!(writer, "f {a} {b} {c}").map_err(|error| error.to_string())?;
            }
            writer.flush().map_err(|error| error.to_string())
        }
        "stl" => {
            let faces = if indices.is_empty() {
                (0..vertices.len() as u32).collect::<Vec<_>>()
            } else {
                indices
            };
            let triangles = faces.chunks_exact(3).map(|face| {
                let a = face[0] as usize;
                let b = face[1] as usize;
                let c = face[2] as usize;
                if a >= vertices.len() || b >= vertices.len() || c >= vertices.len() {
                    return Err("Mesh index references a vertex outside the geometry.".to_string());
                }
                Ok(stl_io::Triangle {
                    normal: stl_io::Normal::new([0.0, 0.0, 0.0]),
                    vertices: [
                        stl_io::Vertex::new(vertices[a]),
                        stl_io::Vertex::new(vertices[b]),
                        stl_io::Vertex::new(vertices[c]),
                    ],
                })
            }).collect::<Result<Vec<_>, String>>()?;
            let file = File::create(target).map_err(|error| format!("Could not create STL file: {error}"))?;
            stl_io::write_stl(&mut BufWriter::new(file), triangles.iter())
                .map_err(|error| format!("STL export failed: {error}"))
        }
        _ => Err("Rust mesh export supports OBJ and STL. Use the built-in glTF exporter for GLB.".into()),
    }
}

#[tauri::command]
pub fn write_binary_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
    std::fs::write(&path, bytes).map_err(|error| format!("Could not write binary asset: {error}"))
}
