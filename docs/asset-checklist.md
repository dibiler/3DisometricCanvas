# Asset Checklist (Isometric + Dynamic Lighting)

## 1) Texture Set Per Material
- Base color (albedo): no baked lighting/shadows.
- Normal map: tangent-space, Y orientation verified for Three.js.
- Roughness map: keep values broad, avoid noisy high-frequency roughness.
- Metalness map: most environment tiles should stay near 0.
- Ambient occlusion map (optional): subtle, avoid double-darkening with real-time shadows.

## 2) Resolution + Packing Rules
- Prefer powers of two: 512, 1024, 2048.
- Keep texel density consistent between props and tiles.
- Build atlases per biome/theme to lower material switches.
- Leave 4-8px padding around atlas islands to avoid bleeding.

## 3) Export Rules
- Color maps in sRGB.
- Data maps (normal/roughness/metalness/AO) in linear space.
- Use PNG/WebP for source control; ship compressed KTX2/Basis when ready.
- Keep naming deterministic: tile_grass_a_albedo, tile_grass_a_normal, etc.
- Runtime override filenames in this project:
	- `/public/textures/tiles_atlas_color.png`
	- `/public/textures/tiles_atlas_normal.png`
	- If not present, the game falls back to built-in procedural textures.

## 4) Modeling Rules (if using GLTF props)
- Freeze transforms before export.
- Pivot at gameplay-meaningful location (base center for props).
- Keep low-poly silhouettes; detail through textures.
- Author LOD0/LOD1/LOD2 for repeated props.

## 5) Validation Pass In Engine
- Verify normal intensity under moving point light.
- Check directional shadow acne/peter-panning on all tile heights.
- Test in noon + dusk + night presets.
- Validate texture seams at atlas boundaries.
- Profile draw calls before adding more lights.

## 6) Budget Baseline (Good Starting Targets)
- Dynamic shadow-casting lights: 1 directional + 1-2 local.
- Shadow map: 2048 for sun, 512-1024 for local lights.
- Draw calls: keep under 300 on desktop baseline.
- Materials: keep tile layers to a small fixed set.
