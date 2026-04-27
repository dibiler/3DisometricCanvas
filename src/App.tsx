import { useEffect, useRef, useState } from 'react'
import { createGameBridge } from './game/createGameBridge'
import type { GameBridge, GameSnapshot, LightPreset, InputAction } from './game/contracts'
import { DEFAULT_GAME_CONFIG, loadBindingsFromStorage } from './game/gameConfig'
import { Hud } from './ui/Hud'

const INITIAL_SNAPSHOT: GameSnapshot = {
  fps: 0,
  frame: 0,
  timeSec: 0,
  currentFloor: 0,
  lightPreset: 'noon',
  shadowsEnabled: true,
  cameraZoom: 1,
  chunkCount: 0,
  visibleChunkCount: 0,
  drawCalls: 0,
  triangles: 0,
  entityCount: 0,
  keyboardBindings: loadBindingsFromStorage() ?? { ...DEFAULT_GAME_CONFIG.input.keyboard.bindings },
}

function App() {
  const mountRef = useRef<HTMLDivElement | null>(null)
  const bridgeRef = useRef<GameBridge | null>(null)
  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT)

  useEffect(() => {
    const mountElement = mountRef.current
    if (!mountElement) {
      return
    }

    const bridge = createGameBridge(mountElement)
    bridgeRef.current = bridge

    const unsubscribe = bridge.subscribeSnapshot(setSnapshot)
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) {
        return
      }
      bridge.resize(entry.contentRect.width, entry.contentRect.height)
    })
    observer.observe(mountElement)

    return () => {
      observer.disconnect()
      unsubscribe()
      bridge.dispose()
      bridgeRef.current = null
    }
  }, [])

  const handlePresetChange = (preset: LightPreset) => {
    bridgeRef.current?.setLightPreset(preset)
  }

  const handleShadowToggle = (enabled: boolean) => {
    bridgeRef.current?.setShadowsEnabled(enabled)
  }

  const handleBindingsChange = (bindings: Record<InputAction, string[]>) => {
    bridgeRef.current?.setKeyboardBindings(bindings)
  }

  return (
    <main className="app-shell">
      <div className="scene-stage" ref={mountRef} aria-label="3D isometric scene" />
      <Hud
        snapshot={snapshot}
        onPresetChange={handlePresetChange}
        onShadowToggle={handleShadowToggle}
        onBindingsChange={handleBindingsChange}
      />
    </main>
  )
}

export default App
