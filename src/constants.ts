export type BrickKindId = "2x4" | "2x2" | "1x2" | "1x1" | "plate2x2";
export type BrickPresetId = "2x4" | "2x2" | "1x2" | "1x1" | "mixed";
export type TumblerShapeId = "pint" | "straight" | "rocks";
export type PackingMode = "pour" | "stacked";
export type CurrencyCode = "CAD" | "USD" | "EUR" | "GBP" | "AUD";

export interface BrickSpec {
  readonly id: BrickKindId;
  readonly label: string;
  readonly studsX: number;
  readonly studsZ: number;
  /** Physical width along X in cm (1 physics unit = 1 cm) */
  readonly widthCm: number;
  /** Physical length along Z in cm */
  readonly lengthCm: number;
  /** Body height (excluding studs) in cm */
  readonly heightCm: number;
  /** Nominal interlocked pitch volume in cm³ (studs nested) */
  readonly pitchVolumeCm3: number;
  /** Relative spawn weight when using the "mixed" preset */
  readonly mixWeight: number;
}

export interface CurrencyConfig {
  readonly code: CurrencyCode;
  readonly regionName: string;
  readonly storeLabel: string;
  readonly symbol: string;
  /** Approximate regional LEGO.com Pick a Brick unit prices */
  readonly pabUnitPrices: Readonly<Record<BrickKindId, number>>;
  /** Small-order PaB service fee when parts subtotal is below threshold */
  readonly pabServiceFee: number;
  readonly pabServiceFeeThreshold: number;
  /** Standard LEGO.com shipping fee below the free-shipping threshold */
  readonly standardShipping: number;
  readonly defaultFreeShippingThreshold: number;
  readonly classicBoxRangeText: string;
}

export interface TumblerGeometrySpec {
  readonly volumeOz: number;
  readonly volumeCm3: number;
  /** Inner bottom radius in cm */
  readonly bottomRadiusCm: number;
  /** Inner top (rim) radius in cm */
  readonly topRadiusCm: number;
  /** Inner height in cm */
  readonly heightCm: number;
  /** Visual glass wall thickness in cm */
  readonly wallThicknessCm: number;
}

export const FL_OZ_TO_CM3 = 29.5735295625;
export const STUD_PITCH_CM = 0.8;
export const BRICK_TOLERANCE_CM = 0.02;
export const STUD_RADIUS_CM = 0.24;
export const STUD_HEIGHT_CM = 0.17;
export const BRICK_HEIGHT_CM = 0.96;
export const PLATE_HEIGHT_CM = 0.32;

export const CURRENCY_CODES: readonly CurrencyCode[] = ["CAD", "USD", "EUR", "GBP", "AUD"];

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  CAD: {
    code: "CAD",
    regionName: "Canada",
    storeLabel: "LEGO.com CA",
    symbol: "CA$",
    pabUnitPrices: {
      "2x4": 0.29,
      "2x2": 0.16,
      "1x2": 0.13,
      "1x1": 0.09,
      plate2x2: 0.09,
    },
    pabServiceFee: 9.5,
    pabServiceFeeThreshold: 20,
    standardShipping: 7.95,
    defaultFreeShippingThreshold: 35,
    classicBoxRangeText: "CA$0.09–CA$0.11/pc",
  },
  USD: {
    code: "USD",
    regionName: "US",
    storeLabel: "LEGO.com US",
    symbol: "$",
    pabUnitPrices: {
      "2x4": 0.23,
      "2x2": 0.13,
      "1x2": 0.1,
      "1x1": 0.07,
      plate2x2: 0.07,
    },
    pabServiceFee: 7,
    pabServiceFeeThreshold: 14,
    standardShipping: 6.95,
    defaultFreeShippingThreshold: 35,
    classicBoxRangeText: "$0.07–$0.08/pc",
  },
  EUR: {
    code: "EUR",
    regionName: "EU",
    storeLabel: "LEGO.com EU",
    symbol: "€",
    pabUnitPrices: {
      "2x4": 0.22,
      "2x2": 0.12,
      "1x2": 0.1,
      "1x1": 0.07,
      plate2x2: 0.07,
    },
    pabServiceFee: 6,
    pabServiceFeeThreshold: 12,
    standardShipping: 6,
    defaultFreeShippingThreshold: 55,
    classicBoxRangeText: "€0.07–€0.08/pc",
  },
  GBP: {
    code: "GBP",
    regionName: "UK",
    storeLabel: "LEGO.com UK",
    symbol: "£",
    pabUnitPrices: {
      "2x4": 0.18,
      "2x2": 0.1,
      "1x2": 0.08,
      "1x1": 0.06,
      plate2x2: 0.06,
    },
    pabServiceFee: 5,
    pabServiceFeeThreshold: 10,
    standardShipping: 3.95,
    defaultFreeShippingThreshold: 50,
    classicBoxRangeText: "£0.06–£0.07/pc",
  },
  AUD: {
    code: "AUD",
    regionName: "Australia",
    storeLabel: "LEGO.com AU",
    symbol: "A$",
    pabUnitPrices: {
      "2x4": 0.36,
      "2x2": 0.2,
      "1x2": 0.16,
      "1x1": 0.11,
      plate2x2: 0.11,
    },
    pabServiceFee: 10,
    pabServiceFeeThreshold: 19,
    standardShipping: 12.5,
    defaultFreeShippingThreshold: 149,
    classicBoxRangeText: "A$0.11–A$0.13/pc",
  },
};

export function getBrickPabPrice(kind: BrickKindId, currency: CurrencyConfig): number {
  return currency.pabUnitPrices[kind];
}

export function formatMoney(amount: number, currency: CurrencyConfig, decimals = 2): string {
  return `${currency.symbol}${amount.toFixed(decimals)}`;
}

