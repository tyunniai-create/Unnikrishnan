import crypto from 'node:crypto';
import express, { type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../src/middleware/auth.ts';
import {
  customerSchema,
  emailQuoteSchema,
  projectInputsSchema,
  quantityOverrideSchema,
} from '../../src/lib/validation.ts';
import {
  DEFAULT_COMMON_MANIFOLDS,
  DEFAULT_ENGINEERING_CONFIG,
  DEFAULT_REGULATOR_RULES,
  runTechnicalCalculations,
} from '../engine/calculations.ts';
import {
  isPrivilegedPricingRole,
  serializeQuotationForRole,
  type AdminQuotationDTO,
  type SalesQuotationDTO,
} from '../engine/dto.ts';
import { DEFAULT_PRICING_PROFILE, runPricingEngine } from '../engine/pricing.ts';
import type {
  CommonManifoldConfigRow,
  EngineeringConfig,
  InternalPricingResult,
  PriceMasterRecord,
  PricingProfileConfig,
  ProjectInputs,
  QuantityOverride,
  QuantityRuleRecord,
  RegulatorConfigRow,
  TechnicalCalculationResult,
  UserRole,
} from '../engine/types.ts';
import { SEED_CATEGORIES, SEED_CUSTOMERS, SEED_ITEMS } from '../db/seed.ts';
import {
  generateCombinedCustomerPdf,
  generateCommercialBoqPdf,
  generateInternalCostSheetPdf,
  generateQuotationZipBundle,
  generateTechnicalSummaryPdf,
  type BrandingSettings,
} from '../pdf/generator.ts';
import { sha256Hex } from '../security/crypto.ts';
import { getClientIp } from '../services/audit.ts';
import { sendQuotationEmail } from '../services/mailer.ts';

interface MemCustomer {
  id: number;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  country: string;
}

interface MemCategory {
  id: number;
  code: string;
  name: string;
  quoteScope: string;
  sortOrder: number;
}

interface MemPriceItem {
  id: number;
  categoryId: number;
  partNo: string;
  description: string;
  unit: string;
  unitLandedCost: number;
  defaultMarkUpPct: number;
  optionGroup: string | null;
  optionValue: string | null;
  effectiveDate: string;
  isActive: boolean;
  sortOrder: number;
}

interface MemPriceHistory {
  id: number;
  priceItemId: number;
  oldLandedCost: number;
  newLandedCost: number;
  oldMarkUpPct: number;
  newMarkUpPct: number;
  effectiveDate: string;
  reason: string;
  changedByEmail: string;
  createdAt: string;
}

interface MemQuotation {
  id: number;
  quoteNumber: string;
  revision: number;
  parentQuotationId: number | null;
  quoteType: ProjectInputs['quoteType'];
  status: string;
  isLocked: boolean;
  clientName: string;
  customerId: number | null;
  rigVesselName: string;
  projectReference: string;
  location: string;
  quoteDate: string;
  preparedBy: string;
  currency: string;
  validityDays: number;
  showUnitPriceOnPdf: boolean;
  approvalNotes: string | null;
  approvedAt: string | null;
  inputs: ProjectInputs;
  overrides: QuantityOverride[];
  technicalResult: TechnicalCalculationResult;
  pricingResult: InternalPricingResult;
  createdAt: string;
  updatedAt: string;
}

interface MemPdfRecord {
  id: number;
  quotationId: number;
  docType: string;
  verificationHash: string;
  generatedByEmail: string;
  createdAt: string;
}

interface MemUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  totpEnabled: boolean;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
}

interface MemAuditLog {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValueJson: unknown;
  newValueJson: unknown;
  ipAddress: string;
  createdAt: string;
}

// ============================================================================
// Server-side in-memory store (used automatically when Cloud SQL proxy is
// unavailable in local preview sandboxes; zero pricing IP ever sent to client)
// ============================================================================

const settings = {
  companyName: 'SERVEGAS',
  companySubtitle: 'BREATHING AIR CASCADE SYSTEM – SAUDI ARAMCO SPECIFICATION',
  companyAddress: 'Al-Khobar / Dammam Marine Industrial Park, Kingdom of Saudi Arabia',
  companyPhone: '+966 13 882 4000',
  companyEmail: 'sales@servegas.com',
  quoteNumberPrefix: 'SG-BA',
  showUnitPriceDefault: true,
  airConsumptionLpm: DEFAULT_ENGINEERING_CONFIG.airConsumptionLpm,
  durationMin: DEFAULT_ENGINEERING_CONFIG.durationMin,
  minPobBasis: DEFAULT_ENGINEERING_CONFIG.minPobBasis,
  cylCapacity300BarL: DEFAULT_ENGINEERING_CONFIG.cylCapacity300BarL,
  cylCapacity250BarL: DEFAULT_ENGINEERING_CONFIG.cylCapacity250BarL,
  roundUpCylinders: DEFAULT_ENGINEERING_CONFIG.roundUpCylinders,
  stdScba30WithComms: DEFAULT_ENGINEERING_CONFIG.stdScba30WithComms,
  stdScba30WithoutComms: DEFAULT_ENGINEERING_CONFIG.stdScba30WithoutComms,
  stdEscape15WithComms: DEFAULT_ENGINEERING_CONFIG.stdEscape15WithComms,
  stdEscape15WithoutComms: DEFAULT_ENGINEERING_CONFIG.stdEscape15WithoutComms,
  outletsPerMusterManifold: DEFAULT_ENGINEERING_CONFIG.outletsPerMusterManifold,
  lifeboatOutletFactor: DEFAULT_ENGINEERING_CONFIG.lifeboatOutletFactor,
  scheduleGPct: DEFAULT_ENGINEERING_CONFIG.scheduleGPct,
  fullSystemLineMarkupPct: DEFAULT_PRICING_PROFILE.fullSystemLineMarkupPct,
  fullSystemFreightPct: DEFAULT_PRICING_PROFILE.fullSystemFreightPct,
  fullSystemCustomsPct: DEFAULT_PRICING_PROFILE.fullSystemCustomsPct,
  fullSystemSasoPct: DEFAULT_PRICING_PROFILE.fullSystemSasoPct,
  fullSystemOverallMarkupPct: DEFAULT_PRICING_PROFILE.fullSystemOverallMarkupPct,
  standaloneFreightPct: DEFAULT_PRICING_PROFILE.standaloneFreightPct,
  standaloneCustomsPct: DEFAULT_PRICING_PROFILE.standaloneCustomsPct,
  standaloneSasoPct: DEFAULT_PRICING_PROFILE.standaloneSasoPct,
  standaloneOverallMarkupPct: DEFAULT_PRICING_PROFILE.standaloneOverallMarkupPct,
  currencyRatesJson: { USD: 1, SAR: 3.75, AED: 3.6725, INR: 84.0 } as Record<string, number>,
  termsTemplatesJson: {
    validity: 'This quotation is valid for 30 calendar days from the date of issue.',
    delivery: 'Ex-Works / CIF Dammam Port: 12–14 weeks from receipt of firm Purchase Order.',
    payment: '30% advance with PO, 60% against shipping documents, 10% upon commissioning.',
    exclusions: 'Offshore craneage, civil foundations, rig hot-work permits, and local taxes excluded.',
    warranty: '12 months from commissioning or 18 months from delivery, whichever occurs first.',
  },
};

