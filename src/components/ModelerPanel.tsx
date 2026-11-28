import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Grid, OrbitControls, TransformControls } from "@react-three/drei";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

type PrimitiveKind = "cube" | "sphere" | "cylinder" | "plane" | "torus" | "imported";
type TransformMode = "translate" | "rotate" | "scale";
interface ModelObject {
  id: string;
  name: string;
  kind: PrimitiveKind;
  vertices: number[][];
  indices: number[];
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color?: string;
  roughness?: number;
  metalness?: number;
  textureDataUrl?: string;
  normalDataUrl?: string;
  roughnessDataUrl?: string;
}
interface MeshAsset {
  name: string;
  format: string;
  vertices: [number, number, number][];
  indices: number[];
}

function geometryData(kind: Exclude<PrimitiveKind, "imported">): { vertices: number[][]; indices: number[] } {
  const geometry = kind === "cube"
    ? new THREE.BoxGeometry(1, 1, 1)
    : kind === "sphere"
      ? new THREE.SphereGeometry(0.65, 32, 20)
      : kind === "cylinder"
        ? new THREE.CylinderGeometry(0.55, 0.55, 1.2, 32)
        : kind === "torus"
          ? new THREE.TorusGeometry(0.55, 0.2, 20, 48)
          : new THREE.PlaneGeometry(2, 2, 1, 1);
  const position = geometry.getAttribute("position");
  const vertices = Array.from({ length: position.count }, (_, i) => [
    position.getX(i), position.getY(i), position.getZ(i),
  ]);
  const index = geometry.getIndex();
  const indices = index ? Array.from(index.array) : Array.from({ length: vertices.length }, (_, i) => i);
  geometry.dispose();
  return { vertices, indices };
}

function createGeometry(object: ModelObject): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(object.vertices.flat(), 3));
  geometry.setIndex(object.indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function ModelMesh({
  item,
  selected,
  mode,
  onSelect,
  onTransform,
  wireframe,
}: {
  item: ModelObject;
  selected: boolean;
  mode: TransformMode;
  onSelect: () => void;
  onTransform: (position: [number, number, number], rotation: [number, number, number], scale: [number, number, number]) => void;
  wireframe: boolean;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => createGeometry(item), [item.vertices, item.indices]);
  const [maps, setMaps] = useState<{ color: THREE.Texture | null; normal: THREE.Texture | null; roughness: THREE.Texture | null }>({ color: null, normal: null, roughness: null });
  useEffect(() => {
    let active = true;
    const loaded: THREE.Texture[] = [];
    const loader = new THREE.TextureLoader();
    const loadMap = (source?: string, srgb = false) => new Promise<THREE.Texture | null>((resolve) => {
      if (!source) { resolve(null); return; }
      loader.load(source, texture => {
        texture.wrapS = THREE.RepeatWrapping; texture.wrapT = THREE.RepeatWrapping;
        texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        loaded.push(texture); resolve(texture);
      }, undefined, () => resolve(null));
    });
    void Promise.all([loadMap(item.textureDataUrl, true), loadMap(item.normalDataUrl), loadMap(item.roughnessDataUrl)]).then(([color, normal, roughness]) => {
      if (!active) { loaded.forEach(texture => texture.dispose()); return; }
      setMaps({ color, normal, roughness });
    });
    return () => { active = false; loaded.forEach(texture => texture.dispose()); };
  }, [item.textureDataUrl, item.normalDataUrl, item.roughnessDataUrl]);
  const mesh = (
    <mesh
      ref={meshRef}
      geometry={geometry}
      position={item.position}
      rotation={item.rotation}
      scale={item.scale}
      onClick={(event) => { event.stopPropagation(); onSelect(); }}
    >
      <meshStandardMaterial map={maps.color} normalMap={maps.normal} roughnessMap={maps.roughness} color={item.color ?? "#7a8fe0"} metalness={item.metalness ?? 0.28} roughness={item.roughness ?? 0.38} wireframe={wireframe} />
    </mesh>
  );
  if (!selected) return mesh;
  return (
    <TransformControls
      mode={mode}
      onObjectChange={() => {
        const object = meshRef.current;
        if (!object) return;
        onTransform(
          [object.position.x, object.position.y, object.position.z],
          [object.rotation.x, object.rotation.y, object.rotation.z],
          [object.scale.x, object.scale.y, object.scale.z],
        );
      }}
    >
      {mesh}
    </TransformControls>
  );
}

function transformedMeshData(objects: ModelObject[]) {
  const vertices: number[][] = [];
  const indices: number[] = [];
  for (const item of objects) {
    const position = new THREE.Vector3(...item.position);
    const rotation = new THREE.Euler(...item.rotation);
    const scale = new THREE.Vector3(...item.scale);
    const matrix = new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation), scale);
    const offset = vertices.length;
    for (const vertex of item.vertices) {
      const point = new THREE.Vector3(vertex[0], vertex[1], vertex[2]).applyMatrix4(matrix);
      vertices.push([point.x, point.y, point.z]);
    }
    indices.push(...item.indices.map((index) => index + offset));
  }
  return { vertices, indices };
}

