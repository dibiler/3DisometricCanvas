import type { GameSnapshot, LightPreset, InputAction } from '../game/contracts'
import { ControlsPanel } from './ControlsPanel'

type Bindings = Record<InputAction, string[]>

type HudProps = {
  snapshot: GameSnapshot
  onPresetChange: (preset: LightPreset) => void
  onShadowToggle: (enabled: boolean) => void
  onBindingsChange: (bindings: Bindings) => void
}

const PRESETS: LightPreset[] = ['dawn', 'noon', 'dusk', 'night']

export function Hud({ snapshot, onPresetChange, onShadowToggle, onBindingsChange }: HudProps) {
  return (
    <aside className="hud" aria-label="Game controls">
      <h1>Isometric Lab</h1>
      <p className="hud-subtitle">Three.js runtime + React HUD (decoupled)</p>

      <section>
        <h2>Lighting preset</h2>
        <div className="preset-grid">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onPresetChange(preset)}
              className={snapshot.lightPreset === preset ? 'active' : ''}
            >
              {preset}
            </button>
          ))}
        </div>
      </section>

      <section>
        <label className="switch-row">
          <input
            type="checkbox"
            checked={snapshot.shadowsEnabled}
            onChange={(event) => onShadowToggle(event.target.checked)}
          />
          <span>Dynamic shadows</span>
        </label>
      </section>

      <section className="metrics">
        <h2>Runtime metrics</h2>
        <dl>
          <div>
            <dt>FPS</dt>
            <dd>{snapshot.fps}</dd>
          </div>
          <div>
            <dt>Frame</dt>
            <dd>{snapshot.frame}</dd>
          </div>
          <div>
            <dt>Time</dt>
            <dd>{snapshot.timeSec.toFixed(1)}s</dd>
          </div>
          <div>
            <dt>Floor</dt>
            <dd>{snapshot.currentFloor}</dd>
          </div>
          <div>
            <dt>Zoom</dt>
            <dd>{snapshot.cameraZoom.toFixed(2)}x</dd>
          </div>
          <div>
            <dt>Chunks</dt>
            <dd>{snapshot.chunkCount}</dd>
          </div>
          <div>
            <dt>Visible chunks</dt>
            <dd>{snapshot.visibleChunkCount}</dd>
          </div>
          <div>
            <dt>Draw calls</dt>
            <dd>{snapshot.drawCalls}</dd>
          </div>
          <div>
            <dt>Triangles</dt>
            <dd>{snapshot.triangles}</dd>
          </div>
          <div>
            <dt>Entities</dt>
            <dd>{snapshot.entityCount}</dd>
          </div>
        </dl>
      </section>

      <ControlsPanel bindings={snapshot.keyboardBindings} onChange={onBindingsChange} />
    </aside>
  )
}
