import { round2 } from './calculations.ts';
import type {
  ComputedBoqLine,
  ComputedCategorySummary,
  InternalPricingResult,
  PriceMasterRecord,
  PricingProfileConfig,
  ProjectInputs,
  QuantityOverride,
  QuantityRuleRecord,
  TechnicalCalculationResult,
} from './types.ts';

export const DEFAULT_PRICING_PROFILE: PricingProfileConfig = {
  fullSystemLineMarkupPct: 0.3,
  fullSystemFreightPct: 0,
  fullSystemCustomsPct: 0,
  fullSystemSasoPct: 0,
  fullSystemOverallMarkupPct: 0,
  standaloneFreightPct: 0.01,
  standaloneCustomsPct: 0.07,
  standaloneSasoPct: 0.01,
  standaloneOverallMarkupPct: 0.15,
};

/**
 * Evaluates a single quantity rule formula against technical calculation results
 * and project inputs. Strictly server-side.
 */
export function evaluateQuantityRule(
  rule: QuantityRuleRecord,
  inputs: ProjectInputs,
  tech: TechnicalCalculationResult
): number {
  if (!rule.isActive) return 0;

  const totalMusterManifoldsBase =
    Math.max(0, inputs.portMusterManifolds) +
    Math.max(0, inputs.stbdMusterManifolds) +
    Math.max(0, inputs.fwdMusterManifolds);

  const musterManifoldsEffective = inputs.applyScheduleG
    ? Math.ceil(totalMusterManifoldsBase * (tech.totalMusterOutletsG / Math.max(1, tech.totalMusterOutlets)))
    : totalMusterManifoldsBase;

  const cyls300 = Math.max(0, Math.ceil(tech.cylinders300BarRounded));
  const full10Racks = Math.floor(cyls300 / 10);
  const cylRemainder = cyls300 % 10;

  const totalCommonManifoldUnits = tech.commonManifoldBreakdown.reduce(
    (sum, r) => sum + (r.outletsPerManifold > 0 ? r.quantity : 0),
    0
  );

  const commonByOutlet = (outlets: number) =>
    tech.commonManifoldBreakdown
      .filter((r) => r.outletsPerManifold === outlets)
      .reduce((sum, r) => sum + r.quantity, 0);

  const totalRegPanels8 = Math.floor(tech.totalRegulators / 8);
  const regRemainder = Math.ceil(tech.totalRegulators % 8);

  let raw = 0;

  switch (rule.formulaKey) {
    case 'FIXED':
      raw = rule.fixedQuantity;
      break;
    case 'CASCADE_RACK_10':
      raw = full10Racks;
      break;
    case 'CASCADE_RACK_8':
      raw = cylRemainder === 8 || cylRemainder === 9 ? 1 : 0;
      break;
    case 'CASCADE_RACK_6':
      raw = cylRemainder === 6 || cylRemainder === 7 ? 1 : 0;
      break;
    case 'CASCADE_RACK_4':
      raw = cylRemainder >= 4 && cylRemainder <= 5 ? 1 : 0;
      break;
    case 'CASCADE_RACK_2':
      raw = cylRemainder >= 1 && cylRemainder <= 3 ? 1 : 0;
      break;
    case 'COMMON_MANIFOLD_4':
      raw = commonByOutlet(4);
      break;
    case 'COMMON_MANIFOLD_2':
      raw = commonByOutlet(2);
      break;
    case 'COMMON_MANIFOLD_1':
      raw = commonByOutlet(1);
      break;
    case 'MUSTER_MANIFOLD_10':
      raw = musterManifoldsEffective;
      break;
    case 'GRP_BOX_10':
      raw = musterManifoldsEffective;
      break;
    case 'GRP_BOX_COMMON':
      raw = totalCommonManifoldUnits;
      break;
    case 'ACTIVE_TOTAL_OUTLETS':
      raw = tech.activeTotalOutlets;
      break;
    case 'HOSE_COUPLERS_2X':
      raw = tech.activeTotalOutlets * 2;
      break;
    case 'REG_PANEL_8':
      raw = totalRegPanels8;
      break;
    case 'REG_PANEL_REMAINDER':
      raw = regRemainder > 0 ? 1 : 0;
      break;
    case 'LP_HOSE_25FT':
      raw = Math.round(tech.activeTotalOutlets * 0.55);
      break;
    case 'LP_HOSE_50FT':
      raw = Math.round(tech.activeTotalOutlets * 0.45);
      break;
    case 'HP_HOSE_100FT':
      raw = Math.max(1, full10Racks + (cylRemainder > 0 ? 1 : 0));
      break;
    case 'SELECTED_COMPRESSOR':
      raw = 1;
      break;
    case 'SCBA_30_COMMS':
      raw = tech.stdScba30WithComms;
      break;
    case 'SCBA_30_NOCOMMS':
      raw = tech.stdScba30WithoutComms;
      break;
    case 'ESCAPE_15_COMMS':
      raw = tech.stdEscape15WithComms;
      break;
    case 'ESCAPE_15_NOCOMMS':
      raw = Math.ceil(inputs.applyScheduleG ? tech.escapePobScheduleG : tech.escapePob);
      break;
    case 'LIFEBOAT_OUTLETS':
      raw = tech.totalLifeboatOutlets;
      break;
    case 'LIFEBOAT_COUNT':
      raw = tech.activeLifeboatCount;
      break;
    case 'MATERIAL_SCALE':
      raw = Math.max(1, Math.ceil((tech.activeTotalOutlets / 571) * rule.fixedQuantity));
      break;
    default:
      raw = rule.fixedQuantity;
  }

  return Math.max(0, Math.round(raw * rule.multiplier));
}

