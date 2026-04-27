import { useState, useEffect, useCallback } from 'react'
import type { InputAction } from '../game/contracts'
import { DEFAULT_GAME_CONFIG, resetBindingsInStorage } from '../game/gameConfig'

type Bindings = Record<InputAction, string[]>

type Props = {
  bindings: Bindings
  onChange: (bindings: Bindings) => void
}

const ACTION_LABELS: Record<InputAction, string> = {
  moveLeft: 'Move Left',
  moveRight: 'Move Right',
  moveUp: 'Move Up',
  moveDown: 'Move Down',
  cameraLeft: 'Camera Left',
  cameraRight: 'Camera Right',
  cameraUp: 'Camera Up',
  cameraDown: 'Camera Down',
  sprint: 'Sprint',
  recenterCamera: 'Recenter Camera',
  zoomIn: 'Zoom In',
  zoomOut: 'Zoom Out',
}

const ACTION_ORDER: InputAction[] = [
  'moveLeft', 'moveRight', 'moveUp', 'moveDown',
  'cameraLeft', 'cameraRight', 'cameraUp', 'cameraDown',
  'sprint', 'recenterCamera', 'zoomIn', 'zoomOut',
]

function formatKeyCode(code: string): string {
  const map: Record<string, string> = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Space: 'Space',
    ShiftLeft: '⇧L',
    ShiftRight: '⇧R',
    AltLeft: 'Alt L',
    AltRight: 'Alt R',
    ControlLeft: 'Ctrl L',
    ControlRight: 'Ctrl R',
    Equal: '=',
    Minus: '-',
    NumpadAdd: 'Num+',
    NumpadSubtract: 'Num−',
    NumpadEnter: 'Num↵',
    Enter: '↵',
    Backspace: '⌫',
    Tab: '⇥',
    Escape: 'Esc',
  }
  if (map[code]) return map[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`
  if (code.startsWith('F') && /^F\d+$/.test(code)) return code
  return code
}

type WaitingTarget = { action: InputAction; keyIndex: number }

export function ControlsPanel({ bindings, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [waiting, setWaiting] = useState<WaitingTarget | null>(null)

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!waiting) return
      event.preventDefault()
      event.stopPropagation()

      if (event.code === 'Escape') {
        setWaiting(null)
        return
      }

      const next = { ...bindings }
      const keys = [...next[waiting.action]]
      keys[waiting.keyIndex] = event.code
      next[waiting.action] = keys
      onChange(next)
      setWaiting(null)
    },
    [waiting, bindings, onChange],
  )

  useEffect(() => {
    if (!waiting) return
    window.addEventListener('keydown', handleKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true })
  }, [waiting, handleKeyDown])

  function addKey(action: InputAction) {
    const next = { ...bindings, [action]: [...bindings[action], 'Unbound'] }
    onChange(next)
  }

  function removeKey(action: InputAction, keyIndex: number) {
    const keys = bindings[action].filter((_, i) => i !== keyIndex)
    const next = { ...bindings, [action]: keys.length > 0 ? keys : bindings[action] }
    onChange(next)
  }

  function handleReset() {
    resetBindingsInStorage()
    onChange({ ...DEFAULT_GAME_CONFIG.input.keyboard.bindings })
  }

  return (
    <section className="controls-panel">
      <button
        type="button"
        className="controls-panel__toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span>Key Bindings</span>
        <span className="controls-panel__chevron" aria-hidden>{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="controls-panel__body">
          <table className="controls-panel__table" aria-label="Key bindings">
            <tbody>
              {ACTION_ORDER.map((action) => (
                <tr key={action}>
                  <td className="controls-panel__action-label">{ACTION_LABELS[action]}</td>
                  <td className="controls-panel__keys">
                    {bindings[action].map((code, ki) => {
                      const isWaiting = waiting?.action === action && waiting.keyIndex === ki
                      return (
                        <span key={ki} className="controls-panel__key-wrap">
                          <button
                            type="button"
                            className={`controls-panel__key-btn${isWaiting ? ' is-waiting' : ''}`}
                            title={isWaiting ? 'Press any key (Esc to cancel)' : 'Click to remap'}
                            onClick={() => setWaiting({ action, keyIndex: ki })}
                          >
                            {isWaiting ? '…' : formatKeyCode(code)}
                          </button>
                          {bindings[action].length > 1 && (
                            <button
                              type="button"
                              className="controls-panel__key-remove"
                              title="Remove this binding"
                              onClick={() => removeKey(action, ki)}
                              aria-label="Remove key"
                            >
                              ×
                            </button>
                          )}
                        </span>
                      )
                    })}
                    <button
                      type="button"
                      className="controls-panel__key-add"
                      title="Add another key"
                      onClick={() => addKey(action)}
                      aria-label="Add key"
                    >
                      +
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {waiting && (
            <p className="controls-panel__hint" role="status">
              Press a key to bind — <kbd>Esc</kbd> to cancel
            </p>
          )}

          <button type="button" className="controls-panel__reset" onClick={handleReset}>
            Reset to defaults
          </button>
        </div>
      )}
    </section>
  )
}
