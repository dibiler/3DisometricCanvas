export type EntityId = number

export interface Position {
  x: number
  y: number
  z: number
}

export interface LinearMotion {
  maxSpeed: number
  baseY: number
  bobAmplitude: number
  bobSpeed: number
}

export class TinyEcsWorld {
  private nextEntityId = 1
  private readonly positions = new Map<EntityId, Position>()
  private readonly linearMotions = new Map<EntityId, LinearMotion>()
  private readonly movementInputs = new Map<EntityId, { x: number; z: number; speedScale: number }>()

  createEntity(initialPosition: Position): EntityId {
    const entity = this.nextEntityId
    this.nextEntityId += 1
    this.positions.set(entity, { ...initialPosition })
    return entity
  }

  setLinearMotion(entity: EntityId, motion: LinearMotion): void {
    this.linearMotions.set(entity, { ...motion })
  }

  setLinearInput(entity: EntityId, x: number, z: number, speedScale = 1): void {
    this.movementInputs.set(entity, { x, z, speedScale })
  }

  setPosition(entity: EntityId, position: Position): void {
    if (!this.positions.has(entity)) {
      return
    }

    this.positions.set(entity, { ...position })
  }

  update(deltaSec: number, totalTimeSec: number): void {
    this.linearMotions.forEach((motion, entity) => {
      const position = this.positions.get(entity)
      if (!position) {
        return
      }

      const input = this.movementInputs.get(entity) ?? { x: 0, z: 0, speedScale: 1 }
      const inputLength = Math.hypot(input.x, input.z)

      let moveX = 0
      let moveZ = 0
      if (inputLength > 0) {
        moveX = input.x / inputLength
        moveZ = input.z / inputLength
      }

      const scaledSpeed = motion.maxSpeed * Math.max(input.speedScale, 0)
      position.x += moveX * scaledSpeed * deltaSec
      position.z += moveZ * scaledSpeed * deltaSec
      position.y = motion.baseY + Math.sin(totalTimeSec * motion.bobSpeed) * motion.bobAmplitude
    })
  }

  getPosition(entity: EntityId): Position | undefined {
    const position = this.positions.get(entity)
    if (!position) {
      return undefined
    }

    return { ...position }
  }

  entityCount(): number {
    return this.positions.size
  }
}
