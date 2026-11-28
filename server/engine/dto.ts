import type {
  ComputedBoqLine,
  InternalPricingResult,
  ProjectInputs,
  TechnicalCalculationResult,
  UserRole,
} from './types.ts';

export interface CustomerBoqLineDTO {
  partNo: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice?: number;
  totalPrice: number;
  hasOverride: boolean;
}

export interface CustomerCategoryDTO {
  categoryCode: string;
  categoryName: string;
  subtotal: number;
  lines: CustomerBoqLineDTO[];
}

export interface AdminBoqLineDTO extends CustomerBoqLineDTO {
  autoQuantity: number;
  overrideQuantity: number | null;
  overrideReason: string | null;
  unitLandedCost: number;
  totalLandedCost: number;
  markUpPct: number;
  grossProfit: number;
  marginPct: number;
}

export interface AdminCategoryDTO {
  categoryCode: string;
  categoryName: string;
  totalLandedCost: number;
  totalGrossProfit: number;
  subtotal: number;
  marginPct: number;
  lines: AdminBoqLineDTO[];
}

export interface TechnicalSummaryDTO {
  escapePob: number;
  escapePobScheduleG: number;
  stdScba30WithComms: number;
  stdScba30WithoutComms: number;
  stdEscape15WithComms: number;
  stdEscape15WithoutComms: number;
  lifeboatCapacities: TechnicalCalculationResult['lifeboatCapacities'];
  pobBasis: number;
  minPobApplied: boolean;
  totalAirL: number;
  cylinders300BarExact: number;
  cylinders300BarRounded: number;
  cylinders250BarExact: number;
  cylinders250BarRounded: number;
  commonOutlets: number;
  craneRegulators: number;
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
}

export interface SalesQuotationDTO {
  id?: number;
  quoteNumber: string;
  revision: number;
  parentQuotationId?: number | null;
  quoteType: string;
  status: string;
  isLocked: boolean;
  clientName: string;
  customerId?: number | null;
  rigVesselName: string;
  projectReference: string;
  location: string;
  quoteDate: string;
  preparedBy: string;
  currency: string;
  validityDays: number;
  showUnitPriceOnPdf: boolean;
  approvalNotes?: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  approvedAt?: string | Date | null;
  inputs: ProjectInputs;
  technicalSummary: TechnicalSummaryDTO;
  commercialBoq: {
    currency: string;
    categories: CustomerCategoryDTO[];
    grandTotal: number;
  };
}

export interface AdminQuotationDTO extends SalesQuotationDTO {
  internalCostSheet: {
    currency: string;
    exchangeRate: number;
    categories: AdminCategoryDTO[];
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
  };
}

export function isPrivilegedPricingRole(role: UserRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'PRICING_MANAGER';
}

/**
 * Strips all engineering formulas/breakdown constants and returns ONLY
 * customer/sales-permitted final technical results.
 */
export function serializeTechnicalSummary(
  tech: TechnicalCalculationResult
): TechnicalSummaryDTO {
  return {
    escapePob: tech.escapePob,
    escapePobScheduleG: tech.escapePobScheduleG,
    stdScba30WithComms: tech.stdScba30WithComms,
    stdScba30WithoutComms: tech.stdScba30WithoutComms,
    stdEscape15WithComms: tech.stdEscape15WithComms,
    stdEscape15WithoutComms: tech.stdEscape15WithoutComms,
    lifeboatCapacities: tech.lifeboatCapacities,
    pobBasis: tech.pobBasis,
    minPobApplied: tech.minPobApplied,
    totalAirL: tech.totalAirL,
    cylinders300BarExact: tech.cylinders300BarExact,
    cylinders300BarRounded: tech.cylinders300BarRounded,
    cylinders250BarExact: tech.cylinders250BarExact,
    cylinders250BarRounded: tech.cylinders250BarRounded,
    commonOutlets: tech.commonOutlets,
    craneRegulators: tech.craneRegulators,
    totalRegulators: tech.totalRegulators,
    musterOutletsPort: tech.musterOutletsPort,
    musterOutletsStbd: tech.musterOutletsStbd,
    musterOutletsFwd: tech.musterOutletsFwd,
    totalMusterOutlets: tech.totalMusterOutlets,
    musterOutletsPortG: tech.musterOutletsPortG,
    musterOutletsStbdG: tech.musterOutletsStbdG,
    musterOutletsFwdG: tech.musterOutletsFwdG,
    totalMusterOutletsG: tech.totalMusterOutletsG,
    lifeboatOutletsPort: tech.lifeboatOutletsPort,
    lifeboatOutletsStbd: tech.lifeboatOutletsStbd,
    lifeboatOutletsFwd: tech.lifeboatOutletsFwd,
    totalLifeboatOutlets: tech.totalLifeboatOutlets,
    totalOutletsExclG: tech.totalOutletsExclG,
    totalOutletsInclG: tech.totalOutletsInclG,
    activeTotalOutlets: tech.activeTotalOutlets,
    scheduleGApplied: tech.scheduleGApplied,
  };
}

/**
 * Role-specific API serializer.
 * CRITICAL SECURITY BOUNDARY:
 * - SALES_ENGINEER and VIEWER_APPROVER receive ONLY customer-safe commercial DTOs.
 * - Zero cost, mark-up %, gross profit, margin %, or internal pricing fields exist in output.
 * - Zero-quantity BOQ lines are omitted automatically from customer BOQ.
 */
