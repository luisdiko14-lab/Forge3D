import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";

type AssetCategory = "Models" | "Materials" | "HDRI" | "Textures" | "Packs" | "Templates";
type GeometryKind = "cube" | "sphere" | "cylinder" | "plane" | "torus" | "imported";
type StudioTab = "Library" | "Favorites" | "Collections" | "Procedural Generator" | "Texture Studio" | "Lighting Lab" | "Pack Manager" | "Community" | "Creator Studio" | "Asset Quality" | "Scene Templates" | "Analytics" | "AI Assistant";
type Review = { author: string; rating: number; text: string; createdAt: string };
type MetricEvent = { id: string; action: string; at: string; assetId?: string; assetName?: string; category?: AssetCategory };
type ProAsset = {
  id: string; name: string; description: string; category: AssetCategory; kind: GeometryKind;
  color: string; roughness: number; metalness: number; author: string; version: string;
  license: string; compatibility: string; dependencies: string[]; tags: string[];
  updatedAt: string; textureDataUrl?: string; normalDataUrl?: string; roughnessDataUrl?: string;
  environmentData?: { width: number; height: number; data: string };
  vertices?: number[][]; indices?: number[]; rating?: number; reviews?: Review[];
};
type Creator = { name: string; bio: string; website: string; contact: string };
type WorkspaceData = {
  assets: ProAsset[]; favorites: string[]; collections: Record<string, string[]>;
  installed: Record<string, string>; reviews: Record<string, Review[]>;
  creator: Creator; metrics: Record<string, number>; events: MetricEvent[]; activeCollection: string;
};
type RegistryEntry = { id: string; name: string; author: string; version: string; category: AssetCategory; license: string; compatibility: string; file: string; updatedAt: string; tags: string[] };
type RegistryFile = { schemaVersion: number; assets: RegistryEntry[]; creators?: Creator[]; reviews?: Record<string, Review[]> };
type PackageFile = { schemaVersion: number; application: string; asset: ProAsset; createdAt: string; dependencyPackages?: ProAsset[] };
type GeminiEvent = { requestId: string; text: string; done: boolean; error: string | null };

