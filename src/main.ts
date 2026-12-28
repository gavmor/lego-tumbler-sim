import "./style.css";
import {
  BRICK_SPECS,
  computeTumblerSpec,
  type BrickPresetId,
  type PackingMode,
  type TumblerShapeId,
} from "./constants.ts";
import { LegoTumblerPhysics, type SimulationStats } from "./physics.ts";
import { LegoTumblerScene } from "./scene.ts";

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

async function boot(): Promise<void> {
  const viewport = getEl<HTMLDivElement>("viewport");
  const specSummaryEl = getEl<HTMLSpanElement>("spec-summary");
  const statInsideEl = getEl<HTMLElement>("stat-inside");
  const statOverflowEl = getEl<HTMLSpanElement>("stat-overflow");
  const statDensityEl = getEl<HTMLElement>("stat-density");
  const statVolumeEl = getEl<HTMLSpanElement>("stat-volume");
  const statUnitCostEl = getEl<HTMLElement>("stat-unit-cost");
  const statCupPriceEl = getEl<HTMLSpanElement>("stat-cup-price");
  const statVsWebEl = getEl<HTMLElement>("stat-vs-web");
  const statWebDetailEl = getEl<HTMLSpanElement>("stat-web-detail");

  const brickDimsEl = getEl<HTMLSpanElement>("brick-dims");
  const modeNoteEl = getEl<HTMLSpanElement>("mode-note");
  const labelVolumeEl = getEl<HTMLSpanElement>("label-volume");
  const labelDimsEl = getEl<HTMLSpanElement>("label-dims");
  const labelPriceEl = getEl<HTMLSpanElement>("label-price");

  const btnPour = getEl<HTMLButtonElement>("btn-pour");
  const btnInstant = getEl<HTMLButtonElement>("btn-instant");
  const btnShake = getEl<HTMLButtonElement>("btn-shake");
  const btnTrim = getEl<HTMLButtonElement>("btn-trim");
  const btnReset = getEl<HTMLButtonElement>("btn-reset");

  const sliderVolume = getEl<HTMLInputElement>("slider-volume");
  const sliderPrice = getEl<HTMLInputElement>("slider-price");

  const presetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#preset-buttons .seg-btn"),
  );
  const modeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#mode-buttons .seg-btn"),
  );
  const shapeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#shape-buttons .seg-btn"),
  );
  const camIso = getEl<HTMLButtonElement>("cam-iso");
  const camTop = getEl<HTMLButtonElement>("cam-top");
  const camSide = getEl<HTMLButtonElement>("cam-side");
  const camButtons = [camIso, camTop, camSide];

  let volumeOz = 16;
  let shape: TumblerShapeId = "pint";
  let preset: BrickPresetId = "2x4";
  let mode: PackingMode = "pour";
  let cupPriceUsd = 15;

  let tumblerSpec = computeTumblerSpec(volumeOz, shape);
  const physics = await LegoTumblerPhysics.create(tumblerSpec);
  const scene = new LegoTumblerScene(viewport, tumblerSpec);

  function updateSpecLabels(): void {
    const volRounded = Math.round(tumblerSpec.volumeCm3);
    specSummaryEl.textContent = `${volumeOz} oz · ${volRounded} cm³`;
    labelVolumeEl.textContent = `${volumeOz} oz (${volRounded} cm³)`;
    const d0 = (tumblerSpec.bottomRadiusCm * 2).toFixed(1);
    const d1 = (tumblerSpec.topRadiusCm * 2).toFixed(1);
    const h = tumblerSpec.heightCm.toFixed(1);
    labelDimsEl.textContent = d0 === d1 ? `Ø${d0} × ${h} cm` : `Ø${d0}–${d1} × ${h} cm`;

    if (preset === "mixed") {
      brickDimsEl.textContent = "Assorted bricks & plates";
    } else {
      const b = BRICK_SPECS[preset];
      brickDimsEl.textContent = `${(b.widthCm * 10).toFixed(1)} × ${(b.lengthCm * 10).toFixed(1)} × ${(b.heightCm * 10).toFixed(1)} mm`;
    }

    modeNoteEl.textContent = mode === "pour" ? "Rapier3D WASM" : "2D layer circle-packer";
    labelPriceEl.textContent = `$${cupPriceUsd.toFixed(2)}`;
    statCupPriceEl.textContent = `at $${cupPriceUsd.toFixed(2)} cup`;

    const isStacked = mode === "stacked";
    btnPour.disabled = isStacked;
    btnInstant.disabled = isStacked;
    btnShake.disabled = isStacked;
    btnTrim.disabled = isStacked;
  }

  function renderStats(stats: SimulationStats): void {
    statInsideEl.textContent = String(stats.insideCount);

    if (mode === "stacked") {
      statOverflowEl.textContent =
        preset === "mixed" ? "Stacked 2×2 upper bound" : "Neatly interlocked";
    } else if (stats.isPouring) {
      statOverflowEl.textContent = `Pouring (${stats.totalSpawned} dropped)…`;
    } else if (stats.isShaking) {
      statOverflowEl.textContent = "Settling cup…";
    } else if (stats.overflowCount > 0) {
      statOverflowEl.textContent = `+${stats.overflowCount} above rim`;
    } else if (stats.insideCount === 0) {
      statOverflowEl.textContent = "Ready to pour";
    } else {
      statOverflowEl.textContent = "Settled below rim";
    }

    statDensityEl.textContent = `${stats.packingEfficiencyPct.toFixed(1)}%`;
    statVolumeEl.textContent = `${Math.round(stats.brickVolumeCm3)} / ${Math.round(stats.tumblerVolumeCm3)} cm³`;

    if (stats.costPerBrickUsd !== null) {
      statUnitCostEl.textContent = `$${stats.costPerBrickUsd.toFixed(2)}`;
      const diff = stats.savingsVsPabUsd;
      statVsWebEl.classList.remove("positive", "negative");
      if (diff >= 0.05) {
        statVsWebEl.textContent = `Save $${diff.toFixed(2)}`;
        statVsWebEl.classList.add("positive");
      } else if (diff <= -0.05) {
        statVsWebEl.textContent = `+$${Math.abs(diff).toFixed(2)} more`;
        statVsWebEl.classList.add("negative");
      } else {
        statVsWebEl.textContent = "Break-even";
      }
      statWebDetailEl.textContent = `Web ~$${stats.pabStandaloneTotalUsd.toFixed(2)} ($${stats.pabPartsUsd.toFixed(2)} parts)`;
    } else {
      statUnitCostEl.textContent = "—";
      statVsWebEl.textContent = "—";
      statVsWebEl.classList.remove("positive", "negative");
      statWebDetailEl.textContent = "incl. fees & shipping";
    }

    if (stats.isPouring) {
      btnPour.textContent = "Pause Pour";
      btnPour.classList.add("pouring");
    } else {
      btnPour.textContent = "Pour to Rim";
      btnPour.classList.remove("pouring");
    }
  }

  function rebuildSimulation(autoStartPour: boolean): void {
    tumblerSpec = computeTumblerSpec(volumeOz, shape);
    physics.reset(tumblerSpec, preset, mode);
    scene.rebuildTumbler(tumblerSpec);
    updateSpecLabels();
    if (mode === "pour" && autoStartPour) {
      physics.startPour();
    }
    scene.syncFromPhysics(physics.getBricks(), physics.getTumblerOffset());
    renderStats(physics.getStats(cupPriceUsd));
  }

  // Event bindings
  for (const btn of presetButtons) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.preset as BrickPresetId | undefined;
      if (!next || next === preset) return;
      preset = next;
      for (const b of presetButtons) b.classList.toggle("active", b === btn);
      rebuildSimulation(true);
    });
  }

  for (const btn of modeButtons) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.mode as PackingMode | undefined;
      if (!next || next === mode) return;
      mode = next;
      for (const b of modeButtons) b.classList.toggle("active", b === btn);
      rebuildSimulation(true);
    });
  }

  for (const btn of shapeButtons) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.shape as TumblerShapeId | undefined;
      if (!next || next === shape) return;
      shape = next;
      for (const b of shapeButtons) b.classList.toggle("active", b === btn);
      rebuildSimulation(true);
    });
  }

  btnPour.addEventListener("click", () => {
    if (physics.isPouring()) {
      physics.stopPour();
    } else {
      physics.startPour();
    }
    renderStats(physics.getStats(cupPriceUsd));
  });

  btnInstant.addEventListener("click", () => {
    physics.runInstantFill();
    scene.syncFromPhysics(physics.getBricks(), physics.getTumblerOffset());
    renderStats(physics.getStats(cupPriceUsd));
  });

  btnShake.addEventListener("click", () => {
    physics.triggerShake();
  });

  btnTrim.addEventListener("click", () => {
    physics.trimOverflow();
    scene.syncFromPhysics(physics.getBricks(), physics.getTumblerOffset());
    renderStats(physics.getStats(cupPriceUsd));
  });

  btnReset.addEventListener("click", () => {
    rebuildSimulation(false);
  });

  sliderVolume.addEventListener("input", () => {
    volumeOz = Number(sliderVolume.value);
    rebuildSimulation(mode === "pour");
  });

  sliderPrice.addEventListener("input", () => {
    cupPriceUsd = Number(sliderPrice.value);
    updateSpecLabels();
    renderStats(physics.getStats(cupPriceUsd));
  });

  function setActiveCam(active: HTMLButtonElement, kind: "iso" | "top" | "side"): void {
    for (const b of camButtons) b.classList.toggle("active", b === active);
    scene.setCameraPreset(kind, tumblerSpec);
  }
  camIso.addEventListener("click", () => setActiveCam(camIso, "iso"));
  camTop.addEventListener("click", () => setActiveCam(camTop, "top"));
  camSide.addEventListener("click", () => setActiveCam(camSide, "side"));

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (mode === "pour") {
        if (physics.isPouring()) physics.stopPour();
        else physics.startPour();
      }
    } else if (event.key.toLowerCase() === "s") {
      physics.triggerShake();
    } else if (event.key.toLowerCase() === "r") {
      rebuildSimulation(false);
    }
  });

  // Initial live pour on load so the tumbler immediately comes alive
  rebuildSimulation(true);

  let uiFrameCounter = 0;
  function animate(): void {
    requestAnimationFrame(animate);
    physics.step(1);
    scene.syncFromPhysics(physics.getBricks(), physics.getTumblerOffset());
    scene.render();

    uiFrameCounter += 1;
    if (uiFrameCounter % 4 === 0) {
      renderStats(physics.getStats(cupPriceUsd));
    }
  }
  animate();
}

void boot();
