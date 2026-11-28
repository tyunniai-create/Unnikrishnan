import React, { useEffect, useState } from 'react';
import { Copy, GitBranch, Lock, Search } from 'lucide-react';
import { apiRequest, formatInteger, formatMoney } from '../lib/api';
import type { QuotationListItem, UserProfile } from '../types/client';

interface ProjectsViewProps {
  user: UserProfile;
  onOpenQuotation: (id: number) => void;
  onNewQuotation: () => void;
}

const STATUS_TABS = ['ALL', 'DRAFT', 'SUBMITTED', 'APPROVED', 'WON', 'REJECTED', 'LOST'];

export function ProjectsView({
  user,
  onOpenQuotation,
  onNewQuotation,
}: ProjectsViewProps) {
  const [items, setItems] = useState<QuotationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const canModify =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'PRICING_MANAGER' ||
    user.role === 'SALES_ENGINEER';

  async function loadList() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest<{ quotations: QuotationListItem[] }>(
        `/api/quotations?${params.toString()}`
      );
      setItems(res.quotations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quotations.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadList();
    }, 150);
    return () => clearTimeout(timer);
  }, [statusFilter, search]);

  async function handleReviseOrDuplicate(id: number, mode: 'REVISION' | 'DUPLICATE') {
    setBusyId(id);
    try {
      const created = await apiRequest<{ id: number }>(`/api/quotations/${id}/revise`, {
        method: 'POST',
        body: { mode },
      });
      if (created.id) {
        onOpenQuotation(created.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Projects & Quotations
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Search, filter, revise, and track offshore Breathing Air Cascade quotations.
          </p>
        </div>
        {canModify && (
          <button
            type="button"
            onClick={onNewQuotation}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md whitespace-nowrap self-start sm:self-auto"
          >
            New Quotation
          </button>
        )}
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'ALL' ? 'All Statuses' : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search quotations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quote no, client, rig..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Quotations Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading quotations...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">No matching quotations found</p>
            <p className="text-xs text-slate-500 mt-1">
              Adjust your search filters or start a new estimation project.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Quote / Rev</th>
                  <th className="py-3 px-4">Client & Rig / Vessel</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Active Outlets</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Total Selling Price</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {items.map((q) => (
                  <tr key={q.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenQuotation(q.id)}
                        className="hover:underline inline-flex items-center gap-1.5"
                      >
                        <span>
                          {q.quoteNumber} · Rev {q.revision}
                        </span>
                        {q.isLocked && (
                          <Lock className="w-3 h-3 text-emerald-700" aria-label="Approved and locked" />
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900">{q.clientName}</div>
                      <div className="text-xs text-slate-500">
                        {q.rigVesselName} · {q.projectReference} · {q.quoteDate}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {q.quoteType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {formatInteger(q.activeTotalOutlets || 0)}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {q.status}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {formatMoney(q.grandTotal, q.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenQuotation(q.id)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                        >
                          Open
                        </button>
                        {canModify && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === q.id}
                              onClick={() => handleReviseOrDuplicate(q.id, 'REVISION')}
                              title="Create next revision (Rev N+1)"
                              aria-label={`Create new revision for ${q.quoteNumber}`}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                            >
                              <GitBranch className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === q.id}
                              onClick={() => handleReviseOrDuplicate(q.id, 'DUPLICATE')}
                              title="Duplicate as new quotation"
                              aria-label={`Duplicate ${q.quoteNumber}`}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
