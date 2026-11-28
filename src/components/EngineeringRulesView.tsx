import React, { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface SettingsRecord {
  airConsumptionLpm: number;
  durationMin: number;
  minPobBasis: number;
  cylCapacity300BarL: number;
  cylCapacity250BarL: number;
  roundUpCylinders: boolean;
  stdScba30WithComms: number;
  stdScba30WithoutComms: number;
  stdEscape15WithComms: number;
  stdEscape15WithoutComms: number;
  outletsPerMusterManifold: number;
  lifeboatOutletFactor: number;
  scheduleGPct: number;
}

interface CommonManifoldRow {
  id: number;
  location: string;
  quantity: number;
  outletsPerManifold: number;
  craneLink: string | null;
  isActive: boolean;
}

interface RegulatorRuleRow {
  id: number;
  label: string;
  ruleType: string;
  noOfReg: number;
  quantity: number;
  isActive: boolean;
}

interface QuantityRuleRow {
  itemPartNo: string;
  formulaKey: string;
  multiplier: number;
  fixedQuantity: number;
  notes: string;
  isActive: boolean;
}

export function EngineeringRulesView() {
  const [settings, setSettings] = useState<SettingsRecord | null>(null);
  const [manifolds, setManifolds] = useState<CommonManifoldRow[]>([]);
  const [regulators, setRegulators] = useState<RegulatorRuleRow[]>([]);
  const [qtyRules, setQtyRules] = useState<QuantityRuleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add manifold location form
  const [newLoc, setNewLoc] = useState('');
  const [newQty, setNewQty] = useState('2');
  const [newOutlets, setNewOutlets] = useState('1');

  async function loadAll() {
    setLoading(true);
    try {
      const res = await apiRequest<{
        settings: SettingsRecord;
        commonManifolds: CommonManifoldRow[];
        regulatorRules: RegulatorRuleRow[];
        quantityRules: QuantityRuleRow[];
      }>('/api/admin/settings');
      setSettings(res.settings);
      setManifolds(res.commonManifolds);
      setRegulators(res.regulatorRules);
      setQtyRules(res.quantityRules);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load engineering rules.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveConstants(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/settings', { method: 'PUT', body: settings });
      setNotice('Engineering constants updated and logged in the audit trail.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save constants.');
    }
  }

  async function handleAddManifold(e: React.FormEvent) {
    e.preventDefault();
    if (!newLoc.trim()) return;
    try {
      await apiRequest('/api/admin/common-manifolds', {
        method: 'POST',
        body: {
          location: newLoc.trim(),
          quantity: Number(newQty),
          outletsPerManifold: Number(newOutlets),
        },
      });
      setNewLoc('');
      setNotice('Common manifold location added.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add location.');
    }
  }

  async function handleDeleteManifold(id: number) {
    try {
      await apiRequest(`/api/admin/common-manifolds/${id}`, { method: 'DELETE' });
      setNotice('Common manifold location removed.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove location.');
    }
  }

  async function handleSaveRegulator(row: RegulatorRuleRow) {
    try {
      await apiRequest(`/api/admin/regulator-rules/${row.id}`, {
        method: 'PUT',
        body: row,
      });
      setNotice(`Saved regulator rule: ${row.label}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update regulator rule.');
    }
  }

  async function handleSaveQtyRule(rule: QuantityRuleRow) {
    try {
      await apiRequest(`/api/admin/quantity-rules/${encodeURIComponent(rule.itemPartNo)}`, {
        method: 'PUT',
        body: rule,
      });
      setNotice(`Saved Quantity Rule for ${rule.itemPartNo}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update quantity rule.');
    }
  }

  if (loading || !settings) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading rules engine...</div>;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Engineering Constants & Quantity Rules Engine
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure Saudi Aramco sizing parameters, rig manifold tables, regulator rules, and BOQ
          auto-quantity mappings. Strictly Super Admin only.
        </p>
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

      {/* 1. Engineering Constants */}
      <form
        onSubmit={saveConstants}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-base font-semibold text-slate-900">
            1. Air Demand, Cylinder & Standard Allowances
          </h2>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
          >
            <Save className="w-3.5 h-3.5 text-amber-400" />
            <span>Save Parameters</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
          {[
            { key: 'airConsumptionLpm' as const, label: 'Air Consumption (L/min)' },
            { key: 'durationMin' as const, label: 'Duration (min)' },
            { key: 'minPobBasis' as const, label: 'Min POB Basis' },
            { key: 'cylCapacity300BarL' as const, label: '300-Bar Cyl Capacity (L)' },
            { key: 'cylCapacity250BarL' as const, label: '250-Bar Cyl Capacity (L)' },
            { key: 'stdScba30WithComms' as const, label: '30-Min SCBA w/ Comms' },
            { key: 'stdScba30WithoutComms' as const, label: '30-Min SCBA w/o Comms' },
            { key: 'stdEscape15WithComms' as const, label: '15-Min Escape w/ Comms' },
            { key: 'stdEscape15WithoutComms' as const, label: '15-Min Escape w/o Comms' },
            { key: 'outletsPerMusterManifold' as const, label: 'Outlets / Muster Manifold' },
            { key: 'lifeboatOutletFactor' as const, label: 'Lifeboat Outlet Factor' },
          ].map((f) => (
            <div key={f.key}>
              <label className="block font-medium text-slate-700 mb-1">{f.label}</label>
              <input
                type="number"
                step="any"
                value={settings[f.key]}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, [f.key]: Number(e.target.value) } : prev
                  )
                }
                className="excel-input w-full px-2.5 py-1.5 rounded text-sm"
              />
            </div>
          ))}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Schedule G (%)</label>
            <input
              type="number"
              step="0.5"
              value={Math.round(settings.scheduleGPct * 10000) / 100}
              onChange={(e) =>
                setSettings((prev) =>
                  prev ? { ...prev, scheduleGPct: Number(e.target.value) / 100 } : prev
                )
              }
              className="excel-input w-full px-2.5 py-1.5 rounded text-sm"
            />
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.roundUpCylinders}
            onChange={(e) =>
              setSettings((prev) =>
                prev ? { ...prev, roundUpCylinders: e.target.checked } : prev
              )
            }
            className="w-4 h-4 accent-slate-900"
          />
          <span>Round UP cylinder counts to whole cylinders for BOQ sizing (recommended)</span>
        </label>
      </form>

      {/* 2. Common Manifold Locations CRUD */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          2. Common Manifold Locations (Rig Layout Matrix)
        </h2>

        <form onSubmit={handleAddManifold} className="flex flex-wrap items-end gap-3 pb-3 border-b border-slate-200">
          <div className="flex-1 min-w-[200px]">
            <label htmlFor="cm-loc" className="block text-xs font-medium text-slate-700 mb-1">
              New Rig Location
            </label>
            <input
              id="cm-loc"
              type="text"
              value={newLoc}
              onChange={(e) => setNewLoc(e.target.value)}
              placeholder="e.g. Helideck Control Room"
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded"
            />
          </div>
          <div className="w-24">
            <label htmlFor="cm-qty" className="block text-xs font-medium text-slate-700 mb-1">
              Manifold Qty
            </label>
            <input
              id="cm-qty"
              type="number"
              min={0}
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="excel-input w-full px-2.5 py-1.5 text-xs rounded"
            />
          </div>
          <div className="w-24">
            <label htmlFor="cm-out" className="block text-xs font-medium text-slate-700 mb-1">
              Outlets Each
            </label>
            <input
              id="cm-out"
              type="number"
              min={0}
              value={newOutlets}
              onChange={(e) => setNewOutlets(e.target.value)}
              className="excel-input w-full px-2.5 py-1.5 text-xs rounded"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Add Location</span>
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2 px-3">Location</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Outlets / Unit</th>
                <th className="py-2 px-3">Dynamic Crane Link</th>
                <th className="py-2 px-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {manifolds.map((m) => (
                <tr key={m.id}>
                  <td className="py-2 px-3 font-medium text-slate-900">{m.location}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{m.quantity}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                    {m.craneLink ? `= ${m.craneLink} Crane` : m.outletsPerManifold}
                  </td>
                  <td className="py-2 px-3 text-slate-500">{m.craneLink || 'Static'}</td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteManifold(m.id)}
                      aria-label={`Remove ${m.location}`}
                      className="p-1 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Regulator Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">3. Pressure Regulator Rules</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2 px-3">Rule Label</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3 text-right">No of Reg</th>
                <th className="py-2 px-3 text-right">Qty Factor</th>
                <th className="py-2 px-3 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {regulators.map((r, idx) => (
                <tr key={r.id}>
                  <td className="py-2 px-3 font-medium text-slate-900">{r.label}</td>
                  <td className="py-2 px-3 font-mono text-slate-500">{r.ruleType}</td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={r.noOfReg}
                      onChange={(e) => {
                        const next = [...regulators];
                        next[idx] = { ...next[idx], noOfReg: Number(e.target.value) };
                        setRegulators(next);
                      }}
                      className="excel-input w-20 px-2 py-1 text-right rounded"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={r.quantity}
                      onChange={(e) => {
                        const next = [...regulators];
                        next[idx] = { ...next[idx], quantity: Number(e.target.value) };
                        setRegulators(next);
                      }}
                      className="excel-input w-20 px-2 py-1 text-right rounded"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSaveRegulator(r)}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium"
                    >
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Quantity Rules Engine (Section 6.1) */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          4. Automatic BOQ Quantity Rules Engine
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2 px-3">Part No</th>
                <th className="py-2 px-3">Formula Binding</th>
                <th className="py-2 px-3 text-right">Multiplier</th>
                <th className="py-2 px-3 text-right">Fixed Qty</th>
                <th className="py-2 px-3">Notes</th>
                <th className="py-2 px-3 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {qtyRules.map((rule, idx) => (
                <tr key={rule.itemPartNo}>
                  <td className="py-2 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {rule.itemPartNo}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-700">{rule.formulaKey}</td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      value={rule.multiplier}
                      onChange={(e) => {
                        const next = [...qtyRules];
                        next[idx] = { ...next[idx], multiplier: Number(e.target.value) };
                        setQtyRules(next);
                      }}
                      className="excel-input w-20 px-2 py-1 text-right rounded"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      value={rule.fixedQuantity}
                      onChange={(e) => {
                        const next = [...qtyRules];
                        next[idx] = { ...next[idx], fixedQuantity: Number(e.target.value) };
                        setQtyRules(next);
                      }}
                      className="excel-input w-20 px-2 py-1 text-right rounded"
                    />
                  </td>
                  <td className="py-2 px-3 text-slate-600">{rule.notes}</td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSaveQtyRule(rule)}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium"
                    >
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
