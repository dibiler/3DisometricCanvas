import type { InputAction } from './gameConfig'

export type { InputAction }
export type LightPreset = 'dawn' | 'noon' | 'dusk' | 'night'

export interface GameSnapshot {
  fps: number
  frame: number
  timeSec: number
  currentFloor: number
  lightPreset: LightPreset
  shadowsEnabled: boolean
  cameraZoom: number
  chunkCount: number
  visibleChunkCount: number
  drawCalls: number
  triangles: number
  entityCount: number
  keyboardBindings: Record<InputAction, string[]>
}

export interface GameBridge {
  subscribeSnapshot(listener: (snapshot: GameSnapshot) => void): () => void
  setLightPreset(preset: LightPreset): void
  setShadowsEnabled(enabled: boolean): void
  setKeyboardBindings(bindings: Record<InputAction, string[]>): void
  resize(width: number, height: number): void
  dispose(): void
}