const STORAGE_KEY = "forge3d.marketplace.pro.v1";
const TABS: StudioTab[] = ["Library", "Favorites", "Collections", "Procedural Generator", "Texture Studio", "Lighting Lab", "Pack Manager", "Community", "Creator Studio", "Asset Quality", "Scene Templates", "Analytics", "AI Assistant"];
const LICENSES = ["CC0 · Public domain", "CC BY 4.0", "CC BY-SA 4.0", "CC BY-NC 4.0", "MIT", "Proprietary · All rights reserved"];
const MATERIALS: Array<{ name: string; color: string; roughness: number; metalness: number; license: string }> = [
  { name: "Brushed Titanium", color: "#778698", roughness: .27, metalness: .92, license: "CC0 · Public domain" },
  { name: "Polished Chrome", color: "#c5d2e1", roughness: .08, metalness: 1, license: "CC0 · Public domain" },
  { name: "Anodized Violet", color: "#7959bb", roughness: .21, metalness: .86, license: "CC0 · Public domain" },
  { name: "Glazed Porcelain", color: "#d7e5ed", roughness: .12, metalness: .02, license: "CC0 · Public domain" },
  { name: "Aged Brass", color: "#aa8046", roughness: .42, metalness: .8, license: "CC0 · Public domain" },
  { name: "Carbon Composite", color: "#222936", roughness: .36, metalness: .52, license: "CC0 · Public domain" },
  { name: "Soft Rubber", color: "#20242b", roughness: .88, metalness: 0, license: "CC0 · Public domain" },
  { name: "Iridescent Glass", color: "#65b9d5", roughness: .04, metalness: .18, license: "CC BY 4.0" },
  { name: "Terracotta", color: "#b66a4d", roughness: .83, metalness: 0, license: "CC0 · Public domain" },
  { name: "Deep Emerald", color: "#176c55", roughness: .2, metalness: .38, license: "CC0 · Public domain" },
  { name: "Matte Graphite", color: "#3b414b", roughness: .72, metalness: .26, license: "CC0 · Public domain" },
  { name: "Pearlescent White", color: "#e7e3dc", roughness: .17, metalness: .36, license: "CC0 · Public domain" }
];
const BASE_ASSETS: ProAsset[] = [
  { id:"pbr-titanium", name:"Brushed Titanium", description:"An anisotropic-look industrial metal preset for precision hardware and product renders.", category:"Materials", kind:"cube", color:"#778698", roughness:.27, metalness:.92, author:"Forge3D Materials", version:"2.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["pbr","metal","industrial","titanium"], updatedAt:"2026-11-28" },
  { id:"pbr-porcelain", name:"Glazed Porcelain", description:"Clean ceramic surface with a tight glossy highlight.", category:"Materials", kind:"sphere", color:"#d7e5ed", roughness:.12, metalness:.02, author:"Forge3D Materials", version:"1.4.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["pbr","ceramic","gloss"], updatedAt:"2026-11-28" },
  { id:"pbr-carbon", name:"Carbon Composite", description:"Dark composite finish for vehicles, electronics and sci-fi props.", category:"Materials", kind:"cube", color:"#222936", roughness:.36, metalness:.52, author:"Forge3D Materials", version:"1.2.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["pbr","carbon","composite"], updatedAt:"2026-11-28" },
  { id:"pbr-brass", name:"Aged Brass", description:"Warm weathered brass with a broad, tactile highlight.", category:"Materials", kind:"sphere", color:"#aa8046", roughness:.42, metalness:.8, author:"Forge3D Materials", version:"1.1.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["pbr","brass","metal"], updatedAt:"2026-11-28" },
  { id:"hdri-studio", name:"Neutral Product Studio", description:"Equirectangular softbox environment for controlled product lighting.", category:"HDRI", kind:"sphere", color:"#b9c6dc", roughness:.8, metalness:0, author:"Forge3D Lighting", version:"1.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["hdri","studio","softbox","product"], updatedAt:"2026-11-28" },
  { id:"hdri-sunset", name:"Alpine Golden Hour", description:"Warm outdoor environment with a defined sun disk and blue upper sky.", category:"HDRI", kind:"sphere", color:"#e9a06d", roughness:.8, metalness:0, author:"Forge3D Lighting", version:"1.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["hdri","sunset","outdoor","warm"], updatedAt:"2026-11-28" },
  { id:"hdri-night", name:"Midnight City", description:"Cool urban night environment with luminous skyline panels.", category:"HDRI", kind:"sphere", color:"#5b75bc", roughness:.8, metalness:0, author:"Forge3D Lighting", version:"1.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["hdri","night","city","blue"], updatedAt:"2026-11-28" },
  { id:"texture-stone", name:"Procedural Basalt", description:"Generated seamless dark stone albedo, normal and roughness maps.", category:"Textures", kind:"plane", color:"#59647b", roughness:.92, metalness:0, author:"Forge3D Texture Lab", version:"1.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["texture","stone","seamless","pbr"], updatedAt:"2026-11-28" },
  { id:"texture-fabric", name:"Woven Technical Fabric", description:"Generated woven textile tile with directional weave detail.", category:"Textures", kind:"plane", color:"#9b8580", roughness:.96, metalness:0, author:"Forge3D Texture Lab", version:"1.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["texture","fabric","weave","seamless"], updatedAt:"2026-11-28" },
  { id:"texture-wood", name:"Smoked Walnut", description:"Procedural wood grain for furniture and architectural assets.", category:"Textures", kind:"plane", color:"#754d37", roughness:.72, metalness:0, author:"Forge3D Texture Lab", version:"1.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["texture","wood","grain","seamless"], updatedAt:"2026-11-28" },
  { id:"pack-sci-fi-pro", name:"Sci-Fi Production Kit", description:"Production bundle containing a metallic material and a modular prop.", category:"Packs", kind:"cube", color:"#778cff", roughness:.28, metalness:.74, author:"Forge3D", version:"1.3.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:["pbr-titanium","model-neon-crate"], tags:["pack","sci-fi","kit"], updatedAt:"2026-11-28" },
  { id:"template-product", name:"Product Render Stage", description:"A ready-to-render pedestal, ground plane, key-fill lighting and neutral environment.", category:"Templates", kind:"cylinder", color:"#b9c6dc", roughness:.3, metalness:.18, author:"Forge3D Scenes", version:"1.2.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:["hdri-studio","pbr-porcelain"], tags:["template","product","studio","render"], updatedAt:"2026-11-28" },
  { id:"template-architectural", name:"Architectural Blockout", description:"A scene starter with ground slab, three building masses and a focal column.", category:"Templates", kind:"cube", color:"#9ba8b5", roughness:.82, metalness:.02, author:"Forge3D Scenes", version:"1.0.0", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", dependencies:[], tags:["template","architecture","blockout"], updatedAt:"2026-11-28" },
  { id:"template-sci-fi",name:"Sci-Fi Reactor Chamber",description:"A neon reactor chamber with an illuminated core, annular rings and a modular landing platform.",category:"Templates",kind:"torus",color:"#65b9d5",roughness:.18,metalness:.72,author:"Forge3D Scenes",version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:["pbr-titanium","pbr-carbon"],tags:["template","sci-fi","reactor","neon"],updatedAt:"2026-11-28" },
  ...MATERIALS.filter(material=>!["Brushed Titanium","Glazed Porcelain","Carbon Composite","Aged Brass"].includes(material.name)).map((material,index)=>({
    id:"pbr-"+slugify(material.name),name:material.name,description:"Production PBR material preset with calibrated base color, roughness and metallic response.",
    category:"Materials" as AssetCategory,kind:(index%2===0?"sphere":"cube") as GeometryKind,color:material.color,roughness:material.roughness,metalness:material.metalness,
    author:"Forge3D Materials",version:"1.0.0",license:material.license,compatibility:"Forge3D 0.1+",dependencies:[],tags:["pbr","material",slugify(material.name)],updatedAt:"2026-11-28"
  })),
  { id:"model-neon-crate",name:"Neon Supply Crate",description:"A subdivided metallic sci-fi crate mesh ready for scene composition.",category:"Models",kind:"imported",...makeGeometry("cube",40),color:"#7589ce",roughness:.3,metalness:.72,author:"Forge3D Models",version:"1.2.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:["pbr-titanium"],tags:["model","sci-fi","crate","prop"],updatedAt:"2026-11-28" },
  { id:"model-energy-orb",name:"Energy Orb",description:"A high-resolution spherical mesh for energy cores, planets and hero props.",category:"Models",kind:"imported",...makeGeometry("sphere",48),color:"#56b9da",roughness:.12,metalness:.45,author:"Forge3D Models",version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:[],tags:["model","sci-fi","orb","sphere"],updatedAt:"2026-11-28" },
  { id:"model-prismatic-ring",name:"Prismatic Ring",description:"A dense torus mesh for magical artifacts, mechanical rings and decorative trim.",category:"Models",kind:"imported",...makeGeometry("torus",32),color:"#ab8aff",roughness:.18,metalness:.68,author:"Forge3D Models",version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:[],tags:["model","fantasy","ring","torus"],updatedAt:"2026-11-28" },
  { id:"model-industrial-column",name:"Industrial Column",description:"An editable radial cylinder mesh for architectural and industrial scenes.",category:"Models",kind:"imported",...makeGeometry("cylinder",48),color:"#aeb9c9",roughness:.48,metalness:.22,author:"Forge3D Models",version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:[],tags:["model","architecture","industrial","column"],updatedAt:"2026-11-28" }
];

function freshStore(): WorkspaceData {
  return { assets: [], favorites: [], collections: { "My Collection": [] }, installed: {}, reviews: {}, creator: { name:"My Studio", bio:"", website:"", contact:"" }, metrics: {}, events: [], activeCollection:"My Collection" };
}
function loadStore(): WorkspaceData {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as Partial<WorkspaceData> | null;
    if (!value) return freshStore();
    const base = freshStore();
    return { ...base, ...value, assets:Array.isArray(value.assets)?value.assets:[], favorites:Array.isArray(value.favorites)?value.favorites:[], collections:value.collections && typeof value.collections==="object"?value.collections:base.collections, installed:value.installed??{}, reviews:value.reviews??{}, creator:{...base.creator,...value.creator}, metrics:value.metrics??{}, events:Array.isArray(value.events)?value.events.slice(-1000):[], activeCollection:value.activeCollection??"My Collection" };
  } catch { return freshStore(); }
}
function openAssetDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("Forge3DAssetLibrary", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("workspace")) request.result.createObjectStore("workspace");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open offline asset database."));
  });
}
async function saveStore(value: WorkspaceData) {
  try {
    const database = await openAssetDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("workspace", "readwrite");
      transaction.objectStore("workspace").put(value, "current");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  } catch { /* Browser preview fallback is localStorage. */ }
  try {
    const compact = { ...value, assets: value.assets.map(asset => ({ ...asset, textureDataUrl: undefined, normalDataUrl: undefined, roughnessDataUrl: undefined })) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch { /* IndexedDB retains the full generated maps. */ }
}
async function restoreStore(): Promise<WorkspaceData | null> {
  try {
    const database = await openAssetDatabase();
    const saved = await new Promise<WorkspaceData | null>((resolve, reject) => {
      const request = database.transaction("workspace", "readonly").objectStore("workspace").get("current");
      request.onsuccess = () => resolve((request.result as WorkspaceData | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return saved ? { ...freshStore(), ...saved, events:Array.isArray(saved.events)?saved.events.slice(-1000):[] } : null;
  } catch { return null; }
}
function downloadBlob(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function slugify(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,64) || "forge3d-asset"; }
function decodeBase64(value: string) {
  const binary = atob(value.replace(/\s/g,""));
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
function isCompatible(value: string) {
  const match=value.trim().match(/^Forge3D\s*(>=|>|=|\^|~)?\s*v?(\d+)\.(\d+)(?:\.(\d+))?\s*(\+)?$/i);
  if(!match)return false;
  const current=[0,1,0];
  const target=[Number(match[2]),Number(match[3]),Number(match[4]??0)];
  let comparison=0;
  for(let i=0;i<3;i++){if(current[i]!==target[i]){comparison=current[i]>target[i]?1:-1;break;}}
  const operator=match[1]??(match[5]?">=":"=");
  if(operator===">")return comparison>0;
  if(operator===">=")return comparison>=0;
  if(operator==="^")return current[0]===target[0]&&comparison>=0;
  if(operator==="~")return current[0]===target[0]&&current[1]===target[1]&&comparison>=0;
  return comparison===0;
}
function compareVersions(a: string, b: string) {
  const pa = a.split(".").map(Number); const pb = b.split(".").map(Number);
  for (let i=0;i<3;i++) { const d=(pa[i]??0)-(pb[i]??0); if (d!==0) return d; }
  return 0;
}
function makeGeometry(kind: GeometryKind, detail = 24): { vertices:number[][]; indices:number[] } {
  let geometry: THREE.BufferGeometry;
  if (kind==="sphere") geometry = new THREE.IcosahedronGeometry(.75, Math.max(0,Math.min(4,Math.floor(detail/12))));
  else if (kind==="cylinder") geometry = new THREE.CylinderGeometry(.6,.6,1.35,Math.max(3,detail));
  else if (kind==="torus") geometry = new THREE.TorusGeometry(.58,.2,Math.max(4,Math.floor(detail/2)),Math.max(8,detail*2));
  else if (kind==="plane") geometry = new THREE.PlaneGeometry(2,2,Math.max(1,Math.floor(detail/4)),Math.max(1,Math.floor(detail/4)));
  else geometry = new THREE.BoxGeometry(1.2,1.2,1.2,Math.max(1,Math.floor(detail/8)),Math.max(1,Math.floor(detail/8)),Math.max(1,Math.floor(detail/8)));
  const pos=geometry.getAttribute("position"); const index=geometry.getIndex();
  const vertices=Array.from({length:pos.count},(_,i)=>[pos.getX(i),pos.getY(i),pos.getZ(i)]);
  const indices=index?Array.from(index.array):Array.from({length:vertices.length},(_,i)=>i);
  geometry.dispose(); return {vertices,indices};
}
function rankedScore(asset: ProAsset, input: string) {
  const words=input.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return 0;
  const name=asset.name.toLowerCase(); const description=asset.description.toLowerCase(); const tags=asset.tags.join(" ").toLowerCase();
  return words.reduce((score, word) => score + (name===word?12:name.includes(word)?7:tags.split(" ").some(tag=>tag===word)?5:tags.includes(word)?3:description.includes(word)?2:asset.category.toLowerCase().includes(word)?1:0),0);
}
function dependencyOrder(asset: ProAsset, library: ProAsset[], trail: string[] = [], result: ProAsset[] = []): ProAsset[] {
  if (trail.includes(asset.id)) throw new Error("Dependency cycle detected: " + [...trail,asset.id].join(" → "));
  if (result.some(item=>item.id===asset.id)) return result;
  for (const id of asset.dependencies) {
    const dependency=library.find(item=>item.id===id);
    if (!dependency) throw new Error("Missing dependency '" + id + "' required by " + asset.name + ".");
    dependencyOrder(dependency,library,[...trail,asset.id],result);
  }
  result.push(asset); return result;
}
function renderTexture(pattern: string, a: string, b: string, scale: number, roughness: number) {
  const size=512; const canvas=document.createElement("canvas"); canvas.width=size; canvas.height=size;
  const ctx=canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D rendering is unavailable.");
  const image=ctx.createImageData(size,size); const ca=new THREE.Color(a); const cb=new THREE.Color(b);
  let seed=0x517cc1; const random=()=>{ seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; };
  const noise=new Float32Array(size*size);
  for(let i=0;i<noise.length;i++) noise[i]=random();
  const octave=(x:number,y:number)=> {
    const ix=Math.floor(x), iy=Math.floor(y), fx=x-ix, fy=y-iy;
    const at=(xx:number,yy:number)=>noise[((yy%size+size)%size)*size+((xx%size+size)%size)];
    const sx=fx*fx*(3-2*fx), sy=fy*fy*(3-2*fy);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(ix,iy),at(ix+1,iy),sx),THREE.MathUtils.lerp(at(ix,iy+1),at(ix+1,iy+1),sx),sy);
  };
  const freq=Math.max(1,Math.min(16,scale));
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=x/size, v=y/size; let n=octave(x*freq/8,y*freq/8)*.55+octave(x*freq/3,y*freq/3)*.3+octave(x*freq,y*freq)*.15;
    if(pattern==="Marble") n=.5+.5*Math.sin((u*9+v*3+n*2.2)*Math.PI);
    else if(pattern==="Wood") n=.5+.5*Math.sin((v*freq*1.8+n*.75)*Math.PI*2);
    else if(pattern==="Fabric") n=.38+.28*((Math.sin(x*freq*.42)>0?1:0)+(Math.sin(y*freq*.42)>0?1:0))+.2*n;
    else if(pattern==="Tiles") { const edge=(Math.min((u*freq)%1,1-(u*freq)%1,(v*freq)%1,1-(v*freq)%1)); n=edge<.035?.12:.48+n*.42; }
    else if(pattern==="Bricks") { const row=Math.floor(v*freq); const offset=row%2?.5:0; const edgeX=Math.min((u*freq+offset)%1,1-(u*freq+offset)%1); const edgeY=Math.min((v*freq)%1,1-(v*freq)%1); n=Math.min(edgeX,edgeY)<.035?.12:.42+n*.5; }
    else if(pattern==="Metal") n=.42+n*.3+.1*Math.sin(v*freq*42);
    const mix=THREE.MathUtils.clamp(n,0,1); const c=ca.clone().lerp(cb,mix);
    const i=(y*size+x)*4; image.data[i]=Math.round(c.r*255); image.data[i+1]=Math.round(c.g*255); image.data[i+2]=Math.round(c.b*255); image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  const albedo=canvas.toDataURL("image/png");
  const roughCanvas=document.createElement("canvas"); roughCanvas.width=size; roughCanvas.height=size;
  const rctx=roughCanvas.getContext("2d")!; const roughImage=rctx.createImageData(size,size);
  const normalCanvas=document.createElement("canvas"); normalCanvas.width=size; normalCanvas.height=size;
  const nctx=normalCanvas.getContext("2d")!; const normalImage=nctx.createImageData(size,size);
  const heights=new Float32Array(size*size);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) { const i=(y*size+x)*4; heights[y*size+x]=(image.data[i]*.2126+image.data[i+1]*.7152+image.data[i+2]*.0722)/255; }
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const ix=(x+size)%size, iy=(y+size)%size;
    const dx=heights[iy*size+(ix+1)%size]-heights[iy*size+(ix+size-1)%size];
    const dy=heights[((iy+1)%size)*size+ix]-heights[((iy+size-1)%size)*size+ix];
    const nx=-dx*3, ny=-dy*3, nz=1; const len=Math.sqrt(nx*nx+ny*ny+nz*nz);
    const p=(y*size+x)*4; normalImage.data[p]=Math.round((nx/len*.5+.5)*255); normalImage.data[p+1]=Math.round((ny/len*.5+.5)*255); normalImage.data[p+2]=Math.round((nz/len*.5+.5)*255); normalImage.data[p+3]=255;
    const shade=Math.round(roughness*255); roughImage.data[p]=shade; roughImage.data[p+1]=shade; roughImage.data[p+2]=shade; roughImage.data[p+3]=255;
  }
  nctx.putImageData(normalImage,0,0); rctx.putImageData(roughImage,0,0);
  return { albedo, normal:normalCanvas.toDataURL("image/png"), roughness:roughCanvas.toDataURL("image/png") };
}
function makeHdri(preset: string) {
  const canvas=document.createElement("canvas"); canvas.width=1024; canvas.height=512;
  const ctx=canvas.getContext("2d"); if(!ctx) throw new Error("Canvas rendering is unavailable.");
  const gradient=ctx.createLinearGradient(0,0,0,512);
  if(preset==="Sunset") { gradient.addColorStop(0,"#233a69"); gradient.addColorStop(.42,"#df906c"); gradient.addColorStop(.72,"#f2c08a"); gradient.addColorStop(1,"#35465c"); }
  else if(preset==="Night") { gradient.addColorStop(0,"#071326"); gradient.addColorStop(.55,"#18274a"); gradient.addColorStop(1,"#090d1b"); }
  else { gradient.addColorStop(0,"#64728a"); gradient.addColorStop(.38,"#d9e1ea"); gradient.addColorStop(.7,"#8c9aa9"); gradient.addColorStop(1,"#323b4b"); }
  ctx.fillStyle=gradient; ctx.fillRect(0,0,1024,512);
  if(preset==="Studio") {
    for(const x of [180,420,650,850]) { const g=ctx.createRadialGradient(x,160,5,x,160,190); g.addColorStop(0,"rgba(255,255,255,.98)"); g.addColorStop(.28,"rgba(238,245,255,.7)"); g.addColorStop(1,"rgba(210,225,255,0)"); ctx.fillStyle=g; ctx.fillRect(x-190,0,380,390); }
  } else {
    const sx=preset==="Sunset"?680:760, sy=preset==="Sunset"?225:150; const sun=ctx.createRadialGradient(sx,sy,2,sx,sy,120); sun.addColorStop(0,"rgba(255,250,225,1)"); sun.addColorStop(.16,"rgba(255,225,168,.7)"); sun.addColorStop(1,"rgba(255,195,130,0)"); ctx.fillStyle=sun; ctx.fillRect(sx-130,sy-130,260,260);
    if(preset==="Night") for(let i=0;i<90;i++) { const x=(i*137)%1024,y=30+(i*71)%260; ctx.fillStyle="rgba(195,215,255,"+(0.25+(i%5)*.1)+")"; ctx.fillRect(x,y,2,2); }
  }
  return canvas.toDataURL("image/jpeg",.92);
}
function encodeFloat32(data: Float32Array) {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  let binary = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunk, bytes.length)));
  return btoa(binary);
}
function decodeFloat32(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (bytes.byteLength % 4 !== 0) throw new Error("HDR environment payload is corrupt.");
  return new Float32Array(bytes.buffer);
}
function environmentThumbnail(data: Float32Array, width: number, height: number) {
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create HDR preview.");
  const image = context.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4, r = Math.max(0, data[p]), g = Math.max(0, data[p + 1]), b = Math.max(0, data[p + 2]);
    const tone = (v: number) => Math.round(Math.pow(v / (1 + v), 1 / 2.2) * 255);
    image.data[p] = tone(r); image.data[p + 1] = tone(g); image.data[p + 2] = tone(b); image.data[p + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/jpeg", .9);
}
function PreviewMesh({ asset }: { asset: ProAsset }) {
  const geometry=useMemo(()=> {
    if(asset.vertices?.length) { const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(asset.vertices.flat(),3)); g.setIndex(asset.indices??[]); g.computeVertexNormals(); return g; }
    return asset.kind==="sphere"?new THREE.SphereGeometry(.8,40,28):asset.kind==="cylinder"?new THREE.CylinderGeometry(.6,.6,1.4,40):asset.kind==="torus"?new THREE.TorusGeometry(.58,.22,24,64):asset.kind==="plane"?new THREE.PlaneGeometry(1.8,1.8):new THREE.BoxGeometry(1.3,1.3,1.3);
  },[asset]);
  const [maps,setMaps]=useState<{albedo:THREE.Texture|null;normal:THREE.Texture|null;roughness:THREE.Texture|null}>({albedo:null,normal:null,roughness:null});
  useEffect(()=>{
    let active=true;const loaded:THREE.Texture[]=[];const loader=new THREE.TextureLoader();
    const load=(url?:string,srgb=false)=>new Promise<THREE.Texture|null>(resolve=>{
      if(!url){resolve(null);return;}
      loader.load(url,texture=>{texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.RepeatWrapping;texture.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;loaded.push(texture);resolve(texture);},undefined,()=>resolve(null));
    });
    void Promise.all([load(asset.textureDataUrl,true),load(asset.normalDataUrl),load(asset.roughnessDataUrl)]).then(([albedo,normal,roughness])=>{
      if(!active){loaded.forEach(texture=>texture.dispose());return;}
      setMaps({albedo,normal,roughness});
    });
    return()=>{active=false;loaded.forEach(texture=>texture.dispose());};
  },[asset.textureDataUrl,asset.normalDataUrl,asset.roughnessDataUrl]);
  return <mesh geometry={geometry} rotation={[.25,.4,0]}><meshStandardMaterial map={maps.albedo} normalMap={maps.normal} roughnessMap={maps.roughness} color={asset.color} roughness={asset.roughness} metalness={asset.metalness}/></mesh>;
}

export function MarketplaceWorkbench({ onOpenModeler }: { onOpenModeler: () => void }) {
  const [tab,setTab]=useState<StudioTab>("Library");
  const [store,setStore]=useState<WorkspaceData>(loadStore);
  const [storeHydrated,setStoreHydrated]=useState(false);
  const [selectedId,setSelectedId]=useState("pbr-titanium");
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState<"All"|AssetCategory>("All");
  const [sort,setSort]=useState("Relevance");
  const [message,setMessage]=useState("Pro asset systems ready · changes are saved locally.");
  const [filterLicense,setFilterLicense]=useState("All licenses");
  const [showFreeOnly,setShowFreeOnly]=useState(false);
  const [texturePattern,setTexturePattern]=useState("Noise");
  const [textureA,setTextureA]=useState("#273447");
  const [textureB,setTextureB]=useState("#95a9c5");
  const [textureScale,setTextureScale]=useState(7);
  const [textureRoughness,setTextureRoughness]=useState(.8);
  const [textureMaps,setTextureMaps]=useState<{albedo:string;normal:string;roughness:string}|null>(null);
  const [proceduralKind,setProceduralKind]=useState<GeometryKind>("cube");
  const [proceduralDetail,setProceduralDetail]=useState(32);
  const [proceduralRoughness,setProceduralRoughness]=useState(.42);
  const [proceduralMetalness,setProceduralMetalness]=useState(.28);
  const [hdriPreset,setHdriPreset]=useState("Studio");
  const [hdriData,setHdriData]=useState("");
  const [hdriEnvironmentData,setHdriEnvironmentData]=useState<ProAsset["environmentData"]>();
  const [creatorAssetName,setCreatorAssetName]=useState("");
  const [creatorDescription,setCreatorDescription]=useState("");
  const [creatorKind,setCreatorKind]=useState<GeometryKind>("cube");
  const [creatorColor,setCreatorColor]=useState("#899cff");
  const [creatorLicense,setCreatorLicense]=useState(LICENSES[0]);
  const [creatorVersion,setCreatorVersion]=useState("1.0.0");
  const [communityRepo,setCommunityRepo]=useState(localStorage.getItem(STORAGE_KEY+".repo")||"");
  const [communityBranch,setCommunityBranch]=useState(localStorage.getItem(STORAGE_KEY+".branch")||"main");
  const [communityToken,setCommunityToken]=useState("");
  const [remoteRegistry,setRemoteRegistry]=useState<RegistryFile|null>(null);
  const [remoteBusy,setRemoteBusy]=useState(false);
  const [assistantPrompt,setAssistantPrompt]=useState("");
  const [assistantAnswer,setAssistantAnswer]=useState("");
  const [geminiAvailable,setGeminiAvailable]=useState(false);
  const [assistantBusy,setAssistantBusy]=useState(false);
  const [reviewText,setReviewText]=useState("");
  const [reviewRating,setReviewRating]=useState(5);
  const [profileName,setProfileName]=useState(store.creator.name);
  const [profileBio,setProfileBio]=useState(store.creator.bio);
  const [profileWebsite,setProfileWebsite]=useState(store.creator.website);
  const [profileContact,setProfileContact]=useState(store.creator.contact);
  const [batchBusy,setBatchBusy]=useState(false);
  const [assetFileBusy,setAssetFileBusy]=useState(false);
  const textureCanvasRef=useRef<HTMLCanvasElement>(null);
  const assistantRequestRef=useRef<string|null>(null);
  const allAssets=useMemo(()=>[...BASE_ASSETS,...store.assets], [store.assets]);
  const selected=allAssets.find(asset=>asset.id===selectedId)??allAssets[0];
  const installCount=Object.keys(store.installed).length;
  const updateCount=remoteRegistry?Object.entries(store.installed).filter(([id,version])=>{const asset=remoteRegistry.assets.find(item=>item.id===id);return asset&&compareVersions(asset.version,version)>0;}).length:Object.entries(store.installed).filter(([id,version])=>{const asset=allAssets.find(item=>item.id===id);return asset&&compareVersions(asset.version,version)>0;}).length;

  useEffect(()=>{let active=true;void restoreStore().then(saved=>{if(active){if(saved)setStore(saved);setStoreHydrated(true);}}).catch(()=>setStoreHydrated(true));return()=>{active=false;};},[]);
  useEffect(()=>{if(storeHydrated)void saveStore(store);},[store,storeHydrated]);
  useEffect(()=>{ try{localStorage.setItem(STORAGE_KEY+".repo",communityRepo);localStorage.setItem(STORAGE_KEY+".branch",communityBranch);}catch{} },[communityRepo,communityBranch]);
  useEffect(()=>{ void invoke<boolean>("has_gemini_key").then(setGeminiAvailable).catch(()=>setGeminiAvailable(false)); },[]);
  useEffect(()=>{
    let stop:(()=>void)|undefined; let disposed=false;
    void listen<GeminiEvent>("gemini-stream",event=>{
      const payload=event.payload;
      if(payload.requestId!==assistantRequestRef.current)return;
      if(payload.text)setAssistantAnswer(current=>current+payload.text);
      if(payload.error){setMessage("Gemini assistant: "+payload.error);setAssistantBusy(false);assistantRequestRef.current=null;}
      else if(payload.done){setAssistantBusy(false);assistantRequestRef.current=null;}
    }).then(unlisten=>{if(disposed)unlisten();else stop=unlisten;}).catch(()=>{});
    return()=>{disposed=true;stop?.();};
  },[]);
  useEffect(()=>{ if(!textureCanvasRef.current||!textureMaps)return; const image=new Image(); image.onload=()=>{const ctx=textureCanvasRef.current?.getContext("2d");if(ctx){ctx.clearRect(0,0,512,512);ctx.drawImage(image,0,0,512,512);}};image.src=textureMaps.albedo; },[textureMaps]);

  const updateStore=(patch:Partial<WorkspaceData>)=>setStore(current=>({...current,...patch}));
  const bump=(key:string,asset?:ProAsset)=>setStore(current=>({...current,metrics:{...current.metrics,[key]:(current.metrics[key]??0)+1},events:[...(current.events??[]),{id:crypto.randomUUID(),action:key,at:new Date().toISOString(),assetId:asset?.id,assetName:asset?.name,category:asset?.category}].slice(-1000)}));
  const dispatchToModeler=(eventName:string,detail:unknown)=>{
    onOpenModeler();
    window.setTimeout(()=>window.dispatchEvent(new CustomEvent(eventName,{detail})),140);
  };
  const addAsset=(asset:ProAsset)=>setStore(current=>({...current,assets:[...current.assets.filter(item=>item.id!==asset.id),asset]}));
  const toggleFavorite=(id:string)=>updateStore({favorites:store.favorites.includes(id)?store.favorites.filter(item=>item!==id):[...store.favorites,id]});
  const saveCollection=()=>{
    const name=window.prompt("Name this asset collection"); if(!name?.trim())return;
    updateStore({collections:{...store.collections,[name.trim()]:[...(store.collections[name.trim()]??[])]},activeCollection:name.trim()});
    setMessage("Collection '"+name.trim()+"' created.");
  };
  const addToCollection=()=>{
    if(!selected)return;
    const key=store.activeCollection||"My Collection"; const values=store.collections[key]??[];
    updateStore({collections:{...store.collections,[key]:values.includes(selected.id)?values:[...values,selected.id]}});
    setMessage("Saved "+selected.name+" to "+key+".");
  };
  const applyAsset=(asset:ProAsset)=>{
    if(asset.category==="Materials")dispatchToModeler("forge3d:marketplace-apply-material",{name:asset.name,color:asset.color,roughness:asset.roughness,metalness:asset.metalness});
    else if(asset.category==="Textures") {
      const pattern=asset.tags.includes("fabric")?"Fabric":asset.tags.includes("wood")?"Wood":asset.tags.includes("stone")?"Noise":"Tiles";
      const maps=asset.textureDataUrl?{albedo:asset.textureDataUrl,normal:asset.normalDataUrl??"",roughness:asset.roughnessDataUrl??""}:renderTexture(pattern,asset.color,"#c5cbd4",8,asset.roughness);
      if(!asset.textureDataUrl)addAsset({...asset,textureDataUrl:maps.albedo,normalDataUrl:maps.normal,roughnessDataUrl:maps.roughness});
      dispatchToModeler("forge3d:marketplace-apply-texture",{name:asset.name,textureDataUrl:maps.albedo,normalDataUrl:maps.normal,roughnessDataUrl:maps.roughness});
    }
    else if(asset.category==="HDRI") {
      const preset=asset.tags.includes("sunset")?"Sunset":asset.tags.includes("night")?"Night":"Studio";
      dispatchToModeler("forge3d:marketplace-apply-hdri",{name:asset.name,dataUrl:asset.textureDataUrl||makeHdri(preset),environmentData:asset.environmentData});
    }
    else if(asset.category==="Templates")applyTemplate(asset.id);
    else if(asset.category==="Packs")installAsset(asset);
    else if(asset.vertices?.length)dispatchToModeler("forge3d:marketplace-import",{name:asset.name,kind:"imported",vertices:asset.vertices,indices:asset.indices,color:asset.color,roughness:asset.roughness,metalness:asset.metalness});
    else dispatchToModeler("forge3d:marketplace-import",{name:asset.name,kind:asset.kind,color:asset.color,roughness:asset.roughness,metalness:asset.metalness});
    bump("applied",asset);
  };
  const installAsset=(asset:ProAsset)=>{
    try{
      const ordered=dependencyOrder(asset,allAssets);
      const incompatible=ordered.filter(item=>!isCompatible(item.compatibility));
      if(incompatible.length)throw new Error("Incompatible packages: "+incompatible.map(item=>item.name).join(", "));
      const restricted=ordered.filter(item=>!LICENSES.includes(item.license));
      if(restricted.length)throw new Error("Unrecognized license metadata: "+restricted.map(item=>item.name).join(", "));
      const installed={...store.installed}; ordered.forEach(item=>{installed[item.id]=item.version;});
      updateStore({installed}); bump("installs",asset);
      setMessage("Installed "+ordered.length+" package component(s) with dependencies resolved: "+ordered.map(item=>item.name).join(", ")+".");
      if(asset.category==="Packs")for(const child of ordered.filter(item=>item.category==="Models"))applyAsset(child);
      else if(asset.category==="Templates")applyTemplate(asset.id);
      else applyAsset(asset);
    }catch(error){setMessage("Install blocked: "+String(error));}
  };
  const uninstallAsset=(id:string)=>{
    const dependents=allAssets.filter(asset=>store.installed[asset.id]&&asset.dependencies.includes(id));
    if(dependents.length){setMessage("Cannot uninstall: required by "+dependents.map(item=>item.name).join(", ")+". Remove dependent packs first.");return;}
    const installed={...store.installed};delete installed[id];updateStore({installed});setMessage("Uninstalled "+id+" from the local asset manifest.");
  };
  const toggleAssetFavorite=(id:string)=>{toggleFavorite(id);bump("favoriteChanges");};
  const visibleAssets=useMemo(()=>{
    const ranked=allAssets.map(asset=>({asset,score:rankedScore(asset,query)})).filter(({asset,score})=>(category==="All"||asset.category===category)&&(!query||score>0)&&(!showFreeOnly||asset.license==="CC0 · Public domain"||asset.license.startsWith("CC BY")||asset.license==="MIT")&&(tab!=="Favorites"||store.favorites.includes(asset.id))&&(tab!=="Collections"||(store.collections[store.activeCollection]??[]).includes(asset.id))&&(filterLicense==="All licenses"||asset.license===filterLicense));
    ranked.sort((a,b)=>sort==="Name"?a.asset.name.localeCompare(b.asset.name):sort==="Newest"?b.asset.updatedAt.localeCompare(a.asset.updatedAt):sort==="Rating"?(b.asset.rating??0)-(a.asset.rating??0):b.score-a.score);
    return ranked.map(item=>item.asset);
  },[allAssets,query,category,sort,filterLicense,showFreeOnly,tab,store.favorites,store.collections,store.activeCollection]);
  const packageFor=(asset:ProAsset):PackageFile=>({schemaVersion:1,application:"Forge3D",asset,createdAt:new Date().toISOString(),dependencyPackages:dependencyOrder(asset,allAssets).filter(item=>item.id!==asset.id)});
  const exportPackage=(asset:ProAsset,extension?:string)=>{
    const payload=packageFor(asset);
    const outputExtension=extension??(asset.category==="Packs"?".forgepack":".forgeasset");
    downloadBlob(slugify(asset.name)+outputExtension,JSON.stringify(payload,null,2),"application/json");
    bump("exports",asset);setMessage("Exported complete "+asset.category.toLowerCase()+" package for "+asset.name+".");
  };
  const validatePackage=(value:unknown):ProAsset=>{
    if(!value||typeof value!=="object")throw new Error("Package is not a JSON object.");
    const root=value as Partial<PackageFile>;const asset=root.asset;
    if(root.application!=="Forge3D"||root.schemaVersion!==1||!asset)throw new Error("Unsupported Forge3D package schema.");
    if(typeof asset.id!=="string"||typeof asset.name!=="string"||!asset.name.trim()||typeof asset.category!=="string"||typeof asset.license!=="string"||typeof asset.version!=="string"||typeof asset.compatibility!=="string")throw new Error("Package is missing required metadata.");
    if(!["Models","Materials","HDRI","Textures","Packs","Templates"].includes(asset.category))throw new Error("Package category is invalid.");
    if(!LICENSES.includes(asset.license))throw new Error("Package license is not recognized; inspect and fix its metadata before import.");
    if(!isCompatible(asset.compatibility))throw new Error("Package requires an incompatible Forge3D version.");
    if(!/^\d+\.\d+\.\d+$/.test(asset.version))throw new Error("Package version must use semantic versioning (major.minor.patch).");
    if(!Array.isArray(asset.dependencies)||!Array.isArray(asset.tags))throw new Error("Package dependency and tag lists are malformed.");
    if(!["cube","sphere","cylinder","plane","torus","imported"].includes(asset.kind))throw new Error("Package geometry kind is unsupported.");
    if(!Number.isFinite(asset.roughness)||asset.roughness<0||asset.roughness>1||!Number.isFinite(asset.metalness)||asset.metalness<0||asset.metalness>1)throw new Error("PBR roughness and metalness values must be between 0 and 1.");
    if(asset.vertices!==undefined){
      if(!Array.isArray(asset.vertices)||!asset.vertices.length||asset.vertices.some(vertex=>!Array.isArray(vertex)||vertex.length!==3||vertex.some(value=>!Number.isFinite(value))))throw new Error("Package mesh vertices are invalid.");
      if(!Array.isArray(asset.indices)||!asset.indices.length||asset.indices.some(index=>!Number.isInteger(index)||index<0||index>=asset.vertices!.length))throw new Error("Package mesh indices are invalid.");
    }
    if(asset.category==="Models"&&asset.kind==="imported"&&(!asset.vertices?.length||!asset.indices?.length))throw new Error("Imported model package has no mesh geometry.");
    if(asset.category==="Textures"&&asset.textureDataUrl&&!asset.textureDataUrl.startsWith("data:image/"))throw new Error("Texture map payload is not an image data URL.");
    if(asset.environmentData){
      const env=asset.environmentData;
      if(asset.category!=="HDRI"||!Number.isInteger(env.width)||!Number.isInteger(env.height)||env.width<1||env.height<1||env.width*env.height>8_388_608||typeof env.data!=="string")throw new Error("HDR environment dimensions or payload are invalid.");
      const decoded=decodeFloat32(env.data);
      if(decoded.length!==env.width*env.height*4)throw new Error("HDR environment must contain four floating-point channels per pixel.");
    }
    return asset as ProAsset;
  };
  const importPackageFile=async(file:File)=>{
    setAssetFileBusy(true);
    try{
      const value=JSON.parse(await file.text()) as unknown;
      const root=value as PackageFile;
      const asset=validatePackage(value);
      const dependencies=(root.dependencyPackages??[]).map(dependency=>validatePackage({...root,asset:dependency,dependencyPackages:[]}));
      dependencyOrder(asset,[...allAssets.filter(item=>!dependencies.some(dependency=>dependency.id===item.id)),...dependencies,asset]);
      for(const dependency of dependencies)addAsset(dependency);
      addAsset(asset);
      setSelectedId(asset.id);setMessage("Imported and verified package '"+asset.name+"' plus "+dependencies.length+" dependency package(s) from "+file.name+".");
      bump("packageImports");
    }catch(error){setMessage("Package import rejected: "+String(error));}
    finally{setAssetFileBusy(false);}
  };
  const createCreatorAsset=()=>{
    const name=creatorAssetName.trim();if(!name){setMessage("Enter a name for your asset.");return;}
    const geometry=makeGeometry(creatorKind==="imported"?"cube":creatorKind,32);
    const asset:ProAsset={id:"creator-"+slugify(name)+"-"+Date.now(),name,description:creatorDescription.trim(),category:"Models",kind:creatorKind==="imported"?"cube":creatorKind,color:creatorColor,roughness:.4,metalness:.25,author:store.creator.name||"My Studio",version:creatorVersion,license:creatorLicense,compatibility:"Forge3D 0.1+",dependencies:[],tags:["creator-upload","community"],updatedAt:new Date().toISOString(),vertices:geometry.vertices,indices:geometry.indices};
    addAsset(asset);setSelectedId(asset.id);setCreatorAssetName("");setCreatorDescription("");setMessage("Creator asset built with real mesh geometry. Export its .forgeasset package to share it.");bump("creatorAssets",asset);
  };
  const applyTemplate=(id:string)=>{
    const cube=makeGeometry("cube",16),cylinder=makeGeometry("cylinder",32),plane=makeGeometry("plane",8),sphere=makeGeometry("sphere",40),torus=makeGeometry("torus",32);
    const objects=id==="template-architectural"?[
      {name:"Site Ground",kind:"imported",vertices:plane.vertices,indices:plane.indices,position:[0,-.12,0],rotation:[-Math.PI/2,0,0],scale:[12,12,1],color:"#707b86",roughness:.9,metalness:0},
      {name:"Building Mass A",kind:"imported",vertices:cube.vertices,indices:cube.indices,position:[-2,1.3,0],rotation:[0,0,0],scale:[2.5,2.6,2.5],color:"#9ba8b5",roughness:.8,metalness:.02},
      {name:"Building Mass B",kind:"imported",vertices:cube.vertices,indices:cube.indices,position:[2,.8,-1],rotation:[0,0,0],scale:[2,1.6,2],color:"#aab4c0",roughness:.8,metalness:.02},
      {name:"Focal Column",kind:"imported",vertices:cylinder.vertices,indices:cylinder.indices,position:[0,.9,2.5],rotation:[0,0,0],scale:[.7,1.4,.7],color:"#c1cbd5",roughness:.6,metalness:.05}
    ]:id==="template-sci-fi"?[
      {name:"Reactor Floor",kind:"imported",vertices:plane.vertices,indices:plane.indices,position:[0,-.15,0],rotation:[-Math.PI/2,0,0],scale:[10,10,1],color:"#171e31",roughness:.72,metalness:.38},
      {name:"Reactor Core",kind:"imported",vertices:sphere.vertices,indices:sphere.indices,position:[0,2,0],rotation:[0,0,0],scale:[1.15,1.15,1.15],color:"#65d7ed",roughness:.08,metalness:.32},
      {name:"Inner Reactor Ring",kind:"imported",vertices:torus.vertices,indices:torus.indices,position:[0,2,0],rotation:[Math.PI/2,0,0],scale:[1.8,1.8,1.8],color:"#8a91ff",roughness:.15,metalness:.82},
      {name:"Outer Reactor Ring",kind:"imported",vertices:torus.vertices,indices:torus.indices,position:[0,2,0],rotation:[0,Math.PI/2,0],scale:[2.5,2.5,2.5],color:"#4baacb",roughness:.2,metalness:.72},
      {name:"North Support",kind:"imported",vertices:cylinder.vertices,indices:cylinder.indices,position:[0,.9,-3],rotation:[0,0,0],scale:[.42,1.8,.42],color:"#5d6b89",roughness:.35,metalness:.8},
      {name:"South Support",kind:"imported",vertices:cylinder.vertices,indices:cylinder.indices,position:[0,.9,3],rotation:[0,0,0],scale:[.42,1.8,.42],color:"#5d6b89",roughness:.35,metalness:.8}
    ]:[
      {name:"Studio Ground",kind:"imported",vertices:plane.vertices,indices:plane.indices,position:[0,-.08,0],rotation:[-Math.PI/2,0,0],scale:[8,8,1],color:"#252b37",roughness:.85,metalness:0},
      {name:"Display Pedestal",kind:"imported",vertices:cylinder.vertices,indices:cylinder.indices,position:[0,.45,0],rotation:[0,0,0],scale:[1.8,.7,1.8],color:"#c7d1de",roughness:.25,metalness:.22},
      {name:"Hero Product",kind:"imported",vertices:cube.vertices,indices:cube.indices,position:[0,1.8,0],rotation:[0,.35,0],scale:[1.1,1.1,1.1],color:"#89a2d8",roughness:.25,metalness:.3}
    ];
    const name=id==="template-architectural"?"Architectural Blockout":id==="template-sci-fi"?"Sci-Fi Reactor Chamber":"Product Render Stage";
    dispatchToModeler("forge3d:marketplace-template",{name,objects,environmentDataUrl:makeHdri(id==="template-sci-fi"?"Night":"Studio")});
    bump("templatesApplied");setMessage("Created "+name+" with "+objects.length+" scene objects and a lighting environment.");
  };
    const saveTextureAsset=()=>{
    if(!textureMaps){setMessage("Generate the texture maps first.");return;}
    const name="Texture Lab "+texturePattern+" "+new Date().toLocaleDateString();
    const asset:ProAsset={id:"texture-"+Date.now(),name,description:"Generated seamless albedo, tangent-space normal and roughness maps.",category:"Textures",kind:"plane",color:textureA,roughness:textureRoughness,metalness:0,author:store.creator.name,version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:[],tags:["procedural","texture",texturePattern.toLowerCase(),"seamless"],updatedAt:new Date().toISOString(),textureDataUrl:textureMaps.albedo,normalDataUrl:textureMaps.normal,roughnessDataUrl:textureMaps.roughness};
    addAsset(asset);setSelectedId(asset.id);setMessage("Saved all three generated PBR maps into your offline asset library.");bump("texturesGenerated",asset);
  };
  const generateTexture=()=>{
    try{setTextureMaps(renderTexture(texturePattern,textureA,textureB,textureScale,textureRoughness));setMessage("Generated 512×512 albedo, normal and roughness maps.");}catch(error){setMessage(String(error));}
  };
  const importTextureImage=async(file:File)=>{
    try{
      const source=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);});
      const image=new Image();image.src=source;
      await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("Could not decode the selected image texture."));});
      const canvas=document.createElement("canvas");canvas.width=512;canvas.height=512;
      const context=canvas.getContext("2d");if(!context)throw new Error("Canvas 2D rendering is unavailable.");
      context.drawImage(image,0,0,512,512);const pixels=context.getImageData(0,0,512,512);
      const height=new Float32Array(512*512);
      for(let i=0;i<height.length;i++)height[i]=(pixels.data[i*4]*.2126+pixels.data[i*4+1]*.7152+pixels.data[i*4+2]*.0722)/255;
      const normal=context.createImageData(512,512),rough=context.createImageData(512,512);
      for(let y=0;y<512;y++)for(let x=0;x<512;x++){
        const i=y*512+x,dx=height[y*512+(x+1)%512]-height[y*512+(x+511)%512],dy=height[((y+1)%512)*512+x]-height[((y+511)%512)*512+x];
        const nx=-dx*3,ny=-dy*3,nz=1,len=Math.sqrt(nx*nx+ny*ny+nz*nz),p=i*4;
        normal.data[p]=Math.round((nx/len*.5+.5)*255);normal.data[p+1]=Math.round((ny/len*.5+.5)*255);normal.data[p+2]=Math.round((nz/len*.5+.5)*255);normal.data[p+3]=255;
        const value=Math.round(textureRoughness*255);rough.data[p]=value;rough.data[p+1]=value;rough.data[p+2]=value;rough.data[p+3]=255;
      }
      const n=document.createElement("canvas");n.width=512;n.height=512;n.getContext("2d")!.putImageData(normal,0,0);
      const r=document.createElement("canvas");r.width=512;r.height=512;r.getContext("2d")!.putImageData(rough,0,0);
      setTextureMaps({albedo:canvas.toDataURL("image/png"),normal:n.toDataURL("image/png"),roughness:r.toDataURL("image/png")});
      setMessage("Imported "+file.name+" and derived matching normal and roughness maps.");
    }catch(error){setMessage("Texture import failed: "+String(error));}
  };
  const generateEnvironment=()=>{
    try{const data=makeHdri(hdriPreset);setHdriData(data);setHdriEnvironmentData(undefined);bump("environments");setMessage("Generated 1024×512 equirectangular "+hdriPreset+" lighting environment.");}catch(error){setMessage(String(error));}
  };
  const importHdriFile=async(file:File)=>{
    try{
      const buffer=await file.arrayBuffer();
      const extension=file.name.split(".").pop()?.toLowerCase();
      const parsed=extension==="hdr"?new RGBELoader().setDataType(THREE.FloatType).parse(buffer):extension==="exr"?new EXRLoader().setDataType(THREE.FloatType).parse(buffer):null;
      if(!parsed)throw new Error("Choose a Radiance .hdr or OpenEXR .exr file.");
      const width=parsed.width,height=parsed.height;
      if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>8_388_608)throw new Error("Environment dimensions are invalid or exceed the 16-megapixel safety limit.");
      const source=parsed.data as Float32Array;
      if(!(source instanceof Float32Array))throw new Error("The HDR decoder did not return 32-bit floating-point pixels.");
      const pixels=width*height;
      let rgba:Float32Array;
      if(source.length===pixels*4)rgba=source;
      else if(source.length===pixels*3){rgba=new Float32Array(pixels*4);for(let i=0;i<pixels;i++){rgba[i*4]=source[i*3];rgba[i*4+1]=source[i*3+1];rgba[i*4+2]=source[i*3+2];rgba[i*4+3]=1;}}
      else throw new Error("Unsupported HDR channel layout: expected RGB or RGBA pixels.");
      for(let i=0;i<rgba.length;i++)if(!Number.isFinite(rgba[i]))rgba[i]=i%4===3?1:0;
      const environmentData={width,height,data:encodeFloat32(rgba)};
      const preview=environmentThumbnail(rgba,width,height);
      setHdriEnvironmentData(environmentData);setHdriData(preview);
      setMessage("Imported "+file.name+" as a "+width+"×"+height+" floating-point HDR environment. Full precision is retained in the asset package.");
    }catch(error){setMessage("HDR/EXR import failed: "+String(error));}
  };
  const saveEnvironment=()=>{
    if(!hdriData){setMessage("Generate an environment before saving.");return;}
    const asset:ProAsset={id:"hdri-"+Date.now(),name:hdriPreset+" Environment",description:hdriEnvironmentData?"Imported floating-point HDR/EXR environment for physically based reflections and scene background.":"Generated equirectangular lighting environment for scene reflections and background.",category:"HDRI",kind:"sphere",color:"#a4b5d4",roughness:.8,metalness:0,author:store.creator.name,version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:[],tags:["hdri",hdriEnvironmentData?"imported-float":"procedural",hdriPreset.toLowerCase()],updatedAt:new Date().toISOString(),textureDataUrl:hdriData,environmentData:hdriEnvironmentData};
    addAsset(asset);setSelectedId(asset.id);setMessage("Saved generated environment into the offline HDRI library.");bump("environments",asset);
  };
  const runQualityCheck=(asset:ProAsset)=>{
    const problems:string[]=[];
    if(!LICENSES.includes(asset.license))problems.push("License is not from the approved metadata list.");
    if(!isCompatible(asset.compatibility))problems.push("Compatibility declaration does not match Forge3D 0.1.x.");
    if(!/^\d+\.\d+\.\d+/.test(asset.version))problems.push("Version must use semantic versioning (major.minor.patch).");
    if(!asset.name.trim()||asset.name.length>100)problems.push("Asset name is empty or too long.");
    if(!/^\d+\.\d+\.\d+$/.test(asset.version))problems.push("Version must be semantic major.minor.patch.");
    for(const id of asset.dependencies)if(!allAssets.some(item=>item.id===id))problems.push("Missing dependency: "+id);
    if(asset.category==="Models"&&asset.kind==="imported"&&(!asset.vertices?.length||!asset.indices?.length))problems.push("Model geometry is missing.");
    if(asset.category==="Textures"&&!asset.textureDataUrl)problems.push("Texture package has no albedo map.");
    if(asset.category==="HDRI"&&!asset.textureDataUrl)problems.push("HDRI package has no environment image.");
    if(asset.category==="Packs")try{dependencyOrder(asset,allAssets);}catch(error){problems.push(String(error));}
    return problems;
  };
  const addReview=async()=>{
    if(!selected)return;
    const review:Review={author:store.creator.name||"Local User",rating:reviewRating,text:reviewText.trim(),createdAt:new Date().toISOString()};
    if(!review.text){setMessage("Write a review before submitting.");return;}
    const reviews={...store.reviews,[selected.id]:[...(store.reviews[selected.id]??[]),review]};
    updateStore({reviews});setReviewText("");bump("reviews",selected);
    if(!remoteRegistry||!communityToken.trim()){
      setMessage("Review saved locally. Connect a registry and publishing token to share it with the community.");
      return;
    }
    try{
      const token=communityToken.trim(),repo=communityRepo.trim(),branch=communityBranch.trim()||"main";
      const file=await readGithubFile(repo,"forge3d-marketplace/registry.json",branch,token);
      if(!file)throw new Error("The community registry was not found.");
      const registry:RegistryFile=JSON.parse(file.content);
      registry.reviews={...(registry.reviews??{}),[selected.id]:[...(registry.reviews?.[selected.id]??[]),review]};
      await writeGithubFiles(repo,branch,token,[{path:"forge3d-marketplace/registry.json",content:JSON.stringify(registry,null,2)}],"Publish Forge3D community review for "+selected.name);
      setRemoteRegistry(registry);setMessage("Review saved locally and published to the community registry.");
    }catch(error){setMessage("Review saved locally, but community publishing failed: "+String(error));}
  };
  const checkUpdates=async()=>{
    if(!remoteRegistry){setMessage("Connect and load your community registry first to check publisher updates.");return;}
    const latest=new Map(remoteRegistry.assets.map(item=>[item.id,item.version]));
    const updates=Object.entries(store.installed).filter(([id,version])=>latest.has(id)&&compareVersions(latest.get(id)!,version)>0);
    setMessage(updates.length?updates.length+" update(s) are available: "+updates.map(([id])=>id).join(", "):"All installed packages match the connected registry.");
    bump("updateChecks");
  };
  const githubHeaders=(token?:string):Record<string,string>=>{
    const headers:Record<string,string>={"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};
    if(token)headers.Authorization="Bearer "+token;
    return headers;
  };
  const readGithubFile=async(repo:string,path:string,branch:string,token?:string)=>{
    const response=await fetch("https://api.github.com/repos/"+repo+"/contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref="+encodeURIComponent(branch),{headers:githubHeaders(token)});
    if(response.status===404)return null;
    if(!response.ok)throw new Error("GitHub read failed (HTTP "+response.status+"). Check repository, branch and token permissions.");
    const result=await response.json() as {content?:string;sha?:string;download_url?:string};
    if(result.content)return {content:decodeBase64(result.content),sha:result.sha??"",downloadUrl:result.download_url??""};
    if(result.download_url){
      const raw=await fetch(result.download_url,{headers:githubHeaders(token)});
      if(!raw.ok)throw new Error("GitHub raw asset download failed (HTTP "+raw.status+").");
      return {content:await raw.text(),sha:result.sha??"",downloadUrl:result.download_url};
    }
    throw new Error("GitHub returned a file without content or a download URL.");
  };
  const writeGithubFiles=async(repo:string,branch:string,token:string,files:Array<{path:string;content:string}>,messageText:string)=>{
    const headers={...githubHeaders(token),"Content-Type":"application/json"};
    const branchPath=branch.split("/").map(encodeURIComponent).join("/");
    const refResponse=await fetch("https://api.github.com/repos/"+repo+"/git/ref/heads/"+branchPath,{headers});
    if(!refResponse.ok)throw new Error("Could not resolve target Git branch (HTTP "+refResponse.status+").");
    const ref=await refResponse.json() as {object?:{sha?:string}};
    const parentSha=ref.object?.sha;
    if(!parentSha)throw new Error("GitHub did not return the target branch commit.");
    const parentResponse=await fetch("https://api.github.com/repos/"+repo+"/git/commits/"+parentSha,{headers});
    if(!parentResponse.ok)throw new Error("Could not read target Git commit (HTTP "+parentResponse.status+").");
    const parent=await parentResponse.json() as {tree?:{sha?:string}};
    if(!parent.tree?.sha)throw new Error("Target Git commit has no tree.");
    const blobs=await Promise.all(files.map(async file=>{
      const response=await fetch("https://api.github.com/repos/"+repo+"/git/blobs",{method:"POST",headers,body:JSON.stringify({content:file.content,encoding:"utf-8"})});
      if(!response.ok)throw new Error("Git blob upload failed for "+file.path+" (HTTP "+response.status+").");
      const result=await response.json() as {sha?:string};
      if(!result.sha)throw new Error("GitHub did not return a blob hash for "+file.path+".");
      return {path:file.path,mode:"100644",type:"blob",sha:result.sha};
    }));
    const treeResponse=await fetch("https://api.github.com/repos/"+repo+"/git/trees",{method:"POST",headers,body:JSON.stringify({base_tree:parent.tree.sha,tree:blobs})});
    if(!treeResponse.ok)throw new Error("Git tree creation failed (HTTP "+treeResponse.status+").");
    const tree=await treeResponse.json() as {sha?:string};
    if(!tree.sha)throw new Error("GitHub did not return the new tree hash.");
    const commitResponse=await fetch("https://api.github.com/repos/"+repo+"/git/commits",{method:"POST",headers,body:JSON.stringify({message:messageText,tree:tree.sha,parents:[parentSha]})});
    if(!commitResponse.ok)throw new Error("Git commit creation failed (HTTP "+commitResponse.status+").");
    const commit=await commitResponse.json() as {sha?:string};
    if(!commit.sha)throw new Error("GitHub did not return the new commit hash.");
    const updateResponse=await fetch("https://api.github.com/repos/"+repo+"/git/refs/heads/"+branchPath,{method:"PATCH",headers,body:JSON.stringify({sha:commit.sha,force:false})});
    if(!updateResponse.ok)throw new Error("The commit was created, but the branch update was rejected (HTTP "+updateResponse.status+"). Refresh and retry.");
    return commit.sha;
  };
  const loadCommunity=async()=>{
    if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(communityRepo.trim())){setMessage("Enter a repository in owner/name format.");return;}
    setRemoteBusy(true);
    try{
      const token=communityToken.trim();
      const file=await readGithubFile(communityRepo.trim(),"forge3d-marketplace/registry.json",communityBranch.trim()||"main",token);
      if(!file)throw new Error("Registry not found. Publish the first asset from Creator Studio to create it.");
      const registry=JSON.parse(file.content) as RegistryFile;
      if(registry.schemaVersion!==1||!Array.isArray(registry.assets))throw new Error("Registry schema is invalid.");
      setRemoteRegistry(registry);
      const newVersions=Object.entries(store.installed).filter(([id,version])=>{const latest=registry.assets.find(item=>item.id===id);return latest&&compareVersions(latest.version,version)>0;});
      setMessage("Loaded "+registry.assets.length+" community packages and "+newVersions.length+" update(s) from "+communityRepo+".");
    }catch(error){setMessage("Community sync failed: "+String(error));}
    finally{setRemoteBusy(false);}
  };
  const readCommunityPackage=async(entry:RegistryEntry)=>{
    const token=communityToken.trim();
    const file=await readGithubFile(communityRepo.trim(),entry.file,communityBranch.trim()||"main",token);
    if(!file)throw new Error("Package file is missing from the registry repository.");
    const root=JSON.parse(file.content) as PackageFile;
    const asset=validatePackage(root);
    if(asset.id!==entry.id||asset.version!==entry.version)throw new Error("Package identity/version does not match the registry metadata.");
    const dependencies=(root.dependencyPackages??[]).map(dependency=>validatePackage({...root,asset:dependency,dependencyPackages:[]}));
    const ordered=dependencyOrder(asset,[...allAssets.filter(item=>!dependencies.some(dependency=>dependency.id===item.id)),...dependencies,asset]);
    if(ordered.some(item=>!isCompatible(item.compatibility)||!LICENSES.includes(item.license)))throw new Error("The dependency graph contains an incompatible or unlicensed asset.");
    return {asset,dependencies,ordered};
  };
  const downloadCommunityAsset=async(entry:RegistryEntry)=>{
    setRemoteBusy(true);
    try{
      const result=await readCommunityPackage(entry);
      const additions=[...result.dependencies,result.asset];
      setStore(current=>{
        const installed={...current.installed};
        result.ordered.forEach(item=>{installed[item.id]=item.version;});
        return {...current,assets:[...current.assets.filter(item=>!additions.some(addition=>addition.id===item.id)),...additions],installed};
      });
      setSelectedId(result.asset.id);setTab("Library");
      if(result.asset.category==="Templates")applyTemplate(result.asset.id);
      else if(result.asset.category==="Packs")result.ordered.filter(item=>item.category==="Models").forEach(applyAsset);
      else applyAsset(result.asset);
      setMessage("Downloaded and installed "+result.asset.name+" with "+result.dependencies.length+" bundled dependencies.");
      bump("communityDownloads",result.asset);
    }catch(error){setMessage("Community package rejected: "+String(error));}
    finally{setRemoteBusy(false);}
  };
  const updateAllFromRegistry=async()=>{
    if(!remoteRegistry){setMessage("Load a community registry before checking for package updates.");return;}
    const targets=remoteRegistry.assets.filter(entry=>store.installed[entry.id]&&compareVersions(entry.version,store.installed[entry.id])>0);
    if(!targets.length){setMessage("No newer versions are available in the connected registry.");return;}
    setRemoteBusy(true);
    try{
      const downloaded=await Promise.all(targets.map(entry=>readCommunityPackage(entry)));
      const additions=downloaded.flatMap(item=>[...item.dependencies,item.asset]);
      const installed:Record<string,string>={};
      downloaded.forEach(item=>item.ordered.forEach(asset=>{installed[asset.id]=asset.version;}));
      setStore(current=>({...current,assets:[...current.assets.filter(asset=>!additions.some(addition=>addition.id===asset.id)),...additions],installed:{...current.installed,...installed},metrics:{...current.metrics,updatesApplied:(current.metrics.updatesApplied??0)+targets.length}}));
      setMessage("Updated "+targets.length+" installed package(s) from "+communityRepo+".");
    }catch(error){setMessage("Update operation stopped safely: "+String(error));}
    finally{setRemoteBusy(false);}
  };
  const publishCommunityAsset=async()=>{
    if(!selected){setMessage("Select a creator asset to publish.");return;}
    if(!communityToken.trim()){setMessage("Publishing requires a GitHub token with Contents: read and write on the selected repository.");return;}
    if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(communityRepo.trim())){setMessage("Enter a repository in owner/name format.");return;}
    if(runQualityCheck(selected).length){setMessage("Quality check failed. Fix the asset before publishing.");return;}
    setRemoteBusy(true);
    try{
      const repo=communityRepo.trim(),branch=communityBranch.trim()||"main",token=communityToken.trim();
      const filePath="forge3d-marketplace/assets/"+slugify(selected.id)+".forgeasset";
      const registryFile=await readGithubFile(repo,"forge3d-marketplace/registry.json",branch,token);
      const registry:RegistryFile=registryFile?JSON.parse(registryFile.content) as RegistryFile:{schemaVersion:1,assets:[]};
      const entry:RegistryEntry={id:selected.id,name:selected.name,author:selected.author,version:selected.version,category:selected.category,license:selected.license,compatibility:selected.compatibility,file:filePath,updatedAt:new Date().toISOString(),tags:selected.tags};
      registry.assets=[...registry.assets.filter(item=>item.id!==selected.id),entry];
      const creatorProfile:Creator={name:store.creator.name,bio:store.creator.bio,website:store.creator.website,contact:store.creator.contact};
      registry.creators=[...(registry.creators??[]).filter(item=>item.name!==creatorProfile.name),creatorProfile];
      const packageContent=JSON.stringify(packageFor(selected),null,2);
      const registryContent=JSON.stringify(registry,null,2);
      const commitSha=await writeGithubFiles(repo,branch,token,[
        {path:filePath,content:packageContent},
        {path:"forge3d-marketplace/registry.json",content:registryContent}
      ],"Publish Forge3D asset and registry entry: "+selected.name);
      setRemoteRegistry(registry);setMessage("Published "+selected.name+" to "+repo+" in commit "+commitSha.slice(0,7)+". The public registry now contains "+registry.assets.length+" package(s).");bump("communityPublishes",selected);
    }catch(error){setMessage("Publish failed: "+String(error));}
    finally{setRemoteBusy(false);}
  };
  const askAssistant=async()=>{
    const prompt=assistantPrompt.trim();if(!prompt){setMessage("Describe the asset or problem you need help with.");return;}
    const ranked=allAssets.map(asset=>({asset,score:rankedScore(asset,prompt)})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,5);
    if(!geminiAvailable){
      setAssistantAnswer(ranked.length?"Offline catalog analysis:\n"+ranked.map(item=>item.asset.name+" · "+item.asset.category+" · "+item.asset.license).join("\n")+"\n\nThese are relevance-ranked matches from your local catalog. Connect Gemini in AI Assistant settings for generative asset guidance.":"No strong local catalog matches. Try specifying a material, style, object type or lighting setup.");
      return;
    }
    const requestId=crypto.randomUUID();assistantRequestRef.current=requestId;setAssistantAnswer("");setAssistantBusy(true);
    const context=ranked.map(item=>item.asset.name+" ("+item.asset.category+", tags: "+item.asset.tags.join(", ")+")").join("; ");
    try{await invoke("gemini_chat",{requestId,model:"models/gemini-2.5-flash",prompt:"You are Forge3D's production asset assistant. Give actionable modelling, material, texture, lighting and compatibility advice. Local catalog context: "+context+". User request: "+prompt});}
    catch(error){setAssistantAnswer("Gemini could not complete the request: "+String(error)+"\n\nLocal matches:\n"+ranked.map(item=>item.asset.name).join("\n"));setAssistantBusy(false);assistantRequestRef.current=null;}
  };
  const importModelAsset=async()=>{
    const chosen=await openDialog({multiple:false,filters:[{name:"3D models",extensions:["obj","stl","glb","gltf"]}]});
    if(typeof chosen!=="string")return;
    setAssetFileBusy(true);
    try{
      const mesh=await invoke<{name:string;vertices:number[][];indices:number[]}>("import_mesh",{path:chosen});
      if(!mesh.vertices?.length||!mesh.indices?.length)throw new Error("The selected file did not contain an indexed mesh.");
      const asset:ProAsset={id:"import-"+slugify(mesh.name)+"-"+Date.now(),name:mesh.name,description:"Imported mesh geometry from "+chosen.split(/[\\/]/).pop()+".",category:"Models",kind:"imported",vertices:mesh.vertices,indices:mesh.indices,color:"#899cff",roughness:.42,metalness:.24,author:store.creator.name||"My Studio",version:"1.0.0",license:"Proprietary · All rights reserved",compatibility:"Forge3D 0.1+",dependencies:[],tags:["model","imported","local"],updatedAt:new Date().toISOString()};
      addAsset(asset);setSelectedId(asset.id);setMessage("Imported "+asset.name+" into your persistent offline library.");
      bump("modelImports",asset);
    }catch(error){setMessage("Model import failed: "+String(error));}
    finally{setAssetFileBusy(false);}
  };
  const startBatchConversion=async()=>{
    const paths=await openDialog({multiple:true,filters:[{name:"Supported models",extensions:["obj","stl","glb","gltf"]}]});
    if(!paths||!Array.isArray(paths)||!paths.length)return;
    setBatchBusy(true);let count=0;
    try{
      for(const path of paths){
        const mesh=await invoke<{name:string;vertices:number[][];indices:number[]}>("import_mesh",{path});
        const output=await saveDialog({defaultPath:mesh.name+".obj",filters:[{name:"OBJ mesh",extensions:["obj"]},{name:"STL mesh",extensions:["stl"]},{name:"Binary glTF",extensions:["glb"]}]});
        if(!output)continue;
        if(output.toLowerCase().endsWith(".glb")){
          const geometry=new THREE.BufferGeometry();
          geometry.setAttribute("position",new THREE.Float32BufferAttribute(mesh.vertices.flat(),3));
          geometry.setIndex(mesh.indices);geometry.computeVertexNormals();
          const scene=new THREE.Scene();
          scene.add(new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:"#899cff",roughness:.45,metalness:.2})));
          const exporter=new GLTFExporter();
          const binary=await new Promise<ArrayBuffer>((resolve,reject)=>exporter.parse(scene,result=>{
            if(result instanceof ArrayBuffer)resolve(result);else reject(new Error("GLB conversion did not produce a binary buffer."));
          },error=>reject(error),{binary:true}));
          await invoke("write_binary_file",{path:output,bytes:Array.from(new Uint8Array(binary))});
          geometry.dispose();
        }else{
          await invoke("export_mesh",{path:output,vertices:mesh.vertices,indices:mesh.indices});
        }
        count++;
      }
      setMessage("Converted and saved "+count+" of "+paths.length+" mesh file(s).");bump("batchConversions");
    }catch(error){setMessage("Batch conversion stopped after "+count+" file(s): "+String(error));}
    finally{setBatchBusy(false);}
  };
  const createProcedural=()=>{
    const geometry=makeGeometry(proceduralKind,proceduralDetail);
    const name="Procedural "+proceduralKind+" "+new Date().toLocaleTimeString();
    const asset:ProAsset={id:"procedural-"+slugify(name)+"-"+Date.now(),name,description:"Procedurally generated editable mesh with "+geometry.vertices.length+" vertices and "+geometry.indices.length/3+" triangles.",category:"Models",kind:"imported",vertices:geometry.vertices,indices:geometry.indices,color:creatorColor,roughness:proceduralRoughness,metalness:proceduralMetalness,author:store.creator.name||"My Studio",version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:[],tags:["model","procedural",proceduralKind],updatedAt:new Date().toISOString()};
    addAsset(asset);setSelectedId(asset.id);setTab("Library");applyAsset(asset);
    bump("proceduralMeshes",asset);setMessage("Generated and saved "+name+" with "+geometry.vertices.length+" vertices and "+geometry.indices.length/3+" triangles.");
  };

  const qualityProblems=selected?runQualityCheck(selected):[];
  const ratingRows=selected?[...(store.reviews[selected.id]??[]),...(remoteRegistry?.reviews?.[selected.id]??[])].filter((review,index,rows)=>rows.findIndex(item=>item.author===review.author&&item.createdAt===review.createdAt)===index):[];
  const averageRating=ratingRows.length?ratingRows.reduce((sum,item)=>sum+item.rating,0)/ratingRows.length:(selected?.rating??0);
  const installedRows=Object.entries(store.installed).map(([id,version])=>({asset:allAssets.find(item=>item.id===id),version})).filter(item=>item.asset);
  const currentVersionFor=(asset:ProAsset)=>remoteRegistry?.assets.find(entry=>entry.id===asset.id)?.version??asset.version;
  const analyticsData=useMemo(()=>{
    const events=store.events??[];
    const now=new Date();
    const daily=Array.from({length:7},(_,index)=>{
      const day=new Date(now);day.setHours(0,0,0,0);day.setDate(now.getDate()-(6-index));
      const end=new Date(day);end.setDate(day.getDate()+1);
      return {label:day.toLocaleDateString(undefined,{weekday:"short"}),date:day.toISOString().slice(0,10),count:events.filter(event=>{const at=new Date(event.at);return at>=day&&at<end;}).length};
    });
    const byAsset=new Map<string,{name:string;count:number;category?:AssetCategory}>();
    for(const event of events)if(event.assetId){
      const current=byAsset.get(event.assetId)??{name:event.assetName??event.assetId,count:0,category:event.category};
      current.count++;byAsset.set(event.assetId,current);
    }
    const byCategory=new Map<string,number>();
    for(const event of events)if(event.category)byCategory.set(event.category,(byCategory.get(event.category)??0)+1);
    return {daily,topAssets:Array.from(byAsset.values()).sort((a,b)=>b.count-a.count).slice(0,6),categories:Array.from(byCategory.entries()).sort((a,b)=>b[1]-a[1]),recent:events.slice(-12).reverse()};
  },[store.events]);

  return (
    <section className="mpx-root">
      <header className="mpx-header">
        <div><span className="mpx-eyebrow">FORGE3D · PRO ASSET PIPELINE</span><h2>Marketplace Workbench <span>PRO</span></h2><p>Production asset workflows, persistent installs, shareable packages and real scene integration.</p></div>
        <div className="mpx-stats"><div><strong>{allAssets.length}</strong><small>ASSETS</small></div><div><strong>{installCount}</strong><small>INSTALLED</small></div><div><strong>{updateCount}</strong><small>UPDATES</small></div></div>
      </header>
      <nav className="mpx-tabs">{TABS.map(item=><button key={item} className={tab===item?"active":""} onClick={()=>setTab(item)}>{item}{item==="Asset Quality"&&selected&&qualityProblems.length>0?<i>{qualityProblems.length}</i>:null}{item==="Community"&&remoteRegistry?<i>{remoteRegistry.assets.length}</i>:null}</button>)}</nav>
      <main className="mpx-main">
        {(tab==="Library"||tab==="Favorites"||tab==="Collections")&&<div className="mpx-layout">
          <div className="mpx-catalog">
            <div className="mpx-toolbar"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Semantic search: brushed titanium, outdoor lighting, seamless stone…"/><select value={category} onChange={e=>setCategory(e.target.value as "All"|AssetCategory)}><option>All</option>{(["Models","Materials","HDRI","Textures","Packs","Templates"] as AssetCategory[]).map(value=><option key={value}>{value}</option>)}</select><select value={filterLicense} onChange={e=>setFilterLicense(e.target.value)}><option>All licenses</option>{LICENSES.map(value=><option key={value}>{value}</option>)}</select><select value={sort} onChange={e=>setSort(e.target.value)}><option>Relevance</option><option>Name</option><option>Newest</option><option>Rating</option></select></div>
            <div className="mpx-filterline"><button className={showFreeOnly?"selected":""} onClick={()=>setShowFreeOnly(value=>!value)}>Free assets only</button><span>{visibleAssets.length} matching assets · drag a card into the 3D viewport</span><label>Collection <select value={store.activeCollection} onChange={e=>updateStore({activeCollection:e.target.value})}>{Object.keys(store.collections).map(name=><option key={name}>{name}</option>)}</select></label><button onClick={saveCollection}>＋ Collection</button><button onClick={addToCollection}>Save selected</button></div>
            <div className="mpx-grid">{visibleAssets.map(asset=><article key={asset.id} className={"mpx-card "+(selectedId===asset.id?"selected":"")} draggable onDragStart={event=>{event.dataTransfer.setData("application/x-forge3d-asset",JSON.stringify({name:asset.name,category:asset.category,kind:asset.kind,color:asset.color,roughness:asset.roughness,metalness:asset.metalness,textureDataUrl:asset.textureDataUrl,normalDataUrl:asset.normalDataUrl,roughnessDataUrl:asset.roughnessDataUrl,environmentData:asset.environmentData,vertices:asset.vertices,indices:asset.indices}));event.dataTransfer.effectAllowed="copy";}} onClick={()=>setSelectedId(asset.id)}><div className="mpx-art" style={{background:"radial-gradient(circle at 50% 35%, "+asset.color+"88, #111827 74%)"}}><span>{asset.category==="Materials"?"◉":asset.category==="HDRI"?"☼":asset.category==="Textures"?"▧":asset.category==="Packs"?"▦":asset.category==="Templates"?"▤":"◇"}</span><button title="Favorite" onClick={event=>{event.stopPropagation();toggleAssetFavorite(asset.id);}}>{store.favorites.includes(asset.id)?"♥":"♡"}</button></div><div className="mpx-cardbody"><div className="mpx-cardmeta"><span>{asset.category}</span><span>{store.installed[asset.id]?"INSTALLED":asset.license.startsWith("CC")?"FREE":"LICENSE"}</span></div><strong>{asset.name}</strong><small>{asset.author} · v{asset.version}</small><div className="mpx-cardactions"><button onClick={event=>{event.stopPropagation();applyAsset(asset);}}>Use in scene</button><button onClick={event=>{event.stopPropagation();exportPackage(asset);}}>Export</button></div></div></article>)}</div>
            {visibleAssets.length===0&&<div className="mpx-empty">No assets match this search. Change the filters or import a .forgeasset package.</div>}
            <div className="mpx-toolsbar"><button onClick={()=>setTab("Pack Manager")}>Open package manager</button><button onClick={()=>setTab("Texture Studio")}>Create a texture</button><button onClick={()=>setTab("Lighting Lab")}>Build an HDRI</button><button disabled={assetFileBusy} onClick={()=>void importModelAsset()}>{assetFileBusy?"Importing model…":"Import 3D model"}</button><button disabled={batchBusy} onClick={()=>void startBatchConversion()}>{batchBusy?"Converting…":"Batch convert meshes"}</button></div>
          </div>
          <aside className="mpx-inspector"><div className="mpx-inspector-title"><div><span>SELECTED ASSET</span><strong>{selected.name}</strong></div><b>{selected.category}</b></div><div className="mpx-preview"><Canvas camera={{position:[2.8,2.2,3.3],fov:38}}><color attach="background" args={["#101725"]}/><ambientLight intensity={1.1}/><directionalLight position={[4,5,4]} intensity={2}/><pointLight position={[-3,2,-1]} color={selected.color} intensity={3}/><PreviewMesh asset={selected}/><OrbitControls autoRotate autoRotateSpeed={1.1} enablePan={false}/></Canvas></div><p>{selected.description||"Production-ready Forge3D asset."}</p><div className="mpx-meta"><span>Version</span><strong>{selected.version}</strong><span>License</span><strong>{selected.license}</strong><span>Compatibility</span><strong>{selected.compatibility}</strong><span>Dependencies</span><strong>{selected.dependencies.length?selected.dependencies.join(", "):"None"}</strong><span>Rating</span><strong>★ {averageRating.toFixed(1)} ({ratingRows.length} local reviews)</strong><span>Installed</span><strong>{store.installed[selected.id]??"Not installed"}</strong></div><div className="mpx-inspector-actions"><button className="primary" onClick={()=>applyAsset(selected)}>Apply / Import</button><button onClick={()=>installAsset(selected)}>Install + dependencies</button><button onClick={()=>exportPackage(selected)}>Export package</button></div><div className="mpx-reviewbox"><strong>Rate and review</strong><select value={reviewRating} onChange={e=>setReviewRating(Number(e.target.value))}>{[5,4,3,2,1].map(v=><option key={v} value={v}>{v} stars</option>)}</select><textarea rows={2} value={reviewText} onChange={e=>setReviewText(e.target.value)} placeholder="Describe quality, workflow and any issues…"/><button onClick={addReview}>Submit review</button>{ratingRows.slice(-3).reverse().map((review,i)=><div key={i}><b>★ {review.rating} · {review.author}</b><p>{review.text}</p></div>)}</div></aside>
        </div>}
        {tab==="Procedural Generator"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">PARAMETRIC GEOMETRY WORKSHOP</span><h3>Procedural Asset Generator</h3><p>Generate editable meshes at configurable subdivision density, preview their geometry and PBR response, then save the result into your local library and insert it into the current scene.</p></div><div className="mpx-lab-grid"><div className="mpx-panel"><label>Base geometry<select value={proceduralKind} onChange={e=>setProceduralKind(e.target.value as GeometryKind)}>{["cube","sphere","cylinder","plane","torus"].map(kind=><option key={kind} value={kind}>{kind}</option>)}</select></label><label>Mesh detail<input type="range" min="8" max="96" step="4" value={proceduralDetail} onChange={e=>setProceduralDetail(Number(e.target.value))}/><output>{proceduralDetail} segments</output></label><label>Surface color<input type="color" value={creatorColor} onChange={e=>setCreatorColor(e.target.value)}/></label><label>Roughness<input type="range" min="0" max="1" step=".01" value={proceduralRoughness} onChange={e=>setProceduralRoughness(Number(e.target.value))}/><output>{proceduralRoughness.toFixed(2)}</output></label><label>Metalness<input type="range" min="0" max="1" step=".01" value={proceduralMetalness} onChange={e=>setProceduralMetalness(Number(e.target.value))}/><output>{proceduralMetalness.toFixed(2)}</output></label><button className="primary" onClick={createProcedural}>Generate, save and add to scene</button></div><div className="mpx-preview"><Canvas camera={{position:[2.8,2.2,3.3],fov:38}}><color attach="background" args={["#101725"]}/><ambientLight intensity={1.1}/><directionalLight position={[4,5,4]} intensity={2}/><PreviewMesh asset={{id:"procedural-preview",name:"Procedural preview",description:"",category:"Models",kind:proceduralKind,color:creatorColor,roughness:proceduralRoughness,metalness:proceduralMetalness,author:"Preview",version:"1.0.0",license:"CC0 · Public domain",compatibility:"Forge3D 0.1+",dependencies:[],tags:[],updatedAt:""}}/><OrbitControls autoRotate enablePan={false}/></Canvas></div></div></div>}
        {tab==="Texture Studio"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">PROCEDURAL PBR AUTHORING</span><h3>Texture Studio</h3><p>Create seamless 512×512 albedo, tangent-space normal and roughness maps. Save the complete set in your offline library or apply it directly to a selected mesh.</p></div><div className="mpx-lab-grid"><div className="mpx-panel"><label>Pattern family<select value={texturePattern} onChange={e=>setTexturePattern(e.target.value)}>{["Noise","Marble","Wood","Fabric","Tiles","Bricks","Metal"].map(item=><option key={item}>{item}</option>)}</select></label><label>Primary color<input type="color" value={textureA} onChange={e=>setTextureA(e.target.value)}/></label><label>Secondary color<input type="color" value={textureB} onChange={e=>setTextureB(e.target.value)}/></label><label>Pattern frequency <input type="range" min="1" max="16" value={textureScale} onChange={e=>setTextureScale(Number(e.target.value))}/><output>{textureScale}</output></label><label>Roughness <input type="range" min="0" max="1" step=".01" value={textureRoughness} onChange={e=>setTextureRoughness(Number(e.target.value))}/><output>{textureRoughness.toFixed(2)}</output></label><label className="mpx-filebutton">Import image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void importTextureImage(file);e.currentTarget.value="";}}/></label><button className="primary" onClick={generateTexture}>Generate PBR maps</button><button disabled={!textureMaps} onClick={saveTextureAsset}>Save texture set to library</button><button disabled={!textureMaps} onClick={()=>dispatchToModeler("forge3d:marketplace-apply-texture",{name:"Texture Studio",textureDataUrl:textureMaps?.albedo,normalDataUrl:textureMaps?.normal,roughnessDataUrl:textureMaps?.roughness})}>Apply maps to selected object</button></div><div className="mpx-preview-stack"><div className="mpx-texture-preview"><canvas ref={textureCanvasRef} width={512} height={512}/>{!textureMaps&&<span>Generate a material to preview</span>}</div><div className="mpx-maprow">{textureMaps?<><div><img src={textureMaps.albedo}/><span>ALBEDO / COLOR</span></div><div><img src={textureMaps.normal}/><span>TANGENT NORMAL</span></div><div><img src={textureMaps.roughness}/><span>ROUGHNESS</span></div></>:<p>Three physically based maps are generated together. No external texture package is required.</p>}</div></div></div></div>}
        {tab==="Lighting Lab"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">ENVIRONMENT LIGHTING</span><h3>HDRI Lighting Lab</h3><p>Build an equirectangular environment map, apply it as scene background and reflection environment, or save it as a reusable HDRI asset.</p></div><div className="mpx-lab-grid"><div className="mpx-panel"><label>Environment preset<select value={hdriPreset} onChange={e=>setHdriPreset(e.target.value)}>{["Studio","Sunset","Night"].map(v=><option key={v}>{v}</option>)}</select></label><button className="primary" onClick={generateEnvironment}>Generate 1024×512 environment</button><button disabled={!hdriData} onClick={()=>dispatchToModeler("forge3d:marketplace-apply-hdri",{name:hdriPreset+" Environment",dataUrl:hdriData,environmentData:hdriEnvironmentData})}>Apply to current scene</button><button disabled={!hdriData} onClick={saveEnvironment}>Save environment to library</button><label className="mpx-filebutton">Import .HDR / .EXR<input type="file" accept=".hdr,.exr" onChange={e=>{const file=e.target.files?.[0];if(file)void importHdriFile(file);e.currentTarget.value="";}}/></label><p className="mpx-hint">Radiance HDR and OpenEXR files are imported as floating-point environment maps. Generated presets remain available as lightweight 8-bit maps.</p></div><div className="mpx-environment-preview">{hdriData?<img src={hdriData} alt="Generated equirectangular HDRI environment"/>:<div>Environment preview will appear here</div>}</div></div></div>}
        {tab==="Pack Manager"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">LOCAL INSTALLATION & DEPENDENCIES</span><h3>Asset Pack Manager</h3><p>Install complete dependency graphs, export portable .forgeasset/.forgepack packages, import shared files, inspect versions and uninstall safely.</p></div><div className="mpx-toolsbar"><label className="mpx-filebutton">{assetFileBusy?"Importing…":"Import package"}<input type="file" accept=".forgeasset,.forgepack,.json" disabled={assetFileBusy} onChange={e=>{const file=e.target.files?.[0];if(file)void importPackageFile(file);e.currentTarget.value="";}}/></label><button onClick={()=>void checkUpdates()}>Check remote versions</button><button disabled={remoteBusy||!remoteRegistry||updateCount===0} onClick={()=>void updateAllFromRegistry()}>{remoteBusy?"Updating…":"Update all ("+updateCount+")"}</button><span>{updateCount} update(s) available</span></div><div className="mpx-install-list">{installedRows.map(({asset,version})=><div key={asset!.id}><div><strong>{asset!.name}</strong><small>Installed v{version} · Latest v{currentVersionFor(asset!)}</small></div><span className={compareVersions(currentVersionFor(asset!),version)>0?"update":"current"}>{compareVersions(currentVersionFor(asset!),version)>0?"UPDATE":"CURRENT"}</span><button onClick={()=>{const remote=remoteRegistry?.assets.find(entry=>entry.id===asset!.id);if(remote&&compareVersions(remote.version,version)>0)void downloadCommunityAsset(remote);else if(compareVersions(asset!.version,version)>0)installAsset(asset!);else uninstallAsset(asset!.id);}}>{compareVersions(currentVersionFor(asset!),version)>0?"Update":"Uninstall"}</button></div>)}{installedRows.length===0&&<div className="mpx-empty">No packages installed yet. Use “Install + dependencies” from the asset inspector.</div>}</div><p className="mpx-hint">Dependency installation is transactional at the manifest level: missing packages, dependency cycles, incompatible app versions and unrecognized licenses block the install.</p></div>}
        {tab==="Community"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">DECENTRALIZED CREATOR NETWORK</span><h3>Community Marketplace</h3><p>Use a GitHub repository as a free public package registry. Browse and download packages, publish versioned creator assets and profiles, and distribute releases without a paid marketplace host.</p></div><div className="mpx-community-config"><label>Registry repository (owner/name)<input value={communityRepo} onChange={e=>setCommunityRepo(e.target.value)} placeholder="your-org/forge3d-assets"/></label><label>Branch<input value={communityBranch} onChange={e=>setCommunityBranch(e.target.value)} placeholder="main"/></label><label>GitHub token <input type="password" value={communityToken} onChange={e=>setCommunityToken(e.target.value)} placeholder="Fine-grained token · Contents read/write" autoComplete="off"/></label><div><button className="primary" disabled={remoteBusy} onClick={()=>void loadCommunity()}>{remoteBusy?"Syncing…":"Sync public registry"}</button><button disabled={remoteBusy||!selected} onClick={()=>void publishCommunityAsset()}>Publish selected creator asset</button></div><p>Token is held only in memory and is not saved to localStorage. Public repositories can be browsed without a token. Publishing requires a fine-grained GitHub token with Contents: read and write. Use a dedicated repository and least-privilege token.</p></div><div className="mpx-install-list">{remoteRegistry?.creators?.map(creator=><div key={creator.name}><div><strong>{creator.name}</strong><small>{creator.bio||"Community creator profile"}{creator.website?" · "+creator.website:""}</small></div><span>CREATOR</span></div>)}</div><div className="mpx-install-list">{remoteRegistry?.assets.map(entry=><div key={entry.id}><div><strong>{entry.name}</strong><small>{entry.author} · v{entry.version} · {entry.license}</small></div><span>{entry.category}</span><button disabled={remoteBusy} onClick={()=>void downloadCommunityAsset(entry)}>Download & install</button></div>)??<div className="mpx-empty">Connect a registry repository to load the shared community catalog.</div>}</div></div>}
        {tab==="Creator Studio"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">CREATOR IDENTITY & PUBLISHING</span><h3>Creator Studio</h3><p>Manage a real creator profile, author a mesh asset, run quality checks and export a portable package or publish it to your GitHub community registry.</p></div><div className="mpx-lab-grid"><div className="mpx-panel"><h4>Creator profile</h4><label>Studio name<input value={profileName} onChange={e=>setProfileName(e.target.value)}/></label><label>Biography<textarea rows={3} value={profileBio} onChange={e=>setProfileBio(e.target.value)} placeholder="What do you create?"/></label><label>Website<input value={profileWebsite} onChange={e=>setProfileWebsite(e.target.value)} placeholder="https://…"/></label><label>Contact / social link<input value={profileContact} onChange={e=>setProfileContact(e.target.value)} placeholder="Public contact link"/></label><button onClick={()=>{updateStore({creator:{name:profileName.trim()||"My Studio",bio:profileBio,website:profileWebsite,contact:profileContact}});setMessage("Creator profile saved to this device.");}}>Save creator profile</button><hr/><h4>Publish a mesh asset</h4><label>Asset name<input value={creatorAssetName} onChange={e=>setCreatorAssetName(e.target.value)} placeholder="Modular sci-fi container"/></label><label>Description<textarea rows={2} value={creatorDescription} onChange={e=>setCreatorDescription(e.target.value)}/></label><label>Geometry<select value={creatorKind} onChange={e=>setCreatorKind(e.target.value as GeometryKind)}>{["cube","sphere","cylinder","plane","torus"].map(v=><option key={v}>{v}</option>)}</select></label><label>Base color<input type="color" value={creatorColor} onChange={e=>setCreatorColor(e.target.value)}/></label><label>Version<input value={creatorVersion} onChange={e=>setCreatorVersion(e.target.value)}/></label><label>License<select value={creatorLicense} onChange={e=>setCreatorLicense(e.target.value)}>{LICENSES.map(v=><option key={v}>{v}</option>)}</select></label><button className="primary" onClick={createCreatorAsset}>Build creator asset</button></div><div className="mpx-panel"><h4>Your creator catalog</h4><div className="mpx-install-list">{store.assets.filter(asset=>asset.author===store.creator.name).map(asset=><div key={asset.id}><div><strong>{asset.name}</strong><small>v{asset.version} · {asset.license}</small></div><button onClick={()=>{setSelectedId(asset.id);setTab("Asset Quality");}}>Quality check</button><button onClick={()=>exportPackage(asset)}>Export .forgeasset</button></div>)}</div><p className="mpx-hint">A .forgeasset package contains the real geometry and material maps, not just a marketplace card. A .forgepack adds dependency package metadata.</p></div></div></div>}
        {tab==="Asset Quality"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">VALIDATION & COMPLIANCE</span><h3>Asset Quality, License & Compatibility</h3><p>Run deterministic preflight checks before installation or community publication.</p></div><div className="mpx-quality"><div><h4>{selected.name}</h4><span className={qualityProblems.length?"bad":"good"}>{qualityProblems.length?qualityProblems.length+" issue(s)":"ALL CHECKS PASSED"}</span></div>{qualityProblems.length?qualityProblems.map((problem,i)=><p key={i} className="mpx-problem">⚠ {problem}</p>):<p className="mpx-passed">✓ Semantic version, license metadata, Forge3D target, payload and dependency graph pass validation.</p>}<div className="mpx-toolsbar"><button onClick={()=>{runQualityCheck(selected);setMessage(qualityProblems.length?"Quality check found issues.":"Asset is ready for package export and publishing.");}}>Run checks again</button><button onClick={()=>exportPackage(selected)} disabled={qualityProblems.length>0}>Export validated package</button><button onClick={()=>setTab("Community")} disabled={qualityProblems.length>0}>Publish to community</button></div></div><div className="mpx-quality-grid">{allAssets.map(asset=><button key={asset.id} className={selectedId===asset.id?"selected":""} onClick={()=>setSelectedId(asset.id)}><span>{runQualityCheck(asset).length?"⚠":"✓"}</span><strong>{asset.name}</strong><small>{runQualityCheck(asset).length?runQualityCheck(asset).length+" checks failed":"Validated"}</small></button>)}</div></div>}
        {tab==="Scene Templates"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">COMPLETE SCENE STARTERS</span><h3>Scene Template Library</h3><p>Templates create actual 3D objects, hierarchy entries and a generated studio environment in the current scene.</p></div><div className="mpx-template-grid"><article><div className="mpx-template-art">◈</div><h4>Product Render Stage</h4><p>Ground plane, scaled display pedestal, hero object and a neutral product environment.</p><button className="primary" onClick={()=>applyTemplate("template-product")}>Create product scene</button></article><article><div className="mpx-template-art">▦</div><h4>Architectural Blockout</h4><p>Site slab, building masses and a focal column for fast architectural composition.</p><button className="primary" onClick={()=>applyTemplate("template-architectural")}>Create architecture scene</button></article><article><div className="mpx-template-art">✧</div><h4>Sci-Fi Reactor Chamber</h4><p>Neon reactor core, crossing rings, support pillars, landing platform and a night environment map.</p><button className="primary" onClick={()=>applyTemplate("template-sci-fi")}>Create reactor scene</button></article></div></div>}
        {tab==="Analytics"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">LOCAL USAGE TELEMETRY</span><h3>Marketplace Analytics</h3><p>Actual activity recorded by this installation. Catalog sample download totals are not mixed into your statistics.</p></div><div className="mpx-analytics">{[["Scene imports",store.metrics.applied??0],["3D model imports",store.metrics.modelImports??0],["Package installs",store.metrics.installs??0],["Texture sets created",store.metrics.texturesGenerated??0],["HDRI environments",store.metrics.environments??0],["Procedural meshes",store.metrics.proceduralMeshes??0],["Creator assets",store.metrics.creatorAssets??0],["Reviews written",store.metrics.reviews??0],["Community downloads",store.metrics.communityDownloads??0],["Community publishes",store.metrics.communityPublishes??0],["Packages exported",store.metrics.exports??0],["Batch conversions",store.metrics.batchConversions??0],["Scene templates",store.metrics.templatesApplied??0],["Updates applied",store.metrics.updatesApplied??0],["Collections",Object.keys(store.collections).length]].map(([label,value])=><div key={String(label)}><strong>{Number(value).toLocaleString()}</strong><span>{label}</span></div>)}</div>
          <div className="mpx-analytics-detail">
            <section><h4>Activity · last 7 days</h4>{analyticsData.daily.map(day=><div className="mpx-activity-row" key={day.date}><span>{day.label}</span><div><i style={{width:(day.count?Math.max(3,day.count/Math.max(1,...analyticsData.daily.map(d=>d.count))*100):0)+"%"}}/></div><b>{day.count}</b></div>)}</section>
            <section><h4>Most used assets</h4>{analyticsData.topAssets.length?analyticsData.topAssets.map(asset=><div className="mpx-top-asset" key={asset.name}><span>{asset.name}<small>{asset.category??"Asset"}</small></span><b>{asset.count}</b></div>):<p>No asset activity has been recorded yet.</p>}</section>
            <section><h4>Category activity</h4>{analyticsData.categories.length?analyticsData.categories.map(([name,count])=><div className="mpx-top-asset" key={name}><span>{name}</span><b>{count}</b></div>):<p>No category activity has been recorded yet.</p>}</section>
            <section><h4>Recent events</h4>{analyticsData.recent.length?analyticsData.recent.map(event=><div className="mpx-recent-event" key={event.id}><span>{event.assetName??event.category??"Marketplace"}<small>{event.action}</small></span><time>{new Date(event.at).toLocaleString()}</time></div>):<p>No activity yet. Import, apply, create or publish an asset to populate this log.</p>}</section>
          </div>
          <button className="primary" onClick={()=>{const csv=(value:string)=>'"'+value.replace(/"/g,'""')+'"';const rows=[["timestamp","action","asset_id","asset_name","category"],...store.events.map(event=>[event.at,event.action,event.assetId??"",event.assetName??"",event.category??""])];downloadBlob("forge3d-marketplace-activity.csv",rows.map(row=>row.map(value=>csv(String(value))).join(",")).join("\n"),"text/csv");}}>Export event history CSV</button></div>}
        {tab==="AI Assistant"&&<div className="mpx-lab"><div className="mpx-lab-intro"><span className="mpx-eyebrow">AI + LOCAL SEMANTIC SEARCH</span><h3>Asset Assistant</h3><p>Ask for asset recommendations, material settings, environment setups or a scene plan. Uses the configured Gemini credential; when offline, it switches to ranked local catalog matching.</p></div><div className="mpx-assistant"><textarea rows={4} value={assistantPrompt} onChange={e=>setAssistantPrompt(e.target.value)} placeholder="I need a dark brushed metal material for a sci-fi vehicle and a cool studio HDRI…"/><div><span>{geminiAvailable?"Gemini connected":"Offline semantic matching"}</span><button className="primary" disabled={assistantBusy} onClick={()=>void askAssistant()}>{assistantBusy?"Thinking…":"Ask asset assistant"}</button></div><pre>{assistantAnswer||"Recommendations and workflow guidance will appear here."}</pre></div></div>}
        <input id="mpx-hidden-package" type="file" accept=".forgeasset,.forgepack,.json" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void importPackageFile(file);e.currentTarget.value="";}}/>
      </main>
      <footer className="mpx-footer"><span><i/> {message}</span><span>LOCAL-FIRST · {allAssets.length} ASSETS · {installCount} INSTALLED · {updateCount} UPDATES</span></footer>
    </section>
  );
}
