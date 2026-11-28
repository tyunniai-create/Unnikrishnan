import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ENGINEERING_CONFIG,
  runTechnicalCalculations,
} from './calculations.ts';
import {
  calculateStandaloneQuoteTotal,
  DEFAULT_PRICING_PROFILE,
  runPricingEngine,
} from './pricing.ts';
import { serializeQuotationForRole } from './dto.ts';
import type { PriceMasterRecord, ProjectInputs, QuantityRuleRecord } from './types.ts';

const GOLDEN_INPUTS: ProjectInputs = {
  clientName: 'Saudi Aramco Offshore Operations',
  rigVesselName: 'Jack-Up Rig ARB-108',
  projectReference: 'ARAMCO-BA-2026-001',
  location: 'Safaniya Field, Arabian Gulf',
  quoteDate: '2026-11-28',
  preparedBy: 'Senior Estimation Engineer',
  currency: 'USD',
  validityDays: 30,
  quoteType: 'FULL_SYSTEM',
  pob: 108,
  portCrane: 1,
  stbdCrane: 1,
  fwdCrane: 1,
  portMuster1Pob: 108,
  portMuster2Pob: 108,
  stbdMuster1Pob: 0,
  stbdMuster2Pob: 0,
  fwdMuster1Pob: 0,
  lifeboats: [
    { name: 'Port Lifeboat #1', side: 'PORT', pobPerBoat: 52, quantity: 2 },
    { name: 'Port Lifeboat #2', side: 'PORT', pobPerBoat: 52, quantity: 2 },
    { name: 'Stbd Lifeboat #1', side: 'STBD', pobPerBoat: 0, quantity: 0 },
    { name: 'Stbd Lifeboat #2', side: 'STBD', pobPerBoat: 0, quantity: 0 },
    { name: 'Fwd Lifeboat #1', side: 'FWD', pobPerBoat: 0, quantity: 0 },
  ],
  portMusterManifolds: 10,
  stbdMusterManifolds: 10,
  fwdMusterManifolds: 10,
  applyScheduleG: true,
  compressorType: 'ME-320E',
  couplingBrand: 'DK-LOK',
  regulatorCabinetType: 'SS-316',
  includeInstallationMaterials: false,
  showUnitPriceOnPdf: true,
};

test('Golden test case (Section 10): reproduces Excel technical calculation values exactly', () => {
  const res = runTechnicalCalculations(GOLDEN_INPUTS, DEFAULT_ENGINEERING_CONFIG);

  assert.equal(res.escapePob, 108);
  assert.equal(res.escapePobScheduleG, 135);
  assert.equal(res.lifeboatCapacities[0].totalCapacity, 104);
  assert.equal(res.lifeboatCapacities[1].totalCapacity, 104);
  assert.equal(res.lifeboatCapacities[2].totalCapacity, 0);

  assert.equal(res.pobBasis, 108);
  assert.equal(res.minPobApplied, false);
  assert.equal(res.totalAirL, 648000);
  assert.equal(res.cylinders300BarExact, 43.2);
  assert.equal(res.cylinders300BarRounded, 44);
  assert.equal(res.cylinders250BarExact, 51.84);
  assert.equal(res.cylinders250BarRounded, 52);

  assert.equal(res.commonOutlets, 63);
  assert.equal(res.craneRegulators, 3);
  assert.equal(res.totalRegulators, 18);

  assert.equal(res.musterOutletsPort, 100);
  assert.equal(res.musterOutletsStbd, 100);
  assert.equal(res.musterOutletsFwd, 100);
  assert.equal(res.totalMusterOutlets, 300);

  assert.equal(res.musterOutletsPortG, 125);
  assert.equal(res.musterOutletsStbdG, 125);
  assert.equal(res.musterOutletsFwdG, 125);
  assert.equal(res.totalMusterOutletsG, 375);

  assert.equal(res.lifeboatOutletsPort, 208);
  assert.equal(res.totalLifeboatOutlets, 208);

  assert.equal(res.totalOutletsExclG, 571);
  assert.equal(res.totalOutletsInclG, 646);
  assert.equal(res.activeTotalOutlets, 646);
});

test('Edge case: POB < 100 applies minimum POB floor of 100 (600,000 L, 40 / 48 cylinders)', () => {
  const lowPobRes = runTechnicalCalculations(
    { ...GOLDEN_INPUTS, pob: 65 },
    DEFAULT_ENGINEERING_CONFIG
  );
  assert.equal(lowPobRes.pobBasis, 100);
  assert.equal(lowPobRes.minPobApplied, true);
  assert.equal(lowPobRes.totalAirL, 600000);
  assert.equal(lowPobRes.cylinders300BarExact, 40);
  assert.equal(lowPobRes.cylinders300BarRounded, 40);
  assert.equal(lowPobRes.cylinders250BarExact, 48);
  assert.equal(lowPobRes.cylinders250BarRounded, 48);
  assert.equal(lowPobRes.escapePob, 65);
  assert.equal(lowPobRes.escapePobScheduleG, 81.25);
});

