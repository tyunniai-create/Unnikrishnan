import { z } from 'zod';

const nonNegInt = z.coerce
  .number()
  .finite('Must be a valid number')
  .int('Must be a whole number')
  .min(0, 'Must be 0 or greater')
  .max(100000, 'Value exceeds safety limit');

export const lifeboatInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  side: z.enum(['PORT', 'STBD', 'FWD']),
  pobPerBoat: nonNegInt,
  quantity: nonNegInt,
});

export const projectInputsSchema = z.object({
  clientName: z.string().trim().min(1, 'Client name is required').max(150),
  customerId: z.number().int().positive().nullable().optional(),
  rigVesselName: z.string().trim().min(1, 'Rig / Vessel name is required').max(150),
  projectReference: z.string().trim().min(1, 'Project reference is required').max(100),
  location: z.string().trim().min(1, 'Location is required').max(150),
  quoteDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  preparedBy: z.string().trim().min(1, 'Prepared by is required').max(120),
  currency: z.enum(['USD', 'SAR', 'AED', 'INR']).default('USD'),
  validityDays: z.coerce.number().int().min(1).max(365).default(30),
  quoteType: z
    .enum(['FULL_SYSTEM', 'COMPRESSOR', 'SCBA_30MIN', 'ESCAPE_15MIN'])
    .default('FULL_SYSTEM'),
  // Step 2
  pob: nonNegInt,
  // Step 3
  portCrane: nonNegInt,
  stbdCrane: nonNegInt,
  fwdCrane: nonNegInt,
  // Step 4
  portMuster1Pob: nonNegInt,
  portMuster2Pob: nonNegInt,
  stbdMuster1Pob: nonNegInt,
  stbdMuster2Pob: nonNegInt,
  fwdMuster1Pob: nonNegInt,
  // Step 5
  lifeboats: z.array(lifeboatInputSchema).min(1).max(10),
  // Step 6
  portMusterManifolds: nonNegInt,
  stbdMusterManifolds: nonNegInt,
  fwdMusterManifolds: nonNegInt,
  // Step 7
  applyScheduleG: z.boolean().default(true),
  compressorType: z.enum(['ME-320E', 'ME-320D', 'ME-13-D']).default('ME-320E'),
  couplingBrand: z.enum(['DK-LOK', 'FOSTER', 'HANSEN', 'CEJN']).default('DK-LOK'),
  regulatorCabinetType: z.enum(['SS-316', 'GRP', 'NONE']).default('SS-316'),
  includeInstallationMaterials: z.boolean().default(true),
  showUnitPriceOnPdf: z.boolean().default(true),
  standaloneQuantities: z.record(z.string(), z.coerce.number().min(0).max(100000)).optional(),
});

export type ProjectInputsForm = z.infer<typeof projectInputsSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

export const bootstrapAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(10, 'Password must be at least 10 characters'),
});

export const totpVerifySchema = z.object({
  challengeToken: z.string().min(10),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit authenticator code'),
});

export const customerSchema = z.object({
  companyName: z.string().trim().min(2, 'Company name is required').max(150),
  contactName: z.string().trim().min(2, 'Contact person is required').max(120),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().max(50).default(''),
  address: z.string().trim().max(300).default(''),
  country: z.string().trim().max(80).default('Saudi Arabia'),
});

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(10),
  role: z.enum(['SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER', 'VIEWER_APPROVER']),
});

export const quantityOverrideSchema = z.object({
  partNo: z.string().trim().min(1).max(80),
  overrideQuantity: z.coerce.number().min(0).max(100000),
  overrideReason: z
    .string()
    .trim()
    .min(5, 'Please provide a concise justification (min 5 characters)')
    .max(300),
});

export const emailQuoteSchema = z.object({
  recipientEmail: z.string().trim().email('Valid recipient email is required'),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().max(2000).default(''),
  docType: z.enum(['TECHNICAL_SUMMARY', 'COMMERCIAL_BOQ', 'COMBINED_CUSTOMER', 'ZIP_BUNDLE']),
});

export function createDefaultProjectInputs(preparedBy = 'Estimation Engineer'): ProjectInputsForm {
  const today = new Date().toISOString().slice(0, 10);
  return {
    clientName: '',
    customerId: null,
    rigVesselName: '',
    projectReference: '',
    location: 'Arabian Gulf – Offshore',
    quoteDate: today,
    preparedBy,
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
    includeInstallationMaterials: true,
    showUnitPriceOnPdf: true,
    standaloneQuantities: {},
  };
}
