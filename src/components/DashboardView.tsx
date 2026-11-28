import React, { useEffect, useState } from 'react';
import { ArrowRight, Calculator, FileText, Lock } from 'lucide-react';
import { apiRequest, formatMoney } from '../lib/api';
import type { DashboardData, UserProfile } from '../types/client';

interface DashboardViewProps {
  user: UserProfile;
  onOpenQuotation: (id: number) => void;
  onNewQuotation: () => void;
  onViewAllProjects: () => void;
}

const STATUS_STYLE: Record<string, string> = {
  DRAFT: 'text-slate-600',
  SUBMITTED: 'text-amber-700 font-medium',
  APPROVED: 'text-emerald-700 font-semibold',
  WON: 'text-emerald-800 font-semibold',
  REJECTED: 'text-red-700 font-medium',
  LOST: 'text-slate-500',
};

export function DashboardView({
  user,
  onOpenQuotation,
  onNewQuotation,
  onViewAllProjects,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<DashboardData>('/api/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const canCreate =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'PRICING_MANAGER' ||
    user.role === 'SALES_ENGINEER';

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const stats = [
    {
      label: 'Total Quotations',
      value: String(data.totalProjects),
      sub: `${data.statusCounts.DRAFT || 0} draft · ${data.statusCounts.SUBMITTED || 0} pending`,
    },
    {
      label: 'Pending Approval',
      value: String(data.statusCounts.SUBMITTED || 0),
      sub: 'Awaiting manager sign-off',
    },
    {
      label: 'Approved & Won',
      value: String((data.statusCounts.APPROVED || 0) + (data.statusCounts.WON || 0)),
      sub: `${data.statusCounts.APPROVED || 0} approved · ${data.statusCounts.WON || 0} won`,
    },
    ...(data.totalQuotedValueUsd !== null
      ? [
          {
            label: 'Total Quoted Pipeline (USD Eq.)',
            value: formatMoney(data.totalQuotedValueUsd, 'USD'),
            sub: 'Commercial selling value across quotes',
          },
        ]
      : [
          {
            label: 'Lost / Rejected',
            value: String((data.statusCounts.LOST || 0) + (data.statusCounts.REJECTED || 0)),
            sub: 'Available for revision',
          },
        ]),
  ];

  return (
    <div className="space-y-8">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Breathing Air Cascade Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Saudi Aramco Specification offshore estimation pipeline and recent quotations.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={onNewQuotation}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Calculator className="w-4 h-4 text-amber-400" />
            <span>Start New Estimate</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between"
          >
            <div className="text-xs font-medium text-slate-500">{s.label}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
              {s.value}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Recent Quotations Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Quotations</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any quotation to view technical calculations, BOQ, and PDF outputs.
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllProjects}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {data.recentQuotations.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">No quotations created yet</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Launch the 8-step Estimation Wizard to enter project parameters, run server-side
              Aramco calculations, and generate branded technical and commercial PDFs.
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={onNewQuotation}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md"
              >
                <Calculator className="w-3.5 h-3.5 text-amber-400" />
                <span>Create First Quotation</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-5">Quote No / Rev</th>
                  <th className="py-3 px-4">Client & Rig / Vessel</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-5 text-right">Commercial Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {data.recentQuotations.map((q) => (
                  <tr
                    key={q.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenQuotation(q.id)}
                        className="hover:underline text-left flex items-center gap-1.5"
                      >
                        <span>
                          {q.quoteNumber} · Rev {q.revision}
                        </span>
                        {q.isLocked && (
                          <Lock className="w-3 h-3 text-emerald-700" aria-label="Locked" />
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900">{q.clientName}</div>
                      <div className="text-xs text-slate-500">
                        {q.rigVesselName} · Ref: {q.projectReference}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {q.quoteType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <span className={STATUS_STYLE[q.status] || 'text-slate-600'}>
                        {q.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {q.quoteDate}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {formatMoney(q.grandTotal, q.currency)}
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
