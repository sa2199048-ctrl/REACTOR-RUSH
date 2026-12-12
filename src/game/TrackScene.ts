import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getCarSpec, getTrackSpec } from './catalog';
import { buildCarRig, buildTrafficCarMesh, CarRig } from './carMesh';
import {
  createInitialWorld,
  getSortedStandings,
  mergeInputs,
  SimWorld,
  stepSimulation,
} from './physics';
import { createProceduralTextures, ProceduralTextures } from './textures';
import { CompiledTrack, compileTrack, getSampleAtT } from './trackMath';
import type {
  ActiveObstacle,
  CameraMode,
  HudSnapshot,
  InputState,
  RaceResults,
} from './types';
import { raceAudio } from './audio';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

export interface TrackSceneCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRaceFinish: (results: RaceResults) => void;
  onMultiplayerSend?: (state: {
    x: number;
    y: number;
    z: number;
    heading: number;
    speed: number;
    lap: number;
    totalProgress: number;
    finished: boolean;
    finishTimeMs: number | null;
  }) => void;
}

export class TrackSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextures;
  private isSoftwareGl: boolean;

  private trackGroup: THREE.Group;
  private actorsGroup: THREE.Group;
  private compiledTrack!: CompiledTrack;
  private world!: SimWorld;

  private carRigs = new Map<string, CarRig>();
  private obstacleMeshes = new Map<string, THREE.Object3D>();
  private trafficMeshes = new Map<string, THREE.Object3D>();
  private checkpointArches: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];

  // Pooled particles
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;

  private camPos = new THREE.Vector3(0, 8, 20);
  private camLook = new THREE.Vector3(0, 1, 0);
  private cameraShake = 0;
  private cameraMode: CameraMode = 'chase';

  private keysPressed = new Set<string>();
  private touchInput: InputState = {
    accelerate: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  };

  private mode: 'attract' | 'countdown' | 'playing' | 'paused' | 'gameover' = 'attract';
  private countdownTimer = 0;
  private lastCountdownShown: number | 'GO' | null = null;
  private hudEmitAccum = 0;
  private mpEmitAccum = 0;
  private animId = 0;
  private lastTime = 0;
  private disposed = false;
  private callbacks: TrackSceneCallbacks;

  private playerCarId = 'apex_gtr';
  private playerColor = '#ef4444';
  private playerName = 'YOU';
  private raceModeLabel: 'solo' | 'multiplayer' = 'solo';

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: TrackSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'race-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, w / h, 0.25, 1100);

    // Studio reflection environment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.trackGroup = new THREE.Group();
    this.actorsGroup = new THREE.Group();
    this.scene.add(this.trackGroup);
    this.scene.add(this.actorsGroup);

    // Pooled particle InstancedMesh (100 particles)
    const pGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, 100);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < 100; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color(0x38bdf8),
      });
      _mat4.makeTranslation(0, -999, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, new THREE.Color(0x38bdf8));
    }
    this.scene.add(this.particleMesh);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.loadRace('neon_harbor', 'apex_gtr', '#ef4444', 'YOU', [], 'solo', 'attract');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  public setCallbacks(cb: TrackSceneCallbacks) {
    this.callbacks = cb;
  }

  public setKeys(keys: Set<string>) {
    this.keysPressed = keys;
  }

  public setTouchInput(touch: InputState) {
    this.touchInput = touch;
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    this.emitHud();
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public setMode(mode: 'attract' | 'countdown' | 'playing' | 'paused' | 'gameover') {
    this.mode = mode;
    if (mode === 'paused' || mode === 'gameover' || mode === 'attract') {
      raceAudio.stopEngineLoop();
    } else if (mode === 'playing') {
      this.world.raceStarted = true;
      raceAudio.startEngineLoop();
    }
  }

  public loadRace(
    trackId: string,
    carId: string,
    colorHex: string,
    playerName = 'YOU',
    remotePlayers: Array<{ id: string; name: string; carId: string; color: string }> = [],
    raceMode: 'solo' | 'multiplayer' = 'solo',
    initialMode: 'attract' | 'countdown' | 'playing' = 'countdown'
  ) {
    this.playerCarId = carId;
    this.playerColor = colorHex;
    this.playerName = playerName;
    this.raceModeLabel = raceMode;

    const spec = getTrackSpec(trackId);
    this.compiledTrack = compileTrack(spec);
    this.world = createInitialWorld(
      this.compiledTrack,
      carId,
      colorHex,
      playerName,
      remotePlayers
    );

    this.rebuildTrackGeometry();
    this.rebuildActors();

    if (initialMode === 'countdown') {
      this.mode = 'countdown';
      this.world.raceStarted = false;
      this.countdownTimer = 3.6; // 3 -> 2 -> 1 -> GO!
      this.lastCountdownShown = 3;
      raceAudio.playCountdownBeep(false);
    } else if (initialMode === 'playing') {
      this.mode = 'playing';
      this.world.raceStarted = true;
      this.countdownTimer = 0;
      this.lastCountdownShown = null;
      raceAudio.startEngineLoop();
    } else {
      this.mode = 'attract';
      this.world.raceStarted = false;
    }

    // Snap camera immediately behind player grid slot and render frame 0
    const player = this.world.racers.find((r) => r.isPlayer);
    if (player) {
      const fx = Math.sin(player.heading);
      const fz = Math.cos(player.heading);
      this.camPos.set(player.x - fx * 11, player.y + 4.8, player.z - fz * 11);
      this.camLook.set(player.x + fx * 10, player.y + 1.2, player.z + fz * 10);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }

    this.renderer.render(this.scene, this.camera);
    this.emitHud();
  }

  public applyRemoteRacerUpdate(data: {
    id: string;
    x: number;
    y: number;
    z: number;
    heading: number;
    speed: number;
    lap: number;
    totalProgress: number;
    finished: boolean;
    finishTimeMs: number | null;
  }) {
    if (!this.world) return;
    const racer = this.world.racers.find((r) => r.id === data.id);
    if (racer && racer.isRemote) {
      racer.x = data.x;
      racer.y = data.y;
      racer.z = data.z;
      racer.heading = data.heading;
      racer.speed = data.speed;
      racer.lap = data.lap;
      racer.totalProgress = data.totalProgress;
      racer.finished = data.finished;
      racer.finishTimeMs = data.finishTimeMs;
    }
  }

  private clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
    }
  }

  private rebuildTrackGeometry() {
    this.clearGroup(this.trackGroup);
    this.checkpointArches = [];

    const spec = this.compiledTrack.spec;
    this.scene.background = new THREE.Color(spec.skyColor);
    this.scene.fog = new THREE.FogExp2(spec.fogColor, 0.0021);

    // 1. Lighting Rig (Warm Sun/City Key + Cool Sky Fill)
    const hemi = new THREE.HemisphereLight(
      spec.theme === 'night_city' ? 0x60a5fa : 0xdbeafe,
      spec.theme === 'night_city' ? 0x1e293b : 0x4b5563,
      spec.theme === 'night_city' ? 0.9 : 1.15
    );
    this.trackGroup.add(hemi);

    const sun = new THREE.DirectionalLight(
      spec.theme === 'desert_sunset' ? 0xffedd5 : spec.theme === 'night_city' ? 0xc7d2fe : 0xfffbeb,
      spec.theme === 'night_city' ? 1.45 : 2.1
    );
    sun.position.set(140, 210, 110);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 520;
    const d = 240;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.trackGroup.add(sun);

    // 2. Vast Ground Terrain Plane (y = -0.25 so road sits cleanly above with zero Z-fighting)
    const groundGeo = new THREE.PlaneGeometry(1800, 1800);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.groundColor),
      roughness: 0.94,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(120, -0.35, 0);
    ground.receiveShadow = true;
    this.trackGroup.add(ground);

    // 3. Continuous 3D Road Ribbon, Curbs, Bridge Deck & Barriers
    const samples = this.compiledTrack.samples;
    const n = samples.length;

    const roadPositions: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];

    const curbPositions: number[] = [];
    const curbUvs: number[] = [];
    const curbIndices: number[] = [];

    const wallPositions: number[] = [];
    const wallIndices: number[] = [];

    let distAccum = 0;

    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const nextS = samples[(i + 1) % n];
      const hw = s.width * 0.5;
      const curbW = 1.15;

      // Road vertices (left, right)
      roadPositions.push(
        s.x - s.rx * hw, s.y + 0.02, s.z - s.rz * hw,
        s.x + s.rx * hw, s.y + 0.02, s.z + s.rz * hw
      );
      const vCoord = distAccum / 24;
      roadUvs.push(0, vCoord, 1, vCoord);

      // Left & Right Raised Curbs + Outer Shoulder
      curbPositions.push(
        s.x - s.rx * (hw + curbW), s.y + 0.08, s.z - s.rz * (hw + curbW),
        s.x - s.rx * (hw - 0.15), s.y + 0.05, s.z - s.rz * (hw - 0.15),
        s.x + s.rx * (hw - 0.15), s.y + 0.05, s.z + s.rz * (hw - 0.15),
        s.x + s.rx * (hw + curbW), s.y + 0.08, s.z + s.rz * (hw + curbW)
      );
      curbUvs.push(0, vCoord * 2, 1, vCoord * 2, 0, vCoord * 2, 1, vCoord * 2);

      // Roadside Low Guardrail Walls (height 0.95m)
      const wallOffset = hw + curbW + 0.25;
      const wallH = s.zone === 'bridge' ? 1.35 : 0.88;
      wallPositions.push(
        s.x - s.rx * wallOffset, s.y - 0.1, s.z - s.rz * wallOffset,
        s.x - s.rx * wallOffset, s.y + wallH, s.z - s.rz * wallOffset,
        s.x + s.rx * wallOffset, s.y - 0.1, s.z + s.rz * wallOffset,
        s.x + s.rx * wallOffset, s.y + wallH, s.z + s.rz * wallOffset
      );

      if (i < n) {
        const b = i * 2;
        roadIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);

        const cb = i * 4;
        // Left curb
        curbIndices.push(cb, cb + 1, cb + 4, cb + 1, cb + 5, cb + 4);
        // Right curb
        curbIndices.push(cb + 2, cb + 3, cb + 6, cb + 3, cb + 7, cb + 6);

        const wb = i * 4;
        // Left wall
        wallIndices.push(wb, wb + 1, wb + 4, wb + 1, wb + 5, wb + 4);
        // Right wall
        wallIndices.push(wb + 2, wb + 6, wb + 3, wb + 3, wb + 6, wb + 7);

        distAccum += Math.hypot(nextS.x - s.x, nextS.y - s.y, nextS.z - s.z);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    roadGeo.computeVertexNormals();

    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.asphaltMap,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.08,
      roughness: 0.82,
      metalness: 0.06,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.trackGroup.add(roadMesh);

    const curbGeo = new THREE.BufferGeometry();
    curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
    curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
    curbGeo.setIndex(curbIndices);
    curbGeo.computeVertexNormals();
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.curbMap,
      roughness: 0.72,
    });
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;
    this.trackGroup.add(curbMesh);

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPositions, 3));
    wallGeo.setIndex(wallIndices);
    wallGeo.computeVertexNormals();
    const wallMat = new THREE.MeshStandardMaterial({
      color: spec.theme === 'night_city' ? 0x334155 : 0x94a3b8,
      roughness: 0.55,
      metalness: 0.4,
      side: THREE.DoubleSide,
    });
    this.trackGroup.add(new THREE.Mesh(wallGeo, wallMat));

    // 4. Bridges (Concrete Support Pillars & Underside Deck) + Tunnels (Arched Overhead Enclosure)
    const pillarGeo = new THREE.BoxGeometry(2.2, 18, 2.2);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const tunnelArchMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const tunnelStripMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.0,
    });

    for (let i = 0; i < n; i += 4) {
      const s = samples[i];
      if (s.zone === 'bridge' || s.y > 2.2) {
        const pillarH = Math.max(2, s.y + 1.5);
        [-s.width * 0.36, s.width * 0.36].forEach((lat) => {
          const p = new THREE.Mesh(pillarGeo, pillarMat);
          p.scale.y = pillarH / 18;
          p.position.set(s.x + s.rx * lat, s.y * 0.5 - 0.5, s.z + s.rz * lat);
          this.trackGroup.add(p);
        });
      }
      if (s.zone === 'tunnel') {
        const hw = s.width * 0.56;
        const archGeo = new THREE.CylinderGeometry(hw, hw, 8.5, 16, 1, true, 0, Math.PI);
        archGeo.rotateZ(Math.PI / 2);
        archGeo.rotateY(Math.PI / 2);
        const arch = new THREE.Mesh(archGeo, tunnelArchMat);
        arch.position.set(s.x, s.y + 0.1, s.z);
        arch.rotation.y = Math.atan2(s.tx, s.tz);
        this.trackGroup.add(arch);

        // Interior tunnel LED strip every 8 samples
        if (i % 8 === 0) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 3.6), tunnelStripMat);
          strip.position.set(s.x, s.y + hw * 0.88, s.z);
          strip.rotation.y = Math.atan2(s.tx, s.tz);
          this.trackGroup.add(strip);
        }
      }
    }

    // 5. Start / Finish Line Checkered Strip + Overhead Gantry
    const s0 = getSampleAtT(this.compiledTrack, 0);
    const startAngle = Math.atan2(s0.tx, s0.tz);

    const startLineGeo = new THREE.PlaneGeometry(s0.width - 0.6, 5.2);
    startLineGeo.rotateX(-Math.PI / 2);
    const startLineMat = new THREE.MeshStandardMaterial({
      map: this.textures.startLineMap,
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const startStrip = new THREE.Mesh(startLineGeo, startLineMat);
    startStrip.position.set(s0.x, s0.y + 0.04, s0.z);
    startStrip.rotation.y = startAngle;
    this.trackGroup.add(startStrip);

    // Gantry Towers & Banner
    const gantryGroup = new THREE.Group();
    gantryGroup.position.set(s0.x, s0.y, s0.z);
    gantryGroup.rotation.y = startAngle;
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.35 });
    const gantryGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
    });
    const postGeo = new THREE.BoxGeometry(1.1, 8.8, 1.1);
    const halfSpan = s0.width * 0.5 + 1.4;
    [-halfSpan, halfSpan].forEach((gx) => {
      const post = new THREE.Mesh(postGeo, gantryMat);
      post.position.set(gx, 4.4, 0);
      gantryGroup.add(post);
    });
    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(halfSpan * 2 + 1.2, 1.8, 1.3),
      gantryMat
    );
    crossBeam.position.set(0, 8.1, 0);
    gantryGroup.add(crossBeam);

    const bannerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(halfSpan * 1.8, 0.45, 1.4),
      gantryGlowMat
    );
    bannerStrip.position.set(0, 8.1, 0);
    gantryGroup.add(bannerStrip);
    this.trackGroup.add(gantryGroup);

    // 6. Road Direction Arrows (painted directly onto asphalt)
    const arrowGeo = new THREE.PlaneGeometry(4.2, 5.4);
    arrowGeo.rotateX(-Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({
      map: this.textures.arrowDecalMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (let i = 10; i < n; i += 20) {
      const s = samples[i];
      const arrow = new THREE.Mesh(arrowGeo, arrowMat);
      arrow.position.set(s.x, s.y + 0.045, s.z);
      arrow.rotation.y = Math.atan2(s.tx, s.tz) + Math.PI;
      this.trackGroup.add(arrow);
    }

    // 7. Checkpoint Arches
    this.compiledTrack.checkpointTs.forEach((cpT) => {
      const cs = getSampleAtT(this.compiledTrack, cpT);
      const cpMat = new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.72,
      });
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(cs.width * 0.52, 0.28, 8, 24, Math.PI),
        cpMat
      );
      arch.position.set(cs.x, cs.y, cs.z);
      arch.rotation.y = Math.atan2(cs.tx, cs.tz);
      this.trackGroup.add(arch);
      this.checkpointArches.push({ mesh: arch, mat: cpMat });
    });

    // 8. Street Lights (InstancedMesh)
    const poleCount = Math.floor(n / 10);
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.2, 7.5, 8);
    poleGeo.translate(0, 3.75, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
    const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, poleCount * 2);

    const lampGeo = new THREE.BoxGeometry(1.4, 0.25, 0.5);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: spec.theme === 'night_city' ? 0xfbbf24 : 0xfde68a,
      emissiveIntensity: spec.theme === 'night_city' ? 2.2 : 0.7,
    });
    const lampsInst = new THREE.InstancedMesh(lampGeo, lampMat, poleCount * 2);

    let pIdx = 0;
    for (let i = 0; i < n && pIdx < poleCount * 2; i += 10) {
      const s = samples[i];
      if (s.zone === 'tunnel') continue;
      const angle = Math.atan2(s.tx, s.tz);
      for (const side of [-1, 1]) {
        if (pIdx >= poleCount * 2) break;
        const dist = s.width * 0.5 + 2.1;
        const px = s.x + s.rx * side * dist;
        const pz = s.z + s.rz * side * dist;
        _quat.setFromAxisAngle(_vec3A.set(0, 1, 0), angle);
        _scale.set(1, 1, 1);
        _mat4.compose(_vec3B.set(px, s.y, pz), _quat, _scale);
        polesInst.setMatrixAt(pIdx, _mat4);

        const lx = px - s.rx * side * 0.8;
        const lz = pz - s.rz * side * 0.8;
        _mat4.compose(_vec3B.set(lx, s.y + 7.4, lz), _quat, _scale);
        lampsInst.setMatrixAt(pIdx, _mat4);
        pIdx++;
      }
    }
    polesInst.count = pIdx;
    lampsInst.count = pIdx;
    polesInst.computeBoundingSphere();
    lampsInst.computeBoundingSphere();
    this.trackGroup.add(polesInst, lampsInst);

    // 9. Scenery Props (Trees, Rocks, Buildings placed safely outside track bounds)
    this.buildSceneryInstanced(samples, spec.theme);
  }

  private buildSceneryInstanced(
    samples: Array<{ x: number; y: number; z: number; rx: number; rz: number; width: number }>,
    theme: string
  ) {
    // Place buildings/trees/rocks beside the track while verifying distance from ALL track samples
    const propSpots: Array<{ x: number; z: number; scale: number; rot: number; color: number }> = [];
    const n = samples.length;

    for (let i = 0; i < n; i += 6) {
      const s = samples[i];
      for (const side of [-1, 1]) {
        const offset = s.width * 0.5 + 16 + ((i * 7 + (side > 0 ? 13 : 3)) % 28);
        const px = s.x + s.rx * side * offset;
        const pz = s.z + s.rz * side * offset;

        // Verify at least 15m clear from every road centerline sample
        let safe = true;
        for (let k = 0; k < n; k += 4) {
          const chk = samples[k];
          const dSq = (px - chk.x) ** 2 + (pz - chk.z) ** 2;
          if (dSq < (chk.width * 0.5 + 8) ** 2) {
            safe = false;
            break;
          }
        }
        if (safe) {
          propSpots.push({
            x: px,
            z: pz,
            scale: 0.85 + ((i * 11) % 7) * 0.12,
            rot: ((i * 37) % 628) / 100,
            color:
              theme === 'night_city'
                ? [0x1e293b, 0x263248, 0x0f172a][i % 3]
                : theme === 'alpine_day'
                  ? [0x166534, 0x15803d, 0x14532d][i % 3]
                  : [0xb45309, 0x9a3412, 0xc2410c][i % 3],
          });
        }
      }
    }

    if (propSpots.length === 0) return;

    if (theme === 'night_city') {
      // City towers + glowing accent windows
      const bGeo = new THREE.BoxGeometry(10, 32, 10);
      bGeo.translate(0, 16, 0);
      const bMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.5 });
      const bInst = new THREE.InstancedMesh(bGeo, bMat, propSpots.length);

      const trimGeo = new THREE.BoxGeometry(10.3, 1.2, 10.3);
      const trimMat = new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.5,
      });
      const tInst = new THREE.InstancedMesh(trimGeo, trimMat, propSpots.length);

      propSpots.forEach((p, idx) => {
        const hScale = 0.6 + (idx % 5) * 0.35;
        _quat.setFromAxisAngle(_vec3A.set(0, 1, 0), p.rot);
        _scale.set(p.scale, hScale, p.scale);
        _mat4.compose(_vec3B.set(p.x, -0.35, p.z), _quat, _scale);
        bInst.setMatrixAt(idx, _mat4);
        bInst.setColorAt(idx, new THREE.Color(p.color));

        _scale.set(p.scale, 1, p.scale);
        _mat4.compose(_vec3B.set(p.x, 26 * hScale, p.z), _quat, _scale);
        tInst.setMatrixAt(idx, _mat4);
      });
      bInst.computeBoundingSphere();
      tInst.computeBoundingSphere();
      this.trackGroup.add(bInst, tInst);
    } else if (theme === 'alpine_day') {
      // Multi-part Trees (Trunk + Foliage Cone)
      const trunkGeo = new THREE.CylinderGeometry(0.45, 0.65, 3.2, 8);
      trunkGeo.translate(0, 1.6, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, propSpots.length);

      const crownGeo = new THREE.ConeGeometry(3.2, 9.5, 9);
      crownGeo.translate(0, 7.2, 0);
      const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
      const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, propSpots.length);

      propSpots.forEach((p, idx) => {
        _quat.setFromAxisAngle(_vec3A.set(0, 1, 0), p.rot);
        _scale.set(p.scale, p.scale, p.scale);
        _mat4.compose(_vec3B.set(p.x, -0.35, p.z), _quat, _scale);
        trunkInst.setMatrixAt(idx, _mat4);
        crownInst.setMatrixAt(idx, _mat4);
        crownInst.setColorAt(idx, new THREE.Color(p.color));
      });
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      this.trackGroup.add(trunkInst, crownInst);
    } else {
      // Desert Rock Mesas & Cacti Pillars
      const mesaGeo = new THREE.CylinderGeometry(5.5, 8.5, 16, 7);
      mesaGeo.translate(0, 8, 0);
      const mesaMat = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true });
      const mesaInst = new THREE.InstancedMesh(mesaGeo, mesaMat, propSpots.length);

      propSpots.forEach((p, idx) => {
        const hScale = 0.5 + (idx % 4) * 0.45;
        _quat.setFromAxisAngle(_vec3A.set(0, 1, 0), p.rot);
        _scale.set(p.scale, hScale, p.scale);
        _mat4.compose(_vec3B.set(p.x, -0.35, p.z), _quat, _scale);
        mesaInst.setMatrixAt(idx, _mat4);
        mesaInst.setColorAt(idx, new THREE.Color(p.color));
      });
      mesaInst.computeBoundingSphere();
      this.trackGroup.add(mesaInst);
    }
  }

  private rebuildActors() {
    this.carRigs.forEach((rig) => rig.dispose());
    this.carRigs.clear();
    this.obstacleMeshes.clear();
    this.trafficMeshes.clear();
    this.clearGroup(this.actorsGroup);

    // 1. Racers
    for (const r of this.world.racers) {
      const spec = getCarSpec(r.carId);
      const rig = buildCarRig(spec.archetype, r.color, this.textures.contactShadowMap);
      rig.group.position.set(r.x, r.y, r.z);
      rig.group.rotation.y = r.heading;
      this.actorsGroup.add(rig.group);
      this.carRigs.set(r.id, rig);
    }

    // 2. Obstacles
    for (const obs of this.world.obstacles) {
      const mesh = this.createObstacleMesh(obs);
      mesh.position.set(obs.x, obs.y, obs.z);
      mesh.rotation.y = obs.heading;
      this.actorsGroup.add(mesh);
      this.obstacleMeshes.set(obs.id, mesh);
    }

    // 3. Moving Traffic Vehicles
    for (const tv of this.world.traffic) {
      const mesh = buildTrafficCarMesh(tv.color);
      mesh.position.set(tv.x, tv.y, tv.z);
      mesh.rotation.y = tv.heading;
      this.actorsGroup.add(mesh);
      this.trafficMeshes.set(tv.id, mesh);
    }
  }

  private createObstacleMesh(obs: ActiveObstacle): THREE.Object3D {
    const group = new THREE.Group();
    if (obs.type === 'cone') {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.1, 0.75),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 })
      );
      base.position.y = 0.05;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.95, 12),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 })
      );
      cone.position.y = 0.52;
      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.19, 0.2, 12),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x94a3b8, emissiveIntensity: 0.3 })
      );
      stripe.position.y = 0.6;
      group.add(base, cone, stripe);
    } else if (obs.type === 'barrier') {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.05, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 })
      );
      wall.position.y = 0.52;
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(3.24, 0.35, 0.94),
        new THREE.MeshStandardMaterial({ map: this.textures.hazardMap, roughness: 0.6 })
      );
      strip.position.y = 0.85;
      group.add(wall, strip);
    } else if (obs.type === 'construction') {
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 1.2, 0.3),
        new THREE.MeshStandardMaterial({ map: this.textures.hazardMap, roughness: 0.5 })
      );
      board.position.y = 1.05;
      const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6 });
      [-1.4, 1.4].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 0.7), legMat);
        leg.position.set(lx, 0.7, 0);
        group.add(leg);
      });
      group.add(board);
    } else if (obs.type === 'oil') {
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(obs.radius * 2.1, obs.radius * 2.1),
        new THREE.MeshStandardMaterial({
          map: this.textures.oilMap,
          transparent: true,
          roughness: 0.12,
          metalness: 0.6,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      decal.rotation.x = -Math.PI / 2;
      decal.position.y = 0.04;
      group.add(decal);
    } else if (obs.type === 'water') {
      const puddle = new THREE.Mesh(
        new THREE.PlaneGeometry(obs.radius * 2.1, obs.radius * 2.1),
        new THREE.MeshStandardMaterial({
          map: this.textures.waterMap,
          transparent: true,
          roughness: 0.08,
          metalness: 0.35,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.y = 0.04;
      group.add(puddle);
    }
    return group;
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxLife: number,
    colorHex: number
  ) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color.setHex(colorHex);
  }

  private updateParticles(dt: number) {
    let anyChanged = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeTranslation(0, -999, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 9.5 * dt;
      const s = p.size * (p.life / p.maxLife);
      _quat.identity();
      _scale.set(s, s, s);
      _mat4.compose(_vec3A.set(p.x, p.y, p.z), _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.animId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      this.animId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.animId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.animId = window.setTimeout(cb, 80);
      }
    };
    this.animId = window.setTimeout(poll, 5);
  }

  private tick() {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.mode === 'attract') {
      const t = now * 0.00025;
      const player = this.world.racers.find((r) => r.isPlayer);
      if (player) {
        const radius = 15;
        this.camera.position.set(
          player.x + Math.sin(t) * radius,
          player.y + 5.5,
          player.z + Math.cos(t) * radius
        );
        this.camera.lookAt(player.x, player.y + 1.1, player.z);
      }
    } else if (this.mode === 'countdown') {
      // Advance countdown in real wall-clock seconds so software WebGL doesn't stretch 3s to 15s
      this.countdownTimer -= Math.min(Math.max(rawDt, 0.001), 0.35);
      let displayVal: number | 'GO' | null = null;
      if (this.countdownTimer > 2.6) displayVal = 3;
      else if (this.countdownTimer > 1.6) displayVal = 2;
      else if (this.countdownTimer > 0.6) displayVal = 1;
      else displayVal = 'GO';

      if (displayVal !== this.lastCountdownShown) {
        this.lastCountdownShown = displayVal;
        raceAudio.playCountdownBeep(displayVal === 'GO');
        this.emitHud();
      }

      if (this.countdownTimer <= 0) {
        this.mode = 'playing';
        this.world.raceStarted = true;
        this.lastCountdownShown = null;
        raceAudio.startEngineLoop();
        this.emitHud();
      }
      this.updateCamera(dt);
    } else if (this.mode === 'playing') {
      const input = mergeInputs(this.keysPressed, this.touchInput);
      const events = stepSimulation(this.world, dt, input);

      const player = this.world.racers.find((r) => r.isPlayer)!;
      const carSpec = getCarSpec(player.carId);
      raceAudio.updateEngine(
        Math.abs(player.speed) / carSpec.maxSpeedUnits,
        player.isNitroActive
      );

      if (events.collisionWeight > 0.15) {
        this.cameraShake = Math.min(1, this.cameraShake + events.collisionWeight * 0.7);
        raceAudio.playImpact(events.collisionWeight);
        for (let k = 0; k < 8; k++) {
          this.spawnParticle(
            player.x,
            player.y + 0.6,
            player.z,
            (Math.random() - 0.5) * 14,
            3 + Math.random() * 5,
            (Math.random() - 0.5) * 14,
            0.9,
            0.45,
            0xfbbf24
          );
        }
      }
      if (events.splash) {
        for (let k = 0; k < 10; k++) {
          this.spawnParticle(
            player.x + (Math.random() - 0.5) * 1.6,
            player.y + 0.3,
            player.z + (Math.random() - 0.5) * 1.6,
            (Math.random() - 0.5) * 8,
            4 + Math.random() * 5,
            (Math.random() - 0.5) * 8,
            1.1,
            0.5,
            0x38bdf8
          );
        }
      }
      if (player.isNitroActive) {
        const fx = Math.sin(player.heading);
        const fz = Math.cos(player.heading);
        this.spawnParticle(
          player.x - fx * 2.4 + (Math.random() - 0.5) * 0.6,
          player.y + 0.35,
          player.z - fz * 2.4 + (Math.random() - 0.5) * 0.6,
          -fx * 8 + (Math.random() - 0.5) * 2,
          1.2,
          -fz * 8 + (Math.random() - 0.5) * 2,
          1.1,
          0.25,
          0x06b6d4
        );
      }

      if (events.checkpointReached || events.lapCompleted) {
        raceAudio.playCheckpoint(false);
      }
      if (events.finished) {
        raceAudio.playCheckpoint(true);
        this.mode = 'gameover';
        raceAudio.stopEngineLoop();
        this.emitFinishResults();
      }

      this.syncMeshesFromWorld(input);
      this.updateParticles(dt);
      this.updateCamera(dt);

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.08) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }

      if (this.callbacks.onMultiplayerSend) {
        this.mpEmitAccum += dt;
        if (this.mpEmitAccum >= 0.06) {
          this.mpEmitAccum = 0;
          this.callbacks.onMultiplayerSend({
            x: player.x,
            y: player.y,
            z: player.z,
            heading: player.heading,
            speed: player.speed,
            lap: player.lap,
            totalProgress: player.totalProgress,
            finished: player.finished,
            finishTimeMs: player.finishTimeMs,
          });
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private syncMeshesFromWorld(playerInput: InputState) {
    for (const r of this.world.racers) {
      const rig = this.carRigs.get(r.id);
      if (!rig) continue;
      rig.group.position.set(r.x, r.y, r.z);
      rig.group.rotation.y = r.heading;

      // Steer front wheels (indices 0, 1) and spin all 4 wheels
      if (rig.wheelPivots[0]) rig.wheelPivots[0].rotation.y = r.steerAngle;
      if (rig.wheelPivots[1]) rig.wheelPivots[1].rotation.y = r.steerAngle;
      for (const wm of rig.wheelMeshes) {
        wm.rotation.x = r.wheelSpin;
      }

      // Brake lights & nitro flames
      const braking = r.isPlayer ? playerInput.brake : false;
      for (const bl of rig.brakeLights) {
        (bl.material as THREE.MeshStandardMaterial).emissiveIntensity = braking ? 3.5 : 1.1;
      }
      for (const nf of rig.nitroFlames) {
        nf.visible = r.isNitroActive;
        if (r.isNitroActive) {
          nf.scale.z = 0.8 + Math.random() * 0.6;
        }
      }
    }

    // Highlight next checkpoint arch for player
    const player = this.world.racers.find((r) => r.isPlayer);
    if (player) {
      this.checkpointArches.forEach((cp, idx) => {
        const isNext = idx === player.nextCheckpoint;
        cp.mat.color.setHex(isNext ? 0xf59e0b : 0x06b6d4);
        cp.mat.emissive.setHex(isNext ? 0xf59e0b : 0x06b6d4);
        cp.mat.emissiveIntensity = isNext ? 2.2 : 0.7;
      });
    }

    for (const obs of this.world.obstacles) {
      const mesh = this.obstacleMeshes.get(obs.id);
      if (mesh) {
        mesh.position.set(obs.x, obs.y, obs.z);
        if (obs.knocked) {
          mesh.rotation.x = 0.8;
        } else {
          mesh.rotation.x = 0;
        }
      }
    }

    for (const tv of this.world.traffic) {
      const mesh = this.trafficMeshes.get(tv.id);
      if (mesh) {
        mesh.position.set(tv.x, tv.y, tv.z);
        mesh.rotation.y = tv.heading;
      }
    }
  }

  private updateCamera(dt: number) {
    const player = this.world.racers.find((r) => r.isPlayer);
    if (!player) return;

    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    const damp = 1 - Math.exp(-9.5 * dt);

    let targetFov = player.isNitroActive ? 77 : 65;

    if (this.cameraMode === 'hood') {
      // Hood / cockpit view
      _vec3A.set(player.x + fx * 0.55, player.y + 1.48, player.z + fz * 0.55);
      _vec3B.set(player.x + fx * 22, player.y + 1.15, player.z + fz * 22);
      this.camPos.lerp(_vec3A, 1 - Math.exp(-20 * dt));
      this.camLook.lerp(_vec3B, 1 - Math.exp(-20 * dt));
      targetFov = player.isNitroActive ? 82 : 72;
    } else if (this.cameraMode === 'far') {
      // High tactical camera
      _vec3A.set(player.x - fx * 16.5, player.y + 9.5, player.z - fz * 16.5);
      _vec3B.set(player.x + fx * 12, player.y + 1.2, player.z + fz * 12);
      this.camPos.lerp(_vec3A, damp);
      this.camLook.lerp(_vec3B, damp);
    } else {
      // Standard chase cam
      _vec3A.set(player.x - fx * 10.2, player.y + 4.3, player.z - fz * 10.2);
      _vec3B.set(player.x + fx * 14, player.y + 1.4, player.z + fz * 14);
      this.camPos.lerp(_vec3A, damp);
      this.camLook.lerp(_vec3B, damp);
    }

    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
    this.camera.updateProjectionMatrix();

    // Decaying trauma shake
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.9);
    const shakeMag = this.cameraShake * this.cameraShake * 0.45;
    this.camera.position.set(
      this.camPos.x + (Math.random() - 0.5) * shakeMag,
      this.camPos.y + (Math.random() - 0.5) * shakeMag,
      this.camPos.z + (Math.random() - 0.5) * shakeMag
    );
    this.camera.lookAt(this.camLook);
  }

  private emitHud() {
    if (!this.world) return;
    const standings = getSortedStandings(this.world.racers);
    const player = this.world.racers.find((r) => r.isPlayer)!;
    const carSpec = getCarSpec(player.carId);
    const playerPos = standings.findIndex((r) => r.id === player.id) + 1;
    const speedKmh = Math.round(
      (Math.abs(player.speed) / carSpec.maxSpeedUnits) * carSpec.topSpeedKmh
    );
    const progressPct = Math.min(
      100,
      Math.max(0, Math.round((Math.max(0, player.totalProgress) / this.compiledTrack.spec.laps) * 100))
    );

    this.callbacks.onHudUpdate({
      speedKmh,
      position: playerPos,
      totalRacers: this.world.racers.length,
      lap: player.lap,
      totalLaps: this.compiledTrack.spec.laps,
      raceTimeMs: this.world.elapsedRaceMs,
      nitro: Math.round(player.nitro),
      isNitroActive: player.isNitroActive,
      checkpointIndex: player.nextCheckpoint,
      totalCheckpoints: this.compiledTrack.spec.checkpoints,
      progressPct,
      cameraMode: this.cameraMode,
      countdownValue: this.mode === 'countdown' ? this.lastCountdownShown : null,
      surfaceWarning: this.world.lastSurfaceWarning,
      racers: standings.map((r, idx) => ({
        id: r.id,
        name: r.name,
        x: r.x,
        z: r.z,
        isPlayer: r.isPlayer,
        color: r.color,
        position: idx + 1,
        finished: r.finished,
        finishTimeMs: r.finishTimeMs,
      })),
      traffic: this.world.traffic.map((t) => ({ x: t.x, z: t.z })),
    });
  }

  private emitFinishResults() {
    const standings = getSortedStandings(this.world.racers);
    const player = this.world.racers.find((r) => r.isPlayer)!;
    const playerPos = standings.findIndex((r) => r.id === player.id) + 1;
    const carSpec = getCarSpec(this.playerCarId);

    this.callbacks.onRaceFinish({
      trackName: this.compiledTrack.spec.name,
      carName: carSpec.name,
      mode: this.raceModeLabel,
      position: playerPos,
      totalRacers: standings.length,
      totalTimeMs: player.finishTimeMs ?? this.world.elapsedRaceMs,
      bestLapMs: player.bestLapMs,
      topSpeedKmh: player.topSpeedKmh,
      standings: standings.map((r, idx) => ({
        id: r.id,
        name: r.name,
        carName: getCarSpec(r.carId).name,
        isPlayer: r.isPlayer,
        position: idx + 1,
        finishTimeMs:
          r.finishTimeMs ??
          Math.round(
            this.world.elapsedRaceMs +
              Math.max(0.1, this.compiledTrack.spec.laps - r.totalProgress) * 14500
          ),
      })),
    });
  }

  public getCompiledTrack(): CompiledTrack {
    return this.compiledTrack;
  }

  private handleResize() {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animId);
    clearTimeout(this.animId);
    this.resizeObserver.disconnect();
    raceAudio.stopEngineLoop();
    this.carRigs.forEach((rig) => rig.dispose());
    this.clearGroup(this.trackGroup);
    this.clearGroup(this.actorsGroup);
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