function SceneEnvironment({ dataUrl, hdrData }: { dataUrl: string; hdrData?: { width: number; height: number; data: string } }) {
  const { scene } = useThree();
  useEffect(() => {
    if (!dataUrl && !hdrData) return;
    let active=true;let loaded:THREE.Texture|null=null;
    const attach=(texture:THREE.Texture)=>{
      if(!active){texture.dispose();return;}
      texture.mapping=THREE.EquirectangularReflectionMapping;
      texture.colorSpace=hdrData?THREE.LinearSRGBColorSpace:THREE.SRGBColorSpace;
      loaded=texture;scene.environment=texture;scene.background=texture;
    };
    if(hdrData){
      try{
        const binary=atob(hdrData.data),bytes=new Uint8Array(binary.length);
        for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
        if(bytes.byteLength%4!==0||bytes.byteLength/4!==hdrData.width*hdrData.height*4)throw new Error("HDR environment data is corrupt.");
        const pixels=new Float32Array(bytes.buffer);
        const texture=new THREE.DataTexture(pixels,hdrData.width,hdrData.height,THREE.RGBAFormat,THREE.FloatType);
        texture.mapping=THREE.EquirectangularReflectionMapping;texture.colorSpace=THREE.LinearSRGBColorSpace;texture.needsUpdate=true;
        attach(texture);
      }catch(error){console.warn("Could not load Forge3D floating-point environment map",error);}
    }else{
      new THREE.TextureLoader().load(dataUrl,attach,undefined,error=>console.warn("Could not load Forge3D environment map",error));
    }
    return()=>{
      active=false;
      if(loaded){if(scene.environment===loaded)scene.environment=null;if(scene.background===loaded)scene.background=new THREE.Color("#0b1019");loaded.dispose();}
    };
  },[dataUrl,hdrData,scene]);
  return null;
}

