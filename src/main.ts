import "./style.css";
import {
  BRICK_KIND_IDS,
  BRICK_SPECS,
  CURRENCIES,
  FL_OZ_TO_CM3,
  computeTumblerSpec,
  detectDefaultCurrency,
  formatMoney,
  getBrickPabPrice,
  type BrickPresetId,
  type CurrencyCode,
  type CurrencyConfig,
  type PackingMode,
  type TumblerShapeId,
} from "./constants.ts";
import { LegoTumblerPhysics, type PricingConfig, type SimulationStats } from "./physics.ts";
import { LegoTumblerScene } from "./scene.ts";

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

function formatSavings(
  diff: number,
  currency: CurrencyConfig,
): {
  text: string;
  tone: "positive" | "negative" | "neutral";
} {
  if (diff >= 0.05) {
    return { text: `Save ${formatMoney(diff, currency)}`, tone: "positive" };
  }
  if (diff <= -0.05) {
    return { text: `+${formatMoney(Math.abs(diff), currency)} more`, tone: "negative" };
  }
  return { text: "Break-even", tone: "neutral" };
}

function appendInlineCode(parent: HTMLElement, text: string): void {
  const code = document.createElement("code");
  code.textContent = text;
  parent.append(code);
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
  const explainerSubtitleEl = getEl<HTMLParagraphElement>("explainer-subtitle");
  const explainerPabHeadingEl = getEl<HTMLHeadingElement>("explainer-pab-heading");
  const explainerPabLeadEl = getEl<HTMLParagraphElement>("explainer-pab-lead");
  const receiptRowsEl = getEl<HTMLTableSectionElement>("receipt-rows");
  const receiptPartsEl = getEl<HTMLTableCellElement>("receipt-parts");
  const receiptFeeEl = getEl<HTMLTableCellElement>("receipt-fee");
  const receiptFeeNoteEl = getEl<HTMLSpanElement>("receipt-fee-note");
  const receiptShipLabelEl = getEl<HTMLSpanElement>("receipt-ship-label");
  const receiptShipEl = getEl<HTMLTableCellElement>("receipt-ship");
  const receiptShipNoteEl = getEl<HTMLSpanElement>("receipt-ship-note");
  const receiptStoreLabelEl = getEl<HTMLSpanElement>("receipt-store-label");
  const receiptTotalEl = getEl<HTMLTableCellElement>("receipt-total");
  const verdictStandaloneEl = getEl<HTMLElement>("verdict-standalone");
  const verdictStandaloneSubEl = getEl<HTMLSpanElement>("verdict-standalone-sub");
  const verdictPartsOnlyEl = getEl<HTMLElement>("verdict-parts-only");
  const verdictPartsOnlySubEl = getEl<HTMLSpanElement>("verdict-parts-only-sub");
  const explainerPabFootnoteEl = getEl<HTMLParagraphElement>("explainer-pab-footnote");
  const mathFrustumEl = getEl<HTMLElement>("math-frustum");
  const mathDensityEl = getEl<HTMLElement>("math-density");

  const brickDimsEl = getEl<HTMLSpanElement>("brick-dims");
  const modeNoteEl = getEl<HTMLSpanElement>("mode-note");
  const labelVolumeEl = getEl<HTMLSpanElement>("label-volume");
  const labelDimsEl = getEl<HTMLSpanElement>("label-dims");
  const labelCurrencyRegionEl = getEl<HTMLSpanElement>("label-currency-region");
  const labelCupsTotalEl = getEl<HTMLSpanElement>("label-cups-total");
  const labelPriceEl = getEl<HTMLSpanElement>("label-price");
  const labelShipThresholdEl = getEl<HTMLSpanElement>("label-ship-threshold");

  const btnPour = getEl<HTMLButtonElement>("btn-pour");
  const btnInstant = getEl<HTMLButtonElement>("btn-instant");
  const btnShake = getEl<HTMLButtonElement>("btn-shake");
  const btnTrim = getEl<HTMLButtonElement>("btn-trim");
  const btnReset = getEl<HTMLButtonElement>("btn-reset");
  const btnCupsDec = getEl<HTMLButtonElement>("btn-cups-dec");
  const btnCupsInc = getEl<HTMLButtonElement>("btn-cups-inc");
  const inputCups = getEl<HTMLInputElement>("input-cups");

  const controlPanel = getEl<HTMLElement>("control-panel");
  const btnMobilePour = getEl<HTMLButtonElement>("btn-mobile-pour");
  const btnMobileInstant = getEl<HTMLButtonElement>("btn-mobile-instant");
  const btnMobileShake = getEl<HTMLButtonElement>("btn-mobile-shake");
  const btnMobileToggle = getEl<HTMLButtonElement>("btn-mobile-toggle");

  const sliderVolume = getEl<HTMLInputElement>("slider-volume");
  const sliderPrice = getEl<HTMLInputElement>("slider-price");
  const sliderShipThreshold = getEl<HTMLInputElement>("slider-ship-threshold");

  const presetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#preset-buttons .seg-btn"),
  );
  const modeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#mode-buttons .seg-btn"),
  );
  const shapeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#shape-buttons .seg-btn"),
  );
  const currencyButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#currency-buttons .seg-btn"),
  );
  const camIso = getEl<HTMLButtonElement>("cam-iso");
  const camTop = getEl<HTMLButtonElement>("cam-top");
  const camSide = getEl<HTMLButtonElement>("cam-side");
  const camButtons = [camIso, camTop, camSide];

  let volumeOz = 16;
  let shape: TumblerShapeId = "pint";
  let preset: BrickPresetId = "2x4";
  let mode: PackingMode = "pour";
  let currencyCode: CurrencyCode = detectDefaultCurrency();
  let currency: CurrencyConfig = CURRENCIES[currencyCode];
  let cupCount = 1;
  let cupPrice = 15;
  let freeShippingThreshold = currency.defaultFreeShippingThreshold;
  let explainerOpen = false;
  let mobileControlsOpen = false;

  for (const btn of currencyButtons) {
    btn.classList.toggle("active", btn.dataset.currency === currencyCode);
  }
  sliderShipThreshold.value = String(freeShippingThreshold);
  inputCups.value = String(cupCount);

  let tumblerSpec = computeTumblerSpec(volumeOz, shape);
  const physics = await LegoTumblerPhysics.create(tumblerSpec);
  const scene = new LegoTumblerScene(viewport, tumblerSpec);

  function getPricing(): PricingConfig {
    return {
      cupPrice,
      cupCount,
      currency,
      freeShippingThreshold,
    };
  }

  function setCupCount(next: number, syncInput = true): void {
    const sanitized = Number.isFinite(next) ? Math.max(1, Math.floor(next)) : 1;
    cupCount = sanitized;
    if (syncInput) {
      inputCups.value = String(cupCount);
    }
    updateSpecLabels();
    renderStats(physics.getStats(getPricing()));
  }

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
      renderExplainer(physics.getStats(getPricing()));
    }
  }

  function updateSpecLabels(): void {
    const volRounded = Math.round(tumblerSpec.volumeCm3);
    const totalVolRounded = Math.round(tumblerSpec.volumeCm3 * cupCount);
    specSummaryEl.textContent =
      cupCount === 1
        ? `${volumeOz} oz · ${volRounded} cm³`
        : `${cupCount.toLocaleString()} × ${volumeOz} oz · ${totalVolRounded.toLocaleString()} cm³`;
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

    const totalCupCost = cupPrice * cupCount;
    modeNoteEl.textContent = mode === "pour" ? "Rapier3D WASM" : "2D layer circle-packer";
    labelCurrencyRegionEl.textContent = `${currency.regionName} · ${currency.storeLabel}`;
    labelCupsTotalEl.textContent = `${cupCount.toLocaleString()} × ${formatMoney(cupPrice, currency, 0)} = ${formatMoney(totalCupCost, currency)}`;
    labelPriceEl.textContent = `${formatMoney(cupPrice, currency)} / cup`;
    labelShipThresholdEl.textContent =
      freeShippingThreshold === 0
        ? `Free (${formatMoney(0, currency, 0)})`
        : formatMoney(freeShippingThreshold, currency, 0);
    statCupPriceEl.textContent =
      cupCount === 1
        ? `${formatMoney(cupPrice, currency)} cup`
        : `${formatMoney(totalCupCost, currency)} (${cupCount.toLocaleString()} cups)`;
    btnCupsDec.disabled = cupCount <= 1;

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
    explainerSubtitleEl.textContent =
      stats.cupCount === 1
        ? "Live receipt for bricks settled inside your tumbler"
        : `Live combined order receipt for ${stats.cupCount.toLocaleString()} × ${volumeOz} oz tumblers`;
    explainerPabHeadingEl.textContent = `1. ${currency.storeLabel} Pick a Brick (PaB) Estimate (${currency.code})`;
    explainerPabLeadEl.textContent = "";
    const strongPab = document.createElement("strong");
    strongPab.textContent = "PaB";
    const strongPick = document.createElement("strong");
    strongPick.textContent = "Pick a Brick";
    explainerPabLeadEl.append(
      strongPab,
      ` is ${currency.storeLabel}'s official `,
      strongPick,
      " store for individual loose parts, priced per piece plus small-order fees:",
    );

    receiptStoreLabelEl.textContent = currency.storeLabel;
    receiptShipLabelEl.textContent = `${currency.regionName} standard shipping`;

    // 1. Live itemized PaB receipt
    receiptRowsEl.textContent = "";
    let hasRows = false;
    for (const kind of BRICK_KIND_IDS) {
      const qty = stats.countsByKind[kind];
      if (qty <= 0) continue;
      hasRows = true;
      const qtyPerCup = stats.countsByKindPerCup[kind];
      const spec = BRICK_SPECS[kind];
      const unitPrice = getBrickPabPrice(kind, currency);
      const lineTotal = qty * unitPrice;

      const tr = document.createElement("tr");
      const tdName = document.createElement("td");
      tdName.textContent = stats.cupCount > 1 ? `${spec.label} (${qtyPerCup}/cup)` : spec.label;
      const tdQty = document.createElement("td");
      tdQty.className = "num";
      tdQty.textContent = qty.toLocaleString();
      const tdUnit = document.createElement("td");
      tdUnit.className = "num";
      tdUnit.textContent = formatMoney(unitPrice, currency);
      const tdSub = document.createElement("td");
      tdSub.className = "num";
      tdSub.textContent = formatMoney(lineTotal, currency);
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

    const feeAmt = formatMoney(currency.pabServiceFee, currency);
    const feeThresh = formatMoney(currency.pabServiceFeeThreshold, currency, 0);
    const feeThreshExact = formatMoney(currency.pabServiceFeeThreshold, currency);
    receiptPartsEl.textContent = formatMoney(stats.pabParts, currency);
    receiptFeeEl.textContent =
      stats.insideCount > 0 ? formatMoney(stats.pabServiceFee, currency) : formatMoney(0, currency);
    receiptFeeNoteEl.textContent =
      stats.insideCount === 0
        ? `(${feeAmt} under ${feeThresh} parts; waived at ${feeThresh}+)`
        : stats.pabServiceFee > 0
          ? `(applied: parts subtotal < ${feeThreshExact})`
          : `(waived: parts subtotal ≥ ${feeThreshExact})`;

    const shipAmt = formatMoney(currency.standardShipping, currency);
    const shipThresh = formatMoney(freeShippingThreshold, currency, 0);
    const shipThreshExact = formatMoney(freeShippingThreshold, currency);
    receiptShipEl.textContent =
      stats.insideCount > 0 ? formatMoney(stats.pabShipping, currency) : formatMoney(0, currency);
    if (freeShippingThreshold === 0) {
      receiptShipNoteEl.textContent = `(free shipping selected: threshold set to ${shipThresh})`;
    } else if (stats.insideCount === 0) {
      receiptShipNoteEl.textContent = `(${shipAmt} under ${shipThresh} order; free at ${shipThresh}+)`;
    } else if (stats.pabShipping > 0) {
      receiptShipNoteEl.textContent = `(applied: parts subtotal < ${shipThreshExact})`;
    } else {
      receiptShipNoteEl.textContent = `(free shipping: parts subtotal ≥ ${shipThreshExact})`;
    }

    receiptTotalEl.textContent = formatMoney(stats.pabStandaloneTotal, currency);

    verdictStandaloneEl.classList.remove("positive", "negative");
    verdictPartsOnlyEl.classList.remove("positive", "negative");
    if (stats.insideCount > 0) {
      const cupCostLabel =
        stats.cupCount === 1
          ? `${formatMoney(stats.totalCupCost, currency)} cup`
          : `${formatMoney(stats.totalCupCost, currency)} (${stats.cupCount.toLocaleString()} cups)`;

      const standalone = formatSavings(stats.savingsVsPab, currency);
      verdictStandaloneEl.textContent = standalone.text;
      if (standalone.tone !== "neutral") verdictStandaloneEl.classList.add(standalone.tone);
      verdictStandaloneSubEl.textContent = `${cupCostLabel} vs. ${formatMoney(stats.pabStandaloneTotal, currency)} shipped`;

      const partsOnly = formatSavings(stats.savingsVsPabPartsOnly, currency);
      verdictPartsOnlyEl.textContent = partsOnly.text;
      if (partsOnly.tone !== "neutral") verdictPartsOnlyEl.classList.add(partsOnly.tone);
      verdictPartsOnlySubEl.textContent = `${cupCostLabel} vs. ${formatMoney(stats.pabParts, currency)} parts only`;
    } else {
      verdictStandaloneEl.textContent = "—";
      verdictStandaloneSubEl.textContent = "Includes fees + shipping";
      verdictPartsOnlyEl.textContent = "—";
      verdictPartsOnlySubEl.textContent = "Excludes fee & shipping";
    }

    explainerPabFootnoteEl.textContent = "";
    explainerPabFootnoteEl.append(`Assumed ${currency.regionName} PaB averages: 2×4 `);
    appendInlineCode(explainerPabFootnoteEl, formatMoney(currency.pabUnitPrices["2x4"], currency));
    explainerPabFootnoteEl.append(", 2×2 ");
    appendInlineCode(explainerPabFootnoteEl, formatMoney(currency.pabUnitPrices["2x2"], currency));
    explainerPabFootnoteEl.append(", 1×2 ");
    appendInlineCode(explainerPabFootnoteEl, formatMoney(currency.pabUnitPrices["1x2"], currency));
    explainerPabFootnoteEl.append(", 1×1 ");
    appendInlineCode(explainerPabFootnoteEl, formatMoney(currency.pabUnitPrices["1x1"], currency));
    explainerPabFootnoteEl.append(", 2×2 Plate ");
    appendInlineCode(
      explainerPabFootnoteEl,
      formatMoney(currency.pabUnitPrices.plate2x2, currency),
    );
    explainerPabFootnoteEl.append(" (varies slightly by color). LEGO Classic bulk boxes average ~");
    appendInlineCode(explainerPabFootnoteEl, currency.classicBoxRangeText);
    explainerPabFootnoteEl.append(
      "; used common bricks on BrickLink can run less before shipping.",
    );

    // 2. Live volume & packing density formulas
    const r0 = tumblerSpec.bottomRadiusCm.toFixed(2);
    const r1 = tumblerSpec.topRadiusCm.toFixed(2);
    const h = tumblerSpec.heightCm.toFixed(2);
    mathFrustumEl.textContent =
      stats.cupCount === 1
        ? `${volumeOz} fl oz × ${FL_OZ_TO_CM3.toFixed(3)} = ${tumblerSpec.volumeCm3.toFixed(1)} cm³  |  r₀=${r0} cm, r₁=${r1} cm, h=${h} cm`
        : `${stats.cupCount.toLocaleString()} × ${tumblerSpec.volumeCm3.toFixed(1)} cm³ = ${stats.tumblerVolumeCm3.toFixed(1)} cm³  |  per cup: r₀=${r0}, r₁=${r1}, h=${h} cm`;
    mathDensityEl.textContent =
      stats.cupCount === 1
        ? `${stats.brickVolumeCm3.toFixed(1)} cm³ ÷ ${stats.tumblerVolumeCm3.toFixed(1)} cm³ = ${stats.packingEfficiencyPct.toFixed(1)}% (${stats.insideCount} bricks inside)`
        : `${stats.brickVolumeCm3.toFixed(1)} cm³ ÷ ${stats.tumblerVolumeCm3.toFixed(1)} cm³ = ${stats.packingEfficiencyPct.toFixed(1)}% (${stats.insidePerCup}/cup × ${stats.cupCount.toLocaleString()} = ${stats.insideCount.toLocaleString()} bricks)`;
  }

  function renderStats(stats: SimulationStats): void {
    statInsideEl.textContent = stats.insideCount.toLocaleString();

    if (stats.cupCount > 1 && stats.insideCount > 0 && !stats.isPouring && !stats.isShaking) {
      statOverflowEl.textContent =
        stats.overflowCount > 0
          ? `${stats.insidePerCup}/cup · +${stats.overflowCount} rim`
          : `${stats.insidePerCup}/cup × ${stats.cupCount.toLocaleString()} cups`;
    } else if (mode === "stacked") {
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
    statVolumeEl.textContent = `${Math.round(stats.brickVolumeCm3).toLocaleString()} / ${Math.round(stats.tumblerVolumeCm3).toLocaleString()} cm³`;

    if (stats.costPerBrick !== null) {
      statUnitCostEl.textContent = formatMoney(stats.costPerBrick, currency);
      const verdict = formatSavings(stats.savingsVsPab, currency);
      statVsWebEl.classList.remove("positive", "negative");
      statVsWebEl.textContent = verdict.text;
      if (verdict.tone !== "neutral") {
        statVsWebEl.classList.add(verdict.tone);
      }
      statWebDetailEl.textContent = `Web ${formatMoney(stats.pabStandaloneTotal, currency)} (${formatMoney(stats.pabParts, currency)} parts)`;
    } else {
      statUnitCostEl.textContent = "—";
      statVsWebEl.textContent = "—";
      statVsWebEl.classList.remove("positive", "negative");
      statWebDetailEl.textContent = "incl. fees & ship";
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
    renderStats(physics.getStats(getPricing()));
  }

  function togglePour(): void {
    if (physics.isPouring()) {
      physics.stopPour();
    } else {
      physics.startPour();
    }
    renderStats(physics.getStats(getPricing()));
  }

  function runInstant(): void {
    physics.runInstantFill();
    scene.syncFromPhysics(physics.getBricks(), physics.getTumblerOffset());
    renderStats(physics.getStats(getPricing()));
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

  for (const btn of currencyButtons) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.currency as CurrencyCode | undefined;
      if (!next || next === currencyCode) return;
      currencyCode = next;
      currency = CURRENCIES[next];
      freeShippingThreshold = currency.defaultFreeShippingThreshold;
      sliderShipThreshold.value = String(freeShippingThreshold);
      for (const b of currencyButtons) b.classList.toggle("active", b === btn);
      updateSpecLabels();
      renderStats(physics.getStats(getPricing()));
    });
  }

  btnCupsDec.addEventListener("click", () => {
    setCupCount(cupCount - 1);
  });

  btnCupsInc.addEventListener("click", () => {
    setCupCount(cupCount + 1);
  });

  inputCups.addEventListener("input", () => {
    const parsed = Number.parseInt(inputCups.value, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      setCupCount(parsed, false);
    }
  });

  inputCups.addEventListener("change", () => {
    const parsed = Number.parseInt(inputCups.value, 10);
    setCupCount(Number.isFinite(parsed) && parsed >= 1 ? parsed : cupCount, true);
  });

  inputCups.addEventListener("blur", () => {
    inputCups.value = String(cupCount);
  });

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
    renderStats(physics.getStats(getPricing()));
  });

  btnReset.addEventListener("click", () => {
    rebuildSimulation(false);
  });

  sliderVolume.addEventListener("input", () => {
    volumeOz = Number(sliderVolume.value);
    rebuildSimulation(mode === "pour");
  });

  sliderPrice.addEventListener("input", () => {
    cupPrice = Number(sliderPrice.value);
    updateSpecLabels();
    renderStats(physics.getStats(getPricing()));
  });

  sliderShipThreshold.addEventListener("input", () => {
    freeShippingThreshold = Number(sliderShipThreshold.value);
    updateSpecLabels();
    renderStats(physics.getStats(getPricing()));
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
      renderStats(physics.getStats(getPricing()));
    }
  }
  animate();
}

void boot();