const commonManifolds: (CommonManifoldConfigRow & { id: number; sortOrder: number })[] =
  DEFAULT_COMMON_MANIFOLDS.map((m, idx) => ({
    ...m,
    id: idx + 1,
    sortOrder: idx + 1,
  }));

const regulatorRulesList: (RegulatorConfigRow & { id: number; sortOrder: number })[] =
  DEFAULT_REGULATOR_RULES.map((r, idx) => ({
    ...r,
    id: idx + 1,
    sortOrder: idx + 1,
  }));

const categories: MemCategory[] = SEED_CATEGORIES.map((c, idx) => ({
  id: idx + 1,
  code: c.code,
  name: c.name,
  quoteScope: c.quoteScope,
  sortOrder: c.sortOrder,
}));

const catIdByCode = new Map(categories.map((c) => [c.code, c.id]));

const priceItemsList: MemPriceItem[] = SEED_ITEMS.map((item, idx) => ({
  id: idx + 1,
  categoryId: catIdByCode.get(item.categoryCode) || 1,
  partNo: item.partNo,
  description: item.description,
  unit: item.unit,
  unitLandedCost: item.unitLandedCost,
  defaultMarkUpPct: item.defaultMarkUpPct,
  optionGroup: item.optionGroup ?? null,
  optionValue: item.optionValue ?? null,
  effectiveDate: '2017-01-01',
  isActive: true,
  sortOrder: item.sortOrder,
}));

const quantityRulesList: QuantityRuleRecord[] = SEED_ITEMS.map((item) => ({
  itemPartNo: item.partNo,
  formulaKey: item.rule.formulaKey,
  multiplier: item.rule.multiplier ?? 1,
  fixedQuantity: item.rule.fixedQuantity ?? 0,
  notes: item.rule.notes ?? '',
  isActive: true,
}));

const priceHistoryList: MemPriceHistory[] = [];
const customersList: MemCustomer[] = SEED_CUSTOMERS.map((c, idx) => ({
  id: idx + 1,
  ...c,
}));

const usersList: MemUser[] = [
  {
    id: 1,
    email: 'admin@servegas.com',
    fullName: 'Chief Estimation Admin',
    role: 'SUPER_ADMIN',
    totpEnabled: false,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: new Date().toISOString(),
  },
  {
    id: 2,
    email: 'pricing@servegas.com',
    fullName: 'Commercial Pricing Manager',
    role: 'PRICING_MANAGER',
    totpEnabled: false,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: null,
  },
  {
    id: 3,
    email: 'estimation@servegas.com',
    fullName: 'Senior Estimation Engineer',
    role: 'SALES_ENGINEER',
    totpEnabled: false,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: null,
  },
  {
    id: 4,
    email: 'approvals@servegas.com',
    fullName: 'Commercial Approver',
    role: 'VIEWER_APPROVER',
    totpEnabled: false,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: null,
  },
];

const quotationsList: MemQuotation[] = [];
const pdfDocumentsList: MemPdfRecord[] = [];
const auditLogsList: MemAuditLog[] = [];

let nextCustomerId = customersList.length + 1;
let nextPriceItemId = priceItemsList.length + 1;
let nextPriceHistoryId = 1;
let nextManifoldId = commonManifolds.length + 1;
let nextUserId = usersList.length + 1;
let nextQuotationId = 1;
let nextPdfId = 1;
let nextAuditId = 1;

function logAudit(entry: {
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string;
}) {
  auditLogsList.unshift({
    id: nextAuditId++,
    actorEmail: entry.actorEmail,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId || '',
    oldValueJson: entry.oldValue ?? null,
    newValueJson: entry.newValue ?? null,
    ipAddress: entry.ipAddress || 'workspace',
    createdAt: new Date().toISOString(),
  });
}

