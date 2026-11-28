import crypto from 'node:crypto';
import express, { type Response } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import QRCode from 'qrcode';
import { db } from '../../src/db/index.ts';
import {
  auditLogs,
  commonManifoldLocations,
  customers,
  pdfDocuments,
  priceCategories,
  priceHistory,
  priceItems,
  quantityRules,
  quotationBoqLines,
  quotations,
  regulatorRules,
  systemSettings,
  userSessions,
  users,
} from '../../src/db/schema.ts';
import {
  rateLimit,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../src/middleware/auth.ts';
import {
  bootstrapAdminSchema,
  createUserSchema,
  customerSchema,
  emailQuoteSchema,
  loginSchema,
  projectInputsSchema,
  quantityOverrideSchema,
  totpVerifySchema,
} from '../../src/lib/validation.ts';
import { ensureDatabaseSeeded } from '../db/seed.ts';
import { runTechnicalCalculations } from '../engine/calculations.ts';
import {
  isPrivilegedPricingRole,
  serializeQuotationForRole,
  type AdminQuotationDTO,
  type SalesQuotationDTO,
} from '../engine/dto.ts';
import { runPricingEngine } from '../engine/pricing.ts';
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
import {
  generateCombinedCustomerPdf,
  generateCommercialBoqPdf,
  generateInternalCostSheetPdf,
  generateQuotationZipBundle,
  generateTechnicalSummaryPdf,
  type BrandingSettings,
} from '../pdf/generator.ts';
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  hashPassword,
  sha256Hex,
  signToken,
  validatePasswordStrength,
  verifyPassword,
  verifyToken,
  verifyTotpCode,
} from '../security/crypto.ts';
import { getClientIp, recordAuditEvent } from '../services/audit.ts';
import { sendQuotationEmail } from '../services/mailer.ts';
import { memoryApiRouter } from './memory-api.ts';

export const apiRouter = express.Router();

let storageMode: 'UNKNOWN' | 'POSTGRES' | 'MEMORY' = 'UNKNOWN';
let initPromise: Promise<'POSTGRES' | 'MEMORY'> | null = null;

async function resolveStorageMode(): Promise<'POSTGRES' | 'MEMORY'> {
  if (storageMode !== 'UNKNOWN') return storageMode;
  if (!initPromise) {
    initPromise = (async () => {
      if (!process.env.SQL_HOST || !process.env.SQL_DB_NAME || !process.env.SQL_USER) {
        storageMode = 'MEMORY';
        return storageMode;
      }
      try {
        await ensureDatabaseSeeded();
        storageMode = 'POSTGRES';
        return storageMode;
      } catch {
        storageMode = 'MEMORY';
        return storageMode;
      }
    })();
  }
  return initPromise;
}

// Ensure initial catalog & engineering parameters exist lazily on first API request
apiRouter.use(async (req, res, next) => {
  const mode = await resolveStorageMode();
  if (mode === 'MEMORY') {
    return memoryApiRouter(req, res, next);
  }
  return next();
});

// Helper: load current DB engineering config, pricing profile, price master, and quantity rules
async function loadEngineContext() {
  const [settingsRow] = await db.select().from(systemSettings).limit(1);
  const cmRows = await db
    .select()
    .from(commonManifoldLocations)
    .orderBy(commonManifoldLocations.sortOrder, commonManifoldLocations.id);
  const regRows = await db
    .select()
    .from(regulatorRules)
    .orderBy(regulatorRules.sortOrder, regulatorRules.id);
  const catRows = await db
    .select()
    .from(priceCategories)
    .orderBy(priceCategories.sortOrder);
  const itemRows = await db
    .select()
    .from(priceItems)
    .orderBy(priceItems.sortOrder, priceItems.id);
  const ruleRows = await db.select().from(quantityRules);

  const catMap = new Map(catRows.map((c) => [c.id, c]));

  const engineeringConfig: EngineeringConfig = {
    airConsumptionLpm: settingsRow.airConsumptionLpm,
    durationMin: settingsRow.durationMin,
    minPobBasis: settingsRow.minPobBasis,
    cylCapacity300BarL: settingsRow.cylCapacity300BarL,
    cylCapacity250BarL: settingsRow.cylCapacity250BarL,
    roundUpCylinders: settingsRow.roundUpCylinders,
    stdScba30WithComms: settingsRow.stdScba30WithComms,
    stdScba30WithoutComms: settingsRow.stdScba30WithoutComms,
    stdEscape15WithComms: settingsRow.stdEscape15WithComms,
    stdEscape15WithoutComms: settingsRow.stdEscape15WithoutComms,
    outletsPerMusterManifold: settingsRow.outletsPerMusterManifold,
    lifeboatOutletFactor: settingsRow.lifeboatOutletFactor,
    scheduleGPct: settingsRow.scheduleGPct,
    commonManifolds: cmRows.map((r) => ({
      id: r.id,
      location: r.location,
      quantity: r.quantity,
      outletsPerManifold: r.outletsPerManifold,
      craneLink: r.craneLink as CommonManifoldConfigRow['craneLink'],
      isActive: r.isActive,
    })),
    regulatorRules: regRows.map((r) => ({
      id: r.id,
      label: r.label,
      ruleType: r.ruleType as RegulatorConfigRow['ruleType'],
      noOfReg: r.noOfReg,
      quantity: r.quantity,
      isActive: r.isActive,
    })),
  };

  const pricingProfile: PricingProfileConfig = {
    fullSystemLineMarkupPct: settingsRow.fullSystemLineMarkupPct,
    fullSystemFreightPct: settingsRow.fullSystemFreightPct,
    fullSystemCustomsPct: settingsRow.fullSystemCustomsPct,
    fullSystemSasoPct: settingsRow.fullSystemSasoPct,
    fullSystemOverallMarkupPct: settingsRow.fullSystemOverallMarkupPct,
    standaloneFreightPct: settingsRow.standaloneFreightPct,
    standaloneCustomsPct: settingsRow.standaloneCustomsPct,
    standaloneSasoPct: settingsRow.standaloneSasoPct,
    standaloneOverallMarkupPct: settingsRow.standaloneOverallMarkupPct,
  };

  const priceMaster: PriceMasterRecord[] = itemRows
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

  const qtyRules: QuantityRuleRecord[] = ruleRows.map((r) => ({
    itemPartNo: r.itemPartNo,
    formulaKey: r.formulaKey,
    multiplier: r.multiplier,
    fixedQuantity: r.fixedQuantity,
    notes: r.notes,
    isActive: r.isActive,
  }));

  const branding: BrandingSettings = {
    companyName: settingsRow.companyName,
    companySubtitle: settingsRow.companySubtitle,
    companyAddress: settingsRow.companyAddress,
    companyPhone: settingsRow.companyPhone,
    companyEmail: settingsRow.companyEmail,
    termsTemplates: settingsRow.termsTemplatesJson,
  };

  return {
    settings: settingsRow,
    engineeringConfig,
    pricingProfile,
    priceMaster,
    quantityRules: qtyRules,
    branding,
  };
}

async function issueLocalSession(
  user: typeof users.$inferSelect,
  ipAddress: string,
  userAgent: string
) {
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000); // 8 hours max session
  const token = signToken({
    sub: user.id,
    role: user.role,
    email: user.email,
    jti,
    exp: expiresAt.getTime(),
    purpose: 'SESSION',
  });

  await db.insert(userSessions).values({
    userId: user.id,
    tokenHash: sha256Hex(token),
    ipAddress,
    userAgent: userAgent.slice(0, 200),
    expiresAt,
  });

  await db
    .update(users)
    .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() })
    .where(eq(users.id, user.id));

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role as UserRole,
      totpEnabled: user.totpEnabled,
    },
  };
}

// ============================================================================
// 1. PUBLIC AUTH & VERIFICATION ROUTES
// ============================================================================