export function ModelerPanel() {
  const [objects, setObjects] = useState<ModelObject[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<TransformMode>("translate");
  const [wireframe, setWireframe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Create a primitive or import an existing mesh.");
  const [environmentDataUrl,setEnvironmentDataUrl]=useState("");
  const [environmentHdrData,setEnvironmentHdrData]=useState<{width:number;height:number;data:string}>();

  useEffect(() => {
    type ImportDetail = { name: string; kind: PrimitiveKind; vertices?: number[][]; indices?: number[]; color?: string; roughness?: number; metalness?: number; textureDataUrl?: string; normalDataUrl?: string; roughnessDataUrl?: string };
    const importAsset = (event: Event) => {
      const detail = (event as CustomEvent<ImportDetail>).detail;
      if (!detail?.name || !detail.kind) return;
      const geometry = detail.kind === "imported" && detail.vertices?.length
        ? { vertices: detail.vertices, indices: detail.indices ?? [] }
        : detail.kind !== "imported" ? geometryData(detail.kind) : null;
      if (!geometry) { setMessage("The marketplace mesh has no geometry."); return; }
      const item: ModelObject = {
        id: crypto.randomUUID(), name: detail.name, kind: detail.kind, ...geometry,
        position: [0,.5,0], rotation: [0,0,0], scale: [1,1,1],
        color: detail.color, roughness: detail.roughness, metalness: detail.metalness,
        textureDataUrl: detail.textureDataUrl, normalDataUrl: detail.normalDataUrl, roughnessDataUrl: detail.roughnessDataUrl,
      };
      setObjects(current => [...current,item]); setSelectedId(item.id);
      setMessage("Added "+detail.name+" from the Asset Marketplace.");
    };
    const applyMaterial = (event: Event) => {
      const detail=(event as CustomEvent<{name:string;color:string;roughness:number;metalness:number}>).detail;
      if(!selectedId||!detail){setMessage("Select a scene object before applying a material.");return;}
      setObjects(current=>current.map(item=>item.id===selectedId?{...item,color:detail.color,roughness:detail.roughness,metalness:detail.metalness,textureDataUrl:undefined,normalDataUrl:undefined,roughnessDataUrl:undefined}:item));
      setMessage("Applied PBR material "+detail.name+".");
    };
    const applyTexture = (event: Event) => {
      const detail=(event as CustomEvent<{name:string;textureDataUrl?:string;normalDataUrl?:string;roughnessDataUrl?:string}>).detail;
      if(!selectedId||!detail?.textureDataUrl){setMessage("Select an object and provide an albedo map first.");return;}
      setObjects(current=>current.map(item=>item.id===selectedId?{...item,textureDataUrl:detail.textureDataUrl,normalDataUrl:detail.normalDataUrl,roughnessDataUrl:detail.roughnessDataUrl}:item));
      setMessage("Applied albedo, normal and roughness maps from "+detail.name+".");
    };
    const applyHdri = (event: Event) => {
      const detail=(event as CustomEvent<{name:string;dataUrl?:string;environmentData?:{width:number;height:number;data:string}}>).detail;
      if(detail?.environmentData){setEnvironmentHdrData(detail.environmentData);setEnvironmentDataUrl("");setMessage("Applied full-precision HDR environment "+detail.name+" to scene reflections and background.");}
      else if(detail?.dataUrl){setEnvironmentHdrData(undefined);setEnvironmentDataUrl(detail.dataUrl);setMessage("Applied "+detail.name+" to scene reflections and background.");}
    };
    const applyTemplate = (event: Event) => {
      const detail=(event as CustomEvent<{name:string;objects:Array<{name:string;kind:PrimitiveKind;vertices:number[][];indices:number[];position:number[];rotation:number[];scale?:number[];color?:string;roughness?:number;metalness?:number}>;environmentDataUrl?:string}>).detail;
      if(!detail?.objects?.length)return;
      const created:ModelObject[]=detail.objects.map(object=>({
        id:crypto.randomUUID(),name:object.name,kind:object.kind,vertices:object.vertices,indices:object.indices,
        position:[object.position[0]??0,object.position[1]??0,object.position[2]??0],
        rotation:[object.rotation[0]??0,object.rotation[1]??0,object.rotation[2]??0],
        scale:[object.scale?.[0]??1,object.scale?.[1]??1,object.scale?.[2]??1],
        color:object.color,roughness:object.roughness,metalness:object.metalness,
      }));
      setObjects(current=>[...current,...created]);setSelectedId(created[created.length-1].id);
      if(detail.environmentDataUrl){setEnvironmentHdrData(undefined);setEnvironmentDataUrl(detail.environmentDataUrl);}
      setMessage("Created "+detail.name+" with "+created.length+" objects.");
    };
    window.addEventListener("forge3d:marketplace-import",importAsset);
    window.addEventListener("forge3d:marketplace-apply-material",applyMaterial);
    window.addEventListener("forge3d:marketplace-apply-texture",applyTexture);
    window.addEventListener("forge3d:marketplace-apply-hdri",applyHdri);
    window.addEventListener("forge3d:marketplace-template",applyTemplate);
    return()=>{
      window.removeEventListener("forge3d:marketplace-import",importAsset);
      window.removeEventListener("forge3d:marketplace-apply-material",applyMaterial);
      window.removeEventListener("forge3d:marketplace-apply-texture",applyTexture);
      window.removeEventListener("forge3d:marketplace-apply-hdri",applyHdri);
      window.removeEventListener("forge3d:marketplace-template",applyTemplate);
    };
  },[selectedId]);

  const addPrimitive = (kind: Exclude<PrimitiveKind, "imported">) => {
    const data = geometryData(kind);
    const item: ModelObject = {
      id: crypto.randomUUID(),
      name: `${kind[0].toUpperCase()}${kind.slice(1)} ${objects.length + 1}`,
      kind,
      ...data,
      position: [objects.length * 0.35, 0.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: "#7a8fe0", roughness: 0.38, metalness: 0.28,
    };
    setObjects((current) => [...current, item]);
    setSelectedId(item.id);
    setMessage(`Added ${item.name}.`);
  };

  const importModel = async () => {
    const selected = await openDialog({
      multiple: false,
      filters: [{ name: "3D models", extensions: ["obj", "glb", "gltf", "stl"] }],
    });
    if (!selected || Array.isArray(selected)) return;
    setBusy(true);
    try {
      const asset = await invoke<MeshAsset>("import_mesh", { path: selected });
      const item: ModelObject = {
        id: crypto.randomUUID(),
        name: asset.name,
        kind: "imported",
        vertices: asset.vertices,
        indices: asset.indices,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      };
      setObjects((current) => [...current, item]);
      setSelectedId(item.id);
      setMessage(`Imported ${asset.name} (${asset.format.toUpperCase()}).`);
    } catch (error) {
      setMessage(`Import failed: ${String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const exportModel = async () => {
    if (objects.length === 0) return;
    const path = await saveDialog({
      filters: [{ name: "3D model", extensions: ["glb", "obj", "stl"] }],
      defaultPath: "Studio-Model.glb",
    });
    if (!path) return;
    setBusy(true);
    try {
      const data = transformedMeshData(objects);
      const extension = path.split(".").pop()?.toLowerCase();
      if (extension === "glb") {
        const scene = new THREE.Scene();
        const loader = new THREE.TextureLoader();
        const loadMap = (source?: string, color = false) => new Promise<THREE.Texture | null>((resolve) => {
          if (!source) { resolve(null); return; }
          loader.load(source, texture => { texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; resolve(texture); }, undefined, () => resolve(null));
        });
        const exportTextures: THREE.Texture[] = [];
        for (const item of objects) {
          const [map, normalMap, roughnessMap] = await Promise.all([
            loadMap(item.textureDataUrl, true), loadMap(item.normalDataUrl), loadMap(item.roughnessDataUrl),
          ]);
          [map, normalMap, roughnessMap].forEach(texture => { if (texture) exportTextures.push(texture); });
          const material = new THREE.MeshStandardMaterial({
            color: item.color ?? "#8da5ff", metalness: item.metalness ?? 0.2, roughness: item.roughness ?? 0.45,
            map, normalMap, roughnessMap,
          });
          const mesh = new THREE.Mesh(createGeometry(item), material);
          mesh.position.set(...item.position); mesh.rotation.set(...item.rotation); mesh.scale.set(...item.scale);
          scene.add(mesh);
        }
        const exporter = new GLTFExporter();
        try {
          const result = await new Promise<ArrayBuffer>((resolve, reject) => {
            exporter.parse(scene, (output) => {
              if (output instanceof ArrayBuffer) resolve(output);
              else reject(new Error("GLB exporter did not return a binary buffer."));
            }, (error) => reject(error), { binary: true });
          });
          await invoke("write_binary_file", { path, bytes: Array.from(new Uint8Array(result)) });
        } finally { exportTextures.forEach(texture => texture.dispose()); }
      } else {
        await invoke("export_mesh", { path, vertices: data.vertices, indices: data.indices });
      }
      setMessage(`Exported ${objects.length} object(s) to ${path.split(/[\\/]/).pop()}.`);
    } catch (error) {
      setMessage(`Export failed: ${String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const selected = objects.find((item) => item.id === selectedId) ?? null;
  const updateTransform = (id: string, position: [number, number, number], rotation: [number, number, number], scale: [number, number, number]) => {
    setObjects((current) => current.map((item) => item.id === id ? { ...item, position, rotation, scale } : item));
  };

  return (
    <section className="modeler">
      <header className="modeler-toolbar">
        <div className="modeler-title"><span className="modeler-title-icon">◇</span><div><strong>3D Workspace</strong><small>SCENE EDITOR</small></div></div>
        <div className="modeler-tools">
          <div className="modeler-group">
            <button onClick={() => addPrimitive("cube")}>＋ Cube</button>
            <button onClick={() => addPrimitive("sphere")}>＋ Sphere</button>
            <button onClick={() => addPrimitive("cylinder")}>＋ Cylinder</button>
            <button onClick={() => addPrimitive("plane")}>＋ Plane</button>
          </div>
          <div className="modeler-group">
            <button onClick={() => setMode("translate")} className={mode === "translate" ? "active" : ""}>Move</button>
            <button onClick={() => setMode("rotate")} className={mode === "rotate" ? "active" : ""}>Rotate</button>
            <button onClick={() => setMode("scale")} className={mode === "scale" ? "active" : ""}>Scale</button>
          </div>
          <button onClick={() => setWireframe((value) => !value)} className={wireframe ? "active" : ""}>Wireframe</button>
          <button onClick={() => void importModel()} disabled={busy}>Import</button>
          <button className="modeler-export" onClick={() => void exportModel()} disabled={busy || objects.length === 0}>Export</button>
        </div>
      </header>
      <div className="modeler-workspace">
        <div className="modeler-viewport" onDragOver={event => { if (event.dataTransfer.types.includes("application/x-forge3d-asset")) event.preventDefault(); }} onDrop={event => { const raw = event.dataTransfer.getData("application/x-forge3d-asset"); if (!raw) return; event.preventDefault(); try { const asset=JSON.parse(raw) as {name:string;category?:string;kind:PrimitiveKind;color?:string;roughness?:number;metalness?:number;textureDataUrl?:string;normalDataUrl?:string;roughnessDataUrl?:string;environmentData?:{width:number;height:number;data:string};vertices?:number[][];indices?:number[]}; if(asset.category==="HDRI")window.dispatchEvent(new CustomEvent("forge3d:marketplace-apply-hdri",{detail:{name:asset.name,dataUrl:asset.textureDataUrl,environmentData:asset.environmentData}})); else if(asset.category==="Materials")window.dispatchEvent(new CustomEvent("forge3d:marketplace-apply-material",{detail:{name:asset.name,color:asset.color,roughness:asset.roughness,metalness:asset.metalness}})); else if(asset.category==="Textures")window.dispatchEvent(new CustomEvent("forge3d:marketplace-apply-texture",{detail:{name:asset.name,textureDataUrl:asset.textureDataUrl,normalDataUrl:asset.normalDataUrl,roughnessDataUrl:asset.roughnessDataUrl}})); else window.dispatchEvent(new CustomEvent("forge3d:marketplace-import",{detail:asset})); } catch { setMessage("Could not read the dropped marketplace asset."); } }}>
          <Canvas camera={{ position: [5, 4, 7], fov: 48 }}>
            <color attach="background" args={["#0b1019"]} />
            <ambientLight intensity={0.8} />
            <directionalLight position={[5, 8, 5]} intensity={2.2} />
            <directionalLight position={[-4, 3, -4]} intensity={0.7} color="#7e9dff" />
            <SceneEnvironment dataUrl={environmentDataUrl} hdrData={environmentHdrData} />
            <Grid args={[30, 30]} cellColor="#27344a" sectionColor="#40516e" fadeDistance={24} infiniteGrid />
            <OrbitControls makeDefault />
            {objects.map((item) => (
              <ModelMesh
                key={item.id}
                item={item}
                selected={item.id === selectedId}
                mode={mode}
                wireframe={wireframe}
                onSelect={() => setSelectedId(item.id)}
                onTransform={(position, rotation, scale) => updateTransform(item.id, position, rotation, scale)}
              />
            ))}
            <mesh position={[0, -0.025, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={() => setSelectedId(null)}>
              <planeGeometry args={[100, 100]} />
              <meshBasicMaterial transparent opacity={0} />
            </mesh>
          </Canvas>
          <div className="modeler-viewport-label"><span className="live-dot" /> PERSPECTIVE <span>·</span> REAL-TIME RENDER</div>
          {objects.length === 0 && <div className="modeler-empty"><div>◇</div><strong>Start creating</strong><span>Add a primitive or import an OBJ, GLB or STL model.</span></div>}
        </div>
        <aside className="modeler-inspector">
          <div className="modeler-panel-heading">SCENE HIERARCHY <span>{objects.length}</span></div>
          <div className="modeler-object-list">
            {objects.map((item) => (
              <button key={item.id} className={`modeler-object ${selectedId === item.id ? "selected" : ""}`} onClick={() => setSelectedId(item.id)}>
                <span className="modeler-object-glyph">{item.kind === "cube" ? "□" : item.kind === "sphere" ? "○" : item.kind === "cylinder" ? "⬭" : item.kind === "plane" ? "▱" : item.kind === "torus" ? "◎" : "◇"}</span>
                <span>{item.name}</span>
                <span className="modeler-object-type">{item.kind}</span>
              </button>
            ))}
            {objects.length === 0 && <p className="modeler-inspector-empty">Your scene is empty.</p>}
          </div>
          <div className="modeler-panel-heading">INSPECTOR</div>
          {selected ? (
            <div className="modeler-inspector-details">
              <strong>{selected.name}</strong>
              <label>Position</label><span>{selected.position.map((v) => v.toFixed(2)).join(" · ")}</span>
              <label>Rotation</label><span>{selected.rotation.map((v) => (v * 180 / Math.PI).toFixed(1)).join("° · ")}°</span>
              <label>Scale</label><span>{selected.scale.map((v) => v.toFixed(2)).join(" · ")}</span>
              <button className="modeler-delete" onClick={() => { setObjects((current) => current.filter((item) => item.id !== selected.id)); setSelectedId(null); }}>Delete selected object</button>
            </div>
          ) : <p className="modeler-inspector-empty">Select an object to inspect its transform.</p>}
        </aside>
      </div>
      <footer className="modeler-status"><span>{message}</span><span>{objects.length} OBJECTS · {objects.reduce((sum, item) => sum + item.vertices.length, 0).toLocaleString()} VERTICES</span></footer>
    </section>
  );
}