const CANADIAN_TIMEZONES = new Set([
  "America/Toronto",
  "America/Vancouver",
  "America/Edmonton",
  "America/Winnipeg",
  "America/Halifax",
  "America/St_Johns",
  "America/Regina",
  "America/Moncton",
  "America/Whitehorse",
  "America/Yellowknife",
  "America/Iqaluit",
  "America/Glace_Bay",
  "America/Goose_Bay",
  "America/Dawson_Creek",
]);

export function detectDefaultCurrency(): CurrencyCode {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (CANADIAN_TIMEZONES.has(tz)) return "CAD";
    if (tz === "Europe/London") return "GBP";
    if (tz.startsWith("Australia/")) return "AUD";
  } catch {
    // Ignore Intl errors in restricted environments
  }

  const lang = typeof navigator !== "undefined" ? navigator.language.toUpperCase() : "";
  if (lang.endsWith("-CA")) return "CAD";
  if (lang.endsWith("-GB")) return "GBP";
  if (lang.endsWith("-AU")) return "AUD";
  if (
    lang.endsWith("-DE") ||
    lang.endsWith("-FR") ||
    lang.endsWith("-NL") ||
    lang.endsWith("-ES") ||
    lang.endsWith("-IT") ||
    lang.endsWith("-BE") ||
    lang.endsWith("-AT") ||
    lang.endsWith("-IE") ||
    lang.endsWith("-PT") ||
    lang.endsWith("-FI")
  ) {
    return "EUR";
  }
  return "CAD";
}

function makeBrickSpec(
  id: BrickKindId,
  label: string,
  studsX: number,
  studsZ: number,
  heightCm: number,
  mixWeight: number,
): BrickSpec {
  return {
    id,
    label,
    studsX,
    studsZ,
    widthCm: studsX * STUD_PITCH_CM - BRICK_TOLERANCE_CM,
    lengthCm: studsZ * STUD_PITCH_CM - BRICK_TOLERANCE_CM,
    heightCm,
    pitchVolumeCm3: studsX * STUD_PITCH_CM * (studsZ * STUD_PITCH_CM) * heightCm,
    mixWeight,
  };
}

export const BRICK_SPECS: Record<BrickKindId, BrickSpec> = {
  "2x4": makeBrickSpec("2x4", "2×4 Brick", 2, 4, BRICK_HEIGHT_CM, 0.16),
  "2x2": makeBrickSpec("2x2", "2×2 Brick", 2, 2, BRICK_HEIGHT_CM, 0.22),
  "1x2": makeBrickSpec("1x2", "1×2 Brick", 1, 2, BRICK_HEIGHT_CM, 0.24),
  "1x1": makeBrickSpec("1x1", "1×1 Brick", 1, 1, BRICK_HEIGHT_CM, 0.22),
  plate2x2: makeBrickSpec("plate2x2", "2×2 Plate", 2, 2, PLATE_HEIGHT_CM, 0.16),
};

export const BRICK_KIND_IDS: readonly BrickKindId[] = ["2x4", "2x2", "1x2", "1x1", "plate2x2"];

/** Authentic classic LEGO ABS palette */
export const LEGO_COLORS: readonly number[] = [
  0xc91a09, // Bright Red
  0x0055bf, // Bright Blue
  0xf2cd37, // Bright Yellow
  0x237841, // Dark Green
  0xfe8a18, // Bright Orange
  0xf4f4f4, // White
  0x9ba19d, // Light Bluish Gray
  0x1b2a34, // Black
];

/**
 * Computes exact inner frustum dimensions so the tumbler holds `volumeOz` US fl oz.
 * V = (pi * h / 3) * (r0^2 + r0*r1 + r1^2)
 */
export function computeTumblerSpec(volumeOz: number, shape: TumblerShapeId): TumblerGeometrySpec {
  const volumeCm3 = volumeOz * FL_OZ_TO_CM3;
  // Scale radii smoothly by cube-root of volume ratio relative to 16 oz
  const scale = Math.cbrt(volumeOz / 16);

  let bottomRadiusCm: number;
  let topRadiusCm: number;

  switch (shape) {
    case "straight": {
      bottomRadiusCm = 3.75 * scale;
      topRadiusCm = 3.75 * scale;
      break;
    }
    case "rocks": {
      bottomRadiusCm = 4.15 * scale;
      topRadiusCm = 4.45 * scale;
      break;
    }
    case "pint":
    default: {
      bottomRadiusCm = 3.15 * scale;
      topRadiusCm = 4.25 * scale;
      break;
    }
  }

  const areaFactor =
    (Math.PI / 3) *
    (bottomRadiusCm * bottomRadiusCm + bottomRadiusCm * topRadiusCm + topRadiusCm * topRadiusCm);
  const heightCm = volumeCm3 / areaFactor;

  return {
    volumeOz,
    volumeCm3,
    bottomRadiusCm,
    topRadiusCm,
    heightCm,
    wallThicknessCm: 0.28,
  };
}

export function tumblerInnerRadiusAtY(spec: TumblerGeometrySpec, yCm: number): number {
  const t = Math.max(0, Math.min(1, yCm / spec.heightCm));
  return spec.bottomRadiusCm + (spec.topRadiusCm - spec.bottomRadiusCm) * t;
}

export function pickBrickKindForPreset(preset: BrickPresetId, rand: () => number): BrickKindId {
  if (preset !== "mixed") {
    return preset;
  }
  const r = rand();
  let acc = 0;
  for (const id of BRICK_KIND_IDS) {
    acc += BRICK_SPECS[id].mixWeight;
    if (r <= acc) {
      return id;
    }
  }
  return "2x2";
}