apiRouter.get('/auth/status', async (_req, res) => {
  try {
    const [{ adminCount }] = await db
      .select({ adminCount: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'));
    const [settingsRow] = await db.select().from(systemSettings).limit(1);

    res.json({
      requiresFirstRunBootstrap: adminCount === 0,
      companyName: settingsRow?.companyName || 'SERVEGAS',
      companySubtitle:
        settingsRow?.companySubtitle ||
        'BREATHING AIR CASCADE SYSTEM – SAUDI ARAMCO SPECIFICATION',
    });
  } catch (err) {
    console.error('Auth status check failed:', err);
    res.status(500).json({ error: 'Unable to check authentication status.' });
  }
});

// One-time First-Run Super Admin setup (locks permanently once any Super Admin exists)
apiRouter.post('/auth/bootstrap-admin', rateLimit('auth', 15, 60_000), async (req, res) => {
  try {
    const [{ adminCount }] = await db
      .select({ adminCount: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'));

    if (adminCount > 0) {
      return res.status(403).json({
        error: 'Initial Super Admin account has already been configured.',
      });
    }

    const parsed = bootstrapAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const { fullName, email, password } = parsed.data;
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      return res.status(400).json({ error: strengthErr });
    }

    const normalizedEmail = email.toLowerCase();
    const uid = `local-${crypto.randomUUID()}`;
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        fullName,
        role: 'SUPER_ADMIN',
        passwordHash: hashPassword(password),
        totpEnabled: false,
      })
      .returning();

    const ip = getClientIp(req);
    await recordAuditEvent({
      actorUserId: created.id,
      actorEmail: created.email,
      actorRole: created.role,
      action: 'ADMIN_BOOTSTRAPPED',
      entityType: 'USER',
      entityId: created.id,
      newValue: { email: created.email, role: created.role },
      ipAddress: ip,
    });

    const session = await issueLocalSession(
      created,
      ip,
      String(req.headers['user-agent'] || '')
    );

    return res.status(201).json(session);
  } catch (err) {
    console.error('Bootstrap admin failed:', err);
    return res.status(500).json({ error: 'Unable to complete admin setup.' });
  }
});

apiRouter.post('/auth/login', rateLimit('auth', 20, 60_000), async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid email and password.' });
    }

    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;
    const ip = getClientIp(req);

    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !user.isActive) {
      await recordAuditEvent({
        actorEmail: email,
        actorRole: 'UNKNOWN',
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        ipAddress: ip,
      });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Account lockout check (5 failed attempts -> 15 min cooldown)
    if (user.lockedUntil && new Date() < user.lockedUntil) {
      const minsLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      return res.status(423).json({
        error: `Account temporarily locked due to failed login attempts. Try again in ${minsLeft} minute(s).`,
      });
    }

    // Check env ADMIN_BOOTSTRAP_PASSWORD override for Super Admin if configured
    const envBootstrapPass = process.env.ADMIN_BOOTSTRAP_PASSWORD;
    const matchesEnvOverride =
      user.role === 'SUPER_ADMIN' &&
      envBootstrapPass &&
      envBootstrapPass.length >= 10 &&
      password === envBootstrapPass;

    const matchesStoredHash =
      user.passwordHash !== null && verifyPassword(password, user.passwordHash);

    if (!matchesEnvOverride && !matchesStoredHash) {
      const attempts = user.failedLoginAttempts + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await db
        .update(users)
        .set({ failedLoginAttempts: attempts, lockedUntil })
        .where(eq(users.id, user.id));

      await recordAuditEvent({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        newValue: { failedAttempts: attempts, locked: lockedUntil !== null },
        ipAddress: ip,
      });

      return res.status(401).json({
        error:
          lockedUntil !== null
            ? 'Too many failed attempts. Account locked for 15 minutes.'
            : 'Invalid email or password.',
      });
    }

    // Mandatory 2FA (TOTP) for SUPER_ADMIN and PRICING_MANAGER roles
    const requires2FA =
      user.role === 'SUPER_ADMIN' || user.role === 'PRICING_MANAGER';

    if (requires2FA && user.totpEnabled && user.totpSecret) {
      const challengeToken = signToken({
        sub: user.id,
        role: user.role,
        email: user.email,
        jti: crypto.randomUUID(),
        exp: Date.now() + 5 * 60 * 1000,
        purpose: 'TOTP_CHALLENGE',
      });
      return res.json({
        requiresTotpVerify: true,
        challengeToken,
        email: user.email,
      });
    }

    if (requires2FA && !user.totpEnabled) {
      const freshSecret = generateTotpSecret();
      await db
        .update(users)
        .set({ totpSecret: encryptSecret(freshSecret), updatedAt: new Date() })
        .where(eq(users.id, user.id));

      const otpauthUrl = buildOtpAuthUri(user.email, freshSecret);
      const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 200, margin: 1 });
      const challengeToken = signToken({
        sub: user.id,
        role: user.role,
        email: user.email,
        jti: crypto.randomUUID(),
        exp: Date.now() + 10 * 60 * 1000,
        purpose: 'TOTP_CHALLENGE',
      });

      return res.json({
        requiresTotpSetup: true,
        challengeToken,
        email: user.email,
        manualSecret: freshSecret,
        qrDataUrl,
      });
    }

    // Sales & Viewer roles complete login directly
    const session = await issueLocalSession(
      user,
      ip,
      String(req.headers['user-agent'] || '')
    );

    await recordAuditEvent({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'LOGIN',
      entityType: 'AUTH',
      ipAddress: ip,
    });

    return res.json(session);
  } catch (err) {
    console.error('Login failed:', err);
    return res.status(500).json({ error: 'Authentication service error.' });
  }
});

apiRouter.post('/auth/totp/verify', rateLimit('auth', 20, 60_000), async (req, res) => {
  try {
    const parsed = totpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid 6-digit authenticator code.' });
    }

    const payload = verifyToken(parsed.data.challengeToken);
    if (!payload || payload.purpose !== 'TOTP_CHALLENGE') {
      return res.status(401).json({ error: '2FA challenge expired. Please sign in again.' });
    }

    const [user] = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
    if (!user || !user.totpSecret) {
      return res.status(401).json({ error: '2FA setup not found for this account.' });
    }

    const secret = decryptSecret(user.totpSecret);
    if (!verifyTotpCode(secret, parsed.data.code)) {
      return res.status(401).json({ error: 'Invalid 6-digit authenticator code.' });
    }

    const ip = getClientIp(req);
    if (!user.totpEnabled) {
      await db
        .update(users)
        .set({ totpEnabled: true, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      await recordAuditEvent({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'TOTP_ENABLED',
        entityType: 'USER',
        entityId: user.id,
        ipAddress: ip,
      });
    }

    const session = await issueLocalSession(
      { ...user, totpEnabled: true },
      ip,
      String(req.headers['user-agent'] || '')
    );

    await recordAuditEvent({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'LOGIN',
      entityType: 'AUTH',
      newValue: { method: 'EMAIL_PASSWORD_TOTP' },
      ipAddress: ip,
    });

    return res.json(session);
  } catch (err) {
    console.error('TOTP verification failed:', err);
    return res.status(500).json({ error: 'Unable to verify 2FA code.' });
  }
});

apiRouter.post('/auth/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      await db
        .update(userSessions)
        .set({ revoked: true })
        .where(eq(userSessions.tokenHash, sha256Hex(token)));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  const u = req.authUser!;
  const [settingsRow] = await db.select().from(systemSettings).limit(1);
  res.json({
    user: {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      totpEnabled: u.totpEnabled,
      authProvider: u.authProvider,
    },
    branding: {
      companyName: settingsRow.companyName,
      companySubtitle: settingsRow.companySubtitle,
      showUnitPriceDefault: settingsRow.showUnitPriceDefault,
      currencies: Object.keys(settingsRow.currencyRatesJson || { USD: 1 }),
    },
  });
});

// Public Document Authenticity Verification Endpoint (QR code target — zero pricing data)
apiRouter.get('/verify/:hash', async (req, res) => {
  try {
    const hash = req.params.hash.trim();
    const [docRow] = await db
      .select()
      .from(pdfDocuments)
      .where(eq(pdfDocuments.verificationHash, hash))
      .limit(1);

    if (!docRow) {
      return res.status(404).json({
        verified: false,
        message: 'No matching quotation document found for this verification hash.',
      });
    }

    const [quoteRow] = await db
      .select()
      .from(quotations)
      .where(eq(quotations.id, docRow.quotationId))
      .limit(1);
    const [settingsRow] = await db.select().from(systemSettings).limit(1);

    return res.json({
      verified: true,
      companyName: settingsRow?.companyName || 'SERVEGAS',
      quoteNumber: quoteRow?.quoteNumber,
      revision: quoteRow?.revision,
      clientName: quoteRow?.clientName,
      rigVesselName: quoteRow?.rigVesselName,
      docType: docRow.docType,
      status: quoteRow?.status,
      issuedAt: docRow.createdAt,
      issuedBy: docRow.generatedByName,
      verificationHash: docRow.verificationHash,
    });
  } catch (err) {
    console.error('Verification lookup failed:', err);
    return res.status(500).json({ error: 'Verification service error.' });
  }
});

