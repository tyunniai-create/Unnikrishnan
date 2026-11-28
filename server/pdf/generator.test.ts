import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  DEFAULT_ENGINEERING_CONFIG,
  runTechnicalCalculations,
} from '../engine/calculations.ts';
import { DEFAULT_PRICING_PROFILE, runPricingEngine } from '../engine/pricing.ts';
import {
  serializeQuotationForRole,
  type AdminQuotationDTO,
  type SalesQuotationDTO,
} from '../engine/dto.ts';
import type { PriceMasterRecord, ProjectInputs, QuantityRuleRecord } from '../engine/types.ts';
import {
  amountToWords,
  generateCombinedCustomerPdf,
  generateCommercialBoqPdf,
  generateInternalCostSheetPdf,
  generateQuotationZipBundle,
  generateTechnicalSummaryPdf,
  type PdfGenerationOptions,
} from './generator.ts';

const SAMPLE_INPUTS: ProjectInputs = {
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

const SAMPLE_PRICE_MASTER: PriceMasterRecord[] = [
  {
    id: 1,
    categoryCode: 'COMP_MAIN',
    categoryName: '1. Breathing Air Compressor Unit',
    categorySortOrder: 1,
    quoteScope: 'BA_EQUIPMENT',
    partNo: 'SMSG-CMP-ME320E',
    description: 'Bauer Mariner 320-E Electric Breathing Air Compressor (320 L/min, 330 Bar)',
    unit: 'Set',
    unitLandedCost: 32000,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COMPRESSOR_TYPE',
    optionValue: 'ME-320E',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 2,
    categoryCode: 'CYL_RACK',
    categoryName: '2. High-Pressure Storage Cylinders & Racks',
    categorySortOrder: 2,
    quoteScope: 'BA_EQUIPMENT',
    partNo: 'SMSG-CYL-50L300',
    description: '50L 300 Bar Seamless Steel Breathing Air Cylinder with Valve',
    unit: 'Nos',
    unitLandedCost: 620,
    defaultMarkUpPct: 0.3,
    optionGroup: null,
    optionValue: null,
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 3,
    categoryCode: 'ZERO_ITEM',
    categoryName: '3. Optional Zero-Qty Accessories',
    categorySortOrder: 3,
    quoteScope: 'BA_EQUIPMENT',
    partNo: 'SMSG-OPT-ZERO',
    description: 'Zero Quantity Excluded Line Item',
    unit: 'Nos',
    unitLandedCost: 9999,
    defaultMarkUpPct: 0.45,
    optionGroup: null,
    optionValue: null,
    sortOrder: 1,
    isActive: true,
  },
];

const SAMPLE_RULES: QuantityRuleRecord[] = [
  {
    itemPartNo: 'SMSG-CMP-ME320E',
    formulaKey: 'FIXED',
    multiplier: 1,
    fixedQuantity: 2,
    notes: 'Duty + Standby compressor units',
    isActive: true,
  },
  {
    itemPartNo: 'SMSG-CYL-50L300',
    formulaKey: 'CYLINDERS_300',
    multiplier: 1,
    fixedQuantity: 0,
    notes: '300 Bar cylinder count',
    isActive: true,
  },
  {
    itemPartNo: 'SMSG-OPT-ZERO',
    formulaKey: 'FIXED',
    multiplier: 1,
    fixedQuantity: 0,
    notes: 'Zero quantity item must be excluded from PDF',
    isActive: true,
  },
];

const PDF_OPTIONS: PdfGenerationOptions = {
  branding: {
    companyName: 'SOLAS MARINE SERVICES GROUP',
    companySubtitle: 'BREATHING AIR CASCADE SYSTEM – SAUDI ARAMCO SPECIFICATION',
    companyAddress: 'Al-Khobar / Dammam Marine Industrial Park, Kingdom of Saudi Arabia',
    companyPhone: '+966 13 882 4000',
    companyEmail: 'sales@solasmarine-group.com',
    termsTemplates: {
      validity: 'Quotation valid for 30 calendar days from issue date.',
      delivery: 'Ex-Works / CIF Dammam Port: 12-14 weeks from receipt of PO.',
      payment: '30% advance, 60% against shipping documents, 10% commissioning.',
      exclusions: 'Rig hot-work, civil foundations, and craneage excluded.',
      warranty: '12 months from commissioning or 18 months from delivery.',
    },
  },
  verificationHash: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  verifyUrl: 'https://ba-estimator.example.com/?verify=9f86d081884c7d65',
  generatedByName: 'A. Al-Mansoor',
  generatedAtIso: '2026-11-28T13:55:00.000Z',
};

function buildSampleDtos(): { salesDto: SalesQuotationDTO; adminDto: AdminQuotationDTO } {
  const tech = runTechnicalCalculations(SAMPLE_INPUTS, DEFAULT_ENGINEERING_CONFIG);
  const pricing = runPricingEngine({
    inputs: SAMPLE_INPUTS,
    tech,
    priceMaster: SAMPLE_PRICE_MASTER,
    quantityRules: SAMPLE_RULES,
    profile: DEFAULT_PRICING_PROFILE,
    exchangeRate: 1,
  });

  const payload = {
    id: 42,
    quoteNumber: 'SMSG-BA-2026-0042',
    revision: 0,
    quoteType: SAMPLE_INPUTS.quoteType,
    status: 'APPROVED',
    isLocked: true,
    clientName: SAMPLE_INPUTS.clientName,
    customerId: 1,
    rigVesselName: SAMPLE_INPUTS.rigVesselName,
    projectReference: SAMPLE_INPUTS.projectReference,
    location: SAMPLE_INPUTS.location,
    quoteDate: SAMPLE_INPUTS.quoteDate,
    preparedBy: SAMPLE_INPUTS.preparedBy,
    currency: SAMPLE_INPUTS.currency,
    validityDays: SAMPLE_INPUTS.validityDays,
    showUnitPriceOnPdf: true,
    inputs: SAMPLE_INPUTS,
    technicalResult: tech,
    pricingResult: pricing,
    createdAt: '2026-11-28T10:00:00.000Z',
    updatedAt: '2026-11-28T10:00:00.000Z',
  };

  return {
    salesDto: serializeQuotationForRole(payload, 'SALES_ENGINEER'),
    adminDto: serializeQuotationForRole(payload, 'SUPER_ADMIN') as AdminQuotationDTO,
  };
}

test('amountToWords formats currency totals accurately', () => {
  assert.equal(
    amountToWords(86366.15, 'USD'),
    'US Dollars Eighty Six Thousand Three Hundred Sixty Six and Fifteen Cents Only'
  );
  assert.equal(amountToWords(0, 'SAR'), 'Saudi Riyals Zero Only');
});

test('Server-side PDF generator builds valid Technical, Commercial, Combined, Internal Cost, Password-Locked PDFs and ZIP', async () => {
  const { salesDto, adminDto } = buildSampleDtos();

  const techPdf = await generateTechnicalSummaryPdf(salesDto, PDF_OPTIONS);
  assert.equal(techPdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(techPdf.length > 2500, 'Technical PDF should have substantial rendered content');

  const commPdf = await generateCommercialBoqPdf(salesDto, PDF_OPTIONS);
  assert.equal(commPdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(commPdf.length > 2500, 'Commercial PDF should have substantial rendered content');

  const combinedPdf = await generateCombinedCustomerPdf(salesDto, PDF_OPTIONS);
  assert.equal(combinedPdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(combinedPdf.length > techPdf.length, 'Combined PDF should contain both documents');

  const lockedPdf = await generateCommercialBoqPdf(salesDto, {
    ...PDF_OPTIONS,
    userPassword: 'AramcoReadOnly2026!',
  });
  assert.equal(lockedPdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(lockedPdf.toString('latin1').includes('/Encrypt'), 'Password-locked PDF must be encrypted');

  const internalPdf = await generateInternalCostSheetPdf(adminDto, PDF_OPTIONS);
  assert.equal(internalPdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(internalPdf.length > 2500, 'Internal Cost PDF should have substantial rendered content');

  const zipBuf = await generateQuotationZipBundle({
    quoteNumber: salesDto.quoteNumber,
    revision: salesDto.revision,
    technicalPdf: techPdf,
    commercialPdf: commPdf,
    internalCostPdf: internalPdf,
  });
  assert.equal(zipBuf.subarray(0, 2).toString('ascii'), 'PK');
  const loadedZip = await JSZip.loadAsync(zipBuf);
  const fileNames = Object.keys(loadedZip.files);
  assert.equal(fileNames.length, 3);
  assert.ok(fileNames.some((f) => f.endsWith('_Technical_Summary.pdf')));
  assert.ok(fileNames.some((f) => f.endsWith('_Commercial_Quotation.pdf')));
  assert.ok(fileNames.some((f) => f.endsWith('_CONFIDENTIAL_Internal_Cost_Sheet.pdf')));
});
