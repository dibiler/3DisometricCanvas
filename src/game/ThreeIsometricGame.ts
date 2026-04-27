import * as THREE from 'three'
import { TinyEcsWorld } from '../core/ecs'
import { DEFAULT_GAME_CONFIG, loadBindingsFromStorage, saveBindingsToStorage } from './gameConfig'
import type { InputAction } from './gameConfig'
import {
  findTransitionAt,
  GAME_MAP,
  getMapFloorBounds,
  getMapFloorObjects,
  getMapFloorTiles,
  toMapCoordinateKey,
} from './mapLoader'
import type { GameBridge, GameSnapshot, LightPreset } from './contracts'
import { TILE_REGISTRY } from './tileRegistry'

type SnapshotListener = (snapshot: GameSnapshot) => void

const FRUSTUM_SIZE = 24
const TILE_SIZE = 1
const CHUNK_SIZE = 6
const TILE_COLOR_ATLAS_PATH = '/textures/tiles_atlas_color.png'
const TILE_NORMAL_ATLAS_PATH = '/textures/tiles_atlas_normal.png'

type ChunkRecord = {
  mesh: THREE.InstancedMesh
  bounds: THREE.Sphere
}

const PRESET_CONFIG: Record<
  LightPreset,
  { ambientIntensity: number; sunColor: number; sunIntensity: number; sunY: number }
> = {
  dawn: { ambientIntensity: 0.5, sunColor: 0xffb26b, sunIntensity: 1.25, sunY: 10 },
  noon: { ambientIntensity: 0.8, sunColor: 0xffffff, sunIntensity: 1.6, sunY: 20 },
  dusk: { ambientIntensity: 0.45, sunColor: 0xff8d59, sunIntensity: 1.1, sunY: 8 },
  night: { ambientIntensity: 0.22, sunColor: 0x98b5ff, sunIntensity: 0.5, sunY: 6 },
}

export class ThreeIsometricGame implements GameBridge {
  private config = {
    ...DEFAULT_GAME_CONFIG,
    input: {
      ...DEFAULT_GAME_CONFIG.input,
      keyboard: {
        bindings: loadBindingsFromStorage() ?? { ...DEFAULT_GAME_CONFIG.input.keyboard.bindings },
      },
    },
  }
  private readonly mountPoint: HTMLElement
  private readonly mapData = GAME_MAP
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.OrthographicCamera
  private readonly sunLight: THREE.DirectionalLight
  private readonly hemiLight: THREE.HemisphereLight
  private readonly torchLight: THREE.PointLight
  private readonly heroMarker: THREE.Group
  private readonly world: TinyEcsWorld
  private readonly heroEntityId: number
  private readonly clock: THREE.Clock
  private readonly textureLoader: THREE.TextureLoader
  private readonly managedTextures = new Set<THREE.Texture>()
  private readonly sharedTileGeometry = new THREE.BoxGeometry(TILE_SIZE, 0.4, TILE_SIZE)
  private readonly chunkRecords: ChunkRecord[] = []
  private readonly cullingFrustum = new THREE.Frustum()
  private readonly cullingMatrix = new THREE.Matrix4()
  private readonly cameraFocus = new THREE.Vector3(0, 0, 0)
  private readonly targetCameraFocus = new THREE.Vector3(0, 0, 0)
  private readonly cameraFollowOffset = new THREE.Vector3(0, 0, 0)
  private readonly cameraOffset = new THREE.Vector3(16, 16, 16)
  private readonly cameraRight = new THREE.Vector3()
  private readonly cameraForward = new THREE.Vector3()
  private readonly panVector = new THREE.Vector3()
  private readonly dragState = {
    active: false,
    pointerId: -1,
    lastX: 0,
    lastY: 0,
  }
  private readonly pressedKeys = new Set<string>()
  private previousRecenterPressed = false
  private readonly listeners = new Set<SnapshotListener>()
  private readonly sharedChunkMaterial: THREE.MeshStandardMaterial
  private groundMesh: THREE.Mesh | null = null
  private tileGroup: THREE.Group | null = null
  private objectGroup: THREE.Group | null = null

  private disposed = false
  private frame = 0
  private animationFrameId = 0
  private timeSec = 0
  private fps = 0
  private lastFpsUpdate = 0
  private framesSinceFpsUpdate = 0
  private currentFloor = GAME_MAP.start.floor
  private lightPreset: LightPreset = 'noon'
  private shadowsEnabled = true
  private cameraZoom = 1
  private targetCameraZoom = 1
  private chunkCount = 0
  private visibleChunkCount = 0
  private transitionLockKey: string | null = null
  private viewportWidth = 1
  private viewportHeight = 1

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault()
    const zoomMultiplier = Math.exp(event.deltaY * -0.0015)
    this.setCameraZoom(this.targetCameraZoom * zoomMultiplier)
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    const isMainButton = event.button === 0
    const isAuxButton = event.button === 1
    const isRightButton = event.button === 2
    if (!isMainButton && !isAuxButton && !isRightButton) {
      return
    }