// ============================================================================
// 2. DASHBOARD & STANDALONE CATALOG OPTIONS (ROLE-SAFE)
// ============================================================================

apiRouter.get('/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const role = req.authUser!.role;
    const allQuotes = await db
      .select()
      .from(quotations)
      .orderBy(desc(quotations.updatedAt));

    const statusCounts: Record<string, number> = {
      DRAFT: 0,
      SUBMITTED: 0,
      APPROVED: 0,
      REJECTED: 0,
      WON: 0,
      LOST: 0,
    };

    let totalQuotedValueUsd = 0;

    for (const q of allQuotes) {
      statusCounts[q.status] = (statusCounts[q.status] || 0) + 1;
      const pricing = q.pricingSummaryJson as InternalPricingResult;
      const rate = q.exchangeRate || 1;
      totalQuotedValueUsd += (pricing?.grandTotalSellPrice || 0) / rate;
    }

    const recentQuotations = allQuotes.slice(0, 10).map((q) => {
      const pricing = q.pricingSummaryJson as InternalPricingResult;
      return {
        id: q.id,
        quoteNumber: q.quoteNumber,
        revision: q.revision,
        quoteType: q.quoteType,
        status: q.status,
        isLocked: q.isLocked,
        clientName: q.clientName,
        rigVesselName: q.rigVesselName,
        projectReference: q.projectReference,
        quoteDate: q.quoteDate,
        preparedBy: q.preparedBy,
        currency: q.currency,
        grandTotal: pricing?.grandTotalSellPrice || 0,
        updatedAt: q.updatedAt,
      };
    });

    const showTotalQuotedValue =
      role === 'SUPER_ADMIN' || role === 'PRICING_MANAGER' || role === 'VIEWER_APPROVER';

    res.json({
      totalProjects: allQuotes.length,
      statusCounts,
      totalQuotedValueUsd: showTotalQuotedValue
        ? Math.round(totalQuotedValueUsd * 100) / 100
        : null,
      recentQuotations,
    });
  } catch (err) {
    console.error('Dashboard fetch failed:', err);
    res.status(500).json({ error: 'Unable to load dashboard.' });
  }
});

// Customer-safe list of standalone item descriptions/part numbers (ZERO costs/markups!)
apiRouter.get('/catalog/standalone-options/:quoteType', requireAuth, async (req, res) => {
  try {
    const quoteType = req.params.quoteType;
    if (!['COMPRESSOR', 'SCBA_30MIN', 'ESCAPE_15MIN'].includes(quoteType)) {
      return res.status(400).json({ error: 'Invalid standalone quote type.' });
    }
    const { priceMaster, quantityRules: rules } = await loadEngineContext();
    const ruleMap = new Map(rules.map((r) => [r.itemPartNo, r]));
    const items = priceMaster
      .filter((i) => i.quoteScope === quoteType && i.isActive)
      .map((i) => ({
        partNo: i.partNo,
        description: i.description,
        unit: i.unit,
        defaultQty: ruleMap.get(i.partNo)?.fixedQuantity ?? 0,
      }));
    res.json({ items });
  } catch (err) {
    console.error('Standalone options fetch failed:', err);
    res.status(500).json({ error: 'Unable to load standalone equipment options.' });
  }
});

// ============================================================================
// 3. CALCULATION PREVIEW & QUOTATIONS LIFECYCLE
// ============================================================================

apiRouter.post('/calculate/preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = projectInputsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid project input values.',
        issues: parsed.error.issues,
      });
    }

    const inputs = parsed.data as ProjectInputs;
    const ctx = await loadEngineContext();
    const exchangeRate = ctx.settings.currencyRatesJson[inputs.currency] ?? 1;

    const tech = runTechnicalCalculations(inputs, ctx.engineeringConfig);
    const pricing = runPricingEngine({
      inputs,
      tech,
      priceMaster: ctx.priceMaster,
      quantityRules: ctx.quantityRules,
      profile: ctx.pricingProfile,
      exchangeRate,
    });

    await recordAuditEvent({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'CALCULATE',
      entityType: 'PREVIEW',
      newValue: {
        quoteType: inputs.quoteType,
        pob: inputs.pob,
        applyScheduleG: inputs.applyScheduleG,
        activeTotalOutlets: tech.activeTotalOutlets,
      },
      ipAddress: getClientIp(req),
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
  } catch (err) {
    console.error('Calculation preview failed:', err);
    return res.status(500).json({ error: 'Unable to execute calculation.' });
  }
});