function getEngineContext() {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const engineeringConfig: EngineeringConfig = {
    airConsumptionLpm: settings.airConsumptionLpm,
    durationMin: settings.durationMin,
    minPobBasis: settings.minPobBasis,
    cylCapacity300BarL: settings.cylCapacity300BarL,
    cylCapacity250BarL: settings.cylCapacity250BarL,
    roundUpCylinders: settings.roundUpCylinders,
    stdScba30WithComms: settings.stdScba30WithComms,
    stdScba30WithoutComms: settings.stdScba30WithoutComms,
    stdEscape15WithComms: settings.stdEscape15WithComms,
    stdEscape15WithoutComms: settings.stdEscape15WithoutComms,
    outletsPerMusterManifold: settings.outletsPerMusterManifold,
    lifeboatOutletFactor: settings.lifeboatOutletFactor,
    scheduleGPct: settings.scheduleGPct,
    commonManifolds,
    regulatorRules: regulatorRulesList,
  };
  const pricingProfile: PricingProfileConfig = {
    fullSystemLineMarkupPct: settings.fullSystemLineMarkupPct,
    fullSystemFreightPct: settings.fullSystemFreightPct,
    fullSystemCustomsPct: settings.fullSystemCustomsPct,
    fullSystemSasoPct: settings.fullSystemSasoPct,
    fullSystemOverallMarkupPct: settings.fullSystemOverallMarkupPct,
    standaloneFreightPct: settings.standaloneFreightPct,
    standaloneCustomsPct: settings.standaloneCustomsPct,
    standaloneSasoPct: settings.standaloneSasoPct,
    standaloneOverallMarkupPct: settings.standaloneOverallMarkupPct,
  };
  const priceMaster: PriceMasterRecord[] = priceItemsList
    .map((item) => {
      const cat = catMap.get(item.categoryId);
      if (!cat) return null;
      return {
        id: item.id,
        categoryCode: cat.code,
        categoryName: cat.name,
        categorySortOrder: cat.sortOrder,
        quoteScope: cat.quoteScope,
        partNo: item.partNo,
        description: item.description,
        unit: item.unit,
        unitLandedCost: item.unitLandedCost,
        defaultMarkUpPct: item.defaultMarkUpPct,
        optionGroup: item.optionGroup,
        optionValue: item.optionValue,
        sortOrder: item.sortOrder,
        isActive: item.isActive,
      };
    })
    .filter((x): x is PriceMasterRecord => x !== null);

  const branding: BrandingSettings = {
    companyName: settings.companyName,
    companySubtitle: settings.companySubtitle,
    companyAddress: settings.companyAddress,
    companyPhone: settings.companyPhone,
    companyEmail: settings.companyEmail,
    termsTemplates: settings.termsTemplatesJson,
  };

  return { engineeringConfig, pricingProfile, priceMaster, quantityRules: quantityRulesList, branding };
}

function getAppBranding() {
  return {
    companyName: settings.companyName,
    companySubtitle: settings.companySubtitle,
    showUnitPriceDefault: settings.showUnitPriceDefault,
    currencies: Object.keys(settings.currencyRatesJson),
  };
}

function createQuotationRecord(
  inputs: ProjectInputs,
  opts?: { quoteNumber?: string; revision?: number; parentQuotationId?: number | null; status?: string; isLocked?: boolean }
): MemQuotation {
  const ctx = getEngineContext();
  const exchangeRate = settings.currencyRatesJson[inputs.currency] ?? 1;
  const tech = runTechnicalCalculations(inputs, ctx.engineeringConfig);
  const pricing = runPricingEngine({
    inputs,
    tech,
    priceMaster: ctx.priceMaster,
    quantityRules: ctx.quantityRules,
    profile: ctx.pricingProfile,
    exchangeRate,
  });

  const id = nextQuotationId++;
  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const quoteNumber =
    opts?.quoteNumber || `${settings.quoteNumberPrefix}-${year}-${String(id).padStart(4, '0')}`;

  const q: MemQuotation = {
    id,
    quoteNumber,
    revision: opts?.revision ?? 0,
    parentQuotationId: opts?.parentQuotationId ?? null,
    quoteType: inputs.quoteType,
    status: opts?.status || 'DRAFT',
    isLocked: opts?.isLocked ?? false,
    clientName: inputs.clientName,
    customerId: inputs.customerId ?? null,
    rigVesselName: inputs.rigVesselName,
    projectReference: inputs.projectReference,
    location: inputs.location,
    quoteDate: inputs.quoteDate,
    preparedBy: inputs.preparedBy,
    currency: inputs.currency,
    validityDays: inputs.validityDays,
    showUnitPriceOnPdf: inputs.showUnitPriceOnPdf,
    approvalNotes: null,
    approvedAt: null,
    inputs,
    overrides: [],
    technicalResult: tech,
    pricingResult: pricing,
    createdAt: now,
    updatedAt: now,
  };
  quotationsList.unshift(q);
  return q;
}

// Seed the Aramco 108-POB Jack-Up Rig reference benchmark project on startup
const initialBenchmark = createQuotationRecord(
  {
    clientName: 'Saudi Aramco Offshore Operations',
    customerId: 1,
    rigVesselName: 'Jack-Up Rig ARB-108',
    projectReference: 'ARAMCO-BA-2026-001',
    location: 'Safaniya Field, Arabian Gulf',
    quoteDate: new Date().toISOString().slice(0, 10),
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
  },
  { status: 'APPROVED', isLocked: true }
);
logAudit({
  actorEmail: 'admin@servegas.com',
  actorRole: 'SUPER_ADMIN',
  action: 'QUOTATION_CREATED',
  entityType: 'QUOTATION',
  entityId: String(initialBenchmark.id),
  newValue: { quoteNumber: initialBenchmark.quoteNumber, pob: 108, status: 'APPROVED' },
});

function toDto(q: MemQuotation, role: UserRole) {
  return serializeQuotationForRole(
    {
      id: q.id,
      quoteNumber: q.quoteNumber,
      revision: q.revision,
      parentQuotationId: q.parentQuotationId,
      quoteType: q.quoteType,
      status: q.status,
      isLocked: q.isLocked,
      clientName: q.clientName,
      customerId: q.customerId,
      rigVesselName: q.rigVesselName,
      projectReference: q.projectReference,
      location: q.location,
      quoteDate: q.quoteDate,
      preparedBy: q.preparedBy,
      currency: q.currency,
      validityDays: q.validityDays,
      showUnitPriceOnPdf: q.showUnitPriceOnPdf,
      approvalNotes: q.approvalNotes,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      approvedAt: q.approvedAt,
      inputs: q.inputs,
      technicalResult: q.technicalResult,
      pricingResult: q.pricingResult,
    },
    role
  );
}

function toListItem(q: MemQuotation) {
  return {
    id: q.id,
    quoteNumber: q.quoteNumber,
    revision: q.revision,
    parentQuotationId: q.parentQuotationId,
    quoteType: q.quoteType,
    status: q.status,
    isLocked: q.isLocked,
    clientName: q.clientName,
    rigVesselName: q.rigVesselName,
    projectReference: q.projectReference,
    location: q.location,
    quoteDate: q.quoteDate,
    preparedBy: q.preparedBy,
    currency: q.currency,
    activeTotalOutlets: q.technicalResult.activeTotalOutlets,
    grandTotal: q.pricingResult.grandTotalSellPrice,
    updatedAt: q.updatedAt,
  };
}

export const memoryApiRouter = express.Router();

