import RAPIER from "@dimforge/rapier3d-compat";
import {
  BRICK_HEIGHT_CM,
  BRICK_KIND_IDS,
  BRICK_SPECS,
  LEGO_COLORS,
  STUD_HEIGHT_CM,
  STUD_PITCH_CM,
  getBrickPabPrice,
  pickBrickKindForPreset,
  tumblerInnerRadiusAtY,
  type BrickKindId,
  type BrickPresetId,
  type CurrencyConfig,
  type PackingMode,
  type TumblerGeometrySpec,
} from "./constants.ts";

export interface PricingConfig {
  readonly cupPrice: number;
  readonly cupCount: number;
  readonly currency: CurrencyConfig;
  readonly freeShippingThreshold: number;
}

export interface BrickInstance {
  readonly id: number;
  readonly kind: BrickKindId;
  readonly colorHex: number;
  readonly body: RAPIER.RigidBody | null;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
  insideTumbler: boolean;
}

export interface SimulationStats {
  readonly cupCount: number;
  readonly insidePerCup: number;
  readonly insideCount: number;
  readonly overflowCount: number;
  readonly totalSpawned: number;
  readonly brickVolumeCm3: number;
  readonly tumblerVolumeCm3: number;
  readonly packingEfficiencyPct: number;
  readonly totalCupCost: number;
  readonly costPerBrick: number | null;
  readonly pabParts: number;
  readonly pabServiceFee: number;
  readonly pabShipping: number;
  readonly pabStandaloneTotal: number;
  readonly savingsVsPab: number;
  readonly savingsVsPabPartsOnly: number;
  readonly isPouring: boolean;
  readonly isShaking: boolean;
  readonly countsByKindPerCup: Record<BrickKindId, number>;
  readonly countsByKind: Record<BrickKindId, number>;
}

const WALL_SEGMENTS = 24;
const WALL_COLLIDER_THICKNESS = 0.7;
const BASE_COLLIDER_HEIGHT = 1.0;

/**
 * Manages the Rapier3D physics world (1 unit = 1 cm) for pouring, shaking,
 * rim-trimming, and deterministic layer-stacking of LEGO bricks.
 */
export class LegoTumblerPhysics {
  private world: RAPIER.World;
  private tumblerBody: RAPIER.RigidBody;
  private tumblerSpec: TumblerGeometrySpec;
  private funnelColliders: RAPIER.Collider[] = [];

  private bricks: BrickInstance[] = [];
  private nextBrickId = 1;
  private rngState = 1337;

  private mode: PackingMode = "pour";
  private preset: BrickPresetId = "2x4";
  private pouring = false;
  private pourAccumulator = 0;
  private overflowStableSteps = 0;
  private maxBricksForRun = 260;

  private shakeTimer = 0;
  private shakeDuration = 1.15;
  private tumblerOffset = { x: 0, y: 0, z: 0 };

  public constructor(spec: TumblerGeometrySpec) {
    this.tumblerSpec = spec;
    // Scaled gravity for 1 unit = 1 cm (9.81 m/s² -> 981 cm/s², toned slightly for crisp visual settle)
    this.world = new RAPIER.World({ x: 0, y: -420, z: 0 });
    this.world.integrationParameters.dt = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 8;
    this.tumblerBody = this.buildEnvironment(spec);
  }

  public static async create(spec: TumblerGeometrySpec): Promise<LegoTumblerPhysics> {
    await RAPIER.init();
    return new LegoTumblerPhysics(spec);
  }

