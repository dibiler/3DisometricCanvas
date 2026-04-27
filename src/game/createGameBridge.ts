import { ThreeIsometricGame } from './ThreeIsometricGame'
import type { GameBridge } from './contracts'

export function createGameBridge(mountPoint: HTMLElement): GameBridge {
  return new ThreeIsometricGame(mountPoint)
}
