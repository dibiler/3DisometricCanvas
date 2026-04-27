import rawWorldMap from './maps/worldMap.json'
import { TILE_REGISTRY, type TileType } from './tileRegistry'

export interface MapCoordinate {
  x: number
  z: number
  floor: number
}

export interface RawMapTile {
  x: number
  z: number
  floor: number
  tileType: TileType
  variant?: number
  elevation?: number
  passable?: boolean
}

export type MapObjectKind = 'tree' | 'house' | 'post' | 'rock' | 'flower'

export interface MapObjectData {
  id: string
  kind: MapObjectKind
  x: number
  z: number
  floor: number
  rotation?: number
  scale?: number
}

export type TransitionKind = 'stairsDown' | 'stairsUp' | 'caveEntrance' | 'mountainPath'

export interface FloorTransition {
  id: string
  kind: TransitionKind
  from: MapCoordinate
  to: MapCoordinate
}

export interface RawMapData {
  start: MapCoordinate
  tiles: RawMapTile[]
  objects?: MapObjectData[]
  transitions?: FloorTransition[]
}

export interface LoadedMapTile extends RawMapTile {
  variant: number
  elevation: number
  passable: boolean
}

export interface FloorBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface LoadedMapData {
  start: MapCoordinate
  tiles: LoadedMapTile[]
  objects: MapObjectData[]
  transitions: FloorTransition[]
  tileByCoordinate: Map<string, LoadedMapTile>
  transitionByCoordinate: Map<string, FloorTransition>
  boundsByFloor: Map<number, FloorBounds>
}

export function toMapCoordinateKey(floor: number, x: number, z: number): string {
  return `${floor}:${x}:${z}`
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function loadMapData(rawMap: RawMapData): LoadedMapData {
  if (!rawMap || !Array.isArray(rawMap.tiles) || !rawMap.start) {
    throw new Error('Map JSON must include start and tiles arrays')
  }

  const tileByCoordinate = new Map<string, LoadedMapTile>()
  const boundsByFloor = new Map<number, FloorBounds>()

  const tiles = rawMap.tiles.map((tile) => {
    if (!isFiniteNumber(tile.x) || !isFiniteNumber(tile.z) || !isFiniteNumber(tile.floor)) {
      throw new Error('Map tiles must have finite x, z, and floor values')
    }

    const definition = TILE_REGISTRY[tile.tileType]
    if (!definition) {
      throw new Error(`Unknown tile type: ${tile.tileType}`)
    }

    const normalizedTile: LoadedMapTile = {
      ...tile,
      variant: tile.variant ?? 0,
      elevation: tile.elevation ?? definition.defaultElevation,
      passable: tile.passable ?? definition.passable,
    }

    const coordinateKey = toMapCoordinateKey(tile.floor, tile.x, tile.z)
    tileByCoordinate.set(coordinateKey, normalizedTile)

    const existingBounds = boundsByFloor.get(tile.floor)
    if (existingBounds) {
      existingBounds.minX = Math.min(existingBounds.minX, tile.x)
      existingBounds.maxX = Math.max(existingBounds.maxX, tile.x)
      existingBounds.minZ = Math.min(existingBounds.minZ, tile.z)
      existingBounds.maxZ = Math.max(existingBounds.maxZ, tile.z)
    } else {
      boundsByFloor.set(tile.floor, {
        minX: tile.x,
        maxX: tile.x,
        minZ: tile.z,
        maxZ: tile.z,
      })
    }

    return normalizedTile
  })

  const transitionByCoordinate = new Map<string, FloorTransition>()
  const transitions = (rawMap.transitions ?? []).map((transition) => {
    const key = toMapCoordinateKey(transition.from.floor, transition.from.x, transition.from.z)
    transitionByCoordinate.set(key, transition)
    return transition
  })

  return {
    start: rawMap.start,
    tiles,
    objects: rawMap.objects ?? [],
    transitions,
    tileByCoordinate,
    transitionByCoordinate,
    boundsByFloor,
  }
}

export function getMapFloorTiles(mapData: LoadedMapData, floor: number): LoadedMapTile[] {
  return mapData.tiles.filter((tile) => tile.floor === floor)
}

export function getMapFloorObjects(mapData: LoadedMapData, floor: number): MapObjectData[] {
  return mapData.objects.filter((entry) => entry.floor === floor)
}

export function getMapFloorBounds(mapData: LoadedMapData, floor: number): FloorBounds {
  const bounds = mapData.boundsByFloor.get(floor)
  if (bounds) {
    return bounds
  }

  return {
    minX: mapData.start.x,
    maxX: mapData.start.x,
    minZ: mapData.start.z,
    maxZ: mapData.start.z,
  }
}

export function findTransitionAt(
  mapData: LoadedMapData,
  floor: number,
  x: number,
  z: number,
): FloorTransition | undefined {
  return mapData.transitionByCoordinate.get(toMapCoordinateKey(floor, x, z))
}

export const GAME_MAP = loadMapData(rawWorldMap as RawMapData)