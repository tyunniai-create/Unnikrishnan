import React, { useEffect, useState } from 'react';
import { History, Plus, Save, Upload } from 'lucide-react';
import { apiRequest, formatMoney } from '../lib/api';

interface PriceCategory {
  id: number;
  code: string;
  name: string;
  quoteScope: string;
}

interface PriceItem {
  id: number;
  categoryId: number;
  partNo: string;
  description: string;
  unit: string;
  unitLandedCost: number;
  defaultMarkUpPct: number;
  unitSellingPrice: number;
  optionGroup: string | null;
  optionValue: string | null;
  effectiveDate: string;
  isActive: boolean;
}

interface PriceHistoryRow {
  id: number;
  oldLandedCost: number;
  newLandedCost: number;
  oldMarkUpPct: number;
  newMarkUpPct: number;
  effectiveDate: string;
  reason: string;
  changedByEmail: string;
  createdAt: string;
}

export function PriceMasterView() {
  const [categories, setCategories] = useState<PriceCategory[]>([]);
  const [items, setItems] = useState<PriceItem[]>([]);
  const [selectedCat, setSelectedCat] = useState<number | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit modal
  const [editing, setEditing] = useState<PriceItem | null>(null);
  const [editCost, setEditCost] = useState('');
  const [editMarkup, setEditMarkup] = useState('');
  const [editDate, setEditDate] = useState(new Date().toISOString().slice(0, 10));
  const [editReason, setEditReason] = useState('');

  // Add item modal
  const [showAdd, setShowAdd] = useState(false);
  const [newCatId, setNewCatId] = useState<number>(0);
  const [newPartNo, setNewPartNo] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newUnit, setNewUnit] = useState('Nos');
  const [newCost, setNewCost] = useState('');
  const [newMarkup, setNewMarkup] = useState('30');

  // Bulk CSV modal
  const [showCsv, setShowCsv] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvDate, setCsvDate] = useState(new Date().toISOString().slice(0, 10));

  // History drawer
  const [historyItem, setHistoryItem] = useState<PriceItem | null>(null);
  const [historyRows, setHistoryRows] = useState<PriceHistoryRow[]>([]);

  async function loadCatalog() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ categories: PriceCategory[]; items: PriceItem[] }>(
        '/api/price-master'
      );
      setCategories(res.categories);
      setItems(res.items);
      if (res.categories.length > 0 && newCatId === 0) {
        setNewCatId(res.categories[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Price Master.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCatalog();
  }, []);

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    try {
      await apiRequest(`/api/price-master/items/${editing.id}`, {
        method: 'PUT',
        body: {
          unitLandedCost: Number(editCost),
          defaultMarkUpPct: Number(editMarkup) / 100,
          effectiveDate: editDate,
          reason: editReason || 'Price Master adjustment',
        },
      });
      setEditing(null);
      setNotice(`Updated ${editing.partNo} and recorded price history.`);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/price-master/items', {
        method: 'POST',
        body: {
          categoryId: newCatId,
          partNo: newPartNo,
          description: newDesc,
          unit: newUnit,
          unitLandedCost: Number(newCost),
          defaultMarkUpPct: Number(newMarkup) / 100,
        },
      });
      setShowAdd(false);
      setNewPartNo('');
      setNewDesc('');
      setNewCost('');
      setNotice('New Price Master item added.');
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add item.');
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ updatedCount: number }>('/api/price-master/import-csv', {
        method: 'POST',
        body: { csvText, effectiveDate: csvDate },
      });
      setShowCsv(false);
      setCsvText('');
      setNotice(`Bulk import completed: ${res.updatedCount} item(s) updated with price history.`);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    }
  }

  async function openHistory(item: PriceItem) {
    setHistoryItem(item);
    try {
      const res = await apiRequest<{ history: PriceHistoryRow[] }>(
        `/api/price-master/items/${item.id}/history`
      );
      setHistoryRows(res.history);
    } catch {
      setHistoryRows([]);
    }
  }

  const catNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const filtered = items.filter((item) => {
    if (selectedCat !== 'ALL' && item.categoryId !== selectedCat) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (
        !item.partNo.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Confidential Price Master
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Restricted to Super Admin & Pricing Manager. All landed cost and mark-up edits are
            versioned and audit-logged.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCsv(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Bulk CSV Update</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Add SKU</span>
          </button>
        </div>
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

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row gap-3">
        <select
          aria-label="Filter by category"
          value={selectedCat}
          onChange={(e) =>
            setSelectedCat(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
          }
          className="md:w-80 px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">All Categories ({categories.length})</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Search price items"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search part number or description..."
          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
        />
      </div>

      {/* Price Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading Price Master...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                  <th className="py-3 px-4">Part No</th>
                  <th className="py-3 px-4">Category & Description</th>
                  <th className="py-3 px-3 text-right">Landed Cost (USD)</th>
                  <th className="py-3 px-3 text-right">Mark-Up %</th>
                  <th className="py-3 px-3 text-right">Sell Price (USD)</th>
                  <th className="py-3 px-3">Effective</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {item.partNo}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900 font-medium">{item.description}</div>
                        <div className="text-[11px] text-slate-500">
                          {catNameMap.get(item.categoryId)} · Unit: {item.unit}
                          {item.optionValue ? ` · Option: ${item.optionValue}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatMoney(item.unitLandedCost, 'USD')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {(item.defaultMarkUpPct * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-emerald-800 whitespace-nowrap">
                        {formatMoney(item.unitSellingPrice, 'USD')}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {item.effectiveDate}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(item);
                              setEditCost(String(item.unitLandedCost));
                              setEditMarkup(String(Math.round(item.defaultMarkUpPct * 10000) / 100));
                              setEditDate(new Date().toISOString().slice(0, 10));
                              setEditReason('');
                            }}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium rounded"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openHistory(item)}
                            aria-label={`Price history for ${item.partNo}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">Edit Price Master Item</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {editing.partNo} — {editing.description}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm-cost" className="block text-xs font-medium text-slate-700 mb-1">
                  Unit Landed Cost (USD)
                </label>
                <input
                  id="pm-cost"
                  type="number"
                  step="0.01"
                  min={0}
                  value={editCost}
                  onChange={(e) => setEditCost(e.target.value)}
                  required
                  className="excel-input w-full px-3 py-2 text-sm rounded"
                />
              </div>
              <div>
                <label htmlFor="pm-mk" className="block text-xs font-medium text-slate-700 mb-1">
                  Mark-Up (%)
                </label>
                <input
                  id="pm-mk"
                  type="number"
                  step="0.1"
                  min={0}
                  max={500}
                  value={editMarkup}
                  onChange={(e) => setEditMarkup(e.target.value)}
                  required
                  className="excel-input w-full px-3 py-2 text-sm rounded"
                />
              </div>
            </div>
            <div>
              <label htmlFor="pm-date" className="block text-xs font-medium text-slate-700 mb-1">
                Effective Date
              </label>
              <input
                id="pm-date"
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded"
              />
            </div>
            <div>
              <label htmlFor="pm-reason" className="block text-xs font-medium text-slate-700 mb-1">
                Change Reason (Audit Log)
              </label>
              <input
                id="pm-reason"
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g. 2026 supplier quotation update"
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Price</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Item Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddItem}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-3.5"
          >
            <h3 className="text-base font-semibold text-slate-900">Add Price Master SKU</h3>
            <div>
              <label htmlFor="add-cat" className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                id="add-cat"
                value={newCatId}
                onChange={(e) => setNewCatId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="add-pn" className="block text-xs font-medium text-slate-700 mb-1">
                  Part No *
                </label>
                <input
                  id="add-pn"
                  type="text"
                  value={newPartNo}
                  onChange={(e) => setNewPartNo(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label htmlFor="add-unit" className="block text-xs font-medium text-slate-700 mb-1">
                  Unit
                </label>
                <input
                  id="add-unit"
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
                />
              </div>
            </div>
            <div>
              <label htmlFor="add-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Description *
              </label>
              <input
                id="add-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="add-cost" className="block text-xs font-medium text-slate-700 mb-1">
                  Landed Cost (USD) *
                </label>
                <input
                  id="add-cost"
                  type="number"
                  step="0.01"
                  min={0}
                  value={newCost}
                  onChange={(e) => setNewCost(e.target.value)}
                  required
                  className="excel-input w-full px-3 py-2 text-xs rounded"
                />
              </div>
              <div>
                <label htmlFor="add-mk" className="block text-xs font-medium text-slate-700 mb-1">
                  Mark-Up (%) *
                </label>
                <input
                  id="add-mk"
                  type="number"
                  step="0.1"
                  min={0}
                  value={newMarkup}
                  onChange={(e) => setNewMarkup(e.target.value)}
                  required
                  className="excel-input w-full px-3 py-2 text-xs rounded"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
              >
                Create SKU
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {showCsv && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleBulkImport}
            className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">Bulk CSV Price Import</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Paste CSV rows in format: <code className="font-mono">PartNo,UnitLandedCost,MarkUpDecimal</code> (e.g. <code className="font-mono">SMSG-CMP-ME320E,34500,0.30</code>).
              </p>
            </div>
            <div>
              <label htmlFor="csv-date" className="block text-xs font-medium text-slate-700 mb-1">
                Effective Date
              </label>
              <input
                id="csv-date"
                type="date"
                value={csvDate}
                onChange={(e) => setCsvDate(e.target.value)}
                required
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded"
              />
            </div>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'PartNo,UnitLandedCost,MarkUpDecimal\nSMSG-CMP-ME320E,34500,0.30'}
              required
              className="w-full p-3 text-xs font-mono border border-slate-300 rounded"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCsv(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
              >
                Import & Version Prices
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Price History Modal */}
      {historyItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Price History — {historyItem.partNo}
                </h3>
                <p className="text-xs text-slate-500">{historyItem.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryItem(null)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            {historyRows.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No historical price revisions recorded yet (active baseline effective{' '}
                {historyItem.effectiveDate}).
              </p>
            ) : (
              <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto text-xs">
                {historyRows.map((h) => (
                  <div key={h.id} className="py-2.5 space-y-0.5">
                    <div className="flex justify-between font-mono">
                      <span>
                        {formatMoney(h.oldLandedCost)} →{' '}
                        <strong className="text-slate-900">
                          {formatMoney(h.newLandedCost)}
                        </strong>
                      </span>
                      <span className="text-slate-500">Eff: {h.effectiveDate}</span>
                    </div>
                    <div className="text-slate-600">
                      Mark-up: {(h.oldMarkUpPct * 100).toFixed(1)}% →{' '}
                      {(h.newMarkUpPct * 100).toFixed(1)}% · {h.reason}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      By {h.changedByEmail} on {h.createdAt.slice(0, 10)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