apiRouter.get('/quotations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const rows = await db.select().from(quotations).orderBy(desc(quotations.updatedAt));

    const filtered = rows
      .filter((q) => {
        if (statusFilter && statusFilter !== 'ALL' && q.status !== statusFilter) return false;
        if (search) {
          const hay =
            `${q.quoteNumber} ${q.clientName} ${q.rigVesselName} ${q.projectReference} ${q.preparedBy}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((q) => {
        const pricing = q.pricingSummaryJson as InternalPricingResult;
        const tech = q.technicalResultJson as TechnicalCalculationResult;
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
          activeTotalOutlets: tech?.activeTotalOutlets ?? 0,
          grandTotal: pricing?.grandTotalSellPrice ?? 0,
          updatedAt: q.updatedAt,
          createdAt: q.createdAt,
        };
      });

    res.json({ quotations: filtered });
  } catch (err) {
    console.error('List quotations failed:', err);
    res.status(500).json({ error: 'Unable to load quotations.' });
  }
});

async function persistBoqLines(quotationId: number, pricing: InternalPricingResult) {
  await db.delete(quotationBoqLines).where(eq(quotationBoqLines.quotationId, quotationId));
  if (pricing.lines.length === 0) return;

  await db.insert(quotationBoqLines).values(
    pricing.lines.map((l) => ({
      quotationId,
      categoryCode: l.categoryCode,
      categoryName: l.categoryName,
      categorySortOrder: l.categorySortOrder,
      partNo: l.partNo,
      description: l.description,
      unit: l.unit,
      autoQuantity: l.autoQuantity,
      overrideQuantity: l.overrideQuantity,
      overrideReason: l.overrideReason,
      finalQuantity: l.finalQuantity,
      unitLandedCost: l.unitLandedCost,
      totalLandedCost: l.totalLandedCost,
      markUpPct: l.markUpPct,
      grossProfit: l.grossProfit,
      unitSellPrice: l.unitSellPrice,
      totalSellPrice: l.totalSellPrice,
      sortOrder: l.sortOrder,
    }))
  );
}

apiRouter.post(
  '/quotations',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = projectInputsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid project input values.',
        });
      }

      const inputs = parsed.data as ProjectInputs;
      const ctx = await loadEngineContext();
      const exchangeRate = ctx.settings.currencyRatesJson[inputs.currency] ?? 1;

      const tech = runTechnicalCalculations(inputs, ctx.engineeringConfig);
      const pricing = runPricingEngine({
        inputs,
        tech,
        priceMaster: ctx.priceMaster,
        quantityRules: ctx.quantityRules,
        profile: ctx.pricingProfile,
        exchangeRate,
      });

      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(quotations);
      const year = new Date().getFullYear();
      const seq = String(count + 1).padStart(4, '0');
      const quoteNumber = `${ctx.settings.quoteNumberPrefix}-${year}-${seq}`;

      const [created] = await db
        .insert(quotations)
        .values({
          quoteNumber,
          revision: 0,
          quoteType: inputs.quoteType,
          status: 'DRAFT',
          isLocked: false,
          customerId: inputs.customerId ?? null,
          clientName: inputs.clientName,
          rigVesselName: inputs.rigVesselName,
          projectReference: inputs.projectReference,
          location: inputs.location,
          quoteDate: inputs.quoteDate,
          preparedBy: inputs.preparedBy,
          currency: inputs.currency,
          exchangeRate,
          validityDays: inputs.validityDays,
          showUnitPriceOnPdf: inputs.showUnitPriceOnPdf,
          inputsJson: inputs,
          technicalResultJson: tech,
          pricingSummaryJson: pricing,
          createdByUserId: req.authUser!.id,
        })
        .returning();

      await persistBoqLines(created.id, pricing);

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'QUOTE_CREATED',
        entityType: 'QUOTATION',
        entityId: created.id,
        newValue: {
          quoteNumber: created.quoteNumber,
          clientName: created.clientName,
          quoteType: created.quoteType,
          grandTotalSellPrice: pricing.grandTotalSellPrice,
        },
        ipAddress: getClientIp(req),
      });

      const dto = serializeQuotationForRole(
        {
          ...created,
          inputs,
          technicalResult: tech,
          pricingResult: pricing,
        },
        req.authUser!.role
      );

      return res.status(201).json(dto);
    } catch (err) {
      console.error('Create quotation failed:', err);
      return res.status(500).json({ error: 'Unable to save quotation.' });
    }
  }
);

apiRouter.get('/quotations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid quotation ID.' });
    }

    const [row] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
    if (!row) {
      return res.status(404).json({ error: 'Quotation not found.' });
    }

    const revisions = await db
      .select({
        id: quotations.id,
        quoteNumber: quotations.quoteNumber,
        revision: quotations.revision,
        status: quotations.status,
        quoteDate: quotations.quoteDate,
        updatedAt: quotations.updatedAt,
      })
      .from(quotations)
      .where(eq(quotations.quoteNumber, row.quoteNumber))
      .orderBy(desc(quotations.revision));

    const dto = serializeQuotationForRole(
      {
        ...row,
        inputs: row.inputsJson as ProjectInputs,
        technicalResult: row.technicalResultJson as TechnicalCalculationResult,
        pricingResult: row.pricingSummaryJson as InternalPricingResult,
      },
      req.authUser!.role
    );

    return res.json({ quotation: dto, revisions });
  } catch (err) {
    console.error('Fetch quotation failed:', err);
    return res.status(500).json({ error: 'Unable to load quotation.' });
  }
});

apiRouter.put(
  '/quotations/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Quotation not found.' });
      if (existing.isLocked) {
        return res
          .status(409)
          .json({ error: 'Approved quotation is locked. Create a new revision to modify it.' });
      }

      const parsed = projectInputsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid inputs.',
        });
      }

      const inputs = parsed.data as ProjectInputs;
      const ctx = await loadEngineContext();
      const exchangeRate = ctx.settings.currencyRatesJson[inputs.currency] ?? 1;

      // Preserve existing manual quantity overrides
      const existingLines = await db
        .select()
        .from(quotationBoqLines)
        .where(eq(quotationBoqLines.quotationId, id));
      const overrides: QuantityOverride[] = existingLines
        .filter((l) => l.overrideQuantity !== null && l.overrideReason)
        .map((l) => ({
          partNo: l.partNo,
          overrideQuantity: l.overrideQuantity!,
          overrideReason: l.overrideReason!,
        }));

      const tech = runTechnicalCalculations(inputs, ctx.engineeringConfig);
      const pricing = runPricingEngine({
        inputs,
        tech,
        priceMaster: ctx.priceMaster,
        quantityRules: ctx.quantityRules,
        overrides,
        profile: ctx.pricingProfile,
        exchangeRate,
      });

      const [updated] = await db
        .update(quotations)
        .set({
          quoteType: inputs.quoteType,
          customerId: inputs.customerId ?? null,
          clientName: inputs.clientName,
          rigVesselName: inputs.rigVesselName,
          projectReference: inputs.projectReference,
          location: inputs.location,
          quoteDate: inputs.quoteDate,
          preparedBy: inputs.preparedBy,
          currency: inputs.currency,
          exchangeRate,
          validityDays: inputs.validityDays,
          showUnitPriceOnPdf: inputs.showUnitPriceOnPdf,
          inputsJson: inputs,
          technicalResultJson: tech,
          pricingSummaryJson: pricing,
          updatedAt: new Date(),
        })
        .where(eq(quotations.id, id))
        .returning();

      await persistBoqLines(id, pricing);

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'QUOTE_UPDATED',
        entityType: 'QUOTATION',
        entityId: id,
        newValue: { quoteNumber: updated.quoteNumber, revision: updated.revision },
        ipAddress: getClientIp(req),
      });

      const dto = serializeQuotationForRole(
        {
          ...updated,
          inputs,
          technicalResult: tech,
          pricingResult: pricing,
        },
        req.authUser!.role
      );

      return res.json(dto);
    } catch (err) {
      console.error('Update quotation failed:', err);
      return res.status(500).json({ error: 'Unable to update quotation.' });
    }
  }
);

// Authorized quantity override with logged reason (Section 6.1)
apiRouter.post(
  '/quotations/:id/override-qty',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Quotation not found.' });
      if (existing.isLocked) {
        return res.status(409).json({ error: 'Quotation is locked.' });
      }

      const parsed = quantityOverrideSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid override.' });
      }

      const existingLines = await db
        .select()
        .from(quotationBoqLines)
        .where(eq(quotationBoqLines.quotationId, id));
      const targetLine = existingLines.find((l) => l.partNo === parsed.data.partNo);
      if (!targetLine) {
        return res.status(404).json({ error: 'Line item not found in quotation.' });
      }

      const overridesMap = new Map<string, QuantityOverride>();
      for (const l of existingLines) {
        if (l.overrideQuantity !== null && l.overrideReason) {
          overridesMap.set(l.partNo, {
            partNo: l.partNo,
            overrideQuantity: l.overrideQuantity,
            overrideReason: l.overrideReason,
          });
        }
      }
      overridesMap.set(parsed.data.partNo, parsed.data);

      const inputs = existing.inputsJson as ProjectInputs;
      const ctx = await loadEngineContext();
      const tech = runTechnicalCalculations(inputs, ctx.engineeringConfig);
      const pricing = runPricingEngine({
        inputs,
        tech,
        priceMaster: ctx.priceMaster,
        quantityRules: ctx.quantityRules,
        overrides: Array.from(overridesMap.values()),
        profile: ctx.pricingProfile,
        exchangeRate: existing.exchangeRate,
      });

      const [updated] = await db
        .update(quotations)
        .set({ pricingSummaryJson: pricing, updatedAt: new Date() })
        .where(eq(quotations.id, id))
        .returning();

      await persistBoqLines(id, pricing);

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'QTY_OVERRIDDEN',
        entityType: 'QUOTATION_LINE',
        entityId: `${id}:${parsed.data.partNo}`,
        oldValue: { quantity: targetLine.finalQuantity },
        newValue: {
          quantity: parsed.data.overrideQuantity,
          reason: parsed.data.overrideReason,
        },
        ipAddress: getClientIp(req),
      });

      return res.json(
        serializeQuotationForRole(
          {
            ...updated,
            inputs,
            technicalResult: tech,
            pricingResult: pricing,
          },
          req.authUser!.role
        )
      );
    } catch (err) {
      console.error('Quantity override failed:', err);
      return res.status(500).json({ error: 'Unable to apply quantity override.' });
    }
  }
);

// Create Revision (Rev N+1) or Duplicate
apiRouter.post(
  '/quotations/:id/revise',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const mode = req.body?.mode === 'DUPLICATE' ? 'DUPLICATE' : 'REVISION';
      const [source] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
      if (!source) return res.status(404).json({ error: 'Quotation not found.' });

      const ctx = await loadEngineContext();
      let quoteNumber = source.quoteNumber;
      let revision = 0;

      if (mode === 'REVISION') {
        const siblings = await db
          .select({ rev: quotations.revision })
          .from(quotations)
          .where(eq(quotations.quoteNumber, source.quoteNumber));
        revision = Math.max(...siblings.map((s) => s.rev), 0) + 1;
      } else {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(quotations);
        quoteNumber = `${ctx.settings.quoteNumberPrefix}-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
      }

      const [created] = await db
        .insert(quotations)
        .values({
          quoteNumber,
          revision,
          parentQuotationId: source.id,
          quoteType: source.quoteType,
          status: 'DRAFT',
          isLocked: false,
          customerId: source.customerId,
          clientName: source.clientName,
          rigVesselName: source.rigVesselName,
          projectReference: source.projectReference,
          location: source.location,
          quoteDate: new Date().toISOString().slice(0, 10),
          preparedBy: req.authUser!.fullName,
          currency: source.currency,
          exchangeRate: source.exchangeRate,
          validityDays: source.validityDays,
          showUnitPriceOnPdf: source.showUnitPriceOnPdf,
          inputsJson: source.inputsJson,
          technicalResultJson: source.technicalResultJson,
          pricingSummaryJson: source.pricingSummaryJson,
          createdByUserId: req.authUser!.id,
        })
        .returning();

      await persistBoqLines(created.id, source.pricingSummaryJson as InternalPricingResult);

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: mode === 'REVISION' ? 'QUOTE_REVISED' : 'QUOTE_DUPLICATED',
        entityType: 'QUOTATION',
        entityId: created.id,
        newValue: { sourceId: source.id, quoteNumber, revision },
        ipAddress: getClientIp(req),
      });

      return res.status(201).json(
        serializeQuotationForRole(
          {
            ...created,
            inputs: created.inputsJson as ProjectInputs,
            technicalResult: created.technicalResultJson as TechnicalCalculationResult,
            pricingResult: created.pricingSummaryJson as InternalPricingResult,
          },
          req.authUser!.role
        )
      );
    } catch (err) {
      console.error('Revise quotation failed:', err);
      return res.status(500).json({ error: 'Unable to create revision.' });
    }
  }
);

