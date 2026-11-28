import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface FullSettings {
  companyName: string;
  companySubtitle: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  quoteNumberPrefix: string;
  showUnitPriceDefault: boolean;
  fullSystemLineMarkupPct: number;
  fullSystemFreightPct: number;
  fullSystemCustomsPct: number;
  fullSystemSasoPct: number;
  fullSystemOverallMarkupPct: number;
  standaloneFreightPct: number;
  standaloneCustomsPct: number;
  standaloneSasoPct: number;
  standaloneOverallMarkupPct: number;
  currencyRatesJson: Record<string, number>;
  termsTemplatesJson: {
    validity: string;
    delivery: string;
    payment: string;
    exclusions: string;
    warranty: string;
  };
}

interface SettingsViewProps {
  onBrandingUpdated: () => void;
}

export function SettingsView({ onBrandingUpdated }: SettingsViewProps) {
  const [settings, setSettings] = useState<FullSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ settings: FullSettings }>('/api/admin/settings')
      .then((res) => setSettings(res.settings))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/settings', { method: 'PUT', body: settings });
      setNotice('System branding, pricing profiles, exchange rates, and T&C templates saved.');
      onBrandingUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  if (loading || !settings) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading settings...</div>;
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Settings, Branding & Commercial Profiles
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Configure corporate PDF identity, quotation numbering, exchange rates, and fee/mark-up
            profiles.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap self-start sm:self-auto"
        >
          <Save className="w-3.5 h-3.5 text-amber-400" />
          <span>{saving ? 'Saving...' : 'Save All Settings'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {/* Company Branding */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Company Branding & PDF Header</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              This logo and corporate identity appear in the workspace header and every issued PDF.
            </p>
          </div>
          <div className="inline-flex items-center px-3.5 py-2 bg-white border border-slate-200 rounded-md self-start sm:self-auto">
            <img
              src="/assets/aistudio/SERVEGAS_LOGO_36ad392b.jpg"
              alt="SERVEGAS Corporate Logo"
              className="h-7 w-auto object-contain"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Company Name</label>
            <input
              type="text"
              value={settings.companyName}
              onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Quotation Number Prefix</label>
            <input
              type="text"
              value={settings.quoteNumberPrefix}
              onChange={(e) => setSettings({ ...settings, quoteNumberPrefix: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Document Subtitle</label>
            <input
              type="text"
              value={settings.companySubtitle}
              onChange={(e) => setSettings({ ...settings, companySubtitle: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Office Address</label>
            <input
              type="text"
              value={settings.companyAddress}
              onChange={(e) => setSettings({ ...settings, companyAddress: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              value={settings.companyPhone}
              onChange={(e) => setSettings({ ...settings, companyPhone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Sales Contact Email</label>
            <input
              type="email"
              value={settings.companyEmail}
              onChange={(e) => setSettings({ ...settings, companyEmail: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
        </div>
      </div>

      {/* Pricing Profiles & Exchange Rates */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Standalone & Full System Fee Profiles (%)
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              { key: 'fullSystemLineMarkupPct' as const, label: 'Full System Default Line MkUp %' },
              { key: 'fullSystemOverallMarkupPct' as const, label: 'Full System Overall MkUp %' },
              { key: 'standaloneFreightPct' as const, label: 'Standalone Freight %' },
              { key: 'standaloneCustomsPct' as const, label: 'Standalone Customs %' },
              { key: 'standaloneSasoPct' as const, label: 'Standalone SASO %' },
              { key: 'standaloneOverallMarkupPct' as const, label: 'Standalone Overall MkUp %' },
            ].map((f) => (
              <div key={f.key}>
                <label className="block font-medium text-slate-700 mb-1">{f.label}</label>
                <input
                  type="number"
                  step="0.1"
                  value={Math.round(settings[f.key] * 10000) / 100}
                  onChange={(e) =>
                    setSettings({ ...settings, [f.key]: Number(e.target.value) / 100 })
                  }
                  className="excel-input w-full px-2.5 py-1.5 rounded text-sm"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Currency Exchange Rates (Base: 1 USD)
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {Object.entries(settings.currencyRatesJson).map(([cur, rate]) => (
              <div key={cur}>
                <label className="block font-medium text-slate-700 mb-1">{cur} per 1 USD</label>
                <input
                  type="number"
                  step="0.0001"
                  value={rate}
                  disabled={cur === 'USD'}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      currencyRatesJson: {
                        ...settings.currencyRatesJson,
                        [cur]: Number(e.target.value),
                      },
                    })
                  }
                  className="excel-input w-full px-2.5 py-1.5 rounded text-sm"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Commercial Terms & Conditions Templates */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Commercial Terms & Conditions (Printed on Customer PDFs)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          {(['validity', 'delivery', 'payment', 'warranty', 'exclusions'] as const).map((k) => (
            <div key={k} className={k === 'exclusions' ? 'sm:col-span-2' : ''}>
              <label className="block font-medium text-slate-700 mb-1 capitalize">{k}</label>
              <textarea
                rows={2}
                value={settings.termsTemplatesJson[k]}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    termsTemplatesJson: {
                      ...settings.termsTemplatesJson,
                      [k]: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}