  private rand(): number {
    // Mulberry32 deterministic PRNG for reproducible physics pours
    let t = (this.rngState += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public getTumblerSpec(): TumblerGeometrySpec {
    return this.tumblerSpec;
  }

  public getTumblerOffset(): { readonly x: number; readonly y: number; readonly z: number } {
    return this.tumblerOffset;
  }

  public getBricks(): readonly BrickInstance[] {
    return this.bricks;
  }

  public getMode(): PackingMode {
    return this.mode;
  }

  public getPreset(): BrickPresetId {
    return this.preset;
  }

  public isPouring(): boolean {
    return this.pouring;
  }

  public isShaking(): boolean {
    return this.shakeTimer > 0;
  }

  private buildEnvironment(spec: TumblerGeometrySpec): RAPIER.RigidBody {
    // Tabletop floor below the glass base so spilled bricks land cleanly
    const floorBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1.65, 0),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(60, 1.0, 60).setFriction(0.55).setRestitution(0.05),
      floorBody,
    );

    // Kinematic tumbler body so we can physically shake/tap the cup
    const tumblerBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 0),
    );

    const { bottomRadiusCm: r0, topRadiusCm: r1, heightCm: h } = spec;

    // Thick bottom disc right below y = 0
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(BASE_COLLIDER_HEIGHT / 2, r0 + 0.5)
        .setTranslation(0, -BASE_COLLIDER_HEIGHT / 2, 0)
        .setFriction(0.42)
        .setRestitution(0.04),
      tumblerBody,
    );

    // 24 overlapping tilted stave boxes forming the exact inner frustum wall
    const dr = r1 - r0;
    const slantLen = Math.hypot(dr, h);
    const tiltAngle = Math.atan2(dr, h); // positive when wider at top
    const midRadius = (r0 + r1) / 2;
    const maxCirc = 2 * Math.PI * Math.max(r0, r1);
    const staveHalfWidth = (maxCirc / WALL_SEGMENTS) * 0.62;

    for (let i = 0; i < WALL_SEGMENTS; i += 1) {
      const theta = (i / WALL_SEGMENTS) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Offset outward along the wall normal so the inner face sits exactly at r(y)
      const normalRadial = Math.cos(tiltAngle);
      const normalY = -Math.sin(tiltAngle);
      const offset = WALL_COLLIDER_THICKNESS / 2;

      const cx = (midRadius + normalRadial * offset) * cosT;
      const cy = h / 2 + normalY * offset;
      const cz = (midRadius + normalRadial * offset) * sinT;

      // Compose quaternion: first tilt around local Z (inward/outward), then rotate by -theta around Y
      const qYaw = quaternionFromAxisAngle(0, 1, 0, -theta);
      const qTilt = quaternionFromAxisAngle(0, 0, 1, -tiltAngle);
      const q = multiplyQuaternions(qYaw, qTilt);

      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(WALL_COLLIDER_THICKNESS / 2, slantLen / 2 + 0.12, staveHalfWidth)
          .setTranslation(cx, cy, cz)
          .setRotation(q)
          .setFriction(0.32)
          .setRestitution(0.04),
        tumblerBody,
      );
    }

    // Invisible pouring funnel collar above the rim (enabled while pouring, removed on trim/finish)
    this.createFunnelColliders(tumblerBody, spec);

    return tumblerBody;
  }

  private createFunnelColliders(tumblerBody: RAPIER.RigidBody, spec: TumblerGeometrySpec): void {
    this.removeFunnelColliders();
    const funnelHeight = 6.0;
    const rBottom = spec.topRadiusCm;
    const rTop = spec.topRadiusCm + 2.4;
    const dr = rTop - rBottom;
    const slantLen = Math.hypot(dr, funnelHeight);
    const tiltAngle = Math.atan2(dr, funnelHeight);
    const midRadius = (rBottom + rTop) / 2;
    const staveHalfWidth = ((2 * Math.PI * rTop) / 16) * 0.62;

    for (let i = 0; i < 16; i += 1) {
      const theta = (i / 16) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const offset = 0.35;

      const cx = (midRadius + Math.cos(tiltAngle) * offset) * cosT;
      const cy = spec.heightCm + funnelHeight / 2 - Math.sin(tiltAngle) * offset;
      const cz = (midRadius + Math.cos(tiltAngle) * offset) * sinT;

      const qYaw = quaternionFromAxisAngle(0, 1, 0, -theta);
      const qTilt = quaternionFromAxisAngle(0, 0, 1, -tiltAngle);
      const q = multiplyQuaternions(qYaw, qTilt);

      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.35, slantLen / 2, staveHalfWidth)
          .setTranslation(cx, cy, cz)
          .setRotation(q)
          .setFriction(0.15)
          .setRestitution(0.02),
        tumblerBody,
      );
      this.funnelColliders.push(collider);
    }
  }

  private removeFunnelColliders(): void {
    for (const col of this.funnelColliders) {
      this.world.removeCollider(col, false);
    }
    this.funnelColliders = [];
  }

  public reset(spec: TumblerGeometrySpec, preset: BrickPresetId, mode: PackingMode): void {
    this.world.free();
    this.tumblerSpec = spec;
    this.preset = preset;
    this.mode = mode;
    this.bricks = [];
    this.nextBrickId = 1;
    this.pouring = false;
    this.pourAccumulator = 0;
    this.overflowStableSteps = 0;
    this.shakeTimer = 0;
    this.tumblerOffset = { x: 0, y: 0, z: 0 };
    this.funnelColliders = [];
    this.rngState = (Date.now() & 0xfffffff) ^ 0x5f3759df;

    this.world = new RAPIER.World({ x: 0, y: -420, z: 0 });
    this.world.integrationParameters.dt = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 8;
    this.tumblerBody = this.buildEnvironment(spec);

    if (mode === "stacked") {
      this.removeFunnelColliders();
      this.buildStackedPack();
    }
  }

  public startPour(): void {
    if (this.mode !== "pour") {
      this.reset(this.tumblerSpec, this.preset, "pour");
    }
    if (this.funnelColliders.length === 0) {
      this.createFunnelColliders(this.tumblerBody, this.tumblerSpec);
    }
    this.pouring = true;
    this.overflowStableSteps = 0;
    // Cap max spawned bricks generously based on theoretical solid limit for the selected preset
    const avgVol = this.preset === "mixed" ? 1.75 : BRICK_SPECS[this.preset].pitchVolumeCm3;
    const theoreticalMax = Math.ceil(this.tumblerSpec.volumeCm3 / avgVol);
    this.maxBricksForRun = Math.min(820, Math.max(85, Math.ceil(theoreticalMax * 0.92)));
  }

  public stopPour(): void {
    this.pouring = false;
  }

  public triggerShake(): void {
    if (this.mode !== "pour") {
      return;
    }
    this.shakeTimer = this.shakeDuration;
    for (const brick of this.bricks) {
      brick.body?.wakeUp();
    }
  }

  /** Removes any brick sticking out above the rim or spilled outside the tumbler. */
  public trimOverflow(): number {
    this.pouring = false;
    this.removeFunnelColliders();
    this.updateBrickStates();

    let removed = 0;
    const kept: BrickInstance[] = [];
    for (const brick of this.bricks) {
      if (brick.insideTumbler) {
        kept.push(brick);
      } else {
        if (brick.body) {
          this.world.removeRigidBody(brick.body);
        }
        removed += 1;
      }
    }
    this.bricks = kept;
    for (const brick of this.bricks) {
      brick.body?.wakeUp();
    }
    return removed;
  }

  private spawnBrick(): void {
    const kind = pickBrickKindForPreset(this.preset, () => this.rand());
    const spec = BRICK_SPECS[kind];
    const colorHex = LEGO_COLORS[Math.floor(this.rand() * LEGO_COLORS.length)] ?? 0xc91a09;

    const dropRadius = Math.max(0.5, this.tumblerSpec.topRadiusCm * 0.62);
    const angle = this.rand() * Math.PI * 2;
    const r = Math.sqrt(this.rand()) * dropRadius;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const y = this.tumblerSpec.heightCm + 3.4 + this.rand() * 2.2;

    // Random 3D orientation
    const u1 = this.rand();
    const u2 = this.rand() * Math.PI * 2;
    const u3 = this.rand() * Math.PI * 2;
    const sqrt1MinusU1 = Math.sqrt(1 - u1);
    const sqrtU1 = Math.sqrt(u1);
    const rot = {
      x: sqrt1MinusU1 * Math.sin(u2),
      y: sqrt1MinusU1 * Math.cos(u2),
      z: sqrtU1 * Math.sin(u3),
      w: sqrtU1 * Math.cos(u3),
    };

    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation(rot)
        .setLinearDamping(0.28)
        .setAngularDamping(0.38)
        .setCcdEnabled(true),
    );

    // Main brick body collider
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(spec.widthCm / 2, spec.heightCm / 2, spec.lengthCm / 2)
        .setDensity(1.05) // ABS plastic ~1.05 g/cm³
        .setFriction(0.36)
        .setRestitution(0.06),
      body,
    );

    // Stud cap collider on top face so studs affect random packing & resting angles
    const studCapHalfX = Math.max(0.18, spec.widthCm / 2 - 0.14);
    const studCapHalfZ = Math.max(0.18, spec.lengthCm / 2 - 0.14);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(studCapHalfX, STUD_HEIGHT_CM / 2, studCapHalfZ)
        .setTranslation(0, spec.heightCm / 2 + STUD_HEIGHT_CM / 2, 0)
        .setDensity(0.5)
        .setFriction(0.38)
        .setRestitution(0.05),
      body,
    );

    this.bricks.push({
      id: this.nextBrickId++,
      kind,
      colorHex,
      body,
      position: { x, y, z },
      rotation: rot,
      insideTumbler: false,
    });
  }

  /**
   * Advances physics by `steps` fixed frames (60 Hz each).
   */
  public step(steps = 1): void {
    if (this.mode === "stacked") {
      return;
    }

    const dt = 1 / 60;
    const spawnIntervalSec = this.preset === "1x1" ? 0.02 : this.preset === "mixed" ? 0.032 : 0.065;
    const batchSize = this.preset === "1x1" ? 3 : this.preset === "mixed" ? 2 : 1;

    for (let s = 0; s < steps; s += 1) {
      // Update kinematic tumbler shake
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const progress = 1 - this.shakeTimer / this.shakeDuration;
        const envelope = Math.sin(progress * Math.PI);
        const phase = progress * Math.PI * 14;
        this.tumblerOffset = {
          x: Math.sin(phase) * 0.42 * envelope,
          y: Math.abs(Math.sin(phase * 1.3)) * 0.28 * envelope,
          z: Math.cos(phase * 0.9) * 0.35 * envelope,
        };
        this.tumblerBody.setNextKinematicTranslation(this.tumblerOffset);
      } else if (
        this.tumblerOffset.x !== 0 ||
        this.tumblerOffset.y !== 0 ||
        this.tumblerOffset.z !== 0
      ) {
        this.tumblerOffset = { x: 0, y: 0, z: 0 };
        this.tumblerBody.setNextKinematicTranslation(this.tumblerOffset);
      }

      if (this.pouring) {
        this.pourAccumulator += dt;
        while (
          this.pourAccumulator >= spawnIntervalSec &&
          this.bricks.length < this.maxBricksForRun
        ) {
          this.pourAccumulator -= spawnIntervalSec;
          for (let b = 0; b < batchSize && this.bricks.length < this.maxBricksForRun; b += 1) {
            this.spawnBrick();
          }
        }
      }

      this.world.step();

      // Check rim overflow during pouring so pouring auto-stops cleanly once full
      if (this.pouring) {
        let settledNearRim = 0;
        const rimThresholdY = this.tumblerSpec.heightCm - 0.15;
        for (const brick of this.bricks) {
          if (!brick.body) continue;
          const pos = brick.body.translation();
          const vel = brick.body.linvel();
          const speedSq = vel.x * vel.x + vel.y * vel.y + vel.z * vel.z;
          const radialDist = Math.hypot(pos.x, pos.z);
          if (
            pos.y >= rimThresholdY &&
            pos.y <= this.tumblerSpec.heightCm + 3.2 &&
            radialDist <= this.tumblerSpec.topRadiusCm + 0.5 &&
            speedSq < 35
          ) {
            settledNearRim += 1;
          }
        }
        const stopCount = this.preset === "1x1" ? 14 : this.preset === "mixed" ? 7 : 3;
        if (settledNearRim >= stopCount || this.bricks.length >= this.maxBricksForRun) {
          this.overflowStableSteps += 1;
          if (this.overflowStableSteps >= 18) {
            this.pouring = false;
            this.removeFunnelColliders();
          }
        } else {
          this.overflowStableSteps = 0;
        }
      }
    }

    this.updateBrickStates();
  }

  /**
   * Synchronously simulates a full pour + shake + settle + rim trim in fast chunks.
   */
  public runInstantFill(): void {
    this.reset(this.tumblerSpec, this.preset, "pour");
    this.startPour();

    // Pour until rim auto-stops (cap at 900 physics steps = 15 sim seconds)
    for (let i = 0; i < 900 && this.pouring; i += 1) {
      this.step(1);
    }
    this.pouring = false;
    this.removeFunnelColliders();

    // Settle, shake once like tapping the cup, settle again
    this.step(55);
    this.triggerShake();
    this.step(95);
    this.trimOverflow();
    this.step(40);
  }

  /**
   * Deterministic layer-by-layer 2D grid packer inside each tapered circular slice
   * to visualize the neatly stacked upper bound.
   */
  private buildStackedPack(): void {
    const kind: BrickKindId = this.preset === "mixed" ? "2x2" : this.preset;
    const spec = BRICK_SPECS[kind];
    const pitchX = spec.studsX * STUD_PITCH_CM;
    const pitchZ = spec.studsZ * STUD_PITCH_CM;
    const layerH = spec.heightCm;
    const usableHeight = this.tumblerSpec.heightCm - STUD_HEIGHT_CM;
    const numLayers = Math.floor(usableHeight / layerH);
    const wallMargin = 0.06;

    for (let layer = 0; layer < numLayers; layer += 1) {
      const yBottom = layer * layerH;
      const yTop = yBottom + layerH;
      // Limiting radius is the narrower end of this horizontal slice (bottom for pint taper)
      const rSlice =
        Math.min(
          tumblerInnerRadiusAtY(this.tumblerSpec, yBottom),
          tumblerInnerRadiusAtY(this.tumblerSpec, yTop),
        ) - wallMargin;

      if (rSlice <= 0.3) continue;

      const bestLayout = packRectanglesInCircle(
        rSlice,
        pitchX,
        pitchZ,
        spec.widthCm,
        spec.lengthCm,
        layer % 2 === 1,
      );

      for (const cell of bestLayout) {
        const colorHex =
          LEGO_COLORS[(layer + Math.abs(cell.colorSeed)) % LEGO_COLORS.length] ?? 0x0055bf;
        const rot = cell.rotated
          ? quaternionFromAxisAngle(0, 1, 0, Math.PI / 2)
          : { x: 0, y: 0, z: 0, w: 1 };

        this.bricks.push({
          id: this.nextBrickId++,
          kind,
          colorHex,
          body: null,
          position: { x: cell.x, y: yBottom + layerH / 2, z: cell.z },
          rotation: rot,
          insideTumbler: true,
        });
      }
    }
  }

  private updateBrickStates(): void {
    const { heightCm } = this.tumblerSpec;
    const ox = this.tumblerOffset.x;
    const oy = this.tumblerOffset.y;
    const oz = this.tumblerOffset.z;

    for (const brick of this.bricks) {
      if (!brick.body) {
        brick.insideTumbler = true;
        continue;
      }
      const t = brick.body.translation();
      const r = brick.body.rotation();
      brick.position = { x: t.x, y: t.y, z: t.z };
      brick.rotation = { x: r.x, y: r.y, z: r.z, w: r.w };

      const relX = t.x - ox;
      const relY = t.y - oy;
      const relZ = t.z - oz;
      const radial = Math.hypot(relX, relZ);
      const allowedR = tumblerInnerRadiusAtY(this.tumblerSpec, relY) + 0.12;

      // Brick counts as inside if its center is within the cavity and below the rim plane
      const spec = BRICK_SPECS[brick.kind];
      const halfNominalH = Math.min(spec.heightCm, BRICK_HEIGHT_CM) * 0.35;
      brick.insideTumbler = relY >= -0.05 && relY + halfNominalH <= heightCm && radial <= allowedR;
    }
  }

  public getStats(pricing: PricingConfig): SimulationStats {
    const { cupPrice, currency, freeShippingThreshold } = pricing;
    const cupCount = Math.max(1, Math.floor(pricing.cupCount));

    const countsByKindPerCup: Record<BrickKindId, number> = {
      "2x4": 0,
      "2x2": 0,
      "1x2": 0,
      "1x1": 0,
      plate2x2: 0,
    };

    let insidePerCup = 0;
    let overflowCount = 0;
    let brickVolumePerCupCm3 = 0;
    let pabPartsPerCup = 0;

    for (const brick of this.bricks) {
      if (brick.insideTumbler) {
        insidePerCup += 1;
        countsByKindPerCup[brick.kind] += 1;
        const spec = BRICK_SPECS[brick.kind];
        brickVolumePerCupCm3 += spec.pitchVolumeCm3;
        pabPartsPerCup += getBrickPabPrice(brick.kind, currency);
      } else {
        overflowCount += 1;
      }
    }

    const countsByKind: Record<BrickKindId, number> = {
      "2x4": countsByKindPerCup["2x4"] * cupCount,
      "2x2": countsByKindPerCup["2x2"] * cupCount,
      "1x2": countsByKindPerCup["1x2"] * cupCount,
      "1x1": countsByKindPerCup["1x1"] * cupCount,
      plate2x2: countsByKindPerCup.plate2x2 * cupCount,
    };

    const insideCount = insidePerCup * cupCount;
    const brickVolumeCm3 = brickVolumePerCupCm3 * cupCount;
    const tumblerVolumeCm3 = this.tumblerSpec.volumeCm3 * cupCount;
    const packingEfficiencyPct =
      this.tumblerSpec.volumeCm3 > 0
        ? (brickVolumePerCupCm3 / this.tumblerSpec.volumeCm3) * 100
        : 0;

    const totalCupCost = cupPrice * cupCount;
    const costPerBrick = insideCount > 0 ? totalCupCost / insideCount : null;
    const pabParts = pabPartsPerCup * cupCount;

    let pabServiceFee = 0;
    let pabShipping = 0;
    let pabStandaloneTotal = 0;
    if (insideCount > 0) {
      pabServiceFee = pabParts < currency.pabServiceFeeThreshold ? currency.pabServiceFee : 0;
      pabShipping =
        freeShippingThreshold > 0 && pabParts < freeShippingThreshold
          ? currency.standardShipping
          : 0;
      pabStandaloneTotal = pabParts + pabServiceFee + pabShipping;
    }

    const savingsVsPab = insideCount > 0 ? pabStandaloneTotal - totalCupCost : 0;
    const savingsVsPabPartsOnly = insideCount > 0 ? pabParts - totalCupCost : 0;

    return {
      cupCount,
      insidePerCup,
      insideCount,
      overflowCount,
      totalSpawned: this.bricks.length,
      brickVolumeCm3,
      tumblerVolumeCm3,
      packingEfficiencyPct,
      totalCupCost,
      costPerBrick,
      pabParts,
      pabServiceFee,
      pabShipping,
      pabStandaloneTotal,
      savingsVsPab,
      savingsVsPabPartsOnly,
      isPouring: this.pouring,
      isShaking: this.shakeTimer > 0,
      countsByKindPerCup,
      countsByKind,
    };
  }

  public dispose(): void {
    this.world.free();
  }
}

