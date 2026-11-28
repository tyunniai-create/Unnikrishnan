import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit3,
  FileArchive,
  FileText,
  GitBranch,
  GitCompare,
  Lock,
  Mail,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  apiRequest,
  downloadProtectedFile,
  formatInteger,
  formatMoney,
} from '../lib/api';
import type { QuotationDTO, UserProfile } from '../types/client';

interface QuotationDetailViewProps {
  quotationId: number;
  user: UserProfile;
  onEdit: (quotation: QuotationDTO) => void;
  onSelectRevision: (id: number) => void;
  onBack: () => void;
}

interface RevisionSummary {
  id: number;
  quoteNumber: string;
  revision: number;
  status: string;
  quoteDate: string;
}

export function QuotationDetailView({
  quotationId,
  user,
  onEdit,
  onSelectRevision,
  onBack,
}: QuotationDetailViewProps) {
  const [quote, setQuote] = useState<QuotationDTO | null>(null);
  const [revisions, setRevisions] = useState<RevisionSummary[]>([]);
  const [activeTab, setActiveTab] = useState<'TECHNICAL' | 'COMMERCIAL' | 'INTERNAL'>(
    'TECHNICAL'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pdfPassword, setPdfPassword] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);

  // Override quantity modal (Admin/Pricing only)
  const [overrideTarget, setOverrideTarget] = useState<{
    partNo: string;
    description: string;
    currentQty: number;
  } | null>(null);
  const [overrideQty, setOverrideQty] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  // Email modal
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [emailDocType, setEmailDocType] = useState<
    'COMBINED_CUSTOMER' | 'COMMERCIAL_BOQ' | 'TECHNICAL_SUMMARY' | 'ZIP_BUNDLE'
  >('COMBINED_CUSTOMER');

  // Revision comparison modal
  const [compareResult, setCompareResult] = useState<{
    base: QuotationDTO;
    comparison: QuotationDTO;
    deltaGrandTotal: number;
    deltaOutlets: number;
  } | null>(null);

  // Approval notes
  const [approvalNote, setApprovalNote] = useState('');

  const isPrivileged =
    user.role === 'SUPER_ADMIN' || user.role === 'PRICING_MANAGER';
  const canEdit =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'PRICING_MANAGER' ||
    user.role === 'SALES_ENGINEER';
  const canApprove =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'PRICING_MANAGER' ||
    user.role === 'VIEWER_APPROVER';

  async function loadQuotation() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        quotation: QuotationDTO;
        revisions: RevisionSummary[];
      }>(`/api/quotations/${quotationId}`);
      setQuote(res.quotation);
      setRevisions(res.revisions);
      setEmailSubject(
        `Quotation ${res.quotation.quoteNumber} Rev ${res.quotation.revision} — ${res.quotation.rigVesselName}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quotation.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadQuotation();
  }, [quotationId]);

  async function handleDownload(docType: string, label: string) {
    if (!quote?.id) return;
    setDownloading(docType);
    setError(null);
    setNotice(null);
    try {
      const qs = new URLSearchParams();
      if (pdfPassword.trim()) qs.set('password', pdfPassword.trim());
      const query = qs.toString() ? `?${qs.toString()}` : '';
      const result = await downloadProtectedFile(
        `/api/quotations/${quote.id}/pdf/${docType}${query}`,
        `${quote.quoteNumber}_${docType}.${docType === 'zip' ? 'zip' : 'pdf'}`
      );
      setNotice(
        `${label} downloaded (${result.filename})${
          result.verificationHash
            ? ` · Verification SHA-256: ${result.verificationHash.slice(0, 16)}...`
            : ''
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(null);
    }
  }

  async function handleWorkflowAction(action: 'submit' | 'approve' | 'reject') {
    if (!quote?.id) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/quotations/${quote.id}/${action}`, {
        method: 'POST',
        body: { notes: approvalNote },
      });
      setApprovalNote('');
      await loadQuotation();
      setNotice(`Quotation status updated (${action.toUpperCase()}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow action failed.');
    }
  }

  async function handleMarkOutcome(status: 'WON' | 'LOST') {
    if (!quote?.id) return;
    try {
      await apiRequest(`/api/quotations/${quote.id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      await loadQuotation();
      setNotice(`Quotation marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  async function handleCreateRevision() {
    if (!quote?.id) return;
    try {
      const created = await apiRequest<QuotationDTO>(`/api/quotations/${quote.id}/revise`, {
        method: 'POST',
        body: { mode: 'REVISION' },
      });
      if (created.id) onSelectRevision(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create revision.');
    }
  }

  async function handleCompareRevision(otherId: number) {
    if (!quote?.id || otherId === quote.id) return;
    try {
      const res = await apiRequest<{
        base: QuotationDTO;
        comparison: QuotationDTO;
        deltaGrandTotal: number;
        deltaOutlets: number;
      }>(`/api/quotations/${otherId}/compare/${quote.id}`);
      setCompareResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    }
  }

  async function handleSaveOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!quote?.id || !overrideTarget) return;
    setError(null);
    try {
      const updated = await apiRequest<QuotationDTO>(
        `/api/quotations/${quote.id}/override-qty`,
        {
          method: 'POST',
          body: {
            partNo: overrideTarget.partNo,
            overrideQuantity: Number(overrideQty),
            overrideReason,
          },
        }
      );
      setQuote(updated);
      setOverrideTarget(null);
      setOverrideReason('');
      setNotice(`Quantity override logged for ${overrideTarget.partNo}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Override failed.');
    }
  }

  async function handleSendEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!quote?.id) return;
    setError(null);
    try {
      const res = await apiRequest<{ delivered: boolean; message: string }>(
        `/api/quotations/${quote.id}/email`,
        {
          method: 'POST',
          body: {
            recipientEmail: emailTo,
            subject: emailSubject,
            message: emailMessage,
            docType: emailDocType,
          },
        }
      );
      setShowEmailModal(false);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email dispatch failed.');
    }
  }

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading quotation...</div>;
  }

  if (!quote) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
        {error || 'Quotation not found.'}
      </div>
    );
  }

  const tech = quote.technicalSummary;
  const cost = quote.internalCostSheet; // Undefined for Sales & Viewer roles!

  return (
    <div className="space-y-6">
      {/* Top Header & Workflow Actions */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
              <button type="button" onClick={onBack} className="hover:text-slate-900 underline">
                All Quotations
              </button>
              <span>·</span>
              <span>{quote.quoteType.replace(/_/g, ' ')}</span>
              <span>·</span>
              <span className="font-semibold text-slate-900">{quote.status}</span>
              {quote.isLocked && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <Lock className="w-3 h-3" /> Final & Locked
                  </span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 font-mono">
              {quote.quoteNumber}{' '}
              <span className="text-slate-500 font-normal">Rev {quote.revision}</span>
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {quote.clientName} · {quote.rigVesselName} · Ref: {quote.projectReference} ·{' '}
              {quote.location}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && !quote.isLocked && (
              <button
                type="button"
                onClick={() => onEdit(quote)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Inputs</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleCreateRevision}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>New Revision</span>
              </button>
            )}
            {canEdit && quote.status === 'DRAFT' && (
              <button
                type="button"
                onClick={() => handleWorkflowAction('submit')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 text-amber-400" />
                <span>Submit for Approval</span>
              </button>
            )}
            {canEdit && quote.status === 'APPROVED' && (
              <>
                <button
                  type="button"
                  onClick={() => handleMarkOutcome('WON')}
                  className="px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                >
                  Mark Won
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkOutcome('LOST')}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                >
                  Mark Lost
                </button>
              </>
            )}
          </div>
        </div>

        {/* Manager Approval Bar */}
        {canApprove && quote.status === 'SUBMITTED' && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1">
              <div className="text-xs font-semibold text-amber-900">
                Pending Commercial Approval
              </div>
              <input
                type="text"
                value={approvalNote}
                onChange={(e) => setApprovalNote(e.target.value)}
                placeholder="Optional approval or rejection comment..."
                className="mt-1.5 w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded focus:outline-none focus:border-slate-900"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleWorkflowAction('approve')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve & Lock PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleWorkflowAction('reject')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-800 bg-white border border-red-300 hover:bg-red-50 rounded-md whitespace-nowrap"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Reject</span>
              </button>
            </div>
          </div>
        )}

        {/* Revisions switcher */}
        {revisions.length > 1 && (
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-slate-600">Revisions:</span>
            {revisions.map((r) => (
              <div key={r.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectRevision(r.id)}
                  className={`px-2.5 py-1 rounded font-mono ${
                    r.id === quote.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Rev {r.revision} ({r.status})
                </button>
                {r.id !== quote.id && (
                  <button
                    type="button"
                    onClick={() => handleCompareRevision(r.id)}
                    title={`Compare Rev ${r.revision} vs Rev ${quote.revision}`}
                    className="p-1 text-slate-500 hover:text-slate-900"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Server-Side PDF & Dispatch Toolbar */}
        <div className="pt-4 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('technical', 'Technical Summary PDF')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{downloading === 'technical' ? 'Generating...' : 'Technical PDF'}</span>
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('commercial', 'Commercial BOQ PDF')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading === 'commercial' ? 'Generating...' : 'Commercial BOQ PDF'}</span>
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('combined', 'Combined Customer PDF')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>{downloading === 'combined' ? 'Generating...' : 'Combined PDF'}</span>
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('zip', 'Quotation ZIP Bundle')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>ZIP Package</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowEmailModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email Client</span>
              </button>
            )}
            {isPrivileged && cost && (
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => handleDownload('internal-cost', 'CONFIDENTIAL Internal Cost Sheet')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-900 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Internal Cost Sheet PDF</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="pdf-pass-input" className="text-[11px] text-slate-500 whitespace-nowrap">
              Optional PDF Password:
            </label>
            <input
              id="pdf-pass-input"
              type="password"
              value={pdfPassword}
              onChange={(e) => setPdfPassword(e.target.value)}
              placeholder="Lock editing"
              className="w-36 px-2.5 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:border-slate-900"
            />
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {/* Role-Gated View Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('TECHNICAL')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'TECHNICAL'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Technical Summary
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('COMMERCIAL')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'COMMERCIAL'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Commercial Quotation / BOQ
        </button>
        {isPrivileged && cost && (
          <button
            type="button"
            onClick={() => setActiveTab('INTERNAL')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'INTERNAL'
                ? 'bg-red-900 text-white shadow-xs'
                : 'text-red-800 hover:bg-red-50'
            }`}
          >
            Internal Cost & Margin Sheet (Confidential)
          </button>
        )}
      </div>

      {/* TAB 1: Technical Summary (Customer-Safe Results Only) */}
      {activeTab === 'TECHNICAL' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Air Required</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatInteger(tech.totalAirL)} L
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                POB Design Basis: {tech.pobBasis} {tech.minPobApplied ? '(Min Floor)' : ''}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">50L × 300 Bar Cylinders</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {tech.cylinders300BarRounded}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Exact demand: {tech.cylinders300BarExact} · 250-bar: {tech.cylinders250BarRounded}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Outlets (Excl / Incl G)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {tech.totalOutletsExclG} / {tech.totalOutletsInclG}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Active design: {tech.activeTotalOutlets} outlets
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Regulators</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {tech.totalRegulators}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Includes {tech.craneRegulators} crane regulators
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">
                Distribution Outlets Breakdown
              </h2>
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 text-left">Zone</th>
                    <th className="py-2 text-right">Excl. Schedule G</th>
                    <th className="py-2 text-right">Incl. Schedule G</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums">
                  <tr>
                    <td className="py-2.5 font-sans text-slate-800">Common Manifold Outlets</td>
                    <td className="py-2.5 text-right">{tech.commonOutlets}</td>
                    <td className="py-2.5 text-right">{tech.commonOutlets}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-sans text-slate-800">
                      Muster Station Outlets (Port {tech.musterOutletsPort} / Stbd{' '}
                      {tech.musterOutletsStbd} / Fwd {tech.musterOutletsFwd})
                    </td>
                    <td className="py-2.5 text-right">{tech.totalMusterOutlets}</td>
                    <td className="py-2.5 text-right">{tech.totalMusterOutletsG}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-sans text-slate-800">Lifeboat Outlets</td>
                    <td className="py-2.5 text-right">{tech.totalLifeboatOutlets}</td>
                    <td className="py-2.5 text-right">{tech.totalLifeboatOutlets}</td>
                  </tr>
                  <tr className="font-bold text-slate-900 bg-slate-50">
                    <td className="py-2.5 px-2 font-sans">Total Breathing Air Outlets</td>
                    <td className="py-2.5 text-right">{tech.totalOutletsExclG}</td>
                    <td className="py-2.5 px-2 text-right">{tech.totalOutletsInclG}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">
                SCBA, Escape & Lifeboat Schedule
              </h2>
              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-600">Escape Requirement (POB / Schedule G)</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {tech.escapePob} / {tech.escapePobScheduleG}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-600">30-Min SCBA (With / Without Comms)</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {tech.stdScba30WithComms} / {tech.stdScba30WithoutComms}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-600">15-Min Standard Escape (With / Without Comms)</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {tech.stdEscape15WithComms} / {tech.stdEscape15WithoutComms}
                  </dd>
                </div>
                {tech.lifeboatCapacities
                  .filter((lb) => lb.totalCapacity > 0)
                  .map((lb) => (
                    <div key={lb.name} className="py-2 flex justify-between">
                      <dt className="text-slate-600">
                        {lb.name} ({lb.pobPerBoat} × {lb.quantity})
                      </dt>
                      <dd className="font-mono font-semibold text-slate-900">
                        {lb.totalCapacity} POB
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Commercial BOQ (Customer-Safe — Zero Costs, Zero Markups, Zero-Qty Hidden) */}
      {activeTab === 'COMMERCIAL' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Commercial Bill of Quantities ({quote.commercialBoq.currency})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Zero-quantity lines are hidden automatically. Customer-safe commercial selling
                prices only.
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Grand Total</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {formatMoney(quote.commercialBoq.grandTotal, quote.commercialBoq.currency)}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 w-28">Part No</th>
                  <th className="py-3 px-4">Equipment Description</th>
                  <th className="py-3 px-3 text-center w-16">Unit</th>
                  <th className="py-3 px-3 text-right w-20">Qty</th>
                  {quote.showUnitPriceOnPdf && (
                    <th className="py-3 px-4 text-right w-32">Unit Price</th>
                  )}
                  <th className="py-3 px-5 text-right w-36">Total Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {quote.commercialBoq.categories.map((cat) => (
                  <React.Fragment key={cat.categoryCode}>
                    <tr className="bg-slate-900 text-white">
                      <td
                        colSpan={quote.showUnitPriceOnPdf ? 5 : 4}
                        className="py-2.5 px-4 font-semibold"
                      >
                        {cat.categoryName}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-semibold text-amber-300">
                        {formatMoney(cat.subtotal, quote.commercialBoq.currency)}
                      </td>
                    </tr>
                    {cat.lines.map((line) => (
                      <tr key={line.partNo} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {line.partNo}
                        </td>
                        <td className="py-2.5 px-4 text-slate-900">{line.description}</td>
                        <td className="py-2.5 px-3 text-center text-slate-600">{line.unit}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatInteger(line.quantity)}
                        </td>
                        {quote.showUnitPriceOnPdf && (
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatMoney(line.unitPrice ?? 0, quote.commercialBoq.currency)}
                          </td>
                        )}
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(line.totalPrice, quote.commercialBoq.currency)}
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Internal Cost & Margin Sheet (STRICTLY SUPER_ADMIN & PRICING_MANAGER ONLY) */}
      {activeTab === 'INTERNAL' && isPrivileged && cost && (
        <div className="space-y-6">
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-red-900">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                CONFIDENTIAL – INTERNAL USE ONLY · Restricted to Super Admin & Pricing Manager
              </span>
            </div>
            <span className="text-xs font-mono text-red-800">
              Net Gross Margin: {cost.overallMarginPct.toFixed(2)}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Landed Cost</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatMoney(cost.grandTotalLandedCost, cost.currency)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Gross Profit (GP)</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {formatMoney(cost.grandTotalGrossProfit, cost.currency)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Customer Selling Price</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatMoney(cost.grandTotalSellPrice, cost.currency)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Freight / Customs / SASO</div>
              <div className="text-sm font-mono tabular-nums text-slate-800 mt-1.5">
                {(cost.freightPct * 100).toFixed(1)}% / {(cost.customsPct * 100).toFixed(1)}% /{' '}
                {(cost.sasoPct * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Fees: {formatMoney(cost.freightAmount + cost.customsAmount + cost.sasoAmount, cost.currency)}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                    <th className="py-3 px-3">Part No</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-2 text-right">Qty</th>
                    <th className="py-3 px-3 text-right">Unit Cost</th>
                    <th className="py-3 px-3 text-right">Landed Cost</th>
                    <th className="py-3 px-2 text-right">MkUp</th>
                    <th className="py-3 px-3 text-right">Gross Profit</th>
                    <th className="py-3 px-3 text-right">Sell Total</th>
                    {!quote.isLocked && <th className="py-3 px-3 text-right">Override</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {cost.categories.map((cat) => (
                    <React.Fragment key={cat.categoryCode}>
                      <tr className="bg-slate-800 text-white">
                        <td colSpan={4} className="py-2 px-3 font-semibold">
                          {cat.categoryName}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatMoney(cat.totalLandedCost, cost.currency)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-300">
                          {cat.marginPct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-300">
                          {formatMoney(cat.totalGrossProfit, cost.currency)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                          {formatMoney(cat.subtotal, cost.currency)}
                        </td>
                        {!quote.isLocked && <td />}
                      </tr>
                      {cat.lines.map((l) => (
                        <tr key={l.partNo} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {l.partNo}
                          </td>
                          <td className="py-2.5 px-3 text-slate-900">
                            <div>{l.description}</div>
                            {l.overrideReason && (
                              <div className="text-[11px] text-amber-700 mt-0.5">
                                Override (auto {l.autoQuantity} → {l.quantity}): {l.overrideReason}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {formatInteger(l.quantity)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatMoney(l.unitLandedCost, cost.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                            {formatMoney(l.totalLandedCost, cost.currency)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                            {(l.markUpPct * 100).toFixed(0)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {formatMoney(l.grossProfit, cost.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMoney(l.totalPrice, cost.currency)}
                          </td>
                          {!quote.isLocked && (
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideTarget({
                                    partNo: l.partNo,
                                    description: l.description,
                                    currentQty: l.quantity,
                                  });
                                  setOverrideQty(String(l.quantity));
                                  setOverrideReason(l.overrideReason || '');
                                }}
                                className="text-slate-600 hover:text-slate-900 underline"
                              >
                                Qty
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Quantity Override Modal (Audit-Logged) */}
      {overrideTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6">
            <h3 className="text-base font-semibold text-slate-900">
              Override Calculated BOQ Quantity
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              {overrideTarget.partNo} — {overrideTarget.description}
            </p>
            <form onSubmit={handleSaveOverride} className="mt-4 space-y-4">
              <div>
                <label htmlFor="ovr-qty" className="block text-xs font-medium text-slate-700 mb-1">
                  New Quantity
                </label>
                <input
                  id="ovr-qty"
                  type="number"
                  min={0}
                  value={overrideQty}
                  onChange={(e) => setOverrideQty(e.target.value)}
                  required
                  className="excel-input w-full px-3 py-2 text-sm rounded-md"
                />
              </div>
              <div>
                <label
                  htmlFor="ovr-reason"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Mandatory Audit Reason
                </label>
                <textarea
                  id="ovr-reason"
                  rows={3}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="e.g. Client requested 20% spare couplings per Aramco inspector note"
                  required
                  minLength={5}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                >
                  Apply & Log Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Email Client Modal */}
      {showEmailModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6">
            <h3 className="text-base font-semibold text-slate-900">
              Email Quotation Package to Client
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Sends customer-safe PDFs only (never internal cost sheets) and logs dispatch in the
              audit trail.
            </p>
            <form onSubmit={handleSendEmail} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="email-to" className="block text-xs font-medium text-slate-700 mb-1">
                  Recipient Email
                </label>
                <input
                  id="email-to"
                  type="email"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="email-doc" className="block text-xs font-medium text-slate-700 mb-1">
                  Attachment Package
                </label>
                <select
                  id="email-doc"
                  value={emailDocType}
                  onChange={(e) => setEmailDocType(e.target.value as typeof emailDocType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="COMBINED_CUSTOMER">Combined PDF (Technical + Commercial)</option>
                  <option value="COMMERCIAL_BOQ">Commercial BOQ PDF Only</option>
                  <option value="TECHNICAL_SUMMARY">Technical Summary PDF Only</option>
                  <option value="ZIP_BUNDLE">ZIP Archive (Both PDFs)</option>
                </select>
              </div>
              <div>
                <label htmlFor="email-sub" className="block text-xs font-medium text-slate-700 mb-1">
                  Subject
                </label>
                <input
                  id="email-sub"
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="email-msg" className="block text-xs font-medium text-slate-700 mb-1">
                  Message
                </label>
                <textarea
                  id="email-msg"
                  rows={3}
                  value={emailMessage}
                  onChange={(e) => setEmailMessage(e.target.value)}
                  placeholder="Dear Client, please find attached our technical and commercial proposal..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEmailModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                >
                  Send Email
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revision Comparison Modal */}
      {compareResult && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Revision Comparison: Rev {compareResult.base.revision} vs Rev{' '}
                {compareResult.comparison.revision}
              </h3>
              <button
                type="button"
                onClick={() => setCompareResult(null)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left">Metric</th>
                  <th className="py-2 text-right">Rev {compareResult.base.revision}</th>
                  <th className="py-2 text-right">Rev {compareResult.comparison.revision}</th>
                  <th className="py-2 text-right">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                <tr>
                  <td className="py-2 font-sans text-slate-800">POB</td>
                  <td className="py-2 text-right">{compareResult.base.inputs.pob}</td>
                  <td className="py-2 text-right">{compareResult.comparison.inputs.pob}</td>
                  <td className="py-2 text-right">
                    {compareResult.comparison.inputs.pob - compareResult.base.inputs.pob}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-slate-800">Active Outlets</td>
                  <td className="py-2 text-right">
                    {compareResult.base.technicalSummary.activeTotalOutlets}
                  </td>
                  <td className="py-2 text-right">
                    {compareResult.comparison.technicalSummary.activeTotalOutlets}
                  </td>
                  <td className="py-2 text-right">{compareResult.deltaOutlets}</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans font-semibold text-slate-900">
                    Commercial Grand Total
                  </td>
                  <td className="py-2 text-right">
                    {formatMoney(
                      compareResult.base.commercialBoq.grandTotal,
                      compareResult.base.currency
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {formatMoney(
                      compareResult.comparison.commercialBoq.grandTotal,
                      compareResult.comparison.currency
                    )}
                  </td>
                  <td className="py-2 text-right font-semibold">
                    {compareResult.deltaGrandTotal >= 0 ? '+' : ''}
                    {formatMoney(
                      compareResult.deltaGrandTotal,
                      compareResult.comparison.currency
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
