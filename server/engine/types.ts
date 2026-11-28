export type QuoteType = 'FULL_SYSTEM' | 'COMPRESSOR' | 'SCBA_30MIN' | 'ESCAPE_15MIN';
export type CompressorType = 'ME-320E' | 'ME-320D' | 'ME-13-D';
export type CouplingBrand = 'DK-LOK' | 'FOSTER' | 'HANSEN' | 'CEJN';
export type RegulatorCabinetType = 'SS-316' | 'GRP' | 'NONE';
export type UserRole =
  | 'SUPER_ADMIN'
  | 'PRICING_MANAGER'
  | 'SALES_ENGINEER'
  | 'VIEWER_APPROVER';

export interface LifeboatInput {
  name: string;
  side: 'PORT' | 'STBD' | 'FWD';
  pobPerBoat: number;
  quantity: number;
}

export interface ProjectInputs {
  // Step 1: Project details
  clientName: string;
  customerId?: number | null;
  rigVesselName: string;
  projectReference: string;
  location: string;
  quoteDate: string;
  preparedBy: string;
  currency: string;
  validityDays: number;
  quoteType: QuoteType;
  // Step 2: Personnel
  pob: number;
  // Step 3: Cranes
  portCrane: number;
  stbdCrane: number;
  fwdCrane: number;
  // Step 4: Muster Stations (POB per station)
  portMuster1Pob: number;
  portMuster2Pob: number;
  stbdMuster1Pob: number;
  stbdMuster2Pob: number;
  fwdMuster1Pob: number;
  // Step 5: Lifeboats (5 rows)
  lifeboats: LifeboatInput[];
  // Step 6: Muster Station Manifolds (quantity per side)
  portMusterManifolds: number;
  stbdMusterManifolds: number;
  fwdMusterManifolds: number;
  // Step 7: Options
  applyScheduleG: boolean;
  compressorType: CompressorType;
  couplingBrand: CouplingBrand;
  regulatorCabinetType: RegulatorCabinetType;
  includeInstallationMaterials: boolean;
  showUnitPriceOnPdf: boolean;
  // Optional standalone line quantities (partNo -> qty)
  standaloneQuantities?: Record<string, number>;
}

export interface CommonManifoldConfigRow {
  id?: number;
  location: string;
  quantity: number;
  outletsPerManifold: number;
  craneLink: 'PORT' | 'STBD' | 'FWD' | null;
  isActive?: boolean;
}

export interface RegulatorConfigRow {
  id?: number;
  label: string;
  ruleType:
    | 'FIXED'
    | 'CRANE_SUM'
    | 'MUSTER_PORT'
    | 'MUSTER_STBD'
    | 'MUSTER_FWD'
    | 'LB_PORT'
    | 'LB_STBD'
    | 'LB_FWD'
    | 'MUSTER_PORT_G'
    | 'MUSTER_STBD_G'
    | 'MUSTER_FWD_G';
  noOfReg: number;
  quantity: number;
  isActive?: boolean;
}

export interface EngineeringConfig {
  airConsumptionLpm: number;
  durationMin: number;
  minPobBasis: number;
  cylCapacity300BarL: number;
  cylCapacity250BarL: number;
  roundUpCylinders: boolean;
  stdScba30WithComms: number;
  stdScba30WithoutComms: number;
  stdEscape15WithComms: number;
  stdEscape15WithoutComms: number;
  outletsPerMusterManifold: number;
  lifeboatOutletFactor: number;
  scheduleGPct: number;
  commonManifolds: CommonManifoldConfigRow[];
  regulatorRules: RegulatorConfigRow[];
}