interface PackedCell {
  x: number;
  z: number;
  rotated: boolean;
  colorSeed: number;
}

/**
 * Evaluates centered & half-shifted orthogonal brick grids inside a circle of radius `radius`,
 * then greedily adds rotated perimeter bricks in remaining pockets.
 */
function packRectanglesInCircle(
  radius: number,
  pitchX: number,
  pitchZ: number,
  width: number,
  length: number,
  swapBaseOrientation: boolean,
): PackedCell[] {
  const rSq = radius * radius;
  const baseW = swapBaseOrientation ? pitchZ : pitchX;
  const baseL = swapBaseOrientation ? pitchX : pitchZ;
  const halfW = (swapBaseOrientation ? length : width) / 2;
  const halfL = (swapBaseOrientation ? width : length) / 2;

  let best: PackedCell[] = [];

  // Try 4 grid alignments (0 or 0.5 pitch offset in X and Z)
  for (const ox of [0, baseW / 2]) {
    for (const oz of [0, baseL / 2]) {
      const cells: PackedCell[] = [];
      const maxIx = Math.ceil(radius / baseW) + 1;
      const maxIz = Math.ceil(radius / baseL) + 1;

      for (let ix = -maxIx; ix <= maxIx; ix += 1) {
        for (let iz = -maxIz; iz <= maxIz; iz += 1) {
          const cx = ix * baseW + ox;
          const cz = iz * baseL + oz;
          if (rectFitsInCircle(cx, cz, halfW, halfL, rSq)) {
            cells.push({
              x: cx,
              z: cz,
              rotated: swapBaseOrientation,
              colorSeed: ix * 3 + iz * 5,
            });
          }
        }
      }

      // If non-square, check if extra 90°-rotated bricks fit along the circular margin
      if (Math.abs(pitchX - pitchZ) > 0.01) {
        const altHalfW = halfL;
        const altHalfL = halfW;
        const step = STUD_PITCH_CM / 2;
        const bound = radius - Math.min(altHalfW, altHalfL);
        for (let cx = -bound; cx <= bound; cx += step) {
          for (let cz = -bound; cz <= bound; cz += step) {
            if (!rectFitsInCircle(cx, cz, altHalfW, altHalfL, rSq)) continue;
            let overlaps = false;
            for (const other of cells) {
              const oHalfW = other.rotated === swapBaseOrientation ? halfW : altHalfW;
              const oHalfL = other.rotated === swapBaseOrientation ? halfL : altHalfL;
              if (
                Math.abs(cx - other.x) < altHalfW + oHalfW - 0.01 &&
                Math.abs(cz - other.z) < altHalfL + oHalfL - 0.01
              ) {
                overlaps = true;
                break;
              }
            }
            if (!overlaps) {
              cells.push({
                x: cx,
                z: cz,
                rotated: !swapBaseOrientation,
                colorSeed: Math.round(cx * 2 + cz * 3),
              });
            }
          }
        }
      }

      if (cells.length > best.length) {
        best = cells;
      }
    }
  }

  // Deterministic brick ordering for nice layered colors
  return best;
}

function rectFitsInCircle(
  cx: number,
  cz: number,
  halfW: number,
  halfL: number,
  rSq: number,
): boolean {
  const dx = Math.abs(cx) + halfW;
  const dz = Math.abs(cz) + halfL;
  return dx * dx + dz * dz <= rSq;
}

function quaternionFromAxisAngle(
  ax: number,
  ay: number,
  az: number,
  angle: number,
): { x: number; y: number; z: number; w: number } {
  const half = angle / 2;
  const s = Math.sin(half);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(half) };
}

function multiplyQuaternions(
  a: { x: number; y: number; z: number; w: number },
  b: { x: number; y: number; z: number; w: number },
): { x: number; y: number; z: number; w: number } {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export { BRICK_KIND_IDS };