export function serializeQuotationForRole(
  record: {
    id?: number;
    quoteNumber: string;
    revision: number;
    parentQuotationId?: number | null;
    quoteType: string;
    status: string;
    isLocked: boolean;
    clientName: string;
    customerId?: number | null;
    rigVesselName: string;
    projectReference: string;
    location: string;
    quoteDate: string;
    preparedBy: string;
    currency: string;
    validityDays: number;
    showUnitPriceOnPdf: boolean;
    approvalNotes?: string | null;
    createdAt?: string | Date;
    updatedAt?: string | Date;
    approvedAt?: string | Date | null;
    inputs: ProjectInputs;
    technicalResult: TechnicalCalculationResult;
    pricingResult: InternalPricingResult;
  },
  role: UserRole
): SalesQuotationDTO | AdminQuotationDTO {
  const showUnitPrice = record.showUnitPriceOnPdf;

  // Customer-safe commercial BOQ (zero-qty lines filtered out, zero cost/markup fields)
  const customerCategories: CustomerCategoryDTO[] = [];
  for (const cat of record.pricingResult.categories) {
    const nonZeroLines: CustomerBoqLineDTO[] = cat.lines
      .filter((l: ComputedBoqLine) => l.finalQuantity > 0)
      .map((l: ComputedBoqLine) => {
        const dto: CustomerBoqLineDTO = {
          partNo: l.partNo,
          description: l.description,
          unit: l.unit,
          quantity: l.finalQuantity,
          totalPrice: l.totalSellPrice,
          hasOverride: l.overrideQuantity !== null,
        };
        if (showUnitPrice) {
          dto.unitPrice = l.unitSellPrice;
        }
        return dto;
      });

    if (nonZeroLines.length > 0) {
      customerCategories.push({
        categoryCode: cat.categoryCode,
        categoryName: cat.categoryName,
        subtotal: cat.totalSellPrice,
        lines: nonZeroLines,
      });
    }
  }

  const baseDto: SalesQuotationDTO = {
    id: record.id,
    quoteNumber: record.quoteNumber,
    revision: record.revision,
    parentQuotationId: record.parentQuotationId ?? null,
    quoteType: record.quoteType,
    status: record.status,
    isLocked: record.isLocked,
    clientName: record.clientName,
    customerId: record.customerId ?? null,
    rigVesselName: record.rigVesselName,
    projectReference: record.projectReference,
    location: record.location,
    quoteDate: record.quoteDate,
    preparedBy: record.preparedBy,
    currency: record.currency,
    validityDays: record.validityDays,
    showUnitPriceOnPdf: record.showUnitPriceOnPdf,
    approvalNotes: record.approvalNotes ?? '',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    approvedAt: record.approvedAt ?? null,
    inputs: record.inputs,
    technicalSummary: serializeTechnicalSummary(record.technicalResult),
    commercialBoq: {
      currency: record.pricingResult.currency,
      categories: customerCategories,
      grandTotal: record.pricingResult.grandTotalSellPrice,
    },
  };

  if (!isPrivilegedPricingRole(role)) {
    return baseDto;
  }

  // Admin & Pricing Manager ONLY: attach internal cost & margin sheet DTO
  const adminCategories: AdminCategoryDTO[] = record.pricingResult.categories.map((cat) => ({
    categoryCode: cat.categoryCode,
    categoryName: cat.categoryName,
    totalLandedCost: cat.totalLandedCost,
    totalGrossProfit: cat.totalGrossProfit,
    subtotal: cat.totalSellPrice,
    marginPct: cat.marginPct,
    lines: cat.lines.map((l) => ({
      partNo: l.partNo,
      description: l.description,
      unit: l.unit,
      quantity: l.finalQuantity,
      unitPrice: l.unitSellPrice,
      totalPrice: l.totalSellPrice,
      hasOverride: l.overrideQuantity !== null,
      autoQuantity: l.autoQuantity,
      overrideQuantity: l.overrideQuantity,
      overrideReason: l.overrideReason,
      unitLandedCost: l.unitLandedCost,
      totalLandedCost: l.totalLandedCost,
      markUpPct: l.markUpPct,
      grossProfit: l.grossProfit,
      marginPct:
        l.totalSellPrice > 0
          ? Math.round(((l.grossProfit / l.totalSellPrice) * 100 + Number.EPSILON) * 100) / 100
          : 0,
    })),
  }));

  return {
    ...baseDto,
    internalCostSheet: {
      currency: record.pricingResult.currency,
      exchangeRate: record.pricingResult.exchangeRate,
      categories: adminCategories,
      subtotalLandedCost: record.pricingResult.subtotalLandedCost,
      subtotalGrossProfit: record.pricingResult.subtotalGrossProfit,
      subtotalSellPrice: record.pricingResult.subtotalSellPrice,
      freightPct: record.pricingResult.freightPct,
      freightAmount: record.pricingResult.freightAmount,
      customsPct: record.pricingResult.customsPct,
      customsAmount: record.pricingResult.customsAmount,
      sasoPct: record.pricingResult.sasoPct,
      sasoAmount: record.pricingResult.sasoAmount,
      landedWithFees: record.pricingResult.landedWithFees,
      overallMarkupPct: record.pricingResult.overallMarkupPct,
      overallMarkupAmount: record.pricingResult.overallMarkupAmount,
      grandTotalLandedCost: record.pricingResult.grandTotalLandedCost,
      grandTotalGrossProfit: record.pricingResult.grandTotalGrossProfit,
      grandTotalSellPrice: record.pricingResult.grandTotalSellPrice,
      overallMarginPct: record.pricingResult.overallMarginPct,
    },
  };
}