// Compare two revisions (role-scoped — never leaks cost fields to non-admins)
apiRouter.get('/quotations/:id/compare/:otherId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idA = Number(req.params.id);
    const idB = Number(req.params.otherId);
    const [a] = await db.select().from(quotations).where(eq(quotations.id, idA)).limit(1);
    const [b] = await db.select().from(quotations).where(eq(quotations.id, idB)).limit(1);
    if (!a || !b) return res.status(404).json({ error: 'Quotation revision not found.' });

    const dtoA = serializeQuotationForRole(
      {
        ...a,
        inputs: a.inputsJson as ProjectInputs,
        technicalResult: a.technicalResultJson as TechnicalCalculationResult,
        pricingResult: a.pricingSummaryJson as InternalPricingResult,
      },
      req.authUser!.role
    );
    const dtoB = serializeQuotationForRole(
      {
        ...b,
        inputs: b.inputsJson as ProjectInputs,
        technicalResult: b.technicalResultJson as TechnicalCalculationResult,
        pricingResult: b.pricingSummaryJson as InternalPricingResult,
      },
      req.authUser!.role
    );

    res.json({
      base: dtoA,
      comparison: dtoB,
      deltaGrandTotal:
        Math.round((dtoB.commercialBoq.grandTotal - dtoA.commercialBoq.grandTotal) * 100) / 100,
      deltaOutlets:
        dtoB.technicalSummary.activeTotalOutlets - dtoA.technicalSummary.activeTotalOutlets,
    });
  } catch (err) {
    console.error('Compare revisions failed:', err);
    res.status(500).json({ error: 'Unable to compare revisions.' });
  }
});

// Approval Workflow: Submit -> Approve (Lock) / Reject / Won / Lost
apiRouter.post(
  '/quotations/:id/submit',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Quotation not found.' });
      if (existing.isLocked) return res.status(409).json({ error: 'Quotation is already approved and locked.' });

      const [updated] = await db
        .update(quotations)
        .set({ status: 'SUBMITTED', updatedAt: new Date() })
        .where(eq(quotations.id, id))
        .returning();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'QUOTE_SUBMITTED',
        entityType: 'QUOTATION',
        entityId: id,
        oldValue: { status: existing.status },
        newValue: { status: 'SUBMITTED' },
        ipAddress: getClientIp(req),
      });

      res.json({ status: updated.status, isLocked: updated.isLocked });
    } catch (err) {
      console.error('Submit quote failed:', err);
      res.status(500).json({ error: 'Unable to submit quotation.' });
    }
  }
);

apiRouter.post(
  '/quotations/:id/approve',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'VIEWER_APPROVER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 500) : '';
      const [existing] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Quotation not found.' });

      const [updated] = await db
        .update(quotations)
        .set({
          status: 'APPROVED',
          isLocked: true,
          approvalNotes: notes,
          approvedByUserId: req.authUser!.id,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(quotations.id, id))
        .returning();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'QUOTE_APPROVED',
        entityType: 'QUOTATION',
        entityId: id,
        oldValue: { status: existing.status, isLocked: existing.isLocked },
        newValue: { status: 'APPROVED', isLocked: true, notes },
        ipAddress: getClientIp(req),
      });

      res.json({ status: updated.status, isLocked: updated.isLocked });
    } catch (err) {
      console.error('Approve quote failed:', err);
      res.status(500).json({ error: 'Unable to approve quotation.' });
    }
  }
);

apiRouter.post(
  '/quotations/:id/reject',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'VIEWER_APPROVER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 500) : '';
      const [existing] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Quotation not found.' });

      const [updated] = await db
        .update(quotations)
        .set({
          status: 'REJECTED',
          isLocked: false,
          approvalNotes: notes,
          updatedAt: new Date(),
        })
        .where(eq(quotations.id, id))
        .returning();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'QUOTE_REJECTED',
        entityType: 'QUOTATION',
        entityId: id,
        oldValue: { status: existing.status },
        newValue: { status: 'REJECTED', notes },
        ipAddress: getClientIp(req),
      });

      res.json({ status: updated.status, isLocked: updated.isLocked });
    } catch (err) {
      console.error('Reject quote failed:', err);
      res.status(500).json({ error: 'Unable to reject quotation.' });
    }
  }
);

apiRouter.patch(
  '/quotations/:id/status',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const nextStatus = req.body?.status;
      if (!['WON', 'LOST'].includes(nextStatus)) {
        return res.status(400).json({ error: 'Status must be WON or LOST.' });
      }
      const [existing] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Quotation not found.' });

      const [updated] = await db
        .update(quotations)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(quotations.id, id))
        .returning();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'QUOTE_STATUS_UPDATED',
        entityType: 'QUOTATION',
        entityId: id,
        oldValue: { status: existing.status },
        newValue: { status: nextStatus },
        ipAddress: getClientIp(req),
      });

      res.json({ status: updated.status });
    } catch (err) {
      console.error('Update quote status failed:', err);
      res.status(500).json({ error: 'Unable to update status.' });
    }
  }
);

// ============================================================================
// 4. SERVER-SIDE PDF GENERATION, ZIP BUNDLING & SMTP EMAIL
// ============================================================================

async function buildDocumentBuffer(params: {
  req: AuthRequest;
  quotationId: number;
  docType: string;
  password?: string;
}) {
  const { req, quotationId, docType, password } = params;
  const user = req.authUser!;

  // CRITICAL RBAC CHECK: Internal Cost Sheet strictly restricted to SUPER_ADMIN & PRICING_MANAGER
  if (docType === 'internal-cost' && !isPrivilegedPricingRole(user.role)) {
    return { status: 403 as const, error: 'Forbidden: Internal Cost Sheet requires Admin or Pricing Manager role.' };
  }

  const [row] = await db
    .select()
    .from(quotations)
    .where(eq(quotations.id, quotationId))
    .limit(1);
  if (!row) {
    return { status: 404 as const, error: 'Quotation not found.' };
  }

  const ctx = await loadEngineContext();
  const generatedAtIso = new Date().toISOString();
  const verificationHash = sha256Hex(
    `${row.quoteNumber}:${row.revision}:${docType}:${generatedAtIso}:${crypto.randomUUID()}`
  );
  const appUrl = (process.env.APP_URL || `http://${req.headers.host || 'localhost:3000'}`).replace(
    /\/$/,
    ''
  );
  const verifyUrl = `${appUrl}/?verify=${verificationHash}`;

  const dto = serializeQuotationForRole(
    {
      ...row,
      inputs: row.inputsJson as ProjectInputs,
      technicalResult: row.technicalResultJson as TechnicalCalculationResult,
      pricingResult: row.pricingSummaryJson as InternalPricingResult,
    },
    user.role
  );

  const pdfOpts = {
    branding: ctx.branding,
    verificationHash,
    verifyUrl,
    generatedByName: user.fullName,
    generatedAtIso,
    userPassword: password,
  };

  let buffer: Buffer;
  let filename: string;
  let contentType = 'application/pdf';
  let dbDocType = 'COMMERCIAL_BOQ';

  const safePrefix = `${row.quoteNumber}_Rev${row.revision}`;

  if (docType === 'technical') {
    dbDocType = 'TECHNICAL_SUMMARY';
    buffer = await generateTechnicalSummaryPdf(dto as SalesQuotationDTO, pdfOpts);
    filename = `${safePrefix}_Technical_Summary.pdf`;
  } else if (docType === 'commercial') {
    dbDocType = 'COMMERCIAL_BOQ';
    buffer = await generateCommercialBoqPdf(dto as SalesQuotationDTO, pdfOpts);
    filename = `${safePrefix}_Commercial_Quotation.pdf`;
  } else if (docType === 'combined') {
    dbDocType = 'COMBINED_CUSTOMER';
    buffer = await generateCombinedCustomerPdf(dto as SalesQuotationDTO, pdfOpts);
    filename = `${safePrefix}_Complete_Quotation.pdf`;
  } else if (docType === 'internal-cost') {
    dbDocType = 'INTERNAL_COST_SHEET';
    buffer = await generateInternalCostSheetPdf(dto as AdminQuotationDTO, pdfOpts);
    filename = `${safePrefix}_CONFIDENTIAL_Cost_Sheet.pdf`;
  } else if (docType === 'zip') {
    dbDocType = 'ZIP_BUNDLE';
    const technicalPdf = await generateTechnicalSummaryPdf(dto as SalesQuotationDTO, pdfOpts);
    const commercialPdf = await generateCommercialBoqPdf(dto as SalesQuotationDTO, pdfOpts);
    const internalCostPdf =
      isPrivilegedPricingRole(user.role) && req.query.includeInternal === 'true'
        ? await generateInternalCostSheetPdf(dto as AdminQuotationDTO, pdfOpts)
        : undefined;
    buffer = await generateQuotationZipBundle({
      quoteNumber: row.quoteNumber,
      revision: row.revision,
      technicalPdf,
      commercialPdf,
      internalCostPdf,
    });
    filename = `${safePrefix}_Quotation_Package.zip`;
    contentType = 'application/zip';
  } else {
    return { status: 400 as const, error: 'Unsupported document type.' };
  }

  await db.insert(pdfDocuments).values({
    quotationId: row.id,
    docType: dbDocType,
    verificationHash,
    generatedByUserId: user.id,
    generatedByName: user.fullName,
  });

  return {
    status: 200 as const,
    buffer,
    filename,
    contentType,
    verificationHash,
    dbDocType,
    quote: row,
  };
}

