export type InputAction =
  | 'moveLeft'
  | 'moveRight'
  | 'moveUp'
  | 'moveDown'
  | 'cameraLeft'
  | 'cameraRight'
  | 'cameraUp'
  | 'cameraDown'
  | 'sprint'
  | 'recenterCamera'
  | 'zoomIn'
  | 'zoomOut'

export interface KeyboardBindings {
  bindings: Record<InputAction, string[]>
}

export interface GamepadBindings {
  enabled: boolean
  preferredIndex: number
  deadzone: number
  axes: {
    moveX: number
    moveY: number
    cameraX: number
    cameraY: number
  }
  buttons: {
    sprint: number
    recenterCamera: number
    zoomIn: number
    zoomOut: number
  }
}

export interface GameConfig {
  hero: {
    moveSpeed: number
    sprintMultiplier: number
  }
  camera: {
    minZoom: number
    maxZoom: number
    focusDamping: number
    zoomDamping: number
    controllerPanSpeed: number
    zoomStepPerSecond: number
  }
  input: {
    keyboard: KeyboardBindings
    gamepad: GamepadBindings
  }
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  hero: {
    moveSpeed: 6,
    sprintMultiplier: 1.85,
  },
  camera: {
    minZoom: 0.6,
    maxZoom: 2.4,
    focusDamping: 10,
    zoomDamping: 12,
    controllerPanSpeed: 9,
    zoomStepPerSecond: 1.2,
  },
  input: {
    keyboard: {
      bindings: {
        moveLeft: ['KeyA', 'ArrowLeft'],
        moveRight: ['KeyD', 'ArrowRight'],
        moveUp: ['KeyW', 'ArrowUp'],
        moveDown: ['KeyS', 'ArrowDown'],
        cameraLeft: ['KeyJ'],
        cameraRight: ['KeyL'],
        cameraUp: ['KeyI'],
        cameraDown: ['KeyK'],
        sprint: ['ShiftLeft', 'ShiftRight'],
        recenterCamera: ['Space'],
        zoomIn: ['Equal', 'NumpadAdd'],
        zoomOut: ['Minus', 'NumpadSubtract'],
      },
    },
    gamepad: {
      enabled: true,
      preferredIndex: 0,
      deadzone: 0.2,
      axes: {
        moveX: 0,
        moveY: 1,
        cameraX: 2,
        cameraY: 3,
      },
      buttons: {
        sprint: 0,
        recenterCamera: 1,
        zoomIn: 5,
        zoomOut: 4,
      },
    },
  },
}

const BINDINGS_STORAGE_KEY = 'iso-game-key-bindings'

export function loadBindingsFromStorage(): Record<InputAction, string[]> | null {
  try {
    const raw = localStorage.getItem(BINDINGS_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Record<InputAction, string[]>>
    // Merge with defaults so new actions introduced later always have a value
    const defaults = DEFAULT_GAME_CONFIG.input.keyboard.bindings
    const result = { ...defaults }
    for (const action of Object.keys(defaults) as InputAction[]) {
      const saved = parsed[action]
      if (Array.isArray(saved) && saved.length > 0) {
        result[action] = saved
      }
    }
    return result
  } catch {
    return null
  }
}

export function saveBindingsToStorage(bindings: Record<InputAction, string[]>): void {
  try {
    localStorage.setItem(BINDINGS_STORAGE_KEY, JSON.stringify(bindings))
  } catch {
    // Storage not available – ignore
  }
}

export function resetBindingsInStorage(): void {
  try {
    localStorage.removeItem(BINDINGS_STORAGE_KEY)
  } catch {
    // ignore
  }
}
