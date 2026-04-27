# Isometric Lab — Feature Roadmap

Checked items are done. Unchecked items are planned.

---

## ✅ Completed

- [x] Vite + React + TypeScript + Three.js scaffold
- [x] Isometric orthographic camera
- [x] Chunked instanced terrain with atlas/normal material
- [x] External texture loading + procedural fallback
- [x] Chunk frustum & distance culling
- [x] Decoupled GameBridge contract (runtime ↔ UI)
- [x] ECS world (entity-component-system)
- [x] WASD hero movement with camera follow
- [x] Sprint (Shift) + camera recenter (Space)
- [x] Camera pan / zoom (drag + scroll wheel)
- [x] Inertial camera damping
- [x] Configurable input system (keyboard + gamepad, 12 actions)
- [x] In-game key-bindings panel (remap + persist to localStorage)

---

## 🗺️ Map & World Definition

- [ ] **JSON map format** — define the world as a typed JSON array of tile descriptors
  - Fields per tile: `{ x, y, floor, tileType, variant, passable, elevation }`
  - `tileType` references a tile registry (grass, dirt, stone, water, sand, snow …)
  - `variant` selects atlas UV region so biome variety is data-driven
  - `elevation` drives Y-offset for slopes and height steps
- [ ] **Map loader** — `src/game/mapLoader.ts` parses JSON → spawns chunks + objects
- [ ] **Tile registry** — `src/game/tileRegistry.ts` maps tile-type IDs to atlas UVs, normals, flags
- [ ] **Map editor stub** — separate JSON file per level; hot-reloadable in dev via Vite's `?raw` import
- [ ] **Procedural map generator** — noise-based fallback when no JSON is provided (replaces current flat grid)
- [ ] **Pathfinding grid** — build a passability grid from map data for future NPC navigation (A*)

---

## 🏔️ Levels & Floors

- [ ] **Multi-floor architecture** — each level is a separate map JSON with a `floorIndex` (0 = surface, -1 = cave level 1, +1 = elevated, …)
- [ ] **Floor transitions**
  - Staircase tiles trigger a fade-out → load next floor → fade-in
  - Cave entrances / mine shafts go to negative floors
  - Mountain paths / towers go to positive floors
- [ ] **Floor renderer** — only renders the active floor's chunks; adjacent floors fade via opacity or fog density
- [ ] **Camera vertical offset** — smoothly shifts Y plane when floor changes
- [ ] **Minimap** — 2D canvas overlay showing current floor layout and hero position
- [ ] **Floor-aware culling** — extend chunk culling to respect active `floorIndex`

---

## 🧱 Sprites & 3D Models

- [ ] **Pixel-block sprite system**
  - Billboarded `PlaneGeometry` with per-sprite atlas UV (same atlas pipeline as tiles)
  - Depth-sorted before render; optional pixel-snap (round world → screen coords to integer)
  - `SpriteComponent` in ECS: `{ atlasId, frame, scale, billboardAxis }`
- [ ] **Pixel-block 3D models (voxel meshes)**
  - Import `.vox` (MagicaVoxel) or custom JSON voxel format
  - Convert to merged `BufferGeometry` at load time; share material atlas
  - LOD: full-vox near, billboard sprite far
- [ ] **Hero sprite** — replace debug `SphereGeometry` marker with pixel-block character mesh
  - Walk cycle frames driven by movement velocity
  - Direction-facing (8 directions or true 3D rotation)
- [ ] **Animation system** — frame-strip animation controller: `{ frames[], fps, loop, onEnd }`

---

## 👾 Monsters & NPCs

- [ ] **Monster entity type** — ECS archetype with `Health`, `AIState`, `PatrolPath`, `AggroRange`
- [ ] **AI behaviour tree (simple)** — idle → patrol → chase → attack states
- [ ] **Pathfinding** — A* over passability grid; recalculated when target moves > N tiles
- [ ] **Spawner component** — JSON-defined spawn points per map: `{ monsterId, count, respawnSec }`
- [ ] **Monster registry** (`src/game/monsterRegistry.ts`) — stat blocks + sprite refs
- [ ] **Basic combat** — melee hit detection (tile adjacency), health bar HUD overlay
- [ ] **Loot drops** — entity destroys → spawn `ItemEntity` pickup on tile

---

## 🌳 World Objects

- [ ] **Object registry** (`src/game/objectRegistry.ts`) — maps object IDs to mesh, sprite, collision flags
- [ ] **Static object renderer** — instanced where possible (rocks, flowers, posts); non-instanced for unique shapes (houses)
- [ ] **Trees** — trunk + foliage voxel mesh; foliage fades when hero walks behind
- [ ] **Houses / buildings** — multi-tile footprint, door entry trigger, interior floor transition
- [ ] **Rocks** — passable=false collidable objects; small/medium/large variants
- [ ] **Paths** — special tile overlay that overrides ground texture, auto-connects corners
- [ ] **Flowers / ground cover** — decorative billboarded sprites, wind-sway shader
- [ ] **Posts / fences** — thin instanced meshes, chain into fence segments from map data
- [ ] **Water tiles** — shader-animated UV scroll + reflection probe; `passable=false`
- [ ] **Destructible objects** — health, break animation, drop loot (barrels, crates)

---

## 🎮 Gameplay Systems

- [ ] **Collision system** — tile-passability + object AABB prevent hero from walking through walls/rocks
- [ ] **Interaction system** — press E near interactable object/NPC → trigger callback
- [ ] **Inventory** — simple slot array in game state; items picked up by walking over them
- [ ] **Day/night cycle** — slow automatic light-preset transition (dawn → noon → dusk → night) with configurable speed
- [ ] **Fog of war** — per-tile visibility mask; tiles outside hero line-of-sight are darkened
- [ ] **Quest log stub** — JSON-driven objective tracking, HUD badge for active quest

---

## 🎨 Rendering & Visual Polish

- [ ] **Normal-mapped tile textures** — real artist-authored atlas (replace procedural fallback)
- [ ] **Ambient occlusion bake** — per-tile corner AO via vertex colours on the tile mesh
- [ ] **Screen-space bloom** — `UnrealBloomPass` from Three.js post-processing stack
- [ ] **Pixel-perfect mode** — integer zoom levels + pixelated canvas scaling for retro look
- [ ] **Shadow quality tiers** — HUD toggle: off / low (512) / medium (1024) / high (2048)
- [ ] **Particle system** — CPU particle pool for footsteps, magic effects, leaves
- [ ] **Weather** — rain/snow particle overlay keyed to map weather property

---

## 🛠️ Developer & Build

- [ ] **Map hot-reload** — Vite `import.meta.hot` watches map JSON; runtime reloads chunks without page refresh
- [ ] **Debug overlay** — toggle tile coords, chunk bounds, entity paths, collision grid
- [ ] **Asset pipeline script** — Node script that packs individual tile PNGs into atlas + emits UV JSON
- [ ] **Unit tests** — Vitest for ECS, map loader, tile registry, pathfinding
- [ ] **Performance profiler** — record frame-time histogram; flag chunks exceeding 2 ms
