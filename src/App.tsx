import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Search, ShieldCheck } from 'lucide-react';
import { apiRequest, setWorkspaceRole } from './lib/api';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { ProjectsView } from './components/ProjectsView';
import { EstimationWizard } from './components/EstimationWizard';
import { QuotationDetailView } from './components/QuotationDetailView';
import { CustomersView } from './components/CustomersView';
import type {
  ActiveNavSection,
  AppBranding,
  QuotationDTO,
  UserProfile,
  UserRole,
  VerificationResult,
} from './types/client';

const PriceMasterView = lazy(() =>
  import('./components/PriceMasterView').then((m) => ({ default: m.PriceMasterView }))
);
const EngineeringRulesView = lazy(() =>
  import('./components/EngineeringRulesView').then((m) => ({ default: m.EngineeringRulesView }))
);
const UsersAuditView = lazy(() =>
  import('./components/UsersAuditView').then((m) => ({ default: m.UsersAuditView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

const DEFAULT_ROLE_PROFILES: Record<UserRole, UserProfile> = {
  SUPER_ADMIN: {
    id: 1,
    email: 'admin@servegas.com',
    fullName: 'Chief Estimation Admin',
    role: 'SUPER_ADMIN',
    totpEnabled: false,
  },
  PRICING_MANAGER: {
    id: 2,
    email: 'pricing@servegas.com',
    fullName: 'Commercial Pricing Manager',
    role: 'PRICING_MANAGER',
    totpEnabled: false,
  },
  SALES_ENGINEER: {
    id: 3,
    email: 'estimation@servegas.com',
    fullName: 'Senior Estimation Engineer',
    role: 'SALES_ENGINEER',
    totpEnabled: false,
  },
  VIEWER_APPROVER: {
    id: 4,
    email: 'approvals@servegas.com',
    fullName: 'Commercial Approver',
    role: 'VIEWER_APPROVER',
    totpEnabled: false,
  },
};

function PdfVerifierPanel({ initialHash }: { initialHash?: string | null }) {
  const [hashInput, setHashInput] = useState(initialHash || '');
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);

  async function runVerify(target?: string) {
    const query = (target ?? hashInput).trim();
    if (!query) return;
    setVerifying(true);
    setResult(null);
    try {
      const res = await apiRequest<VerificationResult>(
        `/api/verify/${encodeURIComponent(query)}`
      );
      setResult(res);
    } catch (err) {
      setResult({
        verified: false,
        message: err instanceof Error ? err.message : 'Hash not found in issued PDF registry.',
      });
    } finally {
      setVerifying(false);
    }
  }

  useEffect(() => {
    if (initialHash) {
      runVerify(initialHash);
    }
  }, [initialHash]);

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Verify Quotation PDF Authenticity
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Enter the SHA-256 verification hash printed in any issued PDF footer or scanned from its
          QR code.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runVerify();
        }}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
      >
        <div>
          <label htmlFor="pdf-verify-hash" className="block text-xs font-medium text-slate-700 mb-1.5">
            Document Verification Hash (SHA-256)
          </label>
          <input
            id="pdf-verify-hash"
            type="text"
            value={hashInput}
            onChange={(e) => setHashInput(e.target.value)}
            placeholder="Paste full or prefix SHA-256 hash..."
            required
            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
          />
        </div>
        <button
          type="submit"
          disabled={verifying}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-60"
        >
          <Search className="w-3.5 h-3.5 text-amber-400" />
          <span>{verifying ? 'Verifying...' : 'Verify Document'}</span>
        </button>

        {result && (
          <div
            className={`p-4 rounded-md border text-xs ${
              result.verified
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {result.verified ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Authentic Quotation Document Verified</span>
                </div>
                <div>
                  <strong>{result.companyName}</strong> · {result.quoteNumber} (Rev {result.revision})
                </div>
                <div>
                  Client: {result.clientName} · Vessel: {result.rigVesselName}
                </div>
                <div className="text-slate-600">
                  Document: {result.docType} · Status: {result.status} · Issued by {result.issuedBy}
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{result.message}</span>
              </div>
            )}
          </div>
        )}
      </form>

      <div className="flex items-start gap-2.5 text-xs text-slate-500">
        <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        <span>
          Every generated PDF is hashed server-side and recorded in the immutable audit registry at
          download time.
        </span>
      </div>
    </div>
  );
}

export default function App() {
  const initialVerifyHash = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verify');
  }, []);

  const [user, setUser] = useState<UserProfile>(DEFAULT_ROLE_PROFILES.SUPER_ADMIN);
  const [roleSwitchKey, setRoleSwitchKey] = useState(0);
  const [branding, setBranding] = useState<AppBranding>({
    companyName: 'SERVEGAS',
    companySubtitle: 'BREATHING AIR CASCADE SYSTEM – SAUDI ARAMCO SPECIFICATION',
    showUnitPriceDefault: true,
    currencies: ['USD', 'SAR', 'AED', 'INR'],
  });

  const [activeSection, setActiveSection] = useState<ActiveNavSection>(
    initialVerifyHash ? 'verify' : 'dashboard'
  );
  const [selectedQuotationId, setSelectedQuotationId] = useState<number | null>(null);
  const [editingQuotation, setEditingQuotation] = useState<QuotationDTO | null>(null);

  async function refreshBranding() {
    try {
      const me = await apiRequest<{ user: UserProfile; branding: AppBranding }>('/api/auth/me');
      if (me.user) setUser(me.user);
      if (me.branding) setBranding(me.branding);
    } catch {
      // Keep default branding if server is warming up
    }
  }

  useEffect(() => {
    setWorkspaceRole('SUPER_ADMIN');
    refreshBranding();
  }, []);

  function handleChangeRole(nextRole: UserRole) {
    setWorkspaceRole(nextRole);
    setUser(DEFAULT_ROLE_PROFILES[nextRole]);
    setRoleSwitchKey((k) => k + 1);

    // Redirect away from restricted governance views when switching to Sales/Viewer
    if (
      (activeSection === 'price-master' &&
        nextRole !== 'SUPER_ADMIN' &&
        nextRole !== 'PRICING_MANAGER') ||
      ((activeSection === 'engineering-rules' ||
        activeSection === 'users-audit' ||
        activeSection === 'settings') &&
        nextRole !== 'SUPER_ADMIN') ||
      (activeSection === 'wizard' && nextRole === 'VIEWER_APPROVER')
    ) {
      setActiveSection('dashboard');
    }
  }

  const breadcrumbsMap: Record<ActiveNavSection, string[]> = {
    dashboard: ['Workspace', 'Dashboard'],
    projects: ['Workspace', 'Projects & Quotations'],
    wizard: [
      'Workspace',
      editingQuotation ? `Edit ${editingQuotation.quoteNumber}` : 'New Estimation Wizard',
    ],
    quotation: ['Workspace', 'Projects & Quotations', `Quotation #${selectedQuotationId || ''}`],
    customers: ['Workspace', 'Customer Master'],
    verify: ['Workspace', 'Verify PDF Authenticity'],
    'price-master': ['Governance', 'Price Master'],
    'engineering-rules': ['Governance', 'Engineering & Quantity Rules'],
    'users-audit': ['Governance', 'Users & Audit Log'],
    settings: ['Governance', 'Settings & Branding'],
  };

  function openNewWizard() {
    setEditingQuotation(null);
    setActiveSection('wizard');
  }

  function openQuotation(id: number) {
    setSelectedQuotationId(id);
    setActiveSection('quotation');
  }

  return (
    <Layout
      user={user}
      branding={branding}
      activeSection={activeSection}
      breadcrumbs={breadcrumbsMap[activeSection]}
      onNavigate={(section) => {
        if (section === 'wizard') {
          setEditingQuotation(null);
        }
        setActiveSection(section);
      }}
      onNewQuotation={openNewWizard}
      onChangeRole={handleChangeRole}
    >
      {activeSection === 'dashboard' && (
        <DashboardView
          key={`dash-${roleSwitchKey}`}
          user={user}
          onOpenQuotation={openQuotation}
          onNewQuotation={openNewWizard}
          onViewAllProjects={() => setActiveSection('projects')}
        />
      )}

      {activeSection === 'projects' && (
        <ProjectsView
          key={`proj-${roleSwitchKey}`}
          user={user}
          onOpenQuotation={openQuotation}
          onNewQuotation={openNewWizard}
        />
      )}

      {activeSection === 'wizard' && (
        <EstimationWizard
          key={`wiz-${roleSwitchKey}-${editingQuotation?.id ?? 'new'}`}
          user={user}
          branding={branding}
          editingQuotation={editingQuotation}
          onSaved={(id) => {
            setEditingQuotation(null);
            openQuotation(id);
          }}
          onCancel={() => {
            setEditingQuotation(null);
            setActiveSection(selectedQuotationId ? 'quotation' : 'projects');
          }}
        />
      )}

      {activeSection === 'quotation' && selectedQuotationId && (
        <QuotationDetailView
          key={`quote-${selectedQuotationId}-${roleSwitchKey}`}
          quotationId={selectedQuotationId}
          user={user}
          onEdit={(q) => {
            setEditingQuotation(q);
            setActiveSection('wizard');
          }}
          onSelectRevision={(revId) => setSelectedQuotationId(revId)}
          onBack={() => setActiveSection('projects')}
        />
      )}

      {activeSection === 'customers' && (
        <CustomersView key={`cust-${roleSwitchKey}`} user={user} />
      )}

      {activeSection === 'verify' && <PdfVerifierPanel initialHash={initialVerifyHash} />}

      <Suspense
        fallback={
          <div className="p-8 text-sm text-slate-500">Loading governance console...</div>
        }
      >
        {activeSection === 'price-master' &&
          (user.role === 'SUPER_ADMIN' || user.role === 'PRICING_MANAGER') && (
            <PriceMasterView key={`pm-${roleSwitchKey}`} />
          )}

        {activeSection === 'engineering-rules' && user.role === 'SUPER_ADMIN' && (
          <EngineeringRulesView key={`er-${roleSwitchKey}`} />
        )}

        {activeSection === 'users-audit' && user.role === 'SUPER_ADMIN' && (
          <UsersAuditView key={`ua-${roleSwitchKey}`} />
        )}

        {activeSection === 'settings' && user.role === 'SUPER_ADMIN' && (
          <SettingsView key={`set-${roleSwitchKey}`} onBrandingUpdated={refreshBranding} />
        )}
      </Suspense>
    </Layout>
  );
}