// Auth & status
memoryApiRouter.get('/auth/status', (_req, res) => {
  res.json({
    requiresFirstRunBootstrap: false,
    authRequired: false,
    companyName: settings.companyName,
    companySubtitle: settings.companySubtitle,
  });
});

memoryApiRouter.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({
    user: req.authUser,
    branding: getAppBranding(),
  });
});

memoryApiRouter.post('/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

// Public PDF Hash Verification
memoryApiRouter.get('/verify/:hash', (req, res) => {
  const hash = String(req.params.hash || '').trim().toLowerCase();
  const doc = pdfDocumentsList.find(
    (p) => p.verificationHash.toLowerCase() === hash || p.verificationHash.toLowerCase().startsWith(hash)
  );
  if (!doc) {
    return res.status(404).json({
      verified: false,
      message: 'Document hash not found in issued quotation registry.',
    });
  }
  const q = quotationsList.find((item) => item.id === doc.quotationId);
  return res.json({
    verified: true,
    companyName: settings.companyName,
    quoteNumber: q?.quoteNumber || 'UNKNOWN',
    revision: q?.revision ?? 0,
    clientName: q?.clientName || '',
    rigVesselName: q?.rigVesselName || '',
    docType: doc.docType,
    status: q?.status || 'ISSUED',
    issuedAt: doc.createdAt,
    issuedBy: doc.generatedByEmail,
    verificationHash: doc.verificationHash,
  });
});

// Dashboard
memoryApiRouter.get('/dashboard', requireAuth, (req: AuthRequest, res) => {
  const statusCounts: Record<string, number> = {
    DRAFT: 0,
    SUBMITTED: 0,
    APPROVED: 0,
    WON: 0,
    REJECTED: 0,
    LOST: 0,
  };
  let totalQuotedValueUsd = 0;
  for (const q of quotationsList) {
    statusCounts[q.status] = (statusCounts[q.status] || 0) + 1;
    const rate = settings.currencyRatesJson[q.currency] || 1;
    totalQuotedValueUsd += q.pricingResult.grandTotalSellPrice / rate;
  }

  res.json({
    totalProjects: quotationsList.length,
    statusCounts,
    totalQuotedValueUsd: isPrivilegedPricingRole(req.authUser!.role)
      ? Math.round(totalQuotedValueUsd * 100) / 100
      : null,
    recentQuotations: quotationsList.slice(0, 10).map(toListItem),
  });
});

// Standalone options catalog (zero cost/markup exposed)
memoryApiRouter.get('/catalog/standalone-options/:quoteType', requireAuth, (req, res) => {
  const quoteType = String(req.params.quoteType || '');
  const scopeMap: Record<string, string> = {
    COMPRESSOR: 'COMPRESSOR',
    SCBA_30MIN: 'SCBA_30MIN',
    ESCAPE_15MIN: 'ESCAPE_15MIN',
  };
  const scope = scopeMap[quoteType];
  if (!scope) return res.json({ items: [] });

  const catIds = new Set(categories.filter((c) => c.quoteScope === scope).map((c) => c.id));
  const ruleMap = new Map(quantityRulesList.map((r) => [r.itemPartNo, r]));
  const items = priceItemsList
    .filter((i) => i.isActive && catIds.has(i.categoryId))
    .map((i) => ({
      partNo: i.partNo,
      description: i.description,
      unit: i.unit,
      defaultQty: ruleMap.get(i.partNo)?.fixedQuantity ?? 0,
    }));
  res.json({ items });
});

// Live server calculation preview
memoryApiRouter.post('/calculate/preview', requireAuth, (req: AuthRequest, res) => {
  const parsed = projectInputsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid project input values.',
      issues: parsed.error.issues,
    });
  }
  const inputs = parsed.data as ProjectInputs;
  const ctx = getEngineContext();
  const exchangeRate = settings.currencyRatesJson[inputs.currency] ?? 1;
  const tech = runTechnicalCalculations(inputs, ctx.engineeringConfig);
  const pricing = runPricingEngine({
    inputs,
    tech,
    priceMaster: ctx.priceMaster,
    quantityRules: ctx.quantityRules,
    profile: ctx.pricingProfile,
    exchangeRate,
  });

  const dto = serializeQuotationForRole(
    {
      quoteNumber: 'PREVIEW',
      revision: 0,
      quoteType: inputs.quoteType,
      status: 'DRAFT',
      isLocked: false,
      clientName: inputs.clientName,
      customerId: inputs.customerId,
      rigVesselName: inputs.rigVesselName,
      projectReference: inputs.projectReference,
      location: inputs.location,
      quoteDate: inputs.quoteDate,
      preparedBy: inputs.preparedBy,
      currency: inputs.currency,
      validityDays: inputs.validityDays,
      showUnitPriceOnPdf: inputs.showUnitPriceOnPdf,
      inputs,
      technicalResult: tech,
      pricingResult: pricing,
    },
    req.authUser!.role
  );
  return res.json(dto);
});