    this.dragState.active = true
    this.dragState.pointerId = event.pointerId
    this.dragState.lastX = event.clientX
    this.dragState.lastY = event.clientY
    this.renderer.domElement.setPointerCapture(event.pointerId)
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.dragState.active || event.pointerId !== this.dragState.pointerId) {
      return
    }

    const deltaX = event.clientX - this.dragState.lastX
    const deltaY = event.clientY - this.dragState.lastY
    this.dragState.lastX = event.clientX
    this.dragState.lastY = event.clientY
    this.panCameraByPixels(deltaX, deltaY)
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.dragState.pointerId) {
      return
    }

    this.dragState.active = false
    this.renderer.domElement.releasePointerCapture(event.pointerId)
    this.dragState.pointerId = -1
  }

  private readonly handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault()
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    this.pressedKeys.add(event.code)
    if (this.isMappedKey(event.code)) {
      event.preventDefault()
    }
  }

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code)
    if (this.isMappedKey(event.code)) {
      event.preventDefault()
    }
  }

  constructor(mountPoint: HTMLElement) {
    this.mountPoint = mountPoint
    const start = this.mapData.start

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0xe6f4ff)
    this.scene.fog = new THREE.Fog(0xe6f4ff, 26, 54)

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
    this.updateCameraTransform()

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x37506c, 0.8)
    this.scene.add(this.hemiLight)

    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.6)
    this.sunLight.position.set(12, 20, 8)
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(2048, 2048)
    this.sunLight.shadow.camera.near = 1
    this.sunLight.shadow.camera.far = 60
    this.sunLight.shadow.camera.left = -18
    this.sunLight.shadow.camera.right = 18
    this.sunLight.shadow.camera.top = 18
    this.sunLight.shadow.camera.bottom = -18
    this.sunLight.shadow.bias = -0.0002
    this.scene.add(this.sunLight)

    this.torchLight = new THREE.PointLight(0xffab6b, 0.9, 10, 1.6)
    this.torchLight.castShadow = true
    this.torchLight.shadow.mapSize.set(1024, 1024)
    this.torchLight.position.set(0, 2, 0)
    this.scene.add(this.torchLight)

    this.clock = new THREE.Clock()
    this.textureLoader = new THREE.TextureLoader()
    this.world = new TinyEcsWorld()
    this.heroEntityId = this.world.createEntity({ x: start.x * TILE_SIZE, y: 0.7, z: start.z * TILE_SIZE })
    this.world.setLinearMotion(this.heroEntityId, {
      maxSpeed: this.config.hero.moveSpeed,
      baseY: 0.7,
      bobAmplitude: 0.08,
      bobSpeed: 2.2,
    })
    this.cameraFocus.set(start.x * TILE_SIZE, 0, start.z * TILE_SIZE)
    this.targetCameraFocus.copy(this.cameraFocus)
    this.updateCameraTransform()
    this.sharedChunkMaterial = this.buildTileMaterial()

    this.rebuildFloorScene()
    this.heroMarker = this.buildHeroMarker()
    this.scene.add(this.heroMarker)
    this.tryLoadExternalTileTextures()

    this.mountPoint.appendChild(this.renderer.domElement)
    this.renderer.domElement.style.touchAction = 'none'
    this.setupInputControls()
    this.resize(this.mountPoint.clientWidth, this.mountPoint.clientHeight)
    this.applyPreset(this.lightPreset)
    this.publishSnapshot()

    this.tick = this.tick.bind(this)
    this.animationFrameId = window.requestAnimationFrame(this.tick)
  }

  subscribeSnapshot(listener: SnapshotListener): () => void {
    this.listeners.add(listener)
    listener(this.snapshot())
    return () => {
      this.listeners.delete(listener)
    }
  }

  setLightPreset(preset: LightPreset): void {
    this.lightPreset = preset
    this.applyPreset(preset)
    this.publishSnapshot()
  }

  setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled
    this.renderer.shadowMap.enabled = enabled
    this.sunLight.castShadow = enabled
    this.torchLight.castShadow = enabled
    this.publishSnapshot()
  }

  setKeyboardBindings(bindings: Record<InputAction, string[]>): void {
    this.config.input.keyboard.bindings = { ...bindings }
    saveBindingsToStorage(bindings)
    this.publishSnapshot()
  }

  resize(width: number, height: number): void {
    this.viewportWidth = Math.max(width, 1)
    this.viewportHeight = Math.max(height, 1)
    this.updateCameraProjection()
    this.renderer.setSize(this.viewportWidth, this.viewportHeight, false)
  }

  dispose(): void {
    if (this.disposed) {
      return
    }

    this.disposed = true
    window.cancelAnimationFrame(this.animationFrameId)

    const disposedGeometries = new Set<THREE.BufferGeometry>()
    const disposedMaterials = new Set<THREE.Material>()

    this.scene.traverse((object: THREE.Object3D) => {
      const mesh = object as THREE.Mesh

      if (mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
        mesh.geometry.dispose()
        disposedGeometries.add(mesh.geometry)
      }

      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((entry) => {
          if (!disposedMaterials.has(entry)) {
            entry.dispose()
            disposedMaterials.add(entry)
          }
        })
      } else if (mesh.material && !disposedMaterials.has(mesh.material)) {
        mesh.material.dispose()
        disposedMaterials.add(mesh.material)
      }
    })

    this.managedTextures.forEach((texture) => texture.dispose())
    this.managedTextures.clear()

    this.teardownInputControls()

    this.renderer.dispose()
    this.mountPoint.removeChild(this.renderer.domElement)
    this.listeners.clear()
  }

  private tick(): void {
    if (this.disposed) {
      return
    }

    const delta = this.clock.getDelta()
    this.timeSec += delta
    this.frame += 1
    this.framesSinceFpsUpdate += 1

    const input = this.readInputState()
    const speedScale = input.sprint ? this.config.hero.sprintMultiplier : 1

    if (input.recenterPressed && !this.previousRecenterPressed) {
      this.cameraFollowOffset.set(0, 0, 0)
    }
    this.previousRecenterPressed = input.recenterPressed

    if (Math.abs(input.zoomDelta) > 0.0001) {
      this.setCameraZoom(this.targetCameraZoom + input.zoomDelta * delta)
    }

    if (Math.abs(input.cameraX) > 0.0001 || Math.abs(input.cameraZ) > 0.0001) {
      const panScale = this.config.camera.controllerPanSpeed * delta
      this.panCameraByWorld(input.cameraX * panScale, input.cameraZ * panScale)
    }

    this.world.setLinearInput(this.heroEntityId, input.moveX, input.moveZ, speedScale)
    this.world.update(delta, this.timeSec)

    const heroPosition = this.world.getPosition(this.heroEntityId)
    if (heroPosition) {
      const bounds = getMapFloorBounds(this.mapData, this.currentFloor)
      let clampedX = THREE.MathUtils.clamp(heroPosition.x, bounds.minX * TILE_SIZE, bounds.maxX * TILE_SIZE)
      let clampedZ = THREE.MathUtils.clamp(heroPosition.z, bounds.minZ * TILE_SIZE, bounds.maxZ * TILE_SIZE)

      if (clampedX !== heroPosition.x || clampedZ !== heroPosition.z) {
        this.world.setPosition(this.heroEntityId, { x: clampedX, y: heroPosition.y, z: clampedZ })
      }

      const heroTileX = Math.round(clampedX / TILE_SIZE)
      const heroTileZ = Math.round(clampedZ / TILE_SIZE)
      const currentTileKey = toMapCoordinateKey(this.currentFloor, heroTileX, heroTileZ)

      if (currentTileKey !== this.transitionLockKey) {
        this.transitionLockKey = null
      }

      const transition = findTransitionAt(this.mapData, this.currentFloor, heroTileX, heroTileZ)
      if (transition && this.transitionLockKey === null) {
        this.applyFloorTransition(transition.to.floor, transition.to.x, transition.to.z, heroPosition.y)
        clampedX = transition.to.x * TILE_SIZE
        clampedZ = transition.to.z * TILE_SIZE
        this.transitionLockKey = toMapCoordinateKey(transition.to.floor, transition.to.x, transition.to.z)
      }

      this.heroMarker.position.set(clampedX, heroPosition.y, clampedZ)
      this.torchLight.position.set(clampedX, heroPosition.y + 1.5, clampedZ)
      this.targetCameraFocus.set(
        clampedX + this.cameraFollowOffset.x,
        0,
        clampedZ + this.cameraFollowOffset.z,
      )
    }

    this.updateCameraSmoothing(delta)

    const t = this.timeSec
    this.torchLight.intensity = 0.9 + Math.sin(t * 2.4) * 0.16

    this.sunLight.position.x = 14 + Math.cos(t * 0.2) * 3
    this.sunLight.position.z = 8 + Math.sin(t * 0.2) * 3

    this.updateChunkVisibility()

    if (this.timeSec - this.lastFpsUpdate >= 0.25) {
      this.fps = Math.round(this.framesSinceFpsUpdate / (this.timeSec - this.lastFpsUpdate))
      this.framesSinceFpsUpdate = 0
      this.lastFpsUpdate = this.timeSec
      this.publishSnapshot()
    }

    this.renderer.render(this.scene, this.camera)
    this.animationFrameId = window.requestAnimationFrame(this.tick)
  }

  private setupInputControls(): void {
    const canvas = this.renderer.domElement
    canvas.addEventListener('wheel', this.handleWheel, { passive: false })
    canvas.addEventListener('pointerdown', this.handlePointerDown)
    canvas.addEventListener('pointermove', this.handlePointerMove)
    canvas.addEventListener('pointerup', this.handlePointerUp)
    canvas.addEventListener('pointercancel', this.handlePointerUp)
    canvas.addEventListener('contextmenu', this.handleContextMenu)

    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)
  }

  private teardownInputControls(): void {
    const canvas = this.renderer.domElement
    canvas.removeEventListener('wheel', this.handleWheel)
    canvas.removeEventListener('pointerdown', this.handlePointerDown)
    canvas.removeEventListener('pointermove', this.handlePointerMove)
    canvas.removeEventListener('pointerup', this.handlePointerUp)
    canvas.removeEventListener('pointercancel', this.handlePointerUp)
    canvas.removeEventListener('contextmenu', this.handleContextMenu)

    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
  }

  private setCameraZoom(zoom: number): void {
    this.targetCameraZoom = THREE.MathUtils.clamp(
      zoom,
      this.config.camera.minZoom,
      this.config.camera.maxZoom,
    )
  }

  private updateCameraProjection(): void {
    const aspect = Math.max(this.viewportWidth / this.viewportHeight, 0.1)
    const halfHeight = FRUSTUM_SIZE / (2 * this.cameraZoom)
    const halfWidth = halfHeight * aspect

    this.camera.left = -halfWidth
    this.camera.right = halfWidth
    this.camera.top = halfHeight
    this.camera.bottom = -halfHeight
    this.camera.updateProjectionMatrix()
  }

  private updateCameraTransform(): void {
    this.camera.position.copy(this.cameraFocus).add(this.cameraOffset)
    this.camera.lookAt(this.cameraFocus)
    this.camera.updateMatrixWorld()
  }

  private panCameraByPixels(deltaX: number, deltaY: number): void {
    this.cameraRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize()
    this.cameraForward.set(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize()

    const worldUnitsPerPixel = (this.camera.top - this.camera.bottom) / this.viewportHeight
    const xUnits = -deltaX * worldUnitsPerPixel
    const zUnits = deltaY * worldUnitsPerPixel

    this.panVector.copy(this.cameraRight).multiplyScalar(xUnits)
    this.panVector.addScaledVector(this.cameraForward, zUnits)

    this.panCameraByWorld(this.panVector.x, this.panVector.z)
  }

  private panCameraByWorld(worldX: number, worldZ: number): void {
    this.cameraFollowOffset.x += worldX
    this.cameraFollowOffset.z += worldZ
  }

  private readInputState(): {
    moveX: number
    moveZ: number
    cameraX: number
    cameraZ: number
    sprint: boolean
    recenterPressed: boolean
    zoomDelta: number
  } {
    const keyboardMoveX =
      this.getKeyboardAxis('moveRight', 'moveLeft')
    const keyboardMoveZ =
      this.getKeyboardAxis('moveDown', 'moveUp')
    const keyboardCameraX =
      this.getKeyboardAxis('cameraRight', 'cameraLeft')
    const keyboardCameraZ =
      this.getKeyboardAxis('cameraUp', 'cameraDown')

    const gamepad = this.readGamepadInput()
    const moveX = THREE.MathUtils.clamp(keyboardMoveX + gamepad.moveX, -1, 1)
    const moveZ = THREE.MathUtils.clamp(keyboardMoveZ + gamepad.moveZ, -1, 1)
    const cameraX = THREE.MathUtils.clamp(keyboardCameraX + gamepad.cameraX, -1, 1)
    const cameraZ = THREE.MathUtils.clamp(keyboardCameraZ + gamepad.cameraZ, -1, 1)

    const sprint = this.isActionPressed('sprint') || gamepad.sprint
    const recenterPressed = this.isActionPressed('recenterCamera') || gamepad.recenterPressed
    const zoomDelta =
      this.getKeyboardAxis('zoomIn', 'zoomOut') * this.config.camera.zoomStepPerSecond +
      gamepad.zoomDelta * this.config.camera.zoomStepPerSecond

    return {
      moveX,
      moveZ,
      cameraX,
      cameraZ,
      sprint,
      recenterPressed,
      zoomDelta,
    }
  }

  private readGamepadInput(): {
    moveX: number
    moveZ: number
    cameraX: number
    cameraZ: number
    sprint: boolean
    recenterPressed: boolean
    zoomDelta: number
  } {
    if (!this.config.input.gamepad.enabled || typeof navigator.getGamepads !== 'function') {
      return {
        moveX: 0,
        moveZ: 0,
        cameraX: 0,
        cameraZ: 0,
        sprint: false,
        recenterPressed: false,
        zoomDelta: 0,
      }
    }

    const pads = navigator.getGamepads()
    const preferredPad = pads[this.config.input.gamepad.preferredIndex]
    const gamepad = preferredPad?.connected ? preferredPad : pads.find((pad) => !!pad?.connected)
    if (!gamepad) {
      return {
        moveX: 0,
        moveZ: 0,
        cameraX: 0,
        cameraZ: 0,
        sprint: false,
        recenterPressed: false,
        zoomDelta: 0,
      }
    }

    const { axes, buttons, deadzone } = this.config.input.gamepad
    const rawMoveX = gamepad.axes[axes.moveX] ?? 0
    const rawMoveY = gamepad.axes[axes.moveY] ?? 0
    const rawCameraX = gamepad.axes[axes.cameraX] ?? 0
    const rawCameraY = gamepad.axes[axes.cameraY] ?? 0

    const moveX = this.applyDeadzone(rawMoveX, deadzone)
    const moveZ = this.applyDeadzone(rawMoveY, deadzone)
    const cameraX = this.applyDeadzone(rawCameraX, deadzone)
    const cameraZ = this.applyDeadzone(-rawCameraY, deadzone)

    const sprint = !!gamepad.buttons[buttons.sprint]?.pressed
    const recenterPressed = !!gamepad.buttons[buttons.recenterCamera]?.pressed
    const zoomInPressed = !!gamepad.buttons[buttons.zoomIn]?.pressed
    const zoomOutPressed = !!gamepad.buttons[buttons.zoomOut]?.pressed
    const zoomDelta = (zoomInPressed ? 1 : 0) - (zoomOutPressed ? 1 : 0)

    return {
      moveX,
      moveZ,
      cameraX,
      cameraZ,
      sprint,
      recenterPressed,
      zoomDelta,
    }
  }

  private applyDeadzone(value: number, deadzone: number): number {
    if (Math.abs(value) < deadzone) {
      return 0
    }
    return value
  }

  private getKeyboardAxis(positiveAction: keyof typeof this.config.input.keyboard.bindings, negativeAction: keyof typeof this.config.input.keyboard.bindings): number {
    const positive = this.isActionPressed(positiveAction) ? 1 : 0
    const negative = this.isActionPressed(negativeAction) ? 1 : 0
    return positive - negative
  }

  private isActionPressed(action: keyof typeof this.config.input.keyboard.bindings): boolean {
    const bindings = this.config.input.keyboard.bindings[action]
    return bindings.some((code) => this.pressedKeys.has(code))
  }

  private isMappedKey(code: string): boolean {
    return Object.values(this.config.input.keyboard.bindings).some((codes) => codes.includes(code))
  }

  private updateCameraSmoothing(deltaSec: number): void {
    const zoomChanged = Math.abs(this.cameraZoom - this.targetCameraZoom) > 0.0001
    this.cameraZoom = THREE.MathUtils.damp(
      this.cameraZoom,
      this.targetCameraZoom,
      this.config.camera.zoomDamping,
      deltaSec,
    )

    const dampAlpha = 1 - Math.exp(-this.config.camera.focusDamping * deltaSec)
    this.cameraFocus.lerp(this.targetCameraFocus, dampAlpha)

    if (zoomChanged) {
      this.updateCameraProjection()
    }

    this.updateCameraTransform()
  }

  private applyPreset(preset: LightPreset): void {
    const config = PRESET_CONFIG[preset]
    this.hemiLight.intensity = config.ambientIntensity
    this.sunLight.color.setHex(config.sunColor)
    this.sunLight.intensity = config.sunIntensity
    this.sunLight.position.y = config.sunY

    if (preset === 'night') {
      this.scene.background = new THREE.Color(0x0f1a2f)
      this.scene.fog = new THREE.Fog(0x0f1a2f, 16, 42)
    } else if (preset === 'dusk') {
      this.scene.background = new THREE.Color(0xffd8bf)
      this.scene.fog = new THREE.Fog(0xffd8bf, 22, 50)
    } else if (preset === 'dawn') {
      this.scene.background = new THREE.Color(0xffead8)
      this.scene.fog = new THREE.Fog(0xffead8, 24, 52)
    } else {
      this.scene.background = new THREE.Color(0xe6f4ff)
      this.scene.fog = new THREE.Fog(0xe6f4ff, 26, 54)
    }
  }

  private buildGround(): THREE.Mesh {
    const bounds = getMapFloorBounds(this.mapData, this.currentFloor)
    const width = (bounds.maxX - bounds.minX + 4) * TILE_SIZE
    const depth = (bounds.maxZ - bounds.minZ + 4) * TILE_SIZE
    const geometry = new THREE.PlaneGeometry(width, depth)
    const material = new THREE.MeshStandardMaterial({
      color: 0x8fbf8a,
      roughness: 0.95,
      metalness: 0.02,
    })

    const ground = new THREE.Mesh(geometry, material)
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.02
    ground.position.x = ((bounds.minX + bounds.maxX) * TILE_SIZE) / 2
    ground.position.z = ((bounds.minZ + bounds.maxZ) * TILE_SIZE) / 2
    ground.receiveShadow = true
    return ground
  }

  private buildTileField(): THREE.Group {
    const group = new THREE.Group()
    const chunkMap = new Map<string, Array<{ x: number; y: number; z: number; tint: THREE.Color; rotationY: number }>>()
    const dummy = new THREE.Object3D()

    getMapFloorTiles(this.mapData, this.currentFloor).forEach((tile) => {
      const chunkMinX = Math.floor(tile.x / CHUNK_SIZE) * CHUNK_SIZE
      const chunkMinZ = Math.floor(tile.z / CHUNK_SIZE) * CHUNK_SIZE
      const chunkKey = `${chunkMinX}:${chunkMinZ}`
      const tint = new THREE.Color(TILE_REGISTRY[tile.tileType].tintHex)
      const positions = chunkMap.get(chunkKey) ?? []
      positions.push({
        x: tile.x * TILE_SIZE,
        y: tile.elevation,
        z: tile.z * TILE_SIZE,
        tint,
        rotationY: (tile.variant % 2) * 0.04,
      })
      chunkMap.set(chunkKey, positions)
    })

    chunkMap.forEach((positions) => {
      const chunkMesh = new THREE.InstancedMesh(this.sharedTileGeometry, this.sharedChunkMaterial, positions.length)
      chunkMesh.castShadow = true
      chunkMesh.receiveShadow = true
      chunkMesh.frustumCulled = false

      positions.forEach((tile, index) => {
        dummy.position.set(tile.x, tile.y, tile.z)
        dummy.rotation.y = tile.rotationY
        dummy.updateMatrix()
        chunkMesh.setMatrixAt(index, dummy.matrix)
        chunkMesh.setColorAt(index, tile.tint)
      })

      chunkMesh.instanceMatrix.needsUpdate = true
      if (chunkMesh.instanceColor) {
        chunkMesh.instanceColor.needsUpdate = true
      }

      const chunkBounds = this.computeChunkBounds(positions)
      this.chunkRecords.push({ mesh: chunkMesh, bounds: chunkBounds })

      this.chunkCount += 1
      group.add(chunkMesh)
    })

    this.visibleChunkCount = this.chunkRecords.length

    return group
  }

  private buildObjectField(): THREE.Group {
    const group = new THREE.Group()

    getMapFloorObjects(this.mapData, this.currentFloor).forEach((entry) => {
      const objectGroup = new THREE.Group()
      const rotation = entry.rotation ?? 0
      const scale = entry.scale ?? 1

      if (entry.kind === 'tree') {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.18, 0.8, 8),
          new THREE.MeshStandardMaterial({ color: 0x7b5838, roughness: 0.9 }),
        )
        const canopy = new THREE.Mesh(
          new THREE.SphereGeometry(0.45, 10, 10),
          new THREE.MeshStandardMaterial({ color: 0x5d8f53, roughness: 0.95 }),
        )
        trunk.position.y = 0.42
        canopy.position.y = 1.02
        objectGroup.add(trunk, canopy)
      } else if (entry.kind === 'house') {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(1.2, 0.9, 1.2),
          new THREE.MeshStandardMaterial({ color: 0xe9d9bf, roughness: 0.92 }),
        )
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(0.95, 0.8, 4),
          new THREE.MeshStandardMaterial({ color: 0xa15748, roughness: 0.85 }),
        )
        body.position.y = 0.48
        roof.position.y = 1.28
        roof.rotation.y = Math.PI * 0.25
        objectGroup.add(body, roof)
      } else if (entry.kind === 'post') {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 0.9, 6),
          new THREE.MeshStandardMaterial({ color: 0x8c6a4b, roughness: 0.88 }),
        )
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(0.3, 0.08, 0.3),
          new THREE.MeshStandardMaterial({ color: 0xc9b07d, roughness: 0.8 }),
        )
        post.position.y = 0.45
        cap.position.y = 0.95
        objectGroup.add(post, cap)
      } else if (entry.kind === 'rock') {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.34, 0),
          new THREE.MeshStandardMaterial({ color: 0x8f98a2, roughness: 0.98 }),
        )
        rock.position.y = 0.28
        rock.scale.set(1.1, 0.8, 0.95)
        objectGroup.add(rock)
      } else if (entry.kind === 'flower') {
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.02, 0.02, 0.22, 5),
          new THREE.MeshStandardMaterial({ color: 0x4d8f52, roughness: 0.9 }),
        )
        const blossom = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 8, 8),
          new THREE.MeshStandardMaterial({ color: 0xd26a8f, roughness: 0.82 }),
        )
        stem.position.y = 0.12
        blossom.position.y = 0.26
        objectGroup.add(stem, blossom)
      }

      const tile = this.mapData.tileByCoordinate.get(toMapCoordinateKey(entry.floor, entry.x, entry.z))
      const elevation = tile?.elevation ?? 0
      objectGroup.position.set(entry.x * TILE_SIZE, elevation, entry.z * TILE_SIZE)
      objectGroup.rotation.y = rotation
      objectGroup.scale.setScalar(scale)
      objectGroup.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (mesh.isMesh) {
          mesh.castShadow = true
          mesh.receiveShadow = true
        }
      })
      group.add(objectGroup)
    })

    return group
  }

  private rebuildFloorScene(): void {
    this.chunkRecords.length = 0
    this.chunkCount = 0
    this.visibleChunkCount = 0

    if (this.groundMesh) {
      this.scene.remove(this.groundMesh)
      this.disposeSceneNode(this.groundMesh)
    }
    if (this.tileGroup) {
      this.scene.remove(this.tileGroup)
      this.disposeSceneNode(this.tileGroup)
    }
    if (this.objectGroup) {
      this.scene.remove(this.objectGroup)
      this.disposeSceneNode(this.objectGroup)
    }

    this.groundMesh = this.buildGround()
    this.tileGroup = this.buildTileField()
    this.objectGroup = this.buildObjectField()

    this.scene.add(this.groundMesh)
    this.scene.add(this.tileGroup)
    this.scene.add(this.objectGroup)
    this.updateChunkVisibility()
  }

  private applyFloorTransition(nextFloor: number, targetX: number, targetZ: number, heroY: number): void {
    this.currentFloor = nextFloor
    this.rebuildFloorScene()
    this.world.setPosition(this.heroEntityId, { x: targetX * TILE_SIZE, y: heroY, z: targetZ * TILE_SIZE })
    this.cameraFocus.set(targetX * TILE_SIZE, 0, targetZ * TILE_SIZE)
    this.targetCameraFocus.copy(this.cameraFocus)
    this.updateCameraTransform()
    this.publishSnapshot()
  }

  private disposeSceneNode(root: THREE.Object3D): void {
    const disposedGeometries = new Set<THREE.BufferGeometry>()
    const disposedMaterials = new Set<THREE.Material>()

    root.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (mesh.geometry && mesh.geometry !== this.sharedTileGeometry && !disposedGeometries.has(mesh.geometry)) {
        mesh.geometry.dispose()
        disposedGeometries.add(mesh.geometry)
      }

      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      materials.forEach((material) => {
        if (material && material !== this.sharedChunkMaterial && !disposedMaterials.has(material)) {
          material.dispose()
          disposedMaterials.add(material)
        }
      })
    })
  }

  private buildTileMaterial(): THREE.MeshStandardMaterial {
    const atlas = this.buildColorAtlasTexture()
    const normalAtlas = this.buildNormalAtlasTexture()

    const material = new THREE.MeshStandardMaterial({
      map: atlas,
      normalMap: normalAtlas,
      roughness: 0.78,
      metalness: 0.04,
      normalScale: new THREE.Vector2(0.7, 0.7),
    })

    return material
  }

  private buildColorAtlasTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const ctx = canvas.getContext('2d')

    if (!ctx) {
      throw new Error('Could not create 2D canvas context for atlas texture')
    }

    const paintTile = (
      x: number,
      y: number,
      baseColor: string,
      stripeColor: string,
      dotColor: string,
    ): void => {
      ctx.fillStyle = baseColor
      ctx.fillRect(x, y, 128, 128)

      ctx.fillStyle = stripeColor
      for (let i = 0; i < 8; i += 1) {
        ctx.fillRect(x + i * 16, y + ((i % 2) * 8), 8, 128)
      }

      ctx.fillStyle = dotColor
      for (let py = 12; py < 128; py += 24) {
        for (let px = 10; px < 128; px += 22) {
          ctx.fillRect(x + px, y + py, 3, 3)
        }
      }
    }

    paintTile(0, 0, '#d8cfbb', '#cabf9f', '#f2e8d1')
    paintTile(128, 0, '#c6d0af', '#b2c498', '#e0f0cc')
    paintTile(0, 128, '#ccb9ad', '#b59f92', '#ead6c8')
    paintTile(128, 128, '#bdd0cf', '#a3b9b8', '#d8ecea')

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(0.25, 0.25)
    texture.anisotropy = 4
    texture.needsUpdate = true
    this.managedTextures.add(texture)
    return texture
  }

  private buildNormalAtlasTexture(): THREE.DataTexture {
    const width = 2
    const height = 2

    const data = new Uint8Array([
      150, 150, 255, 255,
      130, 160, 255, 255,
      160, 130, 255, 255,
      140, 140, 255, 255,
    ])

    const texture = new THREE.DataTexture(data, width, height)
    texture.format = THREE.RGBAFormat
    texture.type = THREE.UnsignedByteType
    texture.colorSpace = THREE.NoColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(8, 8)
    texture.magFilter = THREE.LinearFilter
    texture.minFilter = THREE.LinearMipMapLinearFilter
    texture.generateMipmaps = true
    texture.needsUpdate = true
    this.managedTextures.add(texture)
    return texture
  }

  private tryLoadExternalTileTextures(): void {
    this.textureLoader.load(
      TILE_COLOR_ATLAS_PATH,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        texture.wrapS = THREE.RepeatWrapping
        texture.wrapT = THREE.RepeatWrapping
        texture.repeat.set(0.25, 0.25)
        texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
        texture.needsUpdate = true
        this.replaceMaterialMap('map', texture)
      },
      undefined,
      () => {
        // Keep procedural fallback atlas when external file is missing.
      },
    )

    this.textureLoader.load(
      TILE_NORMAL_ATLAS_PATH,
      (texture) => {
        texture.colorSpace = THREE.NoColorSpace
        texture.wrapS = THREE.RepeatWrapping
        texture.wrapT = THREE.RepeatWrapping
        texture.repeat.set(8, 8)
        texture.magFilter = THREE.LinearFilter
        texture.minFilter = THREE.LinearMipMapLinearFilter
        texture.generateMipmaps = true
        texture.needsUpdate = true
        this.replaceMaterialMap('normalMap', texture)
      },
      undefined,
      () => {
        // Keep procedural fallback normal map when external file is missing.
      },
    )
  }

  private replaceMaterialMap(slot: 'map' | 'normalMap', texture: THREE.Texture): void {
    const existingTexture = this.sharedChunkMaterial[slot]
    if (existingTexture && existingTexture !== texture) {
      existingTexture.dispose()
      this.managedTextures.delete(existingTexture)
    }

    this.sharedChunkMaterial[slot] = texture
    this.sharedChunkMaterial.needsUpdate = true
    this.managedTextures.add(texture)
  }

  private computeChunkBounds(
    positions: Array<{ x: number; y: number; z: number; tint: THREE.Color }>,
  ): THREE.Sphere {
    const box = new THREE.Box3()
    positions.forEach((position) => {
      const point = new THREE.Vector3(position.x, position.y, position.z)
      box.expandByPoint(point)
    })

    box.expandByVector(new THREE.Vector3(TILE_SIZE * 0.75, 0.6, TILE_SIZE * 0.75))

    const sphere = new THREE.Sphere()
    box.getBoundingSphere(sphere)
    return sphere
  }

  private updateChunkVisibility(): void {
    this.camera.updateMatrixWorld()
    this.camera.updateProjectionMatrix()

    this.cullingMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    this.cullingFrustum.setFromProjectionMatrix(this.cullingMatrix)

    const focusX = this.cameraFocus.x
    const focusZ = this.cameraFocus.z
    const distanceLimit = (FRUSTUM_SIZE * 1.35) / this.cameraZoom

    let visibleCount = 0
    this.chunkRecords.forEach((record) => {
      const inFrustum = this.cullingFrustum.intersectsSphere(record.bounds)
      const distanceFromFocus = Math.hypot(record.bounds.center.x - focusX, record.bounds.center.z - focusZ)
      const visible = inFrustum && distanceFromFocus <= distanceLimit
      record.mesh.visible = visible
      if (visible) {
        visibleCount += 1
      }
    })

    this.visibleChunkCount = visibleCount
  }

  private buildHeroMarker(): THREE.Group {
    const group = new THREE.Group()

    const bodyGeometry = new THREE.CapsuleGeometry(0.35, 0.7, 8, 16)
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xf76f8e,
      roughness: 0.4,
      metalness: 0.1,
    })

    const body = new THREE.Mesh(bodyGeometry, bodyMaterial)
    body.position.set(0, 0.7, 0)
    body.castShadow = true
    body.receiveShadow = true
    group.add(body)

    const rimGeometry = new THREE.TorusGeometry(0.65, 0.08, 12, 24)
    const rimMaterial = new THREE.MeshStandardMaterial({
      color: 0xf8f3e8,
      emissive: 0xf3d6a2,
      emissiveIntensity: 0.2,
      roughness: 0.6,
    })

    const rim = new THREE.Mesh(rimGeometry, rimMaterial)
    rim.rotation.x = Math.PI / 2
    rim.position.y = 0.08
    rim.receiveShadow = true
    group.add(rim)

    return group
  }

  private snapshot(): GameSnapshot {
    const renderInfo = this.renderer.info.render
    return {
      fps: this.fps,
      frame: this.frame,
      timeSec: this.timeSec,
      currentFloor: this.currentFloor,
      lightPreset: this.lightPreset,
      shadowsEnabled: this.shadowsEnabled,
      cameraZoom: this.cameraZoom,
      chunkCount: this.chunkCount,
      visibleChunkCount: this.visibleChunkCount,
      drawCalls: renderInfo.calls,
      triangles: renderInfo.triangles,
      entityCount: this.world.entityCount(),
      keyboardBindings: { ...this.config.input.keyboard.bindings },
    }
  }

  private publishSnapshot(): void {
    const snapshot = this.snapshot()
    this.listeners.forEach((listener) => listener(snapshot))
  }
}
