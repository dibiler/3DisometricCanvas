# Architecture Notes

## Goal
Keep game simulation/rendering and React UI completely decoupled.

## Boundaries
- `src/game/*`: owns Three.js scene, camera, renderer, loop, and simulation state.
- `src/core/*`: minimal engine-side shared logic (ECS/world simulation) with no React dependency.
- `src/ui/*`: React-only controls and HUD.
- `src/App.tsx`: composition root that wires game bridge to UI callbacks.

## Integration Contract
`src/game/contracts.ts` is the only shared surface:
- UI consumes `GameSnapshot` via `subscribeSnapshot(...)`.
- UI sends user intent via `setLightPreset(...)` and `setShadowsEnabled(...)`.
- UI never imports Three.js objects.
- Game runtime never imports React.

## Why This Scales
- You can replace React HUD without touching game loop.
- You can run headless tests on game logic/bridge APIs.
- Future networking/replay systems can target the same bridge contract.

## Runtime Upgrades Included
- Chunked tile rendering with `THREE.InstancedMesh` to reduce draw calls.
- Tile material uses an atlas-driven color texture plus a normal map for dynamic light response.
- Hero movement is driven by a tiny ECS-style world (`src/core/ecs.ts`) rather than UI state.