// Quotations CRUD
memoryApiRouter.get('/quotations', requireAuth, (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || '').trim().toUpperCase();
  const filtered = quotationsList.filter((q) => {
    if (status && status !== 'ALL' && q.status !== status) return false;
    if (search) {
      const hay = `${q.quoteNumber} ${q.clientName} ${q.rigVesselName} ${q.projectReference}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
  res.json({ quotations: filtered.map(toListItem) });
});

memoryApiRouter.post(
  '/quotations',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  (req: AuthRequest, res) => {
    const parsed = projectInputsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid project input values.',
      });
    }
    const created = createQuotationRecord(parsed.data as ProjectInputs);
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'QUOTATION_CREATED',
      entityType: 'QUOTATION',
      entityId: String(created.id),
      newValue: { quoteNumber: created.quoteNumber, pob: created.inputs.pob },
      ipAddress: getClientIp(req),
    });
    res.status(201).json(toDto(created, req.authUser!.role));
  }
);

memoryApiRouter.get('/quotations/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const q = quotationsList.find((item) => item.id === id);
  if (!q) return res.status(404).json({ error: 'Quotation not found.' });

  const revisions = quotationsList
    .filter((item) => item.quoteNumber === q.quoteNumber)
    .sort((a, b) => a.revision - b.revision)
    .map((r) => ({
      id: r.id,
      quoteNumber: r.quoteNumber,
      revision: r.revision,
      status: r.status,
      quoteDate: r.quoteDate,
    }));

  res.json({
    quotation: toDto(q, req.authUser!.role),
    revisions,
  });
});

memoryApiRouter.put(
  '/quotations/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const q = quotationsList.find((item) => item.id === id);
    if (!q) return res.status(404).json({ error: 'Quotation not found.' });
    if (q.isLocked) {
      return res.status(409).json({
        error: 'Approved quotations are locked. Create a new revision instead.',
      });
    }
    const parsed = projectInputsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid project input values.',
      });
    }
    const inputs = parsed.data as ProjectInputs;
    const ctx = getEngineContext();
    const exchangeRate = settings.currencyRatesJson[inputs.currency] ?? 1;
    q.inputs = inputs;
    q.clientName = inputs.clientName;
    q.customerId = inputs.customerId ?? null;
    q.rigVesselName = inputs.rigVesselName;
    q.projectReference = inputs.projectReference;
    q.location = inputs.location;
    q.quoteDate = inputs.quoteDate;
    q.preparedBy = inputs.preparedBy;
    q.currency = inputs.currency;
    q.validityDays = inputs.validityDays;
    q.showUnitPriceOnPdf = inputs.showUnitPriceOnPdf;
    q.technicalResult = runTechnicalCalculations(inputs, ctx.engineeringConfig);
    q.pricingResult = runPricingEngine({
      inputs,
      tech: q.technicalResult,
      priceMaster: ctx.priceMaster,
      quantityRules: ctx.quantityRules,
      profile: ctx.pricingProfile,
      exchangeRate,
      overrides: q.overrides,
    });
    q.updatedAt = new Date().toISOString();

    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'QUOTATION_UPDATED',
      entityType: 'QUOTATION',
      entityId: String(q.id),
      newValue: { quoteNumber: q.quoteNumber, pob: inputs.pob },
      ipAddress: getClientIp(req),
    });

    res.json(toDto(q, req.authUser!.role));
  }
);

memoryApiRouter.post(
  '/quotations/:id/revise',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const source = quotationsList.find((item) => item.id === id);
    if (!source) return res.status(404).json({ error: 'Quotation not found.' });

    const siblings = quotationsList.filter((item) => item.quoteNumber === source.quoteNumber);
    const maxRev = Math.max(...siblings.map((s) => s.revision));
    const cloned = createQuotationRecord(structuredClone(source.inputs), {
      quoteNumber: source.quoteNumber,
      revision: maxRev + 1,
      parentQuotationId: source.id,
      status: 'DRAFT',
      isLocked: false,
    });

    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'QUOTATION_REVISED',
      entityType: 'QUOTATION',
      entityId: String(cloned.id),
      newValue: { quoteNumber: cloned.quoteNumber, revision: cloned.revision },
      ipAddress: getClientIp(req),
    });

    res.status(201).json(toDto(cloned, req.authUser!.role));
  }
);

memoryApiRouter.get('/quotations/:id/compare/:otherId', requireAuth, (req: AuthRequest, res) => {
  const base = quotationsList.find((item) => item.id === Number(req.params.id));
  const comparison = quotationsList.find((item) => item.id === Number(req.params.otherId));
  if (!base || !comparison) {
    return res.status(404).json({ error: 'Quotation revision not found.' });
  }
  const baseDto = toDto(base, req.authUser!.role);
  const compDto = toDto(comparison, req.authUser!.role);
  res.json({
    base: baseDto,
    comparison: compDto,
    deltaGrandTotal:
      Math.round((compDto.commercialBoq.grandTotal - baseDto.commercialBoq.grandTotal) * 100) /
      100,
    deltaOutlets:
      compDto.technicalSummary.activeTotalOutlets - baseDto.technicalSummary.activeTotalOutlets,
  });
});

// Workflow actions
memoryApiRouter.post(
  '/quotations/:id/submit',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  (req: AuthRequest, res) => {
    const q = quotationsList.find((item) => item.id === Number(req.params.id));
    if (!q) return res.status(404).json({ error: 'Quotation not found.' });
    const oldStatus = q.status;
    q.status = 'SUBMITTED';
    q.updatedAt = new Date().toISOString();
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'QUOTATION_SUBMITTED',
      entityType: 'QUOTATION',
      entityId: String(q.id),
      oldValue: { status: oldStatus },
      newValue: { status: q.status },
      ipAddress: getClientIp(req),
    });
    res.json(toDto(q, req.authUser!.role));
  }
);

memoryApiRouter.post(
  '/quotations/:id/approve',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'VIEWER_APPROVER'),
  (req: AuthRequest, res) => {
    const q = quotationsList.find((item) => item.id === Number(req.params.id));
    if (!q) return res.status(404).json({ error: 'Quotation not found.' });
    const oldStatus = q.status;
    q.status = 'APPROVED';
    q.isLocked = true;
    q.approvalNotes = String(req.body?.notes || 'Approved');
    q.approvedAt = new Date().toISOString();
    q.updatedAt = q.approvedAt;
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'QUOTATION_APPROVED',
      entityType: 'QUOTATION',
      entityId: String(q.id),
      oldValue: { status: oldStatus },
      newValue: { status: q.status, notes: q.approvalNotes },
      ipAddress: getClientIp(req),
    });
    res.json(toDto(q, req.authUser!.role));
  }
);

memoryApiRouter.post(
  '/quotations/:id/reject',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'VIEWER_APPROVER'),
  (req: AuthRequest, res) => {
    const q = quotationsList.find((item) => item.id === Number(req.params.id));
    if (!q) return res.status(404).json({ error: 'Quotation not found.' });
    const oldStatus = q.status;
    q.status = 'REJECTED';
    q.isLocked = false;
    q.approvalNotes = String(req.body?.notes || 'Revision requested');
    q.updatedAt = new Date().toISOString();
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'QUOTATION_REJECTED',
      entityType: 'QUOTATION',
      entityId: String(q.id),
      oldValue: { status: oldStatus },
      newValue: { status: q.status, notes: q.approvalNotes },
      ipAddress: getClientIp(req),
    });
    res.json(toDto(q, req.authUser!.role));
  }
);

memoryApiRouter.post('/quotations/:id/status', requireAuth, (req: AuthRequest, res) => {
  const q = quotationsList.find((item) => item.id === Number(req.params.id));
  if (!q) return res.status(404).json({ error: 'Quotation not found.' });
  const nextStatus = String(req.body?.status || '').toUpperCase();
  if (!['WON', 'LOST', 'DRAFT'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Unsupported status transition.' });
  }
  const oldStatus = q.status;
  q.status = nextStatus;
  if (nextStatus === 'DRAFT') q.isLocked = false;
  q.updatedAt = new Date().toISOString();
  logAudit({
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'QUOTATION_STATUS_CHANGED',
    entityType: 'QUOTATION',
    entityId: String(q.id),
    oldValue: { status: oldStatus },
    newValue: { status: q.status },
    ipAddress: getClientIp(req),
  });
  res.json(toDto(q, req.authUser!.role));
});

// Quantity Override (Admin / Pricing Manager only)
memoryApiRouter.patch(
  '/quotations/:id/override-qty',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (req: AuthRequest, res) => {
    const q = quotationsList.find((item) => item.id === Number(req.params.id));
    if (!q) return res.status(404).json({ error: 'Quotation not found.' });
    const parsed = quantityOverrideSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid override.' });
    }
    const { partNo, overrideQuantity, overrideReason } = parsed.data;
    const idx = q.overrides.findIndex((o) => o.partNo === partNo);
    if (idx >= 0) {
      q.overrides[idx] = { partNo, overrideQuantity, overrideReason };
    } else {
      q.overrides.push({ partNo, overrideQuantity, overrideReason });
    }

    const ctx = getEngineContext();
    const exchangeRate = settings.currencyRatesJson[q.currency] ?? 1;
    q.pricingResult = runPricingEngine({
      inputs: q.inputs,
      tech: q.technicalResult,
      priceMaster: ctx.priceMaster,
      quantityRules: ctx.quantityRules,
      profile: ctx.pricingProfile,
      exchangeRate,
      overrides: q.overrides,
    });
    q.updatedAt = new Date().toISOString();

    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'BOQ_QTY_OVERRIDE',
      entityType: 'QUOTATION',
      entityId: String(q.id),
      newValue: { partNo, overrideQuantity, overrideReason },
      ipAddress: getClientIp(req),
    });

    res.json(toDto(q, req.authUser!.role));
  }
);

// Server-side PDF & ZIP Generation
async function buildPdfArtifact(
  q: MemQuotation,
  docType: string,
  req: AuthRequest,
  userPassword?: string
): Promise<{ buffer: Buffer; filename: string; contentType: string; verificationHash: string }> {
  const ctx = getEngineContext();
  const nowIso = new Date().toISOString();
  const baseUrl =
    process.env.APP_URL || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
  const verificationHash = sha256Hex(
    `${q.quoteNumber}:${q.revision}:${docType}:${nowIso}:${crypto.randomBytes(8).toString('hex')}`
  );
  const verifyUrl = `${baseUrl}/?verify=${verificationHash}`;

  const options = {
    branding: ctx.branding,
    verificationHash,
    verifyUrl,
    generatedByName: req.authUser!.fullName,
    generatedAtIso: nowIso,
    userPassword: userPassword || undefined,
  };

  const salesDto = toDto(q, 'SALES_ENGINEER') as SalesQuotationDTO;
  const prefix = `${q.quoteNumber}_Rev${q.revision}`;
  let buffer: Buffer;
  let filename: string;
  let contentType = 'application/pdf';

  if (docType === 'technical' || docType === 'TECHNICAL_SUMMARY') {
    buffer = await generateTechnicalSummaryPdf(salesDto, options);
    filename = `${prefix}_Technical_Summary.pdf`;
  } else if (docType === 'commercial' || docType === 'COMMERCIAL_BOQ') {
    buffer = await generateCommercialBoqPdf(salesDto, options);
    filename = `${prefix}_Commercial_Quotation.pdf`;
  } else if (docType === 'combined' || docType === 'COMBINED_CUSTOMER') {
    buffer = await generateCombinedCustomerPdf(salesDto, options);
    filename = `${prefix}_Complete_Quotation.pdf`;
  } else if (docType === 'internal-cost' || docType === 'INTERNAL_COST_SHEET') {
    const adminDto = toDto(q, 'SUPER_ADMIN') as AdminQuotationDTO;
    buffer = await generateInternalCostSheetPdf(adminDto, options);
    filename = `${prefix}_CONFIDENTIAL_Internal_Cost_Sheet.pdf`;
  } else if (docType === 'zip' || docType === 'ZIP_BUNDLE') {
    const techPdf = await generateTechnicalSummaryPdf(salesDto, options);
    const commPdf = await generateCommercialBoqPdf(salesDto, options);
    const internalPdf = isPrivilegedPricingRole(req.authUser!.role)
      ? await generateInternalCostSheetPdf(toDto(q, 'SUPER_ADMIN') as AdminQuotationDTO, options)
      : undefined;
    buffer = await generateQuotationZipBundle({
      quoteNumber: q.quoteNumber,
      revision: q.revision,
      technicalPdf: techPdf,
      commercialPdf: commPdf,
      internalCostPdf: internalPdf,
    });
    filename = `${prefix}_Quotation_Package.zip`;
    contentType = 'application/zip';
  } else {
    throw new Error('Unsupported document type.');
  }

  pdfDocumentsList.unshift({
    id: nextPdfId++,
    quotationId: q.id,
    docType: docType.toUpperCase(),
    verificationHash,
    generatedByEmail: req.authUser!.email,
    createdAt: nowIso,
  });

  logAudit({
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'PDF_DOWNLOADED',
    entityType: 'PDF_DOCUMENT',
    entityId: `${q.quoteNumber}-Rev${q.revision}`,
    newValue: { docType, verificationHash },
    ipAddress: getClientIp(req),
  });

  return { buffer, filename, contentType, verificationHash };
}

memoryApiRouter.get('/quotations/:id/pdf/:docType', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const q = quotationsList.find((item) => item.id === Number(req.params.id));
    if (!q) return res.status(404).json({ error: 'Quotation not found.' });
    const docType = String(req.params.docType || '');

    if (
      (docType === 'internal-cost' || docType === 'INTERNAL_COST_SHEET') &&
      !isPrivilegedPricingRole(req.authUser!.role)
    ) {
      return res.status(403).json({
        error: 'Forbidden: Internal Cost Sheet is restricted to Super Admin and Pricing Manager.',
      });
    }

    const userPassword = typeof req.query.password === 'string' ? req.query.password : undefined;
    const artifact = await buildPdfArtifact(q, docType, req, userPassword);
    res.setHeader('Content-Type', artifact.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${artifact.filename}"`);
    res.setHeader('X-Verification-Hash', artifact.verificationHash);
    return res.send(artifact.buffer);
  } catch (err) {
    console.error('PDF generation failed:', err);
    return res.status(500).json({ error: 'Unable to generate PDF document.' });
  }
});

