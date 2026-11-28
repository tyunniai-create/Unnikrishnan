import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Users & RBAC
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase UID or local UUID
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('SALES_ENGINEER'), // SUPER_ADMIN | PRICING_MANAGER | SALES_ENGINEER | VIEWER_APPROVER
  passwordHash: text('password_hash'), // scrypt salt:hash for email/password login
  totpSecret: text('totp_secret'), // AES-256-GCM encrypted base32 secret
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until'),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Active Sessions (for idle timeout & explicit revocation)
export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  lastActivityAt: timestamp('last_activity_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  revoked: boolean('revoked').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Customer Master
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull(),
  contactName: text('contact_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  country: text('country').notNull().default('Saudi Arabia'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Price Master Categories (19 categories across Full System + Material + Standalone)
export const priceCategories = pgTable('price_categories', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  quoteScope: text('quote_scope').notNull().default('BA_EQUIPMENT'), // BA_EQUIPMENT | MATERIAL | COMPRESSOR | SCBA_30MIN | ESCAPE_15MIN
  sortOrder: integer('sort_order').notNull().default(0),
});

// Price Master Items (Strictly Server-Side & Admin/Pricing Editable)
export const priceItems = pgTable('price_items', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => priceCategories.id, { onDelete: 'cascade' })
    .notNull(),
  partNo: text('part_no').notNull().unique(),
  description: text('description').notNull(),
  unit: text('unit').notNull().default('Nos'),
  unitLandedCost: doublePrecision('unit_landed_cost').notNull(),
  defaultMarkUpPct: doublePrecision('default_markup_pct').notNull().default(0.3),
  optionGroup: text('option_group'), // e.g. COMPRESSOR_TYPE | COUPLING_BRAND | CABINET_TYPE | HP_FILLING
  optionValue: text('option_value'), // e.g. ME-320E | DK-LOK | SS-316
  effectiveDate: text('effective_date').notNull().default('2017-01-01'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Price History Ledger
export const priceHistory = pgTable('price_history', {
  id: serial('id').primaryKey(),
  itemId: integer('item_id')
    .references(() => priceItems.id, { onDelete: 'cascade' })
    .notNull(),
  oldLandedCost: doublePrecision('old_landed_cost').notNull(),
  newLandedCost: doublePrecision('new_landed_cost').notNull(),
  oldMarkUpPct: doublePrecision('old_markup_pct').notNull(),
  newMarkUpPct: doublePrecision('new_markup_pct').notNull(),
  effectiveDate: text('effective_date').notNull(),
  reason: text('reason').notNull().default('Price Master Update'),
  changedByUserId: integer('changed_by_user_id').references(() => users.id),
  changedByEmail: text('changed_by_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Singleton System Settings & Engineering Constants
export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique().default('default'),
  companyName: text('company_name')
    .notNull()
    .default('SERVEGAS'),
  companySubtitle: text('company_subtitle')
    .notNull()
    .default('BREATHING AIR CASCADE SYSTEM – SAUDI ARAMCO SPECIFICATION'),
  companyAddress: text('company_address')
    .notNull()
    .default('Al-Khobar / Dammam Marine Industrial Park, Kingdom of Saudi Arabia'),
  companyPhone: text('company_phone').notNull().default('+966 13 882 4000'),
  companyEmail: text('company_email').notNull().default('sales@servegas.com'),
  quoteNumberPrefix: text('quote_number_prefix').notNull().default('SG-BA'),
  // Engineering Constants (Section 5.2)
  airConsumptionLpm: doublePrecision('air_consumption_lpm').notNull().default(100),
  durationMin: doublePrecision('duration_min').notNull().default(60),
  minPobBasis: integer('min_pob_basis').notNull().default(100),
  cylCapacity300BarL: doublePrecision('cyl_capacity_300bar_l').notNull().default(15000),
  cylCapacity250BarL: doublePrecision('cyl_capacity_250bar_l').notNull().default(12500),
  roundUpCylinders: boolean('round_up_cylinders').notNull().default(true),
  stdScba30WithComms: integer('std_scba_30_with_comms').notNull().default(18),
  stdScba30WithoutComms: integer('std_scba_30_without_comms').notNull().default(18),
  stdEscape15WithComms: integer('std_escape_15_with_comms').notNull().default(5),
  stdEscape15WithoutComms: integer('std_escape_15_without_comms').notNull().default(31),
  outletsPerMusterManifold: integer('outlets_per_muster_manifold').notNull().default(10),
  lifeboatOutletFactor: doublePrecision('lifeboat_outlet_factor').notNull().default(1),
  scheduleGPct: doublePrecision('schedule_g_pct').notNull().default(0.25),
  // Pricing Profile Percentages
  fullSystemLineMarkupPct: doublePrecision('full_system_line_markup_pct').notNull().default(0.3),
  fullSystemFreightPct: doublePrecision('full_system_freight_pct').notNull().default(0),
  fullSystemCustomsPct: doublePrecision('full_system_customs_pct').notNull().default(0),
  fullSystemSasoPct: doublePrecision('full_system_saso_pct').notNull().default(0),
  fullSystemOverallMarkupPct: doublePrecision('full_system_overall_markup_pct').notNull().default(0),
  standaloneFreightPct: doublePrecision('standalone_freight_pct').notNull().default(0.01),
  standaloneCustomsPct: doublePrecision('standalone_customs_pct').notNull().default(0.07),
  standaloneSasoPct: doublePrecision('standalone_saso_pct').notNull().default(0.01),
  standaloneOverallMarkupPct: doublePrecision('standalone_overall_markup_pct').notNull().default(0.15),
  // Display, Currency & Terms
  showUnitPriceDefault: boolean('show_unit_price_default').notNull().default(true),
  currencyRatesJson: jsonb('currency_rates_json')
    .$type<Record<string, number>>()
    .notNull()
    .default({ USD: 1, SAR: 3.75, AED: 3.6725, INR: 83.5 }),
  termsTemplatesJson: jsonb('terms_templates_json')
    .$type<{
      validity: string;
      delivery: string;
      payment: string;
      exclusions: string;
      warranty: string;
    }>()
    .notNull()
    .default({
      validity: 'This quotation is valid for 30 days from the date of issue.',
      delivery: '10–12 weeks ex-works / CIF Dammam upon receipt of confirmed Purchase Order and advance payment.',
      payment: '40% advance with Purchase Order, 50% prior to dispatch, 10% upon commissioning.',
      exclusions: 'Civil works, offshore hot-work permits, scaffoldings, craneage, and local customs duties unless explicitly stated.',
      warranty: '12 months from commissioning or 18 months from delivery, whichever occurs first.',
    }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Common Manifold Locations (Section 5.2 - Admin Editable)
export const commonManifoldLocations = pgTable('common_manifold_locations', {
  id: serial('id').primaryKey(),
  location: text('location').notNull(),
  quantity: integer('quantity').notNull(),
  outletsPerManifold: integer('outlets_per_manifold').notNull().default(1),
  craneLink: text('crane_link'), // null | PORT | STBD | FWD (when set, outlets = crane input)
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

// Regulator Matrix Rules (Section 5.2 - Admin Editable)
export const regulatorRules = pgTable('regulator_rules', {
  id: serial('id').primaryKey(),
  label: text('label').notNull(),
  ruleType: text('rule_type').notNull().default('FIXED'), // FIXED | CRANE_SUM | MUSTER_PORT | MUSTER_STBD | MUSTER_FWD | LB_PORT | LB_STBD | LB_FWD | MUSTER_PORT_G | MUSTER_STBD_G | MUSTER_FWD_G
  noOfReg: doublePrecision('no_of_reg').notNull().default(0),
  quantity: doublePrecision('quantity').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

// Quantity Rules Engine Mapping (Section 6.1 - Admin Editable)
export const quantityRules = pgTable('quantity_rules', {
  id: serial('id').primaryKey(),
  itemPartNo: text('item_part_no').notNull().unique(),
  formulaKey: text('formula_key').notNull(),
  // Formula keys: FIXED | CASCADE_RACK_10 | CASCADE_RACK_REMAINDER | COMMON_MANIFOLD_4 | COMMON_MANIFOLD_2 | COMMON_MANIFOLD_1 | MUSTER_MANIFOLD_10 | GRP_BOX_TOTAL | ACTIVE_TOTAL_OUTLETS | HOSE_COUPLERS_2X | TOTAL_REGULATORS_PACK | SELECTED_COMPRESSOR | SCBA_30_COMMS | SCBA_30_NOCOMMS | ESCAPE_15_COMMS | ESCAPE_15_NOCOMMS | LIFEBOAT_OUTLETS | LIFEBOAT_COUNT | MATERIAL_SCALE
  multiplier: doublePrecision('multiplier').notNull().default(1),
  fixedQuantity: doublePrecision('fixed_quantity').notNull().default(0),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
});

// Quotations & Revisions
export const quotations = pgTable('quotations', {
  id: serial('id').primaryKey(),
  quoteNumber: text('quote_number').notNull(),
  revision: integer('revision').notNull().default(0),
  parentQuotationId: integer('parent_quotation_id'),
  quoteType: text('quote_type').notNull().default('FULL_SYSTEM'), // FULL_SYSTEM | COMPRESSOR | SCBA_30MIN | ESCAPE_15MIN
  status: text('status').notNull().default('DRAFT'), // DRAFT | SUBMITTED | APPROVED | REJECTED | WON | LOST
  isLocked: boolean('is_locked').notNull().default(false),
  customerId: integer('customer_id').references(() => customers.id),
  clientName: text('client_name').notNull(),
  rigVesselName: text('rig_vessel_name').notNull(),
  projectReference: text('project_reference').notNull(),
  location: text('location').notNull().default('Offshore – Arabian Gulf'),
  quoteDate: text('quote_date').notNull(),
  preparedBy: text('prepared_by').notNull(),
  currency: text('currency').notNull().default('USD'),
  exchangeRate: doublePrecision('exchange_rate').notNull().default(1),
  validityDays: integer('validity_days').notNull().default(30),
  showUnitPriceOnPdf: boolean('show_unit_price_on_pdf').notNull().default(true),
  inputsJson: jsonb('inputs_json').notNull(),
  technicalResultJson: jsonb('technical_result_json').notNull(),
  pricingSummaryJson: jsonb('pricing_summary_json').notNull(), // Server-only full summary (stripped by DTO for non-admins!)
  approvalNotes: text('approval_notes').default(''),
  createdByUserId: integer('created_by_user_id')
    .references(() => users.id)
    .notNull(),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Quotation BOQ Lines (Snapshot + Authorized Overrides)
export const quotationBoqLines = pgTable('quotation_boq_lines', {
  id: serial('id').primaryKey(),
  quotationId: integer('quotation_id')
    .references(() => quotations.id, { onDelete: 'cascade' })
    .notNull(),
  categoryCode: text('category_code').notNull(),
  categoryName: text('category_name').notNull(),
  categorySortOrder: integer('category_sort_order').notNull().default(0),
  partNo: text('part_no').notNull(),
  description: text('description').notNull(),
  unit: text('unit').notNull().default('Nos'),
  autoQuantity: doublePrecision('auto_quantity').notNull().default(0),
  overrideQuantity: doublePrecision('override_quantity'),
  overrideReason: text('override_reason'),
  finalQuantity: doublePrecision('final_quantity').notNull().default(0),
  unitLandedCost: doublePrecision('unit_landed_cost').notNull().default(0),
  totalLandedCost: doublePrecision('total_landed_cost').notNull().default(0),
  markUpPct: doublePrecision('markup_pct').notNull().default(0.3),
  grossProfit: doublePrecision('gross_profit').notNull().default(0),
  unitSellPrice: doublePrecision('unit_sell_price').notNull().default(0),
  totalSellPrice: doublePrecision('total_sell_price').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
});

// Generated PDF Document Registry (Authenticity Hash Verification)
export const pdfDocuments = pgTable('pdf_documents', {
  id: serial('id').primaryKey(),
  quotationId: integer('quotation_id')
    .references(() => quotations.id, { onDelete: 'cascade' })
    .notNull(),
  docType: text('doc_type').notNull(), // TECHNICAL_SUMMARY | COMMERCIAL_BOQ | STANDALONE_QUOTE | INTERNAL_COST_SHEET | COMBINED_CUSTOMER | ZIP_BUNDLE
  verificationHash: text('verification_hash').notNull().unique(),
  generatedByUserId: integer('generated_by_user_id')
    .references(() => users.id)
    .notNull(),
  generatedByName: text('generated_by_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Append-Only Audit Log (Read-Only)
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(), // LOGIN | LOGIN_FAILED | TOTP_ENABLED | CALCULATE | QUOTE_CREATED | QUOTE_UPDATED | QUOTE_SUBMITTED | QUOTE_APPROVED | QUOTE_REJECTED | PDF_DOWNLOADED | PDF_EMAILED | PRICE_UPDATED | RULE_UPDATED | SETTINGS_UPDATED | USER_CREATED | USER_UPDATED | QTY_OVERRIDDEN
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull().default(''),
  oldValueJson: jsonb('old_value_json'),
  newValueJson: jsonb('new_value_json'),
  ipAddress: text('ip_address').notNull().default('unknown'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const priceCategoriesRelations = relations(priceCategories, ({ many }) => ({
  items: many(priceItems),
}));

export const priceItemsRelations = relations(priceItems, ({ one, many }) => ({
  category: one(priceCategories, {
    fields: [priceItems.categoryId],
    references: [priceCategories.id],
  }),
  history: many(priceHistory),
}));

export const quotationsRelations = relations(quotations, ({ one, many }) => ({
  customer: one(customers, {
    fields: [quotations.customerId],
    references: [customers.id],
  }),
  createdBy: one(users, {
    fields: [quotations.createdByUserId],
    references: [users.id],
  }),
  boqLines: many(quotationBoqLines),
  documents: many(pdfDocuments),
}));

export const quotationBoqLinesRelations = relations(quotationBoqLines, ({ one }) => ({
  quotation: one(quotations, {
    fields: [quotationBoqLines.quotationId],
    references: [quotations.id],
  }),
}));
