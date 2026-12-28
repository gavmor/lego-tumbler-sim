import "./style.css";
import {
  BRICK_KIND_IDS,
  BRICK_SPECS,
  FL_OZ_TO_CM3,
  LEGO_COM_FREE_SHIPPING_THRESHOLD_USD,
  LEGO_COM_PAB_SERVICE_FEE_THRESHOLD_USD,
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

function formatSavings(diffUsd: number): {
  text: string;
  tone: "positive" | "negative" | "neutral";
} {
  if (diffUsd >= 0.05) {
    return { text: `Save $${diffUsd.toFixed(2)}`, tone: "positive" };
  }
  if (diffUsd <= -0.05) {
    return { text: `+$${Math.abs(diffUsd).toFixed(2)} more`, tone: "negative" };
  }
  return { text: "Break-even", tone: "neutral" };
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

  const btnOpenExplainer = getEl<HTMLButtonElement>("btn-open-explainer");
  const btnExplainPab = getEl<HTMLButtonElement>("btn-explain-pab");
  const btnCloseExplainer = getEl<HTMLButtonElement>("btn-close-explainer");
  const explainerBackdrop = getEl<HTMLDivElement>("explainer-backdrop");
  const receiptRowsEl = getEl<HTMLTableSectionElement>("receipt-rows");
  const receiptPartsEl = getEl<HTMLTableCellElement>("receipt-parts");
  const receiptFeeEl = getEl<HTMLTableCellElement>("receipt-fee");
  const receiptFeeNoteEl = getEl<HTMLSpanElement>("receipt-fee-note");
  const receiptShipEl = getEl<HTMLTableCellElement>("receipt-ship");
  const receiptShipNoteEl = getEl<HTMLSpanElement>("receipt-ship-note");
  const receiptTotalEl = getEl<HTMLTableCellElement>("receipt-total");
  const verdictStandaloneEl = getEl<HTMLElement>("verdict-standalone");
  const verdictStandaloneSubEl = getEl<HTMLSpanElement>("verdict-standalone-sub");
  const verdictPartsOnlyEl = getEl<HTMLElement>("verdict-parts-only");
  const verdictPartsOnlySubEl = getEl<HTMLSpanElement>("verdict-parts-only-sub");
  const mathFrustumEl = getEl<HTMLElement>("math-frustum");
  const mathDensityEl = getEl<HTMLElement>("math-density");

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

  const controlPanel = getEl<HTMLElement>("control-panel");
  const btnMobilePour = getEl<HTMLButtonElement>("btn-mobile-pour");
  const btnMobileInstant = getEl<HTMLButtonElement>("btn-mobile-instant");
  const btnMobileShake = getEl<HTMLButtonElement>("btn-mobile-shake");
  const btnMobileToggle = getEl<HTMLButtonElement>("btn-mobile-toggle");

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
  let explainerOpen = false;
  let mobileControlsOpen = false;

  let tumblerSpec = computeTumblerSpec(volumeOz, shape);
  const physics = await LegoTumblerPhysics.create(tumblerSpec);
  const scene = new LegoTumblerScene(viewport, tumblerSpec);

  function setMobileControlsOpen(open: boolean): void {
    mobileControlsOpen = open;
    controlPanel.classList.toggle("mobile-open", open);
    btnMobileToggle.setAttribute("aria-expanded", String(open));
    btnMobileToggle.textContent = open ? "Options ▾" : "Options ▴";
  }

  function setExplainerOpen(open: boolean): void {
    explainerOpen = open;
    explainerBackdrop.hidden = !open;
    if (open) {
      renderExplainer(physics.getStats(cupPriceUsd));
    }
  }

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
    statCupPriceEl.textContent = `$${cupPriceUsd.toFixed(2)} cup`;

    const isStacked = mode === "stacked";
    btnPour.disabled = isStacked;
    btnInstant.disabled = isStacked;
    btnShake.disabled = isStacked;
    btnTrim.disabled = isStacked;
    btnMobilePour.disabled = isStacked;
    btnMobileInstant.disabled = isStacked;
    btnMobileShake.disabled = isStacked;
  }

  function renderExplainer(stats: SimulationStats): void {
    // 1. Live itemized PaB receipt
    receiptRowsEl.textContent = "";
    let hasRows = false;
    for (const kind of BRICK_KIND_IDS) {
      const qty = stats.countsByKind[kind];
      if (qty <= 0) continue;
      hasRows = true;
      const spec = BRICK_SPECS[kind];
      const lineTotal = qty * spec.pabUnitPriceUsd;

      const tr = document.createElement("tr");
      const tdName = document.createElement("td");
      tdName.textContent = spec.label;
      const tdQty = document.createElement("td");
      tdQty.className = "num";
      tdQty.textContent = String(qty);
      const tdUnit = document.createElement("td");
      tdUnit.className = "num";
      tdUnit.textContent = `$${spec.pabUnitPriceUsd.toFixed(2)}`;
      const tdSub = document.createElement("td");
      tdSub.className = "num";
      tdSub.textContent = `$${lineTotal.toFixed(2)}`;
      tr.append(tdName, tdQty, tdUnit, tdSub);
      receiptRowsEl.append(tr);
    }

    if (!hasRows) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 4;
      td.className = "receipt-empty";
      td.textContent = "Pour or stack bricks into the tumbler to populate the live receipt.";
      tr.append(td);
      receiptRowsEl.append(tr);
    }

    receiptPartsEl.textContent = `$${stats.pabPartsUsd.toFixed(2)}`;
    receiptFeeEl.textContent =
      stats.insideCount > 0 ? `$${stats.pabServiceFeeUsd.toFixed(2)}` : "$0.00";
    receiptFeeNoteEl.textContent =
      stats.insideCount === 0
        ? `($7.00 under $${LEGO_COM_PAB_SERVICE_FEE_THRESHOLD_USD} parts; waived at $${LEGO_COM_PAB_SERVICE_FEE_THRESHOLD_USD}+)`
        : stats.pabServiceFeeUsd > 0
          ? `(applied: parts subtotal < $${LEGO_COM_PAB_SERVICE_FEE_THRESHOLD_USD}.00)`
          : `(waived: parts subtotal ≥ $${LEGO_COM_PAB_SERVICE_FEE_THRESHOLD_USD}.00)`;

    receiptShipEl.textContent =
      stats.insideCount > 0 ? `$${stats.pabShippingUsd.toFixed(2)}` : "$0.00";
    receiptShipNoteEl.textContent =
      stats.insideCount === 0
        ? `($6.95 under $${LEGO_COM_FREE_SHIPPING_THRESHOLD_USD} order; free at $${LEGO_COM_FREE_SHIPPING_THRESHOLD_USD}+)`
        : stats.pabShippingUsd > 0
          ? `(applied: order < $${LEGO_COM_FREE_SHIPPING_THRESHOLD_USD}.00)`
          : `(free shipping: order ≥ $${LEGO_COM_FREE_SHIPPING_THRESHOLD_USD}.00)`;

    receiptTotalEl.textContent = `$${stats.pabStandaloneTotalUsd.toFixed(2)}`;

    verdictStandaloneEl.classList.remove("positive", "negative");
    verdictPartsOnlyEl.classList.remove("positive", "negative");
    if (stats.insideCount > 0) {
      const standalone = formatSavings(stats.savingsVsPabUsd);
      verdictStandaloneEl.textContent = standalone.text;
      if (standalone.tone !== "neutral") verdictStandaloneEl.classList.add(standalone.tone);
      verdictStandaloneSubEl.textContent = `$${cupPriceUsd.toFixed(2)} cup vs. $${stats.pabStandaloneTotalUsd.toFixed(2)} shipped`;

      const partsOnly = formatSavings(stats.savingsVsPabPartsOnlyUsd);
      verdictPartsOnlyEl.textContent = partsOnly.text;
      if (partsOnly.tone !== "neutral") verdictPartsOnlyEl.classList.add(partsOnly.tone);
      verdictPartsOnlySubEl.textContent = `$${cupPriceUsd.toFixed(2)} cup vs. $${stats.pabPartsUsd.toFixed(2)} parts only`;
    } else {
      verdictStandaloneEl.textContent = "—";
      verdictStandaloneSubEl.textContent = "Includes fees + shipping";
      verdictPartsOnlyEl.textContent = "—";
      verdictPartsOnlySubEl.textContent = "Excludes service fee & shipping";
    }

    // 2. Live volume & packing density formulas
    const r0 = tumblerSpec.bottomRadiusCm.toFixed(2);
    const r1 = tumblerSpec.topRadiusCm.toFixed(2);
    const h = tumblerSpec.heightCm.toFixed(2);
    mathFrustumEl.textContent = `${volumeOz} fl oz × ${FL_OZ_TO_CM3.toFixed(3)} = ${tumblerSpec.volumeCm3.toFixed(1)} cm³  |  r₀=${r0} cm, r₁=${r1} cm, h=${h} cm`;
    mathDensityEl.textContent = `${stats.brickVolumeCm3.toFixed(1)} cm³ ÷ ${stats.tumblerVolumeCm3.toFixed(1)} cm³ = ${stats.packingEfficiencyPct.toFixed(1)}% (${stats.insideCount} bricks inside)`;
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
      const verdict = formatSavings(stats.savingsVsPabUsd);
      statVsWebEl.classList.remove("positive", "negative");
      statVsWebEl.textContent = verdict.text;
      if (verdict.tone !== "neutral") {
        statVsWebEl.classList.add(verdict.tone);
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
      btnMobilePour.textContent = "Pause";
      btnMobilePour.classList.add("pouring");
    } else {
      btnPour.textContent = "Pour to Rim";
      btnPour.classList.remove("pouring");
      btnMobilePour.textContent = "Pour";
      btnMobilePour.classList.remove("pouring");
    }

    if (explainerOpen) {
      renderExplainer(stats);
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

  function togglePour(): void {
    if (physics.isPouring()) {
      physics.stopPour();
    } else {
      physics.startPour();
    }
    renderStats(physics.getStats(cupPriceUsd));
  }

  function runInstant(): void {
    physics.runInstantFill();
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

  btnPour.addEventListener("click", togglePour);
  btnMobilePour.addEventListener("click", togglePour);

  btnInstant.addEventListener("click", runInstant);
  btnMobileInstant.addEventListener("click", runInstant);

  btnShake.addEventListener("click", () => {
    physics.triggerShake();
  });
  btnMobileShake.addEventListener("click", () => {
    physics.triggerShake();
  });

  btnMobileToggle.addEventListener("click", () => {
    setMobileControlsOpen(!mobileControlsOpen);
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

  btnOpenExplainer.addEventListener("click", () => setExplainerOpen(true));
  btnExplainPab.addEventListener("click", () => setExplainerOpen(true));
  btnCloseExplainer.addEventListener("click", () => setExplainerOpen(false));
  explainerBackdrop.addEventListener("click", (event) => {
    if (event.target === explainerBackdrop) {
      setExplainerOpen(false);
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && explainerOpen) {
      setExplainerOpen(false);
      return;
    }
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === "?") {
      event.preventDefault();
      setExplainerOpen(!explainerOpen);
      return;
    }
    if (explainerOpen) return;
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