memoryApiRouter.post('/quotations/:id/email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = quotationsList.find((item) => item.id === Number(req.params.id));
    if (!q) return res.status(404).json({ error: 'Quotation not found.' });
    const parsed = emailQuoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email payload.' });
    }
    const artifact = await buildPdfArtifact(q, parsed.data.docType, req);
    const result = await sendQuotationEmail({
      to: parsed.data.recipientEmail,
      subject: parsed.data.subject,
      text: parsed.data.message,
      attachments: [
        {
          filename: artifact.filename,
          content: artifact.buffer,
          contentType: artifact.contentType,
        },
      ],
    });
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'QUOTATION_EMAILED',
      entityType: 'QUOTATION',
      entityId: String(q.id),
      newValue: { to: parsed.data.recipientEmail, docType: parsed.data.docType, delivered: result.delivered },
      ipAddress: getClientIp(req),
    });
    return res.json(result);
  } catch (err) {
    console.error('Email dispatch error:', err);
    return res.status(500).json({ error: 'Unable to send quotation email.' });
  }
});

// Customers
memoryApiRouter.get('/customers', requireAuth, (_req, res) => {
  res.json({ customers: customersList });
});

memoryApiRouter.post(
  '/customers',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  (req: AuthRequest, res) => {
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer.' });
    }
    const created: MemCustomer = { id: nextCustomerId++, ...parsed.data };
    customersList.unshift(created);
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'CUSTOMER_CREATED',
      entityType: 'CUSTOMER',
      entityId: String(created.id),
      newValue: created,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ customer: created });
  }
);