function matchesProjectOptions(item: PriceMasterRecord, inputs: ProjectInputs): boolean {
  if (!item.optionGroup || !item.optionValue) return true;
  if (item.optionGroup === 'COMPRESSOR_TYPE') {
    return item.optionValue === inputs.compressorType;
  }
  if (item.optionGroup === 'COUPLING_BRAND') {
    return item.optionValue === inputs.couplingBrand;
  }
  if (item.optionGroup === 'CABINET_TYPE') {
    return item.optionValue === inputs.regulatorCabinetType;
  }
  return true;
}

/**
 * Pure server-side Pricing Engine for both Full BA Cascade System (30% line markup)
 * and Standalone Quotes (1% Freight + 7% Customs + 1% SASO + 15% overall markup).
 * Properly sums category subtotals (fixing Excel E160/G160 discrepancy).
 */
export function runPricingEngine(params: {
  inputs: ProjectInputs;
  tech: TechnicalCalculationResult;
  priceMaster: PriceMasterRecord[];
  quantityRules: QuantityRuleRecord[];
  overrides?: QuantityOverride[];
  profile?: PricingProfileConfig;
  exchangeRate?: number;
}): InternalPricingResult {
  const {
    inputs,
    tech,
    priceMaster,
    quantityRules,
    overrides = [],
    profile = DEFAULT_PRICING_PROFILE,
    exchangeRate = 1,
  } = params;

  const isStandalone = inputs.quoteType !== 'FULL_SYSTEM';
  const ruleMap = new Map(quantityRules.map((r) => [r.itemPartNo, r]));
  const overrideMap = new Map(overrides.map((o) => [o.partNo, o]));

  const eligibleItems = priceMaster.filter((item) => {
    if (!item.isActive) return false;
    if (inputs.quoteType === 'FULL_SYSTEM') {
      if (item.quoteScope === 'BA_EQUIPMENT') {
        return matchesProjectOptions(item, inputs);
      }
      if (item.quoteScope === 'MATERIAL') {
        return inputs.includeInstallationMaterials;
      }
      return false;
    }
    return item.quoteScope === inputs.quoteType;
  });

  const computedLines: ComputedBoqLine[] = eligibleItems.map((item) => {
    let autoQuantity = 0;

    if (isStandalone) {
      const explicitQty = inputs.standaloneQuantities?.[item.partNo];
      if (typeof explicitQty === 'number' && Number.isFinite(explicitQty)) {
        autoQuantity = Math.max(0, explicitQty);
      } else {
        const rule = ruleMap.get(item.partNo);
        autoQuantity = rule ? evaluateQuantityRule(rule, inputs, tech) : 0;
      }
    } else {
      const rule = ruleMap.get(item.partNo);
      autoQuantity = rule ? evaluateQuantityRule(rule, inputs, tech) : 0;
    }

    const ov = overrideMap.get(item.partNo);
    const hasOverride = ov !== undefined;
    const finalQuantity = hasOverride ? Math.max(0, ov.overrideQuantity) : autoQuantity;

    // Convert landed cost by exchange rate snapshot
    const unitLandedCost = round2(item.unitLandedCost * exchangeRate);
    const markUpPct = isStandalone ? 0 : item.defaultMarkUpPct;

    const totalLandedCost = round2(finalQuantity * unitLandedCost);
    const grossProfit = round2(totalLandedCost * markUpPct);
    const unitSellPrice = round2(unitLandedCost * (1 + markUpPct));
    const totalSellPrice = round2(totalLandedCost + grossProfit);

    return {
      categoryCode: item.categoryCode,
      categoryName: item.categoryName,
      categorySortOrder: item.categorySortOrder,
      partNo: item.partNo,
      description: item.description,
      unit: item.unit,
      autoQuantity,
      overrideQuantity: hasOverride ? ov.overrideQuantity : null,
      overrideReason: hasOverride ? ov.overrideReason : null,
      finalQuantity,
      unitLandedCost,
      totalLandedCost,
      markUpPct,
      grossProfit,
      unitSellPrice,
      totalSellPrice,
      sortOrder: item.sortOrder,
    };
  });

  // Group into categories and compute accurate subtotals (fixes Excel E160/G160)
  const catMap = new Map<string, ComputedCategorySummary>();
  for (const line of computedLines) {
    let cat = catMap.get(line.categoryCode);
    if (!cat) {
      cat = {
        categoryCode: line.categoryCode,
        categoryName: line.categoryName,
        categorySortOrder: line.categorySortOrder,
        totalLandedCost: 0,
        totalGrossProfit: 0,
        totalSellPrice: 0,
        marginPct: 0,
        lines: [],
      };
      catMap.set(line.categoryCode, cat);
    }
    cat.lines.push(line);
  }

  const categories = Array.from(catMap.values())
    .sort((a, b) => a.categorySortOrder - b.categorySortOrder)
    .map((cat) => {
      cat.lines.sort((a, b) => a.sortOrder - b.sortOrder);
      const totalLandedCost = round2(cat.lines.reduce((s, l) => s + l.totalLandedCost, 0));
      const totalGrossProfit = round2(cat.lines.reduce((s, l) => s + l.grossProfit, 0));
      const totalSellPrice = round2(cat.lines.reduce((s, l) => s + l.totalSellPrice, 0));
      const marginPct =
        totalSellPrice > 0 ? round2((totalGrossProfit / totalSellPrice) * 100) : 0;
      return {
        ...cat,
        totalLandedCost,
        totalGrossProfit,
        totalSellPrice,
        marginPct,
      };
    });

  // Grand total strictly sums category subtotals!
  const subtotalLandedCost = round2(categories.reduce((s, c) => s + c.totalLandedCost, 0));
  const subtotalGrossProfit = round2(categories.reduce((s, c) => s + c.totalGrossProfit, 0));
  const subtotalSellPrice = round2(categories.reduce((s, c) => s + c.totalSellPrice, 0));

  const freightPct = isStandalone
    ? profile.standaloneFreightPct
    : profile.fullSystemFreightPct;
  const customsPct = isStandalone
    ? profile.standaloneCustomsPct
    : profile.fullSystemCustomsPct;
  const sasoPct = isStandalone
    ? profile.standaloneSasoPct
    : profile.fullSystemSasoPct;
  const overallMarkupPct = isStandalone
    ? profile.standaloneOverallMarkupPct
    : profile.fullSystemOverallMarkupPct;

  // Standalone formula (Section 5.5):
  // Freight = Subtotal * 1%; Customs = Subtotal * 7%; SASO = Subtotal * 1%
  // Landed = Subtotal + Freight + Customs + SASO
  // MarkUp = Landed * 15%; Final = Landed + MarkUp
  const feeBase = isStandalone ? subtotalLandedCost : subtotalSellPrice;
  const freightAmount = round2(feeBase * freightPct);
  const customsAmount = round2(feeBase * customsPct);
  const sasoAmount = round2(feeBase * sasoPct);
  const landedWithFees = round2(feeBase + freightAmount + customsAmount + sasoAmount);
  const overallMarkupAmount = round2(landedWithFees * overallMarkupPct);

  const grandTotalLandedCost = isStandalone
    ? landedWithFees
    : round2(subtotalLandedCost + freightAmount + customsAmount + sasoAmount);

  const grandTotalGrossProfit = isStandalone
    ? overallMarkupAmount
    : round2(subtotalGrossProfit + overallMarkupAmount);

  const grandTotalSellPrice = round2(landedWithFees + overallMarkupAmount);

  // For standalone quotes, distribute final commercial multiplier into displayed customer sell price cleanly
  if (isStandalone && subtotalLandedCost > 0) {
    const commercialMultiplier = grandTotalSellPrice / subtotalLandedCost;
    for (const cat of categories) {
      for (const line of cat.lines) {
        line.unitSellPrice = round2(line.unitLandedCost * commercialMultiplier);
        line.totalSellPrice = round2(line.totalLandedCost * commercialMultiplier);
      }
      cat.totalSellPrice = round2(cat.lines.reduce((s, l) => s + l.totalSellPrice, 0));
    }
  }

  const overallMarginPct =
    grandTotalSellPrice > 0
      ? round2((grandTotalGrossProfit / grandTotalSellPrice) * 100)
      : 0;

  return {
    quoteType: inputs.quoteType,
    currency: inputs.currency,
    exchangeRate,
    categories,
    lines: computedLines,
    subtotalLandedCost,
    subtotalGrossProfit,
    subtotalSellPrice,
    freightPct,
    freightAmount,
    customsPct,
    customsAmount,
    sasoPct,
    sasoAmount,
    landedWithFees,
    overallMarkupPct,
    overallMarkupAmount,
    grandTotalLandedCost,
    grandTotalGrossProfit,
    grandTotalSellPrice,
    overallMarginPct,
  };
}

/**
 * Pure standalone quote calculator matching Section 5.5 exactly.
 * Sample check:
 * - Compressor: 68,900 -> 86,366.15
 * - SCBA: 28,500 -> 35,724.75
 * - Escape: 55,000 -> 68,942.50
 */
export function calculateStandaloneQuoteTotal(
  subtotal: number,
  rates: {
    freightPct: number;
    customsPct: number;
    sasoPct: number;
    overallMarkupPct: number;
  } = {
    freightPct: 0.01,
    customsPct: 0.07,
    sasoPct: 0.01,
    overallMarkupPct: 0.15,
  }
) {
  const cleanSubtotal = round2(subtotal);
  const freight = round2(cleanSubtotal * rates.freightPct);
  const customs = round2(cleanSubtotal * rates.customsPct);
  const saso = round2(cleanSubtotal * rates.sasoPct);
  const landed = round2(cleanSubtotal + freight + customs + saso);
  const markUp = round2(landed * rates.overallMarkupPct);
  const finalPrice = round2(landed + markUp);
  return {
    subtotal: cleanSubtotal,
    freight,
    customs,
    saso,
    landed,
    markUp,
    finalPrice,
  };
}