apiRouter.get(
  '/quotations/:id/pdf/:docType',
  requireAuth,
  rateLimit('pdf', 30, 60_000),
  async (req: AuthRequest, res: Response) => {
    try {
      const quotationId = Number(req.params.id);
      const docType = req.params.docType;
      const password = typeof req.query.password === 'string' ? req.query.password : undefined;

      const result = await buildDocumentBuffer({ req, quotationId, docType, password });
      if (result.status !== 200) {
        return res.status(result.status).json({ error: result.error });
      }

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'PDF_DOWNLOADED',
        entityType: 'PDF_DOCUMENT',
        entityId: `${quotationId}:${result.dbDocType}`,
        newValue: {
          quoteNumber: result.quote.quoteNumber,
          docType: result.dbDocType,
          verificationHash: result.verificationHash,
          passwordProtected: Boolean(password),
        },
        ipAddress: getClientIp(req),
      });

      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('X-Verification-Hash', result.verificationHash);
      return res.send(result.buffer);
    } catch (err) {
      console.error('PDF generation failed:', err);
      return res.status(500).json({ error: 'Unable to generate PDF document.' });
    }
  }
);

apiRouter.post(
  '/quotations/:id/email',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  rateLimit('email', 10, 60_000),
  async (req: AuthRequest, res) => {
    try {
      const parsed = emailQuoteSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email request.' });
      }

      const quotationId = Number(req.params.id);
      const docTypeMap: Record<string, string> = {
        TECHNICAL_SUMMARY: 'technical',
        COMMERCIAL_BOQ: 'commercial',
        COMBINED_CUSTOMER: 'combined',
        ZIP_BUNDLE: 'zip',
      };

      const built = await buildDocumentBuffer({
        req,
        quotationId,
        docType: docTypeMap[parsed.data.docType],
      });
      if (built.status !== 200) {
        return res.status(built.status).json({ error: built.error });
      }

      const emailResult = await sendQuotationEmail({
        to: parsed.data.recipientEmail,
        subject: parsed.data.subject,
        text:
          parsed.data.message ||
          `Please find attached quotation ${built.quote.quoteNumber} Rev ${built.quote.revision}.\n\nVerification Hash: ${built.verificationHash}`,
        attachments: [
          {
            filename: built.filename,
            content: built.buffer,
            contentType: built.contentType,
          },
        ],
      });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'PDF_EMAILED',
        entityType: 'QUOTATION',
        entityId: quotationId,
        newValue: {
          recipient: parsed.data.recipientEmail,
          docType: parsed.data.docType,
          delivered: emailResult.delivered,
          mode: emailResult.mode,
        },
        ipAddress: getClientIp(req),
      });

      return res.json(emailResult);
    } catch (err) {
      console.error('Email quotation failed:', err);
      return res.status(500).json({ error: 'Unable to dispatch email.' });
    }
  }
);

// ============================================================================
// 5. CUSTOMER MASTER CRUD
// ============================================================================

apiRouter.get('/customers', requireAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(customers).orderBy(customers.companyName);
    res.json({ customers: rows });
  } catch (err) {
    console.error('Fetch customers failed:', err);
    res.status(500).json({ error: 'Unable to load customers.' });
  }
});

apiRouter.post(
  '/customers',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = customerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer.' });
      }
      const [created] = await db.insert(customers).values(parsed.data).returning();
      res.status(201).json({ customer: created });
    } catch (err) {
      console.error('Create customer failed:', err);
      res.status(500).json({ error: 'Unable to save customer.' });
    }
  }
);

apiRouter.put(
  '/customers/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER', 'SALES_ENGINEER'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const parsed = customerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer.' });
      }
      const [updated] = await db
        .update(customers)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(customers.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Customer not found.' });
      res.json({ customer: updated });
    } catch (err) {
      console.error('Update customer failed:', err);
      res.status(500).json({ error: 'Unable to update customer.' });
    }
  }
);

apiRouter.delete(
  '/customers/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(customers).where(eq(customers.id, id));
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete customer failed:', err);
      res.status(500).json({ error: 'Unable to delete customer.' });
    }
  }
);

// ============================================================================
// 6. PRICE MASTER (STRICTLY SUPER_ADMIN & PRICING_MANAGER ONLY)
// ============================================================================

apiRouter.get(
  '/price-master',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  async (_req, res) => {
    try {
      const categories = await db
        .select()
        .from(priceCategories)
        .orderBy(priceCategories.sortOrder);
      const rawItems = await db
        .select()
        .from(priceItems)
        .orderBy(priceItems.categoryId, priceItems.sortOrder, priceItems.id);
      const items = rawItems.map((item) => ({
        ...item,
        unitSellingPrice:
          Math.round(Number(item.unitLandedCost) * (1 + Number(item.defaultMarkUpPct)) * 100) /
          100,
      }));
      res.json({ categories, items });
    } catch (err) {
      console.error('Price master fetch failed:', err);
      res.status(500).json({ error: 'Unable to load Price Master.' });
    }
  }
);

apiRouter.post(
  '/price-master/items',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const {
        categoryId,
        partNo,
        description,
        unit = 'Nos',
        unitLandedCost,
        defaultMarkUpPct = 0.3,
        optionGroup = null,
        optionValue = null,
        effectiveDate = new Date().toISOString().slice(0, 10),
      } = req.body;

      if (!categoryId || !partNo || !description || Number(unitLandedCost) < 0) {
        return res.status(400).json({ error: 'Category, Part No, Description, and valid cost are required.' });
      }

      const [created] = await db
        .insert(priceItems)
        .values({
          categoryId: Number(categoryId),
          partNo: String(partNo).trim(),
          description: String(description).trim(),
          unit: String(unit).trim(),
          unitLandedCost: Number(unitLandedCost),
          defaultMarkUpPct: Number(defaultMarkUpPct),
          optionGroup: optionGroup || null,
          optionValue: optionValue || null,
          effectiveDate,
          isActive: true,
        })
        .returning();

      await db
        .insert(quantityRules)
        .values({
          itemPartNo: created.partNo,
          formulaKey: 'FIXED',
          multiplier: 1,
          fixedQuantity: 0,
          notes: 'Added via Price Master',
          isActive: true,
        })
        .onConflictDoNothing();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'PRICE_ITEM_CREATED',
        entityType: 'PRICE_ITEM',
        entityId: created.id,
        newValue: { partNo: created.partNo, unitLandedCost: created.unitLandedCost },
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ item: created });
    } catch (err) {
      console.error('Create price item failed:', err);
      res.status(500).json({ error: 'Unable to create Price Master item (part number may already exist).' });
    }
  }
);