memoryApiRouter.put(
  '/customers/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  (req: AuthRequest, res) => {
    const cust = customersList.find((c) => c.id === Number(req.params.id));
    if (!cust) return res.status(404).json({ error: 'Customer not found.' });
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer.' });
    }
    Object.assign(cust, parsed.data);
    res.json({ customer: cust });
  }
);

memoryApiRouter.delete(
  '/customers/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (req: AuthRequest, res) => {
    const idx = customersList.findIndex((c) => c.id === Number(req.params.id));
    if (idx < 0) return res.status(404).json({ error: 'Customer not found.' });
    const [removed] = customersList.splice(idx, 1);
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'CUSTOMER_DELETED',
      entityType: 'CUSTOMER',
      entityId: String(removed.id),
      oldValue: removed,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  }
);

// Price Master (SUPER_ADMIN & PRICING_MANAGER only)
memoryApiRouter.get(
  '/price-master',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (_req, res) => {
    const items = priceItemsList.map((item) => ({
      ...item,
      unitSellingPrice:
        Math.round(Number(item.unitLandedCost) * (1 + Number(item.defaultMarkUpPct)) * 100) / 100,
    }));
    res.json({ categories, items });
  }
);

memoryApiRouter.post(
  '/price-master/items',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (req: AuthRequest, res) => {
    const { categoryId, partNo, description, unit = 'Nos', unitLandedCost, defaultMarkUpPct } =
      req.body || {};
    if (!partNo || !description) {
      return res.status(400).json({ error: 'Part No and Description are required.' });
    }
    const created: MemPriceItem = {
      id: nextPriceItemId++,
      categoryId: Number(categoryId) || 1,
      partNo: String(partNo).trim(),
      description: String(description).trim(),
      unit: String(unit || 'Nos'),
      unitLandedCost: Number(unitLandedCost) || 0,
      defaultMarkUpPct: Number(defaultMarkUpPct) || 0.3,
      optionGroup: null,
      optionValue: null,
      effectiveDate: new Date().toISOString().slice(0, 10),
      isActive: true,
      sortOrder: priceItemsList.length + 1,
    };
    priceItemsList.push(created);
    quantityRulesList.push({
      itemPartNo: created.partNo,
      formulaKey: 'FIXED',
      multiplier: 1,
      fixedQuantity: 0,
      notes: 'Manual SKU',
      isActive: true,
    });
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'PRICE_ITEM_CREATED',
      entityType: 'PRICE_ITEM',
      entityId: created.partNo,
      newValue: created,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ item: created });
  }
);

memoryApiRouter.put(
  '/price-master/items/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (req: AuthRequest, res) => {
    const item = priceItemsList.find((i) => i.id === Number(req.params.id));
    if (!item) return res.status(404).json({ error: 'Price item not found.' });
    const oldCost = item.unitLandedCost;
    const oldMk = item.defaultMarkUpPct;
    const newCost = Number(req.body?.unitLandedCost ?? oldCost);
    const newMk = Number(req.body?.defaultMarkUpPct ?? oldMk);
    const effectiveDate = String(req.body?.effectiveDate || new Date().toISOString().slice(0, 10));
    const reason = String(req.body?.reason || 'Price adjustment');

    item.unitLandedCost = newCost;
    item.defaultMarkUpPct = newMk;
    item.effectiveDate = effectiveDate;

    priceHistoryList.unshift({
      id: nextPriceHistoryId++,
      priceItemId: item.id,
      oldLandedCost: oldCost,
      newLandedCost: newCost,
      oldMarkUpPct: oldMk,
      newMarkUpPct: newMk,
      effectiveDate,
      reason,
      changedByEmail: req.authUser!.email,
      createdAt: new Date().toISOString(),
    });

    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'PRICE_UPDATED',
      entityType: 'PRICE_ITEM',
      entityId: item.partNo,
      oldValue: { unitLandedCost: oldCost, defaultMarkUpPct: oldMk },
      newValue: { unitLandedCost: newCost, defaultMarkUpPct: newMk, reason },
      ipAddress: getClientIp(req),
    });

    res.json({ item });
  }
);

