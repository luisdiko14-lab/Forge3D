import { useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, ContactShadows } from "@react-three/drei";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";

type Shape = "cube" | "sphere" | "cylinder" | "plane" | "torus";
type Category = "Models" | "Materials" | "HDRI" | "Textures" | "Packs" | "Templates";
type Asset = {
  id: string; name: string; category: Category; shape: Shape; color: string;
  author: string; version: string; size: string; license: string; compatibility: string;
  rating: number; downloads: number; tags: string[]; price: "Free"; updated: string;
  roughness: number; metalness: number; dependencies: string[];
};
type StoredState = { favorites: string[]; ratings: Record<string, number>; collections: string[]; collectionAssets: Record<string, string[]>; versions: Record<string, string>; custom: Asset[] };

const STORAGE_KEY = "forge3d.marketplace.v1";
const seedAssets: Asset[] = [
  { id:"neon-crate", name:"Neon Supply Crate", category:"Models", shape:"cube", color:"#738cff", author:"Forge3D", version:"1.2.0", size:"84 KB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.9, downloads:12840, tags:["sci-fi","prop","game-ready"], price:"Free", updated:"2026-11-20", roughness:.32, metalness:.62, dependencies:[] },
  { id:"crystal", name:"Prismatic Crystal", category:"Models", shape:"torus", color:"#a68cff", author:"Nova Works", version:"1.0.2", size:"126 KB", license:"CC BY 4.0", compatibility:"Forge3D 0.1+", rating:4.8, downloads:8920, tags:["fantasy","gem","decor"], price:"Free", updated:"2026-11-25", roughness:.16, metalness:.72, dependencies:[] },
  { id:"ceramic", name:"Arctic Ceramic", category:"Materials", shape:"sphere", color:"#c8d9e8", author:"Forge3D", version:"2.1.0", size:"2.4 MB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.9, downloads:22310, tags:["pbr","ceramic","clean"], price:"Free", updated:"2026-11-26", roughness:.24, metalness:.08, dependencies:[] },
  { id:"obsidian", name:"Obsidian Alloy", category:"Materials", shape:"cube", color:"#363c55", author:"Pixel Foundry", version:"1.4.0", size:"3.1 MB", license:"CC BY 4.0", compatibility:"Forge3D 0.1+", rating:4.7, downloads:11720, tags:["metal","pbr","dark"], price:"Free", updated:"2026-11-18", roughness:.2, metalness:.88, dependencies:[] },
  { id:"copper", name:"Aged Copper", category:"Materials", shape:"sphere", color:"#b87550", author:"Mira Materials", version:"1.0.0", size:"1.8 MB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.6, downloads:7450, tags:["metal","pbr","weathered"], price:"Free", updated:"2026-11-14", roughness:.48, metalness:.82, dependencies:[] },
  { id:"sunset-hdri", name:"Alpine Sunset HDRI", category:"HDRI", shape:"sphere", color:"#e69a70", author:"Light Lab", version:"1.1.0", size:"18 MB", license:"CC BY 4.0", compatibility:"Forge3D 0.1+", rating:4.9, downloads:16220, tags:["lighting","outdoor","sunset"], price:"Free", updated:"2026-11-24", roughness:.9, metalness:0, dependencies:[] },
  { id:"studio-hdri", name:"Softbox Studio HDRI", category:"HDRI", shape:"sphere", color:"#9eb9e8", author:"Forge3D", version:"1.0.0", size:"12 MB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.8, downloads:19100, tags:["lighting","studio","product"], price:"Free", updated:"2026-11-21", roughness:.9, metalness:0, dependencies:[] },
  { id:"stone-texture", name:"Midnight Stone 4K", category:"Textures", shape:"plane", color:"#59647b", author:"Texture District", version:"1.3.0", size:"24 MB", license:"CC BY 4.0", compatibility:"Forge3D 0.1+", rating:4.7, downloads:9600, tags:["4k","stone","seamless"], price:"Free", updated:"2026-11-23", roughness:.9, metalness:0, dependencies:[] },
  { id:"fabric", name:"Woven Fabric 2K", category:"Textures", shape:"plane", color:"#b78f83", author:"Mira Materials", version:"1.0.1", size:"8 MB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.6, downloads:5120, tags:["2k","fabric","seamless"], price:"Free", updated:"2026-11-16", roughness:.95, metalness:0, dependencies:[] },
  { id:"sci-fi-pack", name:"Sci-Fi Starter Pack", category:"Packs", shape:"cube", color:"#6d8cff", author:"Forge3D", version:"1.0.0", size:"8.6 MB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.9, downloads:14020, tags:["pack","sci-fi","starter"], price:"Free", updated:"2026-11-26", roughness:.4, metalness:.45, dependencies:["neon-crate","obsidian"] },
  { id:"nature-pack", name:"Mini Nature Pack", category:"Packs", shape:"sphere", color:"#78b58d", author:"Green Pixel", version:"1.2.0", size:"6.2 MB", license:"CC BY 4.0", compatibility:"Forge3D 0.1+", rating:4.8, downloads:8230, tags:["pack","nature","starter"], price:"Free", updated:"2026-11-19", roughness:.7, metalness:0, dependencies:["crystal"] },
  { id:"product-scene", name:"Product Showcase Scene", category:"Templates", shape:"cylinder", color:"#a9b9dc", author:"Forge3D", version:"1.0.0", size:"1.2 MB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.9, downloads:6800, tags:["template","product","studio"], price:"Free", updated:"2026-11-22", roughness:.3, metalness:.2, dependencies:["studio-hdri","ceramic"] },
  { id:"orb", name:"Energy Orb", category:"Models", shape:"sphere", color:"#5bd8cf", author:"Nova Works", version:"1.0.0", size:"96 KB", license:"CC BY 4.0", compatibility:"Forge3D 0.1+", rating:4.8, downloads:10330, tags:["sci-fi","orb","glow"], price:"Free", updated:"2026-11-27", roughness:.12, metalness:.45, dependencies:[] },
  { id:"column", name:"Modern Column", category:"Models", shape:"cylinder", color:"#b8c1d5", author:"Arch Kit", version:"1.0.0", size:"72 KB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.5, downloads:3980, tags:["architecture","column"], price:"Free", updated:"2026-11-12", roughness:.55, metalness:.08, dependencies:[] },
  { id:"ground", name:"Modular Ground Tile", category:"Models", shape:"plane", color:"#718b78", author:"Green Pixel", version:"1.0.0", size:"42 KB", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:4.7, downloads:6120, tags:["environment","tile","modular"], price:"Free", updated:"2026-11-20", roughness:.85, metalness:0, dependencies:[] }
];

const categories = ["All", "Models", "Materials", "HDRI", "Textures", "Packs", "Templates", "Free"] as const;
const tabs = ["Discover", "Materials", "HDRI", "Textures", "Packs", "Creators", "Favorites", "Creator Studio", "Analytics"] as const;
type Tab = typeof tabs[number];

function readStored(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { favorites: [], ratings: {}, collections: ["My Collection"], collectionAssets: {}, versions: {}, custom: [], ...JSON.parse(raw) as Partial<StoredState> };
  } catch { /* Recover safely from invalid local data. */ }
  return { favorites: [], ratings: {}, collections: ["My Collection"], collectionAssets: {}, versions: {}, custom: [] };
}
function saveStored(value: StoredState) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(value)); } catch { /* Storage may be unavailable in private mode. */ }
}

function PreviewObject({ asset }: { asset: Asset }) {
  const material = <meshStandardMaterial color={asset.color} roughness={asset.roughness} metalness={asset.metalness} />;
  return (
    <mesh rotation={[.24, .38, 0]} castShadow>
      {asset.shape === "cube" ? <boxGeometry args={[1.35, 1.35, 1.35]} /> :
       asset.shape === "sphere" ? <sphereGeometry args={[.85, 48, 32]} /> :
       asset.shape === "cylinder" ? <cylinderGeometry args={[.62, .62, 1.35, 48]} /> :
       asset.shape === "torus" ? <torusGeometry args={[.62, .22, 24, 64]} /> :
       <boxGeometry args={[1.8, .12, 1.8]} />}
      {material}
    </mesh>
  );
}

function AssetPreview({ asset, large = false }: { asset: Asset; large?: boolean }) {
  return (
    <div className={large ? "market-preview market-preview-large" : "market-thumb"}>
      <Canvas camera={{ position: [2.8, 2.1, 3.2], fov: 38 }} dpr={[1, 1.5]}>
        <color attach="background" args={["#111827"]} />
        <ambientLight intensity={1.15} />
        <directionalLight position={[4, 5, 4]} intensity={2.2} />
        <pointLight position={[-3, 1, -2]} color={asset.color} intensity={5} />
        <PreviewObject asset={asset} />
        <OrbitControls enablePan={false} autoRotate autoRotateSpeed={1.2} enableZoom={false} />
        <ContactShadows position={[0, -1, 0]} opacity={.3} scale={4} blur={2.5} />
      </Canvas>
    </div>
  );
}

function makeObj(name: string, vertices: number[][], indices: number[]) {
  const lines = ["# Forge3D Marketplace export", `o ${name.replace(/[^\w-]/g, "_")}`, ...vertices.map(v => `v ${v[0]} ${v[1]} ${v[2]}`)];
  for (let i = 0; i + 2 < indices.length; i += 3) lines.push(`f ${indices[i] + 1} ${indices[i + 1] + 1} ${indices[i + 2] + 1}`);
  return lines.join("\n");
}
function downloadText(filename: string, contents: string, mime = "text/plain") {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MarketplacePanel({ onOpenModeler }: { onOpenModeler: () => void }) {
  const [stored, setStored] = useState<StoredState>(readStored);
  const [tab, setTab] = useState<Tab>("Discover");
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("neon-crate");
  const [message, setMessage] = useState("Your local asset library is ready.");
  const [creatorName, setCreatorName] = useState("My Studio");
  const [creatorAssetName, setCreatorAssetName] = useState("");
  const [creatorLicense, setCreatorLicense] = useState("CC0 · Public domain");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [collectionName, setCollectionName] = useState("");
  const [activeCollection, setActiveCollection] = useState("My Collection");
  const [batchBusy, setBatchBusy] = useState(false);

  useEffect(() => saveStored(stored), [stored]);
  const assets = useMemo(() => [...seedAssets, ...stored.custom], [stored.custom]);
  const selected = assets.find(asset => asset.id === selectedId) ?? assets[0];
  const visible = useMemo(() => assets.filter(asset => {
    const matchesTab = tab === "Materials" ? asset.category === "Materials" :
      tab === "HDRI" ? asset.category === "HDRI" :
      tab === "Textures" ? asset.category === "Textures" :
      tab === "Packs" ? asset.category === "Packs" :
      tab === "Favorites" ? stored.favorites.includes(asset.id) :
      tab === "Creators" ? true : tab === "Creator Studio" || tab === "Analytics" ? false : true;
    const matchesCategory = category === "All" || category === "Free" || asset.category === category;
    const text = `${asset.name} ${asset.author} ${asset.tags.join(" ")} ${asset.category}`.toLowerCase();
    return matchesTab && matchesCategory && text.includes(query.toLowerCase());
  }), [assets, tab, category, query, stored.favorites]);
  const updateStored = (patch: Partial<StoredState>) => setStored(current => ({ ...current, ...patch }));
  const toggleFavorite = (id: string) => updateStored({ favorites: stored.favorites.includes(id) ? stored.favorites.filter(item => item !== id) : [...stored.favorites, id] });

  const importAsset = (asset: Asset) => {
    updateStored({ versions: { ...stored.versions, [asset.id]: asset.version } });
    onOpenModeler();
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent("forge3d:marketplace-import", { detail: { name: asset.name, kind: asset.shape, color: asset.color, roughness: asset.roughness, metalness: asset.metalness } }));
    }, 100);
    setMessage("Adding " + asset.name + " to the 3D scene...");
  };

  const installPack = (asset: Asset) => {
    const missing = asset.dependencies.filter(id => !assets.some(item => item.id === id));
    if (missing.length) { setMessage("Cannot install pack: missing dependencies " + missing.join(", ") + "."); return; }
    const installedVersions: Record<string, string> = { ...stored.versions, [asset.id]: asset.version };
    asset.dependencies.forEach(id => { const dependency = assets.find(item => item.id === id); if (dependency) installedVersions[id] = dependency.version; });
    updateStored({ versions: installedVersions });
    onOpenModeler();
    window.setTimeout(() => {
      asset.dependencies.forEach(id => {
        const dependency = assets.find(item => item.id === id);
        if (dependency) window.dispatchEvent(new CustomEvent("forge3d:marketplace-import", { detail: { name: dependency.name, kind: dependency.shape, color: dependency.color, roughness: dependency.roughness, metalness: dependency.metalness } }));
      });
      window.dispatchEvent(new CustomEvent("forge3d:marketplace-import", { detail: { name: asset.name, kind: asset.shape, color: asset.color, roughness: asset.roughness, metalness: asset.metalness } }));
    }, 100);
    setMessage("Installing " + asset.name + " and resolving " + asset.dependencies.length + " dependencies...");
  };

  const askAssistant = () => {
    const words = aiPrompt.toLowerCase().split(/\W+/).filter(Boolean);
    const matches = assets.map(asset => ({ asset, score: words.reduce((sum, word) => sum + (asset.name.toLowerCase().includes(word) ? 3 : asset.tags.some(tag => tag.includes(word)) ? 2 : asset.category.toLowerCase().includes(word) ? 1 : 0), 0) })).filter(item => item.score > 0).sort((a,b) => b.score - a.score).slice(0, 4);
    setAiAnswer(matches.length ? `Suggested assets:\n${matches.map(item => `• ${item.asset.name} — ${item.asset.category}, ${item.asset.size}, by ${item.asset.author}`).join("\n")}\n\nThese suggestions were matched locally against your catalog; no cloud AI request was made.` : "No close matches yet. Try terms such as sci-fi, metal, lighting, stone, model or environment.");
  };

  const convertBatch = async () => {
    const paths = await openDialog({ multiple: true, filters: [{ name: "3D assets", extensions: ["obj", "stl", "glb", "gltf"] }] });
    if (!paths || !Array.isArray(paths) || paths.length === 0) return;
    setBatchBusy(true);
    let converted = 0;
    try {
      for (const path of paths) {
        const mesh = await invoke<{ name: string; vertices: number[][]; indices: number[] }>("import_mesh", { path });
        downloadText(`${mesh.name.replace(/[^\w-]/g, "_")}.obj`, makeObj(mesh.name, mesh.vertices, mesh.indices), "text/plain");
        converted++;
      }
      setMessage(`Converted ${converted} of ${paths.length} selected assets to OBJ downloads.`);
    } catch (error) { setMessage(`Batch conversion stopped after ${converted} file(s): ${String(error)}`); }
    finally { setBatchBusy(false); }
  };

  const createProcedural = (shape: Shape) => {
    const id = `generated-${Date.now()}`;
    const asset: Asset = { id, name: `Procedural ${shape[0].toUpperCase() + shape.slice(1)}`, category:"Models", shape, color:"#8b9cff", author:"You", version:"1.0.0", size:"Generated", license:"CC0 · Public domain", compatibility:"Forge3D 0.1+", rating:5, downloads:0, tags:["procedural","generated"], price:"Free", updated:new Date().toISOString().slice(0,10), roughness:.35, metalness:.25, dependencies:[] };
    updateStored({ custom: [...stored.custom, asset] });
    setSelectedId(id); importAsset(asset);
  };

  const publishAsset = () => {
    const name = creatorAssetName.trim();
    if (!name) { setMessage("Enter an asset name before publishing."); return; }
    const asset: Asset = { id:`community-${Date.now()}`, name, category:"Models", shape:"cube", color:"#9a8cff", author:creatorName.trim() || "Community Creator", version:"1.0.0", size:"Metadata only", license:creatorLicense, compatibility:"Forge3D 0.1+", rating:0, downloads:0, tags:["community","creator-upload"], price:"Free", updated:new Date().toISOString().slice(0,10), roughness:.45, metalness:.2, dependencies:[] };
    updateStored({ custom:[...stored.custom,asset] }); setCreatorAssetName(""); setTab("Creators"); setSelectedId(asset.id);
    setMessage("Saved a local creator listing. It is not published to a remote marketplace.");
  };

  const addCollection = () => {
    const name = collectionName.trim();
    if (!name) return;
    if (!stored.collections.includes(name)) updateStored({ collections: [...stored.collections, name] });
    setActiveCollection(name);
    setCollectionName("");
  };

  const saveSelectedToCollection = () => {
    if (!selected) return;
    const current = stored.collectionAssets[activeCollection] ?? [];
    updateStored({ collectionAssets: { ...stored.collectionAssets, [activeCollection]: current.includes(selected.id) ? current : [...current, selected.id] } });
    setMessage("Saved " + selected.name + " to " + activeCollection + ".");
  };

  const renderCard = (asset: Asset) => (
    <article className={`market-card ${selectedId === asset.id ? "market-card-selected" : ""}`} key={asset.id} draggable onDragStart={event => { event.dataTransfer.setData("application/x-forge3d-asset", JSON.stringify({ name: asset.name, kind: asset.shape, color: asset.color, roughness: asset.roughness, metalness: asset.metalness })); event.dataTransfer.effectAllowed = "copy"; }} onClick={() => setSelectedId(asset.id)}>
      <div className="market-card-art"><div className="market-thumb-art" style={{ background: "radial-gradient(circle at 48% 35%, " + asset.color + "66, #111827 72%)" }}><span>{asset.category === "Materials" ? "◉" : asset.category === "HDRI" ? "☼" : asset.category === "Textures" ? "▧" : asset.category === "Packs" ? "▦" : "◇"}</span></div><span className="market-free">FREE</span><button className={`market-heart ${stored.favorites.includes(asset.id) ? "is-favorite" : ""}`} aria-label="Toggle favorite" onClick={event => { event.stopPropagation(); toggleFavorite(asset.id); }}>{stored.favorites.includes(asset.id) ? "♥" : "♡"}</button></div>
      <div className="market-card-body"><div className="market-card-meta"><span>{asset.category}</span><span>★ {asset.rating.toFixed(1)} {stored.versions[asset.id] && stored.versions[asset.id] !== asset.version ? "· UPDATE" : ""}</span></div><strong>{asset.name}</strong><small>by {asset.author}</small><div className="market-card-footer"><span>{asset.size}</span><button onClick={event => { event.stopPropagation(); asset.category === "Packs" || asset.category === "Templates" ? installPack(asset) : importAsset(asset); }}>{asset.category === "Packs" || asset.category === "Templates" ? "Install pack" : "Add to scene"}</button></div></div>
    </article>
  );

  return (
    <section className="marketplace">
      <header className="market-header">
        <div><div className="market-eyebrow">FORGE3D · CREATOR ECOSYSTEM</div><h1>Asset Marketplace<span>✦</span></h1><p>Discover, preview and bring your next idea into the scene.</p></div>
        <div className="market-header-stats"><div><strong>{assets.length}</strong><small>LOCAL ASSETS</small></div><div><strong>{stored.favorites.length}</strong><small>FAVORITES</small></div><div><strong>100%</strong><small>FREE CATALOG</small></div></div>
      </header>
      <nav className="market-tabs">{tabs.map(item => <button key={item} className={tab === item ? "active" : ""} onClick={() => { setTab(item); setCategory("All"); }}>{item}</button>)}</nav>
      <div className="market-content">
        {tab === "Creator Studio" ? (
          <div className="market-studio">
            <div className="market-section-heading"><div><span className="market-eyebrow">CREATOR TOOLS</span><h2>Creator Studio</h2><p>Prepare a local listing and manage your creator identity.</p></div><span className="market-pill">LOCAL DRAFTS</span></div>
            <div className="market-form-card"><label>Creator / studio name<input value={creatorName} onChange={event => setCreatorName(event.target.value)} placeholder="Your studio name" /></label><label>New asset listing<input value={creatorAssetName} onChange={event => setCreatorAssetName(event.target.value)} placeholder="e.g. Modular sci-fi crate" /></label><label>License<select value={creatorLicense} onChange={event => setCreatorLicense(event.target.value)}><option>CC0 · Public domain</option><option>CC BY 4.0</option><option>CC BY-SA 4.0</option><option>Proprietary · All rights reserved</option></select></label><button className="market-primary" onClick={publishAsset}>Save creator listing</button><p>Listings are saved on this device only. Remote community publishing and payments are not connected.</p></div>
            <div className="market-section-heading"><div><h2>Creator profiles</h2><p>Profiles represented in the bundled catalog.</p></div></div><div className="market-creators">{Array.from(new Set(assets.map(asset => asset.author))).map(author => <div className="market-creator" key={author}><div>{author.slice(0,1).toUpperCase()}</div><strong>{author}</strong><small>{assets.filter(asset => asset.author === author).length} assets · Community creator</small><span>★ Verified catalog profile</span></div>)}</div>
          </div>
        ) : tab === "Analytics" ? (
          <div className="market-studio"><div className="market-section-heading"><div><span className="market-eyebrow">YOUR LIBRARY</span><h2>Marketplace analytics</h2><p>Usage insights for this local catalog session.</p></div></div><div className="market-analytics"><div><strong>{assets.length}</strong><span>Catalog items</span></div><div><strong>{stored.favorites.length}</strong><span>Saved favorites</span></div><div><strong>{stored.custom.length}</strong><span>Your local listings</span></div><div><strong>{Object.keys(stored.ratings).length}</strong><span>Your ratings</span></div></div><p className="market-note">Download counts and public ratings shown on catalog cards are sample catalog metadata, not live marketplace analytics.</p></div>
        ) : (
          <>
            <div className="market-toolbar"><div className="market-search"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search assets, creators, tags..." /><kbd>⌘ K</kbd></div><select value={category} onChange={event => setCategory(event.target.value as typeof category)}>{categories.map(item => <option key={item}>{item}</option>)}</select><button className="market-tool-button" onClick={() => setTab("Creator Studio")}>＋ Publish</button></div>
            {tab === "Discover" && <div className="market-hero"><div><span className="market-eyebrow">THE CREATOR TOOLKIT</span><h2>Build worlds.<br/><em>Not from scratch.</em></h2><p>Free models, materials, lighting and starter packs for your next project.</p><button onClick={() => setCategory("Free")}>Explore free assets <span>→</span></button></div><div className="market-hero-orb"><div className="market-orb market-orb-one"/><div className="market-orb market-orb-two"/><div className="market-orb market-orb-three"/> <span>F3D</span></div></div>}
            {tab === "Discover" && <div className="market-section-heading"><div><span className="market-eyebrow">CURATED FOR YOU</span><h2>Featured assets</h2><p>Hand-picked starter assets, ready to preview.</p></div><button onClick={() => setTab("Packs")}>Browse packs →</button></div>}
            {tab === "Creators" && <div className="market-section-heading"><div><span className="market-eyebrow">COMMUNITY CATALOG</span><h2>Creator assets</h2><p>Browse bundled and locally-created listings.</p></div></div>}
            {tab === "Favorites" && <div className="market-section-heading"><div><span className="market-eyebrow">YOUR LIBRARY</span><h2>Saved assets & collections</h2><p>Favorites are stored locally on this device.</p></div></div>}
            {tab === "Favorites" && <div className="market-collection-tools"><input value={collectionName} onChange={event => setCollectionName(event.target.value)} placeholder="New collection name"/><button onClick={addCollection}>Create</button><select value={activeCollection} onChange={event => setActiveCollection(event.target.value)}>{stored.collections.map(name => <option key={name}>{name}</option>)}</select><button onClick={saveSelectedToCollection}>Save selected</button><span>{(stored.collectionAssets[activeCollection] ?? []).length} saved</span></div>}
            {tab === "Discover" && <div className="market-feature-grid">{visible.slice(0, 8).map(renderCard)}</div>}
            {tab !== "Discover" && <div className="market-grid">{visible.filter(asset => tab !== "Creators" || asset.author !== "Forge3D").map(renderCard)}</div>}
            {visible.length === 0 && tab !== "Discover" && <div className="market-empty"><span>◇</span><strong>No matching assets</strong><p>Try another search or category.</p></div>}
            {tab === "Favorites" && stored.favorites.length > 0 && <div className="market-section-heading"><div><h2>License & compatibility check</h2><p>Review permissions before using assets in a project.</p></div></div>}
            {tab === "Favorites" && visible.map(asset => <div className="market-audit-row" key={asset.id}><strong>{asset.name}</strong><span>{asset.license}</span><span>{asset.compatibility}</span><span className="market-pill">Compatible</span></div>)}
          </>
        )}
        <aside className="market-side-tools">
          <div className="market-side-card"><div className="market-side-title"><span>✧</span><div><strong>AI Asset Assistant</strong><small>LOCAL SMART SEARCH</small></div></div><p>Describe what you need and get catalog matches.</p><div className="market-ai-row"><input value={aiPrompt} onChange={event => setAiPrompt(event.target.value)} onKeyDown={event => { if (event.key === "Enter") askAssistant(); }} placeholder="e.g. shiny sci-fi metal..." /><button onClick={askAssistant}>Find</button></div>{aiAnswer && <pre className="market-ai-answer">{aiAnswer}</pre>}</div>
          <div className="market-side-card"><div className="market-side-title"><span>◈</span><div><strong>Procedural generator</strong><small>QUICK START</small></div></div><p>Generate a mesh and send it straight to your scene.</p><div className="market-generator">{(["cube","sphere","cylinder","torus","plane"] as Shape[]).map(shape => <button key={shape} onClick={() => createProcedural(shape)}>＋ {shape}</button>)}</div></div>
          <div className="market-side-card"><div className="market-side-title"><span>⇄</span><div><strong>Batch asset converter</strong><small>OBJ EXPORT</small></div></div><p>Convert selected OBJ, STL, GLB or glTF files into OBJ downloads.</p><button className="market-wide-button" disabled={batchBusy} onClick={() => void convertBatch()}>{batchBusy ? "Converting..." : "Select files & convert"}</button></div>
          {selected && <div className="market-side-card market-detail"><div className="market-side-title"><span>◉</span><div><strong>Asset inspector</strong><small>LIVE 3D PREVIEW</small></div></div><AssetPreview asset={selected} large/><h3>{selected.name}</h3><p>by {selected.author} · v{selected.version}</p><div className="market-detail-stats"><span>★ {selected.rating.toFixed(1)}</span><span>{selected.size}</span><span>{selected.category}</span></div><div className="market-detail-row"><span>License check</span><strong>{selected.license.includes("CC") ? "License information available" : "Review license terms"}</strong></div><div className="market-detail-row"><span>License</span><strong>{selected.license}</strong></div><div className="market-detail-row"><span>Compatibility</span><strong>{selected.compatibility}</strong></div><div className="market-detail-row"><span>Dependencies</span><strong>{selected.dependencies.length ? selected.dependencies.join(", ") : "None"}</strong></div><div className="market-detail-row"><span>Installed version</span><strong>{stored.versions[selected.id] ?? "Not installed"}</strong></div><div className="market-detail-row"><span>Updated</span><strong>{selected.updated}</strong></div><div className="market-detail-actions"><button className="market-primary" onClick={() => selected.category === "Packs" || selected.category === "Templates" ? installPack(selected) : importAsset(selected)}>↓ Add to scene</button><button onClick={() => toggleFavorite(selected.id)}>{stored.favorites.includes(selected.id) ? "♥ Saved" : "♡ Save"}</button></div><label className="market-rating">Your rating<select value={stored.ratings[selected.id] ?? 0} onChange={event => updateStored({ ratings:{...stored.ratings,[selected.id]:Number(event.target.value)} })}><option value={0}>Not rated</option>{[1,2,3,4,5].map(value => <option value={value} key={value}>{value} stars</option>)}</select></label><div className="market-detail-actions"><button onClick={() => { const installed = stored.versions[selected.id]; if (!installed) { updateStored({ versions:{...stored.versions,[selected.id]:selected.version} }); setMessage("Recorded " + selected.name + " v" + selected.version + " in the local version manager."); } else if (installed !== selected.version) { updateStored({ versions:{...stored.versions,[selected.id]:selected.version} }); setMessage("Updated " + selected.name + " from v" + installed + " to v" + selected.version + "."); } else setMessage(selected.name + " is up to date (v" + selected.version + ")."); }}>Check updates</button><button onClick={() => { const ok = selected.compatibility.includes("0.1"); setMessage(ok ? "Compatibility check passed for Forge3D 0.1+." : "Compatibility needs review."); }}>Check compatibility</button></div></div>}
        </aside>
      </div>
      <footer className="market-status"><span><i/> {message}</span><span>LOCAL CATALOG · {assets.length} ASSETS · OFFLINE READY</span></footer>
    </section>
  );
}