apiRouter.put(
  '/price-master/items/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(priceItems).where(eq(priceItems.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Price item not found.' });

      const newCost = Number(req.body.unitLandedCost ?? existing.unitLandedCost);
      const newMarkup = Number(req.body.defaultMarkUpPct ?? existing.defaultMarkUpPct);
      const effectiveDate = String(
        req.body.effectiveDate || new Date().toISOString().slice(0, 10)
      );
      const reason = String(req.body.reason || 'Price Master update').slice(0, 200);

      if (newCost < 0 || newMarkup < 0 || newMarkup > 5) {
        return res.status(400).json({ error: 'Invalid cost or mark-up value.' });
      }

      const [updated] = await db
        .update(priceItems)
        .set({
          description: req.body.description ? String(req.body.description).trim() : existing.description,
          unit: req.body.unit ? String(req.body.unit).trim() : existing.unit,
          unitLandedCost: newCost,
          defaultMarkUpPct: newMarkup,
          effectiveDate,
          isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(priceItems.id, id))
        .returning();

      if (newCost !== existing.unitLandedCost || newMarkup !== existing.defaultMarkUpPct) {
        await db.insert(priceHistory).values({
          itemId: id,
          oldLandedCost: existing.unitLandedCost,
          newLandedCost: newCost,
          oldMarkUpPct: existing.defaultMarkUpPct,
          newMarkUpPct: newMarkup,
          effectiveDate,
          reason,
          changedByUserId: req.authUser!.id,
          changedByEmail: req.authUser!.email,
        });
      }

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'PRICE_UPDATED',
        entityType: 'PRICE_ITEM',
        entityId: id,
        oldValue: {
          partNo: existing.partNo,
          unitLandedCost: existing.unitLandedCost,
          defaultMarkUpPct: existing.defaultMarkUpPct,
        },
        newValue: {
          partNo: updated.partNo,
          unitLandedCost: updated.unitLandedCost,
          defaultMarkUpPct: updated.defaultMarkUpPct,
          effectiveDate,
          reason,
        },
        ipAddress: getClientIp(req),
      });

      res.json({ item: updated });
    } catch (err) {
      console.error('Update price item failed:', err);
      res.status(500).json({ error: 'Unable to update Price Master item.' });
    }
  }
);

apiRouter.get(
  '/price-master/items/:id/history',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const history = await db
        .select()
        .from(priceHistory)
        .where(eq(priceHistory.itemId, id))
        .orderBy(desc(priceHistory.createdAt));
      res.json({ history });
    } catch (err) {
      console.error('Price history fetch failed:', err);
      res.status(500).json({ error: 'Unable to load price history.' });
    }
  }
);

// Bulk CSV Import (PartNo,UnitLandedCost,MarkUpPct,EffectiveDate)
apiRouter.post(
  '/price-master/import-csv',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const csvText = String(req.body?.csvText || '').trim();
      const effectiveDate = String(
        req.body?.effectiveDate || new Date().toISOString().slice(0, 10)
      );
      if (!csvText) return res.status(400).json({ error: 'CSV content is empty.' });

      const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
      let updatedCount = 0;

      for (const rawLine of lines) {
        const cols = rawLine.split(',').map((c) => c.trim());
        const [partNo, costStr, markupStr] = cols;
        if (!partNo || partNo.toLowerCase() === 'partno' || partNo.toLowerCase() === 'part_no') {
          continue;
        }
        const newCost = Number(costStr);
        if (!Number.isFinite(newCost) || newCost < 0) continue;

        const [existing] = await db
          .select()
          .from(priceItems)
          .where(eq(priceItems.partNo, partNo))
          .limit(1);
        if (!existing) continue;

        const newMarkup =
          markupStr !== undefined && markupStr !== '' && Number.isFinite(Number(markupStr))
            ? Number(markupStr)
            : existing.defaultMarkUpPct;

        await db
          .update(priceItems)
          .set({
            unitLandedCost: newCost,
            defaultMarkUpPct: newMarkup,
            effectiveDate,
            updatedAt: new Date(),
          })
          .where(eq(priceItems.id, existing.id));

        await db.insert(priceHistory).values({
          itemId: existing.id,
          oldLandedCost: existing.unitLandedCost,
          newLandedCost: newCost,
          oldMarkUpPct: existing.defaultMarkUpPct,
          newMarkUpPct: newMarkup,
          effectiveDate,
          reason: 'Bulk CSV Price Master Import',
          changedByUserId: req.authUser!.id,
          changedByEmail: req.authUser!.email,
        });
        updatedCount++;
      }

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'PRICE_BULK_IMPORTED',
        entityType: 'PRICE_MASTER',
        newValue: { updatedCount, effectiveDate },
        ipAddress: getClientIp(req),
      });

      res.json({ updatedCount });
    } catch (err) {
      console.error('CSV bulk import failed:', err);
      res.status(500).json({ error: 'Unable to import CSV prices.' });
    }
  }
);

// ============================================================================
// 7. ENGINEERING RULES, QUANTITY RULES, SETTINGS, USERS & AUDIT LOG (SUPER_ADMIN)
// ============================================================================

apiRouter.get(
  '/admin/settings',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRICING_MANAGER'),
  async (_req, res) => {
    try {
      const ctx = await loadEngineContext();
      res.json({
        settings: ctx.settings,
        commonManifolds: ctx.engineeringConfig.commonManifolds,
        regulatorRules: ctx.engineeringConfig.regulatorRules,
        quantityRules: ctx.quantityRules,
      });
    } catch (err) {
      console.error('Admin settings load failed:', err);
      res.status(500).json({ error: 'Unable to load system settings.' });
    }
  }
);

apiRouter.put(
  '/admin/settings',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const [existing] = await db.select().from(systemSettings).limit(1);
      const b = req.body;

      const [updated] = await db
        .update(systemSettings)
        .set({
          companyName: b.companyName ?? existing.companyName,
          companySubtitle: b.companySubtitle ?? existing.companySubtitle,
          companyAddress: b.companyAddress ?? existing.companyAddress,
          companyPhone: b.companyPhone ?? existing.companyPhone,
          companyEmail: b.companyEmail ?? existing.companyEmail,
          quoteNumberPrefix: b.quoteNumberPrefix ?? existing.quoteNumberPrefix,
          airConsumptionLpm: Number(b.airConsumptionLpm ?? existing.airConsumptionLpm),
          durationMin: Number(b.durationMin ?? existing.durationMin),
          minPobBasis: Number(b.minPobBasis ?? existing.minPobBasis),
          cylCapacity300BarL: Number(b.cylCapacity300BarL ?? existing.cylCapacity300BarL),
          cylCapacity250BarL: Number(b.cylCapacity250BarL ?? existing.cylCapacity250BarL),
          roundUpCylinders:
            b.roundUpCylinders !== undefined ? Boolean(b.roundUpCylinders) : existing.roundUpCylinders,
          stdScba30WithComms: Number(b.stdScba30WithComms ?? existing.stdScba30WithComms),
          stdScba30WithoutComms: Number(b.stdScba30WithoutComms ?? existing.stdScba30WithoutComms),
          stdEscape15WithComms: Number(b.stdEscape15WithComms ?? existing.stdEscape15WithComms),
          stdEscape15WithoutComms: Number(b.stdEscape15WithoutComms ?? existing.stdEscape15WithoutComms),
          outletsPerMusterManifold: Number(
            b.outletsPerMusterManifold ?? existing.outletsPerMusterManifold
          ),
          lifeboatOutletFactor: Number(b.lifeboatOutletFactor ?? existing.lifeboatOutletFactor),
          scheduleGPct: Number(b.scheduleGPct ?? existing.scheduleGPct),
          fullSystemLineMarkupPct: Number(
            b.fullSystemLineMarkupPct ?? existing.fullSystemLineMarkupPct
          ),
          fullSystemFreightPct: Number(b.fullSystemFreightPct ?? existing.fullSystemFreightPct),
          fullSystemCustomsPct: Number(b.fullSystemCustomsPct ?? existing.fullSystemCustomsPct),
          fullSystemSasoPct: Number(b.fullSystemSasoPct ?? existing.fullSystemSasoPct),
          fullSystemOverallMarkupPct: Number(
            b.fullSystemOverallMarkupPct ?? existing.fullSystemOverallMarkupPct
          ),
          standaloneFreightPct: Number(b.standaloneFreightPct ?? existing.standaloneFreightPct),
          standaloneCustomsPct: Number(b.standaloneCustomsPct ?? existing.standaloneCustomsPct),
          standaloneSasoPct: Number(b.standaloneSasoPct ?? existing.standaloneSasoPct),
          standaloneOverallMarkupPct: Number(
            b.standaloneOverallMarkupPct ?? existing.standaloneOverallMarkupPct
          ),
          showUnitPriceDefault:
            b.showUnitPriceDefault !== undefined
              ? Boolean(b.showUnitPriceDefault)
              : existing.showUnitPriceDefault,
          currencyRatesJson: b.currencyRatesJson ?? existing.currencyRatesJson,
          termsTemplatesJson: b.termsTemplatesJson ?? existing.termsTemplatesJson,
          updatedAt: new Date(),
        })
        .where(eq(systemSettings.id, existing.id))
        .returning();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'SETTINGS_UPDATED',
        entityType: 'SYSTEM_SETTINGS',
        entityId: existing.id,
        oldValue: {
          scheduleGPct: existing.scheduleGPct,
          standaloneOverallMarkupPct: existing.standaloneOverallMarkupPct,
          fullSystemLineMarkupPct: existing.fullSystemLineMarkupPct,
        },
        newValue: {
          scheduleGPct: updated.scheduleGPct,
          standaloneOverallMarkupPct: updated.standaloneOverallMarkupPct,
          fullSystemLineMarkupPct: updated.fullSystemLineMarkupPct,
        },
        ipAddress: getClientIp(req),
      });

      res.json({ settings: updated });
    } catch (err) {
      console.error('Update settings failed:', err);
      res.status(500).json({ error: 'Unable to save system settings.' });
    }
  }
);