memoryApiRouter.get(
  '/price-master/items/:id/history',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (req, res) => {
    const id = Number(req.params.id);
    res.json({ history: priceHistoryList.filter((h) => h.priceItemId === id) });
  }
);

memoryApiRouter.post(
  '/price-master/import-csv',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (req: AuthRequest, res) => {
    const csvText = String(req.body?.csvText || '');
    const effectiveDate = String(req.body?.effectiveDate || new Date().toISOString().slice(0, 10));
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let updatedCount = 0;
    for (const line of lines) {
      if (line.toLowerCase().startsWith('partno,')) continue;
      const [partNo, costStr, mkStr] = line.split(',').map((s) => s.trim());
      const item = priceItemsList.find((i) => i.partNo === partNo);
      if (!item) continue;
      const newCost = Number(costStr);
      const newMk = Number(mkStr);
      if (!Number.isFinite(newCost) || !Number.isFinite(newMk)) continue;
      priceHistoryList.unshift({
        id: nextPriceHistoryId++,
        priceItemId: item.id,
        oldLandedCost: item.unitLandedCost,
        newLandedCost: newCost,
        oldMarkUpPct: item.defaultMarkUpPct,
        newMarkUpPct: newMk,
        effectiveDate,
        reason: 'Bulk CSV import',
        changedByEmail: req.authUser!.email,
        createdAt: new Date().toISOString(),
      });
      item.unitLandedCost = newCost;
      item.defaultMarkUpPct = newMk;
      item.effectiveDate = effectiveDate;
      updatedCount++;
    }
    res.json({ updatedCount });
  }
);

// Admin Settings & Engineering Rules
memoryApiRouter.get(
  '/admin/settings',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (_req, res) => {
    res.json({
      settings,
      commonManifolds,
      regulatorRules: regulatorRulesList,
      quantityRules: quantityRulesList,
    });
  }
);

memoryApiRouter.put(
  '/admin/settings',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthRequest, res) => {
    const body = req.body || {};
    Object.assign(settings, body);
    logAudit({
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'SETTINGS_UPDATED',
      entityType: 'SYSTEM_SETTINGS',
      entityId: 'default',
      newValue: { companyName: settings.companyName, scheduleGPct: settings.scheduleGPct },
      ipAddress: getClientIp(req),
    });
    res.json({ settings });
  }
);

memoryApiRouter.post(
  '/admin/common-manifolds',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthRequest, res) => {
    const row = {
      id: nextManifoldId++,
      location: String(req.body?.location || 'New Location'),
      quantity: Number(req.body?.quantity ?? 1),
      outletsPerManifold: Number(req.body?.outletsPerManifold ?? 1),
      craneLink: null as CommonManifoldConfigRow['craneLink'],
      isActive: true,
      sortOrder: commonManifolds.length + 1,
    };
    commonManifolds.push(row);
    res.status(201).json({ manifold: row });
  }
);

memoryApiRouter.put(
  '/admin/common-manifolds/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req, res) => {
    const row = commonManifolds.find((m) => m.id === Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Manifold rule not found.' });
    Object.assign(row, req.body);
    res.json({ manifold: row });
  }
);

memoryApiRouter.delete(
  '/admin/common-manifolds/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req, res) => {
    const idx = commonManifolds.findIndex((m) => m.id === Number(req.params.id));
    if (idx < 0) return res.status(404).json({ error: 'Manifold rule not found.' });
    commonManifolds.splice(idx, 1);
    res.json({ ok: true });
  }
);

memoryApiRouter.put(
  '/admin/regulator-rules/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req, res) => {
    const row = regulatorRulesList.find((r) => r.id === Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Regulator rule not found.' });
    Object.assign(row, req.body);
    res.json({ rule: row });
  }
);

memoryApiRouter.put(
  '/admin/quantity-rules/:partNo',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  (req, res) => {
    const partNo = decodeURIComponent(String(req.params.partNo || ''));
    const row = quantityRulesList.find((r) => r.itemPartNo === partNo);
    if (!row) return res.status(404).json({ error: 'Quantity rule not found.' });
    Object.assign(row, req.body);
    res.json({ rule: row });
  }
);

// Users & Read-Only Audit Logs
memoryApiRouter.get('/admin/users', requireAuth, requireRoles('SUPER_ADMIN'), (_req, res) => {
  res.json({ users: usersList });
});

memoryApiRouter.post('/admin/users', requireAuth, requireRoles('SUPER_ADMIN'), (req: AuthRequest, res) => {
  const { fullName, email, role = 'SALES_ENGINEER' } = req.body || {};
  if (!fullName || !email) {
    return res.status(400).json({ error: 'Full name and email are required.' });
  }
  const created: MemUser = {
    id: nextUserId++,
    email: String(email).trim().toLowerCase(),
    fullName: String(fullName).trim(),
    role: role as UserRole,
    totpEnabled: false,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: null,
  };
  usersList.push(created);
  logAudit({
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'USER_CREATED',
    entityType: 'USER',
    entityId: String(created.id),
    newValue: { email: created.email, role: created.role },
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ user: created });
});

memoryApiRouter.put('/admin/users/:id', requireAuth, requireRoles('SUPER_ADMIN'), (req: AuthRequest, res) => {
  const u = usersList.find((item) => item.id === Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'User not found.' });
  if (req.body?.role) u.role = req.body.role;
  if (typeof req.body?.isActive === 'boolean') u.isActive = req.body.isActive;
  if (req.body?.unlock) {
    u.failedLoginAttempts = 0;
    u.lockedUntil = null;
  }
  logAudit({
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'USER_UPDATED',
    entityType: 'USER',
    entityId: String(u.id),
    newValue: { role: u.role, isActive: u.isActive },
    ipAddress: getClientIp(req),
  });
  res.json({ user: u });
});

memoryApiRouter.get('/admin/audit-logs', requireAuth, requireRoles('SUPER_ADMIN'), (req, res) => {
  const action = String(req.query.action || '').trim().toUpperCase();
  const filtered = action
    ? auditLogsList.filter((l) => l.action.toUpperCase().includes(action))
    : auditLogsList;
  res.json({ logs: filtered.slice(0, 200) });
});