test('Edge case: Zero cranes, zero lifeboats, zero muster manifolds produces safe non-negative outputs', () => {
  const zeroRes = runTechnicalCalculations(
    {
      ...GOLDEN_INPUTS,
      pob: 0,
      portCrane: 0,
      stbdCrane: 0,
      fwdCrane: 0,
      portMusterManifolds: 0,
      stbdMusterManifolds: 0,
      fwdMusterManifolds: 0,
      lifeboats: GOLDEN_INPUTS.lifeboats.map((l) => ({ ...l, pobPerBoat: 0, quantity: 0 })),
      applyScheduleG: false,
    },
    DEFAULT_ENGINEERING_CONFIG
  );

  // Common outlets exclude the 3 crane cabins (63 - 6 = 57)
  assert.equal(zeroRes.commonOutlets, 57);
  assert.equal(zeroRes.craneRegulators, 0);
  assert.equal(zeroRes.totalRegulators, 15);
  assert.equal(zeroRes.totalMusterOutlets, 0);
  assert.equal(zeroRes.totalLifeboatOutlets, 0);
  assert.equal(zeroRes.totalOutletsExclG, 57);
  assert.equal(zeroRes.activeTotalOutlets, 57);
});

test('Golden test case (Section 5.5 & 10): Standalone quote calculations match Excel to the cent', () => {
  const compressor = calculateStandaloneQuoteTotal(68900);
  assert.equal(compressor.finalPrice, 86366.15);

  const scba = calculateStandaloneQuoteTotal(28500);
  assert.equal(scba.finalPrice, 35724.75);

  const escape = calculateStandaloneQuoteTotal(55000);
  assert.equal(escape.finalPrice, 68942.5);
});

test('Golden test case (Section 6.2 & 10): BA Equipment pricing sums category subtotals accurately to 770,097.90', () => {
  const tech = runTechnicalCalculations(GOLDEN_INPUTS, DEFAULT_ENGINEERING_CONFIG);
  const mockItems: PriceMasterRecord[] = [
    {
      id: 1,
      categoryCode: 'CAT_01_RACKS',
      categoryName: 'Cascade Racks & Cylinders',
      categorySortOrder: 1,
      quoteScope: 'BA_EQUIPMENT',
      partNo: 'CR-10',
      description: '10-Cylinder Cascade Rack with 50L 300-bar Cylinders',
      unit: 'Set',
      unitLandedCost: 60000,
      defaultMarkUpPct: 0.3,
      optionGroup: null,
      optionValue: null,
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 2,
      categoryCode: 'CAT_11_COMP',
      categoryName: 'Breathing Air Compressor',
      categorySortOrder: 11,
      quoteScope: 'BA_EQUIPMENT',
      partNo: 'COMP-ME320E',
      description: 'Breathing Air Compressor ME-320E (Electric)',
      unit: 'Set',
      unitLandedCost: 32000,
      defaultMarkUpPct: 0.3,
      optionGroup: 'COMPRESSOR_TYPE',
      optionValue: 'ME-320E',
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 3,
      categoryCode: 'CAT_12_EQUIP',
      categoryName: 'BA Distribution, SCBA, Escape & Lifeboat Package',
      categorySortOrder: 12,
      quoteScope: 'BA_EQUIPMENT',
      partNo: 'PKG-DIST',
      description: 'Complete Offshore Distribution, Manifolds, Couplings, Hoses, SCBA & Escape Package',
      unit: 'Lot',
      unitLandedCost: 320383,
      defaultMarkUpPct: 0.3,
      optionGroup: null,
      optionValue: null,
      sortOrder: 1,
      isActive: true,
    },
  ];
  const mockRules: QuantityRuleRecord[] = [
    { itemPartNo: 'CR-10', formulaKey: 'CASCADE_RACK_10', multiplier: 1, fixedQuantity: 0, notes: '', isActive: true },
    { itemPartNo: 'COMP-ME320E', formulaKey: 'SELECTED_COMPRESSOR', multiplier: 1, fixedQuantity: 0, notes: '', isActive: true },
    { itemPartNo: 'PKG-DIST', formulaKey: 'FIXED', multiplier: 1, fixedQuantity: 1, notes: '', isActive: true },
  ];

  const pricing = runPricingEngine({
    inputs: GOLDEN_INPUTS,
    tech,
    priceMaster: mockItems,
    quantityRules: mockRules,
    profile: DEFAULT_PRICING_PROFILE,
  });

  // 4*60000 + 32000 + 320383 = 592,383.00 landed cost
  assert.equal(pricing.grandTotalLandedCost, 592383);
  assert.equal(pricing.grandTotalGrossProfit, 177714.9);
  assert.equal(pricing.grandTotalSellPrice, 770097.9);
  // Verifies Excel bug fix: Landed Cost + GP strictly equals Sell Price
  assert.equal(
    Math.round((pricing.grandTotalLandedCost + pricing.grandTotalGrossProfit) * 100) / 100,
    pricing.grandTotalSellPrice
  );
});