apiRouter.post(
  '/admin/common-manifolds',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const { location, quantity, outletsPerManifold, craneLink = null } = req.body;
      const [created] = await db
        .insert(commonManifoldLocations)
        .values({
          location: String(location).trim(),
          quantity: Math.max(0, Number(quantity)),
          outletsPerManifold: Math.max(0, Number(outletsPerManifold)),
          craneLink: craneLink || null,
          sortOrder: 99,
          isActive: true,
        })
        .returning();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'RULE_UPDATED',
        entityType: 'COMMON_MANIFOLD',
        entityId: created.id,
        newValue: created,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ row: created });
    } catch (err) {
      console.error('Add common manifold failed:', err);
      res.status(500).json({ error: 'Unable to add manifold location.' });
    }
  }
);

apiRouter.put(
  '/admin/common-manifolds/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { location, quantity, outletsPerManifold, craneLink = null, isActive = true } = req.body;
      const [updated] = await db
        .update(commonManifoldLocations)
        .set({
          location: String(location).trim(),
          quantity: Math.max(0, Number(quantity)),
          outletsPerManifold: Math.max(0, Number(outletsPerManifold)),
          craneLink: craneLink || null,
          isActive: Boolean(isActive),
        })
        .where(eq(commonManifoldLocations.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Location not found.' });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'RULE_UPDATED',
        entityType: 'COMMON_MANIFOLD',
        entityId: id,
        newValue: updated,
        ipAddress: getClientIp(req),
      });
      res.json({ row: updated });
    } catch (err) {
      console.error('Update common manifold failed:', err);
      res.status(500).json({ error: 'Unable to update manifold location.' });
    }
  }
);

apiRouter.delete(
  '/admin/common-manifolds/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(commonManifoldLocations).where(eq(commonManifoldLocations.id, id));
      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'RULE_DELETED',
        entityType: 'COMMON_MANIFOLD',
        entityId: id,
        ipAddress: getClientIp(req),
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete common manifold failed:', err);
      res.status(500).json({ error: 'Unable to delete manifold location.' });
    }
  }
);

apiRouter.put(
  '/admin/regulator-rules/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { label, noOfReg, quantity, isActive = true } = req.body;
      const [updated] = await db
        .update(regulatorRules)
        .set({
          label: String(label).trim(),
          noOfReg: Math.max(0, Number(noOfReg)),
          quantity: Math.max(0, Number(quantity)),
          isActive: Boolean(isActive),
        })
        .where(eq(regulatorRules.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Regulator rule not found.' });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'RULE_UPDATED',
        entityType: 'REGULATOR_RULE',
        entityId: id,
        newValue: updated,
        ipAddress: getClientIp(req),
      });
      res.json({ row: updated });
    } catch (err) {
      console.error('Update regulator rule failed:', err);
      res.status(500).json({ error: 'Unable to update regulator rule.' });
    }
  }
);

apiRouter.put(
  '/admin/quantity-rules/:partNo',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const partNo = req.params.partNo;
      const { formulaKey, multiplier = 1, fixedQuantity = 0, notes = '', isActive = true } = req.body;
      const [updated] = await db
        .update(quantityRules)
        .set({
          formulaKey: String(formulaKey),
          multiplier: Number(multiplier),
          fixedQuantity: Number(fixedQuantity),
          notes: String(notes),
          isActive: Boolean(isActive),
        })
        .where(eq(quantityRules.itemPartNo, partNo))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Quantity rule not found.' });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'RULE_UPDATED',
        entityType: 'QUANTITY_RULE',
        entityId: partNo,
        newValue: updated,
        ipAddress: getClientIp(req),
      });
      res.json({ rule: updated });
    } catch (err) {
      console.error('Update quantity rule failed:', err);
      res.status(500).json({ error: 'Unable to update quantity rule.' });
    }
  }
);

// User Management (SUPER_ADMIN ONLY)
apiRouter.get('/admin/users', requireAuth, requireRoles('SUPER_ADMIN'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        totpEnabled: users.totpEnabled,
        isActive: users.isActive,
        failedLoginAttempts: users.failedLoginAttempts,
        lockedUntil: users.lockedUntil,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(users.id);
    res.json({ users: rows });
  } catch (err) {
    console.error('List users failed:', err);
    res.status(500).json({ error: 'Unable to load users.' });
  }
});

apiRouter.post('/admin/users', requireAuth, requireRoles('SUPER_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user data.' });
    }

    const strengthErr = validatePasswordStrength(parsed.data.password);
    if (strengthErr) return res.status(400).json({ error: strengthErr });

    const [created] = await db
      .insert(users)
      .values({
        uid: `local-${crypto.randomUUID()}`,
        email: parsed.data.email.toLowerCase(),
        fullName: parsed.data.fullName,
        role: parsed.data.role,
        passwordHash: hashPassword(parsed.data.password),
        totpEnabled: false,
        isActive: true,
      })
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        totpEnabled: users.totpEnabled,
        isActive: users.isActive,
        createdAt: users.createdAt,
      });

    await recordAuditEvent({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: created.id,
      newValue: { email: created.email, role: created.role },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ user: created });
  } catch (err) {
    console.error('Create user failed:', err);
    res.status(500).json({ error: 'Unable to create user (email may already exist).' });
  }
});

apiRouter.put(
  '/admin/users/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'User not found.' });

      const updateFields: Partial<typeof users.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (req.body.role) updateFields.role = req.body.role;
      if (req.body.isActive !== undefined) updateFields.isActive = Boolean(req.body.isActive);
      if (req.body.unlockAccount) {
        updateFields.failedLoginAttempts = 0;
        updateFields.lockedUntil = null;
      }
      if (req.body.resetTotp) {
        updateFields.totpEnabled = false;
        updateFields.totpSecret = null;
      }

      const [updated] = await db
        .update(users)
        .set(updateFields)
        .where(eq(users.id, id))
        .returning({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          totpEnabled: users.totpEnabled,
          isActive: users.isActive,
        });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'USER_UPDATED',
        entityType: 'USER',
        entityId: id,
        oldValue: { role: existing.role, isActive: existing.isActive },
        newValue: { role: updated.role, isActive: updated.isActive },
        ipAddress: getClientIp(req),
      });

      res.json({ user: updated });
    } catch (err) {
      console.error('Update user failed:', err);
      res.status(500).json({ error: 'Unable to update user.' });
    }
  }
);

// Append-Only Read-Only Audit Log (SUPER_ADMIN ONLY)
apiRouter.get('/admin/audit-logs', requireAuth, requireRoles('SUPER_ADMIN'), async (req, res) => {
  try {
    const actionFilter = typeof req.query.action === 'string' ? req.query.action : '';
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(200);

    const filtered = actionFilter
      ? rows.filter((r) => r.action === actionFilter)
      : rows;

    res.json({ logs: filtered });
  } catch (err) {
    console.error('Fetch audit logs failed:', err);
    res.status(500).json({ error: 'Unable to load audit logs.' });
  }
});
