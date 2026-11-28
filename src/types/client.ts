import type { ProjectInputsForm } from '../lib/validation';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'PRICING_MANAGER'
  | 'SALES_ENGINEER'
  | 'VIEWER_APPROVER';

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  totpEnabled: boolean;
  authProvider?: 'LOCAL' | 'FIREBASE';
}

export interface AppBranding {
  companyName: string;
  companySubtitle: string;
  showUnitPriceDefault: boolean;
  currencies: string[];
}

export interface TechnicalSummaryDTO {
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

export interface InternalCostSheetDTO {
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
}

export interface QuotationDTO {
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
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string | null;
  inputs: ProjectInputsForm;
  technicalSummary: TechnicalSummaryDTO;
  commercialBoq: {
    currency: string;
    categories: CustomerCategoryDTO[];
    grandTotal: number;
  };
  internalCostSheet?: InternalCostSheetDTO;
}

export interface QuotationListItem {
  id: number;
  quoteNumber: string;
  revision: number;
  parentQuotationId?: number | null;
  quoteType: string;
  status: string;
  isLocked: boolean;
  clientName: string;
  rigVesselName: string;
  projectReference: string;
  location?: string;
  quoteDate: string;
  preparedBy: string;
  currency: string;
  activeTotalOutlets?: number;
  grandTotal: number;
  updatedAt: string;
}

export interface CustomerRecord {
  id: number;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  country: string;
}

export interface DashboardData {
  totalProjects: number;
  statusCounts: Record<string, number>;
  totalQuotedValueUsd: number | null;
  recentQuotations: QuotationListItem[];
}

export interface VerificationResult {
  verified: boolean;
  message?: string;
  companyName?: string;
  quoteNumber?: string;
  revision?: number;
  clientName?: string;
  rigVesselName?: string;
  docType?: string;
  status?: string;
  issuedAt?: string;
  issuedBy?: string;
  verificationHash?: string;
}

export type ActiveNavSection =
  | 'dashboard'
  | 'projects'
  | 'wizard'
  | 'quotation'
  | 'customers'
  | 'verify'
  | 'price-master'
  | 'engineering-rules'
  | 'users-audit'
  | 'settings';