export interface TechnicalCalculationResult {
  escapePob: number;
  escapePobScheduleG: number;
  stdScba30WithComms: number;
  stdScba30WithoutComms: number;
  stdEscape15WithComms: number;
  stdEscape15WithoutComms: number;
  lifeboatCapacities: {
    name: string;
    side: 'PORT' | 'STBD' | 'FWD';
    pobPerBoat: number;
    quantity: number;
    totalCapacity: number;
  }[];
  pobBasis: number;
  minPobApplied: boolean;
  totalAirL: number;
  cylinders300BarExact: number;
  cylinders300BarRounded: number;
  cylinders250BarExact: number;
  cylinders250BarRounded: number;
  commonManifoldBreakdown: {
    location: string;
    quantity: number;
    outletsPerManifold: number;
    totalOutlets: number;
  }[];
  commonOutlets: number;
  craneRegulators: number;
  regulatorBreakdown: {
    label: string;
    noOfReg: number;
    quantity: number;
    totalRegulators: number;
  }[];
  totalRegulators: number;
  musterOutletsPort: number;
  musterOutletsStbd: number;
  musterOutletsFwd: number;
  totalMusterOutlets: number;
  musterOutletsPortG: number;
  musterOutletsStbdG: number;
  musterOutletsFwdG: number;
  totalMusterOutletsG: number;
  lifeboatOutletsPort: number;
  lifeboatOutletsStbd: number;
  lifeboatOutletsFwd: number;
  totalLifeboatOutlets: number;
  totalOutletsExclG: number;
  totalOutletsInclG: number;
  activeTotalOutlets: number;
  scheduleGApplied: boolean;
  activeLifeboatCount: number;
}

export interface PriceMasterRecord {
  id: number;
  categoryCode: string;
  categoryName: string;
  categorySortOrder: number;
  quoteScope: string;
  partNo: string;
  description: string;
  unit: string;
  unitLandedCost: number;
  defaultMarkUpPct: number;
  optionGroup: string | null;
  optionValue: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface QuantityRuleRecord {
  itemPartNo: string;
  formulaKey: string;
  multiplier: number;
  fixedQuantity: number;
  notes: string;
  isActive: boolean;
}

export interface QuantityOverride {
  partNo: string;
  overrideQuantity: number;
  overrideReason: string;
}

export interface PricingProfileConfig {
  fullSystemLineMarkupPct: number;
  fullSystemFreightPct: number;
  fullSystemCustomsPct: number;
  fullSystemSasoPct: number;
  fullSystemOverallMarkupPct: number;
  standaloneFreightPct: number;
  standaloneCustomsPct: number;
  standaloneSasoPct: number;
  standaloneOverallMarkupPct: number;
}

export interface ComputedBoqLine {
  categoryCode: string;
  categoryName: string;
  categorySortOrder: number;
  partNo: string;
  description: string;
  unit: string;
  autoQuantity: number;
  overrideQuantity: number | null;
  overrideReason: string | null;
  finalQuantity: number;
  unitLandedCost: number;
  totalLandedCost: number;
  markUpPct: number;
  grossProfit: number;
  unitSellPrice: number;
  totalSellPrice: number;
  sortOrder: number;
}

export interface ComputedCategorySummary {
  categoryCode: string;
  categoryName: string;
  categorySortOrder: number;
  totalLandedCost: number;
  totalGrossProfit: number;
  totalSellPrice: number;
  marginPct: number;
  lines: ComputedBoqLine[];
}

export interface InternalPricingResult {
  quoteType: QuoteType;
  currency: string;
  exchangeRate: number;
  categories: ComputedCategorySummary[];
  lines: ComputedBoqLine[];
  // Server-only internal totals (NEVER leaked to Sales or Viewer DTOs!)
  subtotalLandedCost: number;
  subtotalGrossProfit: number;
  subtotalSellPrice: number;
  freightPct: number;
  freightAmount: number;
  customsPct: number;
  customsAmount: number;
  sasoPct: number;
  sasoAmount: number;
  landedWithFees: number;
  overallMarkupPct: number;
  overallMarkupAmount: number;
  grandTotalLandedCost: number;
  grandTotalGrossProfit: number;
  grandTotalSellPrice: number;
  overallMarginPct: number;
}