test('Security test (Section 3.2): Sales and Viewer DTOs NEVER contain cost, markup, GP, or margin fields', () => {
  const tech = runTechnicalCalculations(GOLDEN_INPUTS, DEFAULT_ENGINEERING_CONFIG);
  const mockItems: PriceMasterRecord[] = [
    {
      id: 1,
      categoryCode: 'CAT_01_RACKS',
      categoryName: 'Cascade Racks',
      categorySortOrder: 1,
      quoteScope: 'BA_EQUIPMENT',
      partNo: 'CR-10',
      description: '10-Cylinder Cascade Rack',
      unit: 'Set',
      unitLandedCost: 50000,
      defaultMarkUpPct: 0.3,
      optionGroup: null,
      optionValue: null,
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 2,
      categoryCode: 'CAT_02_ZERO',
      categoryName: 'Zero Qty Category',
      categorySortOrder: 2,
      quoteScope: 'BA_EQUIPMENT',
      partNo: 'ZERO-ITEM',
      description: 'Should Be Hidden When Qty Is Zero',
      unit: 'Nos',
      unitLandedCost: 999,
      defaultMarkUpPct: 0.3,
      optionGroup: null,
      optionValue: null,
      sortOrder: 1,
      isActive: true,
    },
  ];
  const mockRules: QuantityRuleRecord[] = [
    { itemPartNo: 'CR-10', formulaKey: 'CASCADE_RACK_10', multiplier: 1, fixedQuantity: 0, notes: '', isActive: true },
    { itemPartNo: 'ZERO-ITEM', formulaKey: 'FIXED', multiplier: 1, fixedQuantity: 0, notes: '', isActive: true },
  ];

  const pricing = runPricingEngine({
    inputs: GOLDEN_INPUTS,
    tech,
    priceMaster: mockItems,
    quantityRules: mockRules,
  });

  const payload = {
    quoteNumber: 'SMSG-BA-2026-0001',
    revision: 0,
    quoteType: 'FULL_SYSTEM',
    status: 'DRAFT',
    isLocked: false,
    clientName: GOLDEN_INPUTS.clientName,
    rigVesselName: GOLDEN_INPUTS.rigVesselName,
    projectReference: GOLDEN_INPUTS.projectReference,
    location: GOLDEN_INPUTS.location,
    quoteDate: GOLDEN_INPUTS.quoteDate,
    preparedBy: GOLDEN_INPUTS.preparedBy,
    currency: 'USD',
    validityDays: 30,
    showUnitPriceOnPdf: true,
    inputs: GOLDEN_INPUTS,
    technicalResult: tech,
    pricingResult: pricing,
  };

  for (const restrictedRole of ['SALES_ENGINEER', 'VIEWER_APPROVER'] as const) {
    const dto = serializeQuotationForRole(payload, restrictedRole);
    const serialized = JSON.stringify(dto);

    // Zero-quantity items must be hidden
    assert.equal(serialized.includes('ZERO-ITEM'), false);
    // Forbidden internal pricing IP keys/values must NOT appear anywhere in payload
    assert.equal(serialized.includes('unitLandedCost'), false);
    assert.equal(serialized.includes('totalLandedCost'), false);
    assert.equal(serialized.includes('markUpPct'), false);
    assert.equal(serialized.includes('grossProfit'), false);
    assert.equal(serialized.includes('marginPct'), false);
    assert.equal(serialized.includes('internalCostSheet'), false);
    assert.equal(serialized.includes('50000'), false);
    // Sell price (4 * 50000 * 1.3 = 260,000) SHOULD appear
    assert.equal(dto.commercialBoq.grandTotal, 260000);
  }

  // Admin & Pricing Manager receive internalCostSheet
  const adminDto = serializeQuotationForRole(payload, 'PRICING_MANAGER');
  assert.ok('internalCostSheet' in adminDto);
  assert.equal(adminDto.internalCostSheet.grandTotalLandedCost, 200000);
  assert.equal(adminDto.internalCostSheet.grandTotalGrossProfit, 60000);
});
