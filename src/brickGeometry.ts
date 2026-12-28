import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  STUD_HEIGHT_CM,
  STUD_PITCH_CM,
  STUD_RADIUS_CM,
  type BrickSpec,
  type TumblerGeometrySpec,
} from "./constants.ts";

/**
 * Generates a merged BufferGeometry for a LEGO brick centered on its body midpoint (0, 0, 0),
 * with studs protruding above +heightCm / 2 along +Y.
 */
export function createBrickGeometry(spec: BrickSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.BoxGeometry(spec.widthCm, spec.heightCm, spec.lengthCm);
  parts.push(body);

  const studGeoTemplate = new THREE.CylinderGeometry(
    STUD_RADIUS_CM,
    STUD_RADIUS_CM,
    STUD_HEIGHT_CM,
    14,
    1,
    false,
  );

  const startX = -((spec.studsX - 1) * STUD_PITCH_CM) / 2;
  const startZ = -((spec.studsZ - 1) * STUD_PITCH_CM) / 2;
  const studY = spec.heightCm / 2 + STUD_HEIGHT_CM / 2 - 0.005;

  for (let ix = 0; ix < spec.studsX; ix += 1) {
    for (let iz = 0; iz < spec.studsZ; iz += 1) {
      const stud = studGeoTemplate.clone();
      stud.translate(startX + ix * STUD_PITCH_CM, studY, startZ + iz * STUD_PITCH_CM);
      parts.push(stud);
    }
  }

  studGeoTemplate.dispose();

  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }

  if (!merged) {
    throw new Error(`Failed to merge geometry for brick ${spec.id}`);
  }
  merged.computeVertexNormals();
  return merged;
}

/**
 * Creates a thick-walled borosilicate glass tumbler visual mesh whose inner cavity
 * matches `spec` exactly (floor at y = 0, rim at y = spec.heightCm).
 */
export function createTumblerVisualGeometry(spec: TumblerGeometrySpec): THREE.LatheGeometry {
  const { bottomRadiusCm: r0, topRadiusCm: r1, heightCm: h, wallThicknessCm: w } = spec;
  const baseThick = 0.65;
  const lipRadius = w * 0.5;

  // Profile traced in (radius, y) from inner center -> inner wall -> rounded rim -> outer wall -> outer base
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(r0 - 0.12, 0),
    new THREE.Vector2(r0, 0.12),
    new THREE.Vector2(r1, h - lipRadius),
    new THREE.Vector2(r1 + lipRadius * 0.3, h),
    new THREE.Vector2(r1 + lipRadius * 1.4, h),
    new THREE.Vector2(r1 + w, h - lipRadius),
    new THREE.Vector2(r0 + w, -baseThick + 0.18),
    new THREE.Vector2(r0 + w - 0.18, -baseThick),
    new THREE.Vector2(0.001, -baseThick),
  ];

  const geo = new THREE.LatheGeometry(pts, 64);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a subtle visual ring positioned right at the inner rim (y = spec.heightCm)
 * to clearly mark the volume cutoff plane.
 */
export function createRimRingGeometry(spec: TumblerGeometrySpec): THREE.TorusGeometry {
  const geo = new THREE.TorusGeometry(spec.topRadiusCm + spec.wallThicknessCm * 0.5, 0.045, 10, 64);
  geo.rotateX(Math.PI / 2);
  return geo;
}
