export type TileType =
  | 'grass'
  | 'path'
  | 'stone'
  | 'caveFloor'
  | 'stairsDown'
  | 'stairsUp'
  | 'mountain'

export interface TileDefinition {
  tintHex: number
  passable: boolean
  defaultElevation: number
}

export const TILE_REGISTRY: Record<TileType, TileDefinition> = {
  grass: { tintHex: 0xc6d4a8, passable: true, defaultElevation: 0.04 },
  path: { tintHex: 0xd7c0a2, passable: true, defaultElevation: 0.02 },
  stone: { tintHex: 0xbfc8d3, passable: true, defaultElevation: 0.06 },
  caveFloor: { tintHex: 0x8c857f, passable: true, defaultElevation: -0.08 },
  stairsDown: { tintHex: 0x9eb4bf, passable: true, defaultElevation: 0.04 },
  stairsUp: { tintHex: 0xd7d6cb, passable: true, defaultElevation: 0.08 },
  mountain: { tintHex: 0xc7d4ba, passable: true, defaultElevation: 0.32 },
}