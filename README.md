# Isometric Three.js Starter (React + TypeScript + Vite)

This starter gives you:
- A Three.js isometric scene rendered with an orthographic camera.
- Real-time dynamic lighting and shadow controls.
- A React HUD that is fully decoupled from game runtime internals.

## Scripts

```bash
npm run dev
npm run build
npm run preview
```

## Folder Structure

```text
src/
  App.tsx                 # Composition root, wires UI to game bridge
  core/
    ecs.ts                # Tiny ECS world for runtime entity simulation
  game/
    contracts.ts          # Shared interface between game runtime and UI
    createGameBridge.ts   # Factory returning GameBridge implementation
    gameConfig.ts         # Centralized keyboard/gamepad bindings and tuning
    ThreeIsometricGame.ts # Three.js runtime, loop, lights, chunked terrain
  ui/
    Hud.tsx               # React-only control panel and metrics
  assets/
    textures/             # Texture source/export destination
docs/
  architecture.md         # Decoupling strategy and boundaries
  asset-checklist.md      # Production checklist for texture pipelines
tools/                    # Optional asset scripts and utilities
```

## Decoupling Pattern

The key rule is a strict contract boundary:
- `src/game/contracts.ts` is the only shared surface.
- UI publishes intent (`setLightPreset`, `setShadowsEnabled`) through that contract.
- Game publishes snapshots (`subscribeSnapshot`) through the same contract.
- React never imports Three.js internals.
- Three.js runtime never imports React.

## Minimal Isometric Setup Included

The runtime currently includes:
- Orthographic camera aligned for isometric gameplay.
- Chunked `InstancedMesh` tile field for lower draw-call overhead.
- Atlas-based terrain material with normal mapping for dynamic lights.
- Directional sun + hemisphere ambient + moving point light.
- Shadow mapping (toggleable at runtime).
- Presets for dawn/noon/dusk/night.
- Tiny ECS-driven hero entity motion (`src/core/ecs.ts`).

## Asset Pipeline Reference

Use the checklist in `docs/asset-checklist.md` when you start replacing demo materials with production textures and models.

## Input Remapping

- All keyboard and controller bindings are configured in `src/game/gameConfig.ts`.
- Keyboard bindings live in `input.keyboard.bindings`.
- Gamepad mappings live in `input.gamepad.axes` and `input.gamepad.buttons`.
- Tune movement/camera response in `hero` and `camera` config sections.
