import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  createBrickGeometry,
  createRimRingGeometry,
  createTumblerVisualGeometry,
} from "./brickGeometry.ts";
import {
  BRICK_KIND_IDS,
  BRICK_SPECS,
  type BrickKindId,
  type TumblerGeometrySpec,
} from "./constants.ts";
import type { BrickInstance } from "./physics.ts";

const MAX_INSTANCES_PER_KIND = 900;

export class LegoTumblerScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly tumblerGroup: THREE.Group;
  private tumblerMesh: THREE.Mesh | null = null;
  private rimMesh: THREE.Mesh | null = null;
  private markMeshes: THREE.Mesh[] = [];

  private readonly brickMeshes: Record<BrickKindId, THREE.InstancedMesh>;
  private readonly dummy = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();
  private readonly mutedColor = new THREE.Color(0x9a958d);

  private readonly resizeObserver: ResizeObserver;

  public constructor(container: HTMLElement, initialSpec: TumblerGeometrySpec) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf3f0e8);

    // Procedural studio HDRI environment for crisp ABS & glass reflections (zero external files)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();

    const aspect = (container.clientWidth || 800) / Math.max(1, container.clientHeight || 600);
    this.camera = new THREE.PerspectiveCamera(computeFovForAspect(aspect), aspect, 0.2, 200);
    this.camera.position.set(18.5, 16.5, 22.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 58;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, initialSpec.heightCm * 0.56, 0);
    this.controls.update();

    this.setupLightsAndStage();

    // InstancedMesh pools for each brick kind
    const brickMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.42,
      clearcoatRoughness: 0.18,
    });

    const meshes = {} as Record<BrickKindId, THREE.InstancedMesh>;
    for (const kind of BRICK_KIND_IDS) {
      const geo = createBrickGeometry(BRICK_SPECS[kind]);
      const inst = new THREE.InstancedMesh(geo, brickMaterial, MAX_INSTANCES_PER_KIND);
      inst.count = 0;
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Initialize instanceColor buffer so Three.js binds it from frame 0
      this.tempColor.setHex(0xffffff);
      for (let i = 0; i < MAX_INSTANCES_PER_KIND; i += 1) {
        inst.setColorAt(i, this.tempColor);
      }
      if (inst.instanceColor) {
        inst.instanceColor.needsUpdate = true;
      }
      this.scene.add(inst);
      meshes[kind] = inst;
    }
    this.brickMeshes = meshes;

    this.tumblerGroup = new THREE.Group();
    this.scene.add(this.tumblerGroup);
    this.rebuildTumbler(initialSpec);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private setupLightsAndStage(): void {
    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xd9d2c5, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.55);
    keyLight.position.set(14, 28, 16);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 65;
    const d = 16;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.03;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbe8ff, 0.65);
    rimLight.position.set(-16, 14, -14);
    this.scene.add(rimLight);

    // Subtle tabletop pedestal disc + soft shadow receiver
    const tableGeo = new THREE.CylinderGeometry(28, 28, 0.5, 64);
    const tableMat = new THREE.MeshStandardMaterial({
      color: 0xeae5da,
      roughness: 0.92,
      metalness: 0.0,
    });
    const tableMesh = new THREE.Mesh(tableGeo, tableMat);
    tableMesh.position.y = -0.9;
    tableMesh.receiveShadow = true;
    this.scene.add(tableMesh);

    // Subtle coaster ring beneath the tumbler
    const coasterGeo = new THREE.RingGeometry(4.8, 5.15, 64);
    coasterGeo.rotateX(-Math.PI / 2);
    const coasterMat = new THREE.MeshBasicMaterial({
      color: 0xd6cfc0,
      transparent: true,
      opacity: 0.65,
    });
    const coaster = new THREE.Mesh(coasterGeo, coasterMat);
    coaster.position.y = -0.64;
    this.scene.add(coaster);
  }

  public rebuildTumbler(spec: TumblerGeometrySpec): void {
    if (this.tumblerMesh) {
      this.tumblerGroup.remove(this.tumblerMesh);
      this.tumblerMesh.geometry.dispose();
      this.tumblerMesh = null;
    }
    if (this.rimMesh) {
      this.tumblerGroup.remove(this.rimMesh);
      this.rimMesh.geometry.dispose();
      this.rimMesh = null;
    }
    for (const mark of this.markMeshes) {
      this.tumblerGroup.remove(mark);
      mark.geometry.dispose();
    }
    this.markMeshes = [];

    // Borosilicate glass visual body
    const glassGeo = createTumblerVisualGeometry(spec);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdfeef5,
      transparent: true,
      opacity: 0.24,
      roughness: 0.07,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.tumblerMesh = new THREE.Mesh(glassGeo, glassMat);
    this.tumblerMesh.renderOrder = 10;
    this.tumblerGroup.add(this.tumblerMesh);

    // Subtle glass rim highlight marking exact fill cutoff
    const rimGeo = createRimRingGeometry(spec);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e8c,
      transparent: true,
      opacity: 0.55,
      roughness: 0.25,
    });
    this.rimMesh = new THREE.Mesh(rimGeo, rimMat);
    this.rimMesh.position.y = spec.heightCm;
    this.rimMesh.renderOrder = 12;
    this.tumblerGroup.add(this.rimMesh);

    // Etched quarter-volume graduation rings on exterior wall
    const markMat = new THREE.MeshBasicMaterial({
      color: 0x5c6870,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    for (const frac of [0.25, 0.5, 0.75]) {
      const y = spec.heightCm * frac;
      const rOuter =
        spec.bottomRadiusCm +
        (spec.topRadiusCm - spec.bottomRadiusCm) * frac +
        spec.wallThicknessCm +
        0.01;
      const ringGeo = new THREE.TorusGeometry(rOuter, 0.018, 6, 64);
      ringGeo.rotateX(Math.PI / 2);
      const ring = new THREE.Mesh(ringGeo, markMat);
      ring.position.y = y;
      ring.renderOrder = 11;
      this.tumblerGroup.add(ring);
      this.markMeshes.push(ring);
    }

    this.controls.target.set(0, spec.heightCm * 0.58, 0);
  }

  public setCameraPreset(preset: "iso" | "top" | "side", spec: TumblerGeometrySpec): void {
    const midY = spec.heightCm * 0.58;
    const dist = Math.max(19, spec.heightCm * 2.15);
    this.controls.target.set(0, midY, 0);
    if (preset === "top") {
      this.camera.position.set(0.01, spec.heightCm + dist * 0.95, 0.01);
    } else if (preset === "side") {
      this.camera.position.set(0, midY + 1.2, dist * 1.08);
    } else {
      this.camera.position.set(dist * 0.68, midY + dist * 0.44, dist * 0.82);
    }
    this.controls.update();
  }

  public syncFromPhysics(
    bricks: readonly BrickInstance[],
    tumblerOffset: { readonly x: number; readonly y: number; readonly z: number },
  ): void {
    this.tumblerGroup.position.set(tumblerOffset.x, tumblerOffset.y, tumblerOffset.z);

    const counters: Record<BrickKindId, number> = {
      "2x4": 0,
      "2x2": 0,
      "1x2": 0,
      "1x1": 0,
      plate2x2: 0,
    };

    for (const brick of bricks) {
      const idx = counters[brick.kind];
      if (idx >= MAX_INSTANCES_PER_KIND) continue;
      counters[brick.kind] = idx + 1;

      const mesh = this.brickMeshes[brick.kind];
      this.dummy.position.set(brick.position.x, brick.position.y, brick.position.z);
      this.dummy.quaternion.set(
        brick.rotation.x,
        brick.rotation.y,
        brick.rotation.z,
        brick.rotation.w,
      );
      this.dummy.updateMatrix();
      mesh.setMatrixAt(idx, this.dummy.matrix);

      this.tempColor.setHex(brick.colorHex);
      if (!brick.insideTumbler) {
        // Gently mute overflow/spilled bricks so bricks counted inside pop visually
        this.tempColor.lerp(this.mutedColor, 0.55);
      }
      mesh.setColorAt(idx, this.tempColor);
    }

    for (const kind of BRICK_KIND_IDS) {
      const mesh = this.brickMeshes[kind];
      mesh.count = counters[kind];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = computeFovForAspect(aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}

function computeFovForAspect(aspect: number): number {
  if (aspect >= 0.95) {
    return 35;
  }
  // Keep horizontal framing comfortable on narrow mobile screens
  const minHorizontalFovRad = (34 * Math.PI) / 180;
  const vFovRad = 2 * Math.atan(Math.tan(minHorizontalFovRad / 2) / Math.max(0.35, aspect));
  const vFovDeg = (vFovRad * 180) / Math.PI;
  return Math.max(35, Math.min(58, vFovDeg));
}
