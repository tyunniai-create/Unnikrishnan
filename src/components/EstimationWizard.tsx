import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Save,
  Sparkles,
} from 'lucide-react';
import { apiRequest, formatInteger, formatMoney } from '../lib/api';
import {
  createDefaultProjectInputs,
  projectInputsSchema,
  type ProjectInputsForm,
} from '../lib/validation';
import type {
  AppBranding,
  CustomerRecord,
  QuotationDTO,
  UserProfile,
} from '../types/client';

interface EstimationWizardProps {
  user: UserProfile;
  branding: AppBranding;
  editingQuotation?: QuotationDTO | null;
  onSaved: (quotationId: number) => void;
  onCancel: () => void;
}

const STEPS = [
  { id: 1, title: 'Project Details' },
  { id: 2, title: 'Personnel (POB)' },
  { id: 3, title: 'Cranes' },
  { id: 4, title: 'Muster Stations' },
  { id: 5, title: 'Lifeboats' },
  { id: 6, title: 'Muster Manifolds' },
  { id: 7, title: 'System Options' },
  { id: 8, title: 'Review & Generate' },
];

function FieldTooltip({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex items-center ml-1.5 align-middle">
      <HelpCircle className="w-3.5 h-3.5 text-slate-400 hover:text-slate-700 cursor-help" />
      <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-56 p-2 bg-slate-900 text-white text-[11px] leading-snug rounded shadow-lg z-20">
        {text}
      </span>
    </span>
  );
}

export function EstimationWizard({
  user,
  branding,
  editingQuotation,
  onSaved,
  onCancel,
}: EstimationWizardProps) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<ProjectInputsForm>(() => {
    if (editingQuotation) {
      return editingQuotation.inputs;
    }
    const base = createDefaultProjectInputs(user.fullName);
    base.showUnitPriceOnPdf = branding.showUnitPriceDefault;
    return base;
  });

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [standaloneItems, setStandaloneItems] = useState<
    { partNo: string; description: string; unit: string; defaultQty: number }[]
  >([]);
  const [preview, setPreview] = useState<QuotationDTO | null>(editingQuotation || null);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ customers: CustomerRecord[] }>('/api/customers')
      .then((res) => setCustomers(res.customers))
      .catch(() => {});
  }, []);

  // Load standalone equipment choices when quoteType is standalone
  useEffect(() => {
    if (form.quoteType === 'FULL_SYSTEM') {
      setStandaloneItems([]);
      return;
    }
    apiRequest<{
      items: { partNo: string; description: string; unit: string; defaultQty: number }[];
    }>(`/api/catalog/standalone-options/${form.quoteType}`)
      .then((res) => {
        setStandaloneItems(res.items);
        setForm((prev) => {
          const nextQty = { ...(prev.standaloneQuantities || {}) };
          let changed = false;
          for (const item of res.items) {
            if (nextQty[item.partNo] === undefined) {
              nextQty[item.partNo] = item.defaultQty;
              changed = true;
            }
          }
          return changed ? { ...prev, standaloneQuantities: nextQty } : prev;
        });
      })
      .catch(() => {});
  }, [form.quoteType]);

  // Run live server-side calculation preview whenever inputs change (debounced)
  async function runServerPreview(targetForm: ProjectInputsForm) {
    const safeForPreview: ProjectInputsForm = {
      ...targetForm,
      clientName: targetForm.clientName.trim() || 'Draft Client',
      rigVesselName: targetForm.rigVesselName.trim() || 'Draft Rig',
      projectReference: targetForm.projectReference.trim() || 'DRAFT-REF',
      location: targetForm.location.trim() || 'Offshore',
      preparedBy: targetForm.preparedBy.trim() || user.fullName,
    };

    setCalculating(true);
    try {
      const res = await apiRequest<QuotationDTO>('/api/calculate/preview', {
        method: 'POST',
        body: safeForPreview,
      });
      setPreview(res);
    } catch {
      // keep previous preview while typing
    } finally {
      setCalculating(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      runServerPreview(form);
    }, 260);
    return () => clearTimeout(timer);
  }, [
    form.quoteType,
    form.currency,
    form.pob,
    form.portCrane,
    form.stbdCrane,
    form.fwdCrane,
    form.portMusterManifolds,
    form.stbdMusterManifolds,
    form.fwdMusterManifolds,
    form.applyScheduleG,
    form.compressorType,
    form.couplingBrand,
    form.regulatorCabinetType,
    form.includeInstallationMaterials,
    form.showUnitPriceOnPdf,
    JSON.stringify(form.lifeboats),
    JSON.stringify(form.standaloneQuantities),
  ]);

  function updateField<K extends keyof ProjectInputsForm>(
    key: K,
    value: ProjectInputsForm[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateNonNegInt(key: keyof ProjectInputsForm, raw: string) {
    const parsed = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
    setForm((prev) => ({ ...prev, [key]: parsed }));
  }

  function loadAramcoSample() {
    setForm((prev) => ({
      ...prev,
      clientName: prev.clientName || 'Saudi Aramco Offshore Operations',
      rigVesselName: prev.rigVesselName || 'Jack-Up Rig ARB-108',
      projectReference: prev.projectReference || 'SA-OFFSHORE-2026-108',
      location: 'Safaniya Field, Arabian Gulf',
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
    }));
  }

  function validateCurrentStep(): boolean {
    setError(null);
    if (step === 1) {
      if (!form.clientName.trim()) {
        setError('Client name is required before continuing.');
        return false;
      }
      if (!form.rigVesselName.trim()) {
        setError('Rig or vessel name is required.');
        return false;
      }
      if (!form.projectReference.trim()) {
        setError('Project reference is required.');
        return false;
      }
    }
    return true;
  }

  async function handleSaveQuotation() {
    setError(null);
    const parsed = projectInputsSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please review all required fields.');
      setStep(1);
      return;
    }

    setSaving(true);
    try {
      const endpoint = editingQuotation?.id
        ? `/api/quotations/${editingQuotation.id}`
        : '/api/quotations';
      const method = editingQuotation?.id ? 'PUT' : 'POST';
      const saved = await apiRequest<QuotationDTO>(endpoint, {
        method,
        body: parsed.data,
      });
      if (saved.id) {
        onSaved(saved.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save quotation.');
    } finally {
      setSaving(false);
    }
  }

  const tech = preview?.technicalSummary;

  return (
    <div className="space-y-6">
      {/* Header + Sample Fill Helper */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {editingQuotation
              ? `Edit ${editingQuotation.quoteNumber} (Rev ${editingQuotation.revision})`
              : 'New Breathing Air Cascade Estimate'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Enter project parameters in the yellow-shaded input fields. All calculations run
            securely on the server.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadAramcoSample}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Load Aramco 108-POB Sample</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            Cancel
          </button>
        </div>
      </div>

      {/* Stepper Progress Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {STEPS.map((s) => {
            const isCurrent = s.id === step;
            const isDone = s.id < step;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  isCurrent
                    ? 'bg-slate-900 text-white'
                    : isDone
                    ? 'text-slate-900 bg-slate-100 hover:bg-slate-200'
                    : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono ${
                    isCurrent
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : isDone
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isDone ? <Check className="w-3 h-3" /> : s.id}
                </span>
                <span>{s.title}</span>
              </button>
            );
          })}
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

      {/* Main Split: Left Active Step Form + Right Sticky Server Output Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-6">
          {/* STEP 1: Project Details */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 1 — Project & Commercial Details
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Identify the client, offshore asset, quotation type, and commercial currency.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wiz-quote-type"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Quotation Scope
                  </label>
                  <select
                    id="wiz-quote-type"
                    value={form.quoteType}
                    onChange={(e) =>
                      updateField('quoteType', e.target.value as ProjectInputsForm['quoteType'])
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
                  >
                    <option value="FULL_SYSTEM">
                      Full Breathing Air Cascade System (Saudi Aramco Specification)
                    </option>
                    <option value="COMPRESSOR">Standalone Quote — Breathing Air Compressor</option>
                    <option value="SCBA_30MIN">Standalone Quote — 30-Minute SCBA Sets</option>
                    <option value="ESCAPE_15MIN">Standalone Quote — 15-Minute Escape Sets</option>
                  </select>
                </div>

                {customers.length > 0 && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="wiz-customer-select"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Select Existing Customer (Optional)
                    </label>
                    <select
                      id="wiz-customer-select"
                      value={form.customerId ?? ''}
                      onChange={(e) => {
                        const cid = e.target.value ? Number(e.target.value) : null;
                        const found = customers.find((c) => c.id === cid);
                        setForm((prev) => ({
                          ...prev,
                          customerId: cid,
                          clientName: found ? found.companyName : prev.clientName,
                        }));
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="">— Enter client name manually —</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} ({c.contactName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="wiz-client-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Client Name *
                  </label>
                  <input
                    id="wiz-client-name"
                    type="text"
                    value={form.clientName}
                    onChange={(e) => updateField('clientName', e.target.value)}
                    placeholder="e.g. Saudi Aramco Offshore Operations"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-rig-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Rig / Vessel Name *
                  </label>
                  <input
                    id="wiz-rig-name"
                    type="text"
                    value={form.rigVesselName}
                    onChange={(e) => updateField('rigVesselName', e.target.value)}
                    placeholder="e.g. Jack-Up Rig ARB-108"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-project-ref"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Project Reference *
                  </label>
                  <input
                    id="wiz-project-ref"
                    type="text"
                    value={form.projectReference}
                    onChange={(e) => updateField('projectReference', e.target.value)}
                    placeholder="e.g. ARAMCO-RFQ-2026-014"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-location"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Field / Location *
                  </label>
                  <input
                    id="wiz-location"
                    type="text"
                    value={form.location}
                    onChange={(e) => updateField('location', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Quotation Date
                  </label>
                  <input
                    id="wiz-date"
                    type="date"
                    value={form.quoteDate}
                    onChange={(e) => updateField('quoteDate', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-prepared-by"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Prepared By
                  </label>
                  <input
                    id="wiz-prepared-by"
                    type="text"
                    value={form.preparedBy}
                    onChange={(e) => updateField('preparedBy', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-currency"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Currency
                  </label>
                  <select
                    id="wiz-currency"
                    value={form.currency}
                    onChange={(e) =>
                      updateField('currency', e.target.value as ProjectInputsForm['currency'])
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
                  >
                    {(branding.currencies || ['USD', 'SAR', 'AED', 'INR']).map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wiz-validity"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Validity (Days)
                  </label>
                  <input
                    id="wiz-validity"
                    type="number"
                    min={1}
                    max={365}
                    value={form.validityDays}
                    onChange={(e) => updateNonNegInt('validityDays', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Personnel (POB) */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 2 — Personnel on Board (POB)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Yellow cells mirror the workbook inputs. Total air demand and escape sets scale
                  automatically on the server.
                </p>
              </div>
              <div className="max-w-sm">
                <label htmlFor="wiz-pob" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Number of Persons on Board (POB)
                  <FieldTooltip text="Maximum certified crew compliment on the rig or vessel. Drives air storage volume, cylinder count, and 15-minute escape sets." />
                </label>
                <input
                  id="wiz-pob"
                  type="number"
                  min={0}
                  step={1}
                  value={form.pob}
                  onChange={(e) => updateNonNegInt('pob', e.target.value)}
                  className="excel-input w-full px-3.5 py-2.5 text-base font-semibold rounded-md"
                />
              </div>
            </div>
          )}

          {/* STEP 3: Cranes */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 3 — Offshore Deck Cranes
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Specify the number of crane cabins requiring breathing air connections (0, 1, or count).
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="wiz-port-crane" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Port Side Crane
                    <FieldTooltip text="Number of Port side deck cranes fitted with breathing air supply." />
                  </label>
                  <input
                    id="wiz-port-crane"
                    type="number"
                    min={0}
                    value={form.portCrane}
                    onChange={(e) => updateNonNegInt('portCrane', e.target.value)}
                    className="excel-input w-full px-3 py-2 text-sm font-semibold rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="wiz-stbd-crane" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Starboard Side Crane
                    <FieldTooltip text="Number of Starboard side deck cranes fitted with breathing air supply." />
                  </label>
                  <input
                    id="wiz-stbd-crane"
                    type="number"
                    min={0}
                    value={form.stbdCrane}
                    onChange={(e) => updateNonNegInt('stbdCrane', e.target.value)}
                    className="excel-input w-full px-3 py-2 text-sm font-semibold rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="wiz-fwd-crane" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Forward Side Crane
                    <FieldTooltip text="Number of Forward deck cranes fitted with breathing air supply." />
                  </label>
                  <input
                    id="wiz-fwd-crane"
                    type="number"
                    min={0}
                    value={form.fwdCrane}
                    onChange={(e) => updateNonNegInt('fwdCrane', e.target.value)}
                    className="excel-input w-full px-3 py-2 text-sm font-semibold rounded-md"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Muster Stations */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 4 — Muster Stations (POB per Station)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter the designated personnel capacity mustering at each emergency assembly point.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { key: 'portMuster1Pob' as const, label: 'Port Muster Station #1' },
                  { key: 'portMuster2Pob' as const, label: 'Port Muster Station #2' },
                  { key: 'stbdMuster1Pob' as const, label: 'Starboard Muster Station #1' },
                  { key: 'stbdMuster2Pob' as const, label: 'Starboard Muster Station #2' },
                  { key: 'fwdMuster1Pob' as const, label: 'Forward Muster Station #1' },
                ].map((m) => (
                  <div key={m.key}>
                    <label
                      htmlFor={`wiz-${m.key}`}
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      {m.label} (POB)
                      <FieldTooltip text="POB of Station = maximum personnel mustering at this emergency station." />
                    </label>
                    <input
                      id={`wiz-${m.key}`}
                      type="number"
                      min={0}
                      value={form[m.key]}
                      onChange={(e) => updateNonNegInt(m.key, e.target.value)}
                      className="excel-input w-full px-3 py-2 text-sm font-semibold rounded-md"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 5: Lifeboats */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 5 — Lifeboat Stations
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter POB capacity per lifeboat and number of boats at each station. Total capacity
                  calculates automatically.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-2 pr-4">Lifeboat Station</th>
                      <th className="py-2 px-3 w-36">POB / Boat</th>
                      <th className="py-2 px-3 w-32">Quantity</th>
                      <th className="py-2 pl-3 text-right">Calculated Capacity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {form.lifeboats.map((lb, idx) => {
                      const calcCap =
                        tech?.lifeboatCapacities[idx]?.totalCapacity ??
                        lb.pobPerBoat * lb.quantity;
                      return (
                        <tr key={lb.name}>
                          <td className="py-3 pr-4 font-medium text-slate-800">{lb.name}</td>
                          <td className="py-3 px-3">
                            <input
                              type="number"
                              min={0}
                              aria-label={`${lb.name} POB per boat`}
                              value={lb.pobPerBoat}
                              onChange={(e) => {
                                const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                const next = [...form.lifeboats];
                                next[idx] = { ...next[idx], pobPerBoat: val };
                                updateField('lifeboats', next);
                              }}
                              className="excel-input w-full px-2.5 py-1.5 text-sm rounded"
                            />
                          </td>
                          <td className="py-3 px-3">
                            <input
                              type="number"
                              min={0}
                              aria-label={`${lb.name} quantity`}
                              value={lb.quantity}
                              onChange={(e) => {
                                const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                const next = [...form.lifeboats];
                                next[idx] = { ...next[idx], quantity: val };
                                updateField('lifeboats', next);
                              }}
                              className="excel-input w-full px-2.5 py-1.5 text-sm rounded"
                            />
                          </td>
                          <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatInteger(calcCap)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 6: Muster Station Manifolds */}
          {step === 6 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 6 — Muster Station Manifolds
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Specify the quantity of breathing air muster manifolds on each side of the asset.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="wiz-port-man" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Port Side Manifolds
                    <FieldTooltip text="Number of 10-outlet muster manifolds installed on the Port side." />
                  </label>
                  <input
                    id="wiz-port-man"
                    type="number"
                    min={0}
                    value={form.portMusterManifolds}
                    onChange={(e) => updateNonNegInt('portMusterManifolds', e.target.value)}
                    className="excel-input w-full px-3 py-2 text-sm font-semibold rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="wiz-stbd-man" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Starboard Side Manifolds
                    <FieldTooltip text="Number of 10-outlet muster manifolds installed on the Starboard side." />
                  </label>
                  <input
                    id="wiz-stbd-man"
                    type="number"
                    min={0}
                    value={form.stbdMusterManifolds}
                    onChange={(e) => updateNonNegInt('stbdMusterManifolds', e.target.value)}
                    className="excel-input w-full px-3 py-2 text-sm font-semibold rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="wiz-fwd-man" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Forward Side Manifolds
                    <FieldTooltip text="Number of 10-outlet muster manifolds installed on the Forward side." />
                  </label>
                  <input
                    id="wiz-fwd-man"
                    type="number"
                    min={0}
                    value={form.fwdMusterManifolds}
                    onChange={(e) => updateNonNegInt('fwdMusterManifolds', e.target.value)}
                    className="excel-input w-full px-3 py-2 text-sm font-semibold rounded-md"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 7: Options */}
          {step === 7 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 7 — Equipment & Commercial Options
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure Saudi Aramco Schedule G allowance, preferred equipment brands, and PDF
                  display options.
                </p>
              </div>

              {form.quoteType === 'FULL_SYSTEM' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-md flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        Apply Saudi Aramco Schedule G Allowance
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Adds the admin-configured Schedule G contingency to escape POB and muster
                        station manifold outlets.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={form.applyScheduleG}
                        onChange={(e) => updateField('applyScheduleG', e.target.checked)}
                        className="w-4 h-4 accent-slate-900"
                      />
                      <span className="text-xs font-medium text-slate-800">
                        {form.applyScheduleG ? 'Enabled' : 'Disabled'}
                      </span>
                    </label>
                  </div>

                  <div>
                    <label htmlFor="wiz-comp" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Breathing Air Compressor Type
                    </label>
                    <select
                      id="wiz-comp"
                      value={form.compressorType}
                      onChange={(e) =>
                        updateField(
                          'compressorType',
                          e.target.value as ProjectInputsForm['compressorType']
                        )
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="ME-320E">ME-320E — Electric Driven (300 Bar)</option>
                      <option value="ME-320D">ME-320D — Diesel Driven (Zone-2 Skid)</option>
                      <option value="ME-13-D">ME-13-D — High-Temperature Tropicalized</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="wiz-coupling" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Quick Coupling Brand
                    </label>
                    <select
                      id="wiz-coupling"
                      value={form.couplingBrand}
                      onChange={(e) =>
                        updateField(
                          'couplingBrand',
                          e.target.value as ProjectInputsForm['couplingBrand']
                        )
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="DK-LOK">DK-LOK (SS-316)</option>
                      <option value="FOSTER">FOSTER (SS-316)</option>
                      <option value="HANSEN">HANSEN (SS-316)</option>
                      <option value="CEJN">CEJN Safety Couplings (SS-316)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="wiz-cabinet" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Regulator Panel Cabinet Type
                    </label>
                    <select
                      id="wiz-cabinet"
                      value={form.regulatorCabinetType}
                      onChange={(e) =>
                        updateField(
                          'regulatorCabinetType',
                          e.target.value as ProjectInputsForm['regulatorCabinetType']
                        )
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="SS-316">SS-316 Yellow Cabinet (Glass View)</option>
                      <option value="GRP">GRP Yellow Cabinet (Glass View)</option>
                      <option value="NONE">Open Panel (Without Cabinet)</option>
                    </select>
                  </div>

                  <div className="space-y-3 pt-1">
                    <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.includeInstallationMaterials}
                        onChange={(e) =>
                          updateField('includeInstallationMaterials', e.target.checked)
                        }
                        className="w-4 h-4 accent-slate-900"
                      />
                      <span>Include Installation Materials BOQ (Tubing, Valves & Clamps)</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.showUnitPriceOnPdf}
                        onChange={(e) => updateField('showUnitPriceOnPdf', e.target.checked)}
                        className="w-4 h-4 accent-slate-900"
                      />
                      <span>Display Unit Selling Prices on Customer Commercial PDF</span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600">
                    Specify quantities for this standalone equipment quotation. Pricing and landed
                    duties calculate on the server.
                  </p>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {standaloneItems.map((item) => (
                      <div
                        key={item.partNo}
                        className="p-3.5 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="text-xs font-mono text-slate-500">{item.partNo}</div>
                          <div className="text-sm font-medium text-slate-900">
                            {item.description}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={0}
                            aria-label={`Quantity for ${item.partNo}`}
                            value={form.standaloneQuantities?.[item.partNo] ?? item.defaultQty}
                            onChange={(e) => {
                              const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                              setForm((prev) => ({
                                ...prev,
                                standaloneQuantities: {
                                  ...(prev.standaloneQuantities || {}),
                                  [item.partNo]: val,
                                },
                              }));
                            }}
                            className="excel-input w-24 px-2.5 py-1.5 text-sm text-right rounded"
                          />
                          <span className="text-xs text-slate-500 w-8">{item.unit}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 8: Review & Generate */}
          {step === 8 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 8 — Review Inputs & Generate Quotation
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Confirm all project details and server-calculated totals before saving the
                  quotation and generating customer PDFs.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-slate-50 border border-slate-200 rounded-md p-4">
                <div>
                  <span className="text-xs text-slate-500 block">Client</span>
                  <span className="font-medium text-slate-900">{form.clientName || '—'}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Rig / Vessel</span>
                  <span className="font-medium text-slate-900">{form.rigVesselName || '—'}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Project Reference</span>
                  <span className="font-mono text-xs text-slate-900">
                    {form.projectReference || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Scope & Currency</span>
                  <span className="font-medium text-slate-900">
                    {form.quoteType.replace(/_/g, ' ')} · {form.currency}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">POB / Cranes</span>
                  <span className="font-mono text-xs text-slate-900">
                    {form.pob} POB · Cranes {form.portCrane}/{form.stbdCrane}/{form.fwdCrane}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Selected Configuration</span>
                  <span className="text-xs text-slate-900">
                    {form.compressorType} · {form.couplingBrand} · {form.regulatorCabinetType} ·{' '}
                    {form.applyScheduleG ? 'Schedule G On' : 'Schedule G Off'}
                  </span>
                </div>
              </div>

              {preview && (
                <div className="border border-slate-200 rounded-md p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Commercial BOQ Summary ({preview.commercialBoq.categories.length} Active
                      Categories)
                    </span>
                    <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {formatMoney(
                        preview.commercialBoq.grandTotal,
                        preview.commercialBoq.currency
                      )}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Zero-quantity lines are hidden automatically. Saving generates a numbered
                    quotation ready for PDF export and approval workflow.
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveQuotation}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition-colors disabled:opacity-60"
              >
                <Save className="w-4 h-4 text-amber-400" />
                <span>
                  {saving
                    ? 'Saving & Computing...'
                    : editingQuotation
                    ? 'Save Changes & Recalculate'
                    : 'Generate Quotation & Open PDFs'}
                </span>
              </button>
            </div>
          )}

          {/* Footer Step Navigation */}
          <div className="mt-8 pt-5 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            {step < 8 ? (
              <button
                type="button"
                onClick={() => {
                  if (validateCurrentStep()) setStep((s) => Math.min(8, s + 1));
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
              >
                <span>Next Step</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveQuotation}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Quotation'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right Sticky Read-Only Server Output Card (Zero formulas, role-safe) */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5 xl:sticky xl:top-20 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Server Calculation Summary
              </h3>
              <p className="text-[11px] text-slate-500">
                Read-only outputs verified on server
              </p>
            </div>
            {calculating && (
              <span className="text-[11px] font-mono text-amber-700">Updating...</span>
            )}
          </div>

          {tech ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-slate-500">Total Air Required</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatInteger(tech.totalAirL)} L
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-slate-500">300-Bar Cylinders</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {tech.cylinders300BarRounded}{' '}
                    <span className="text-[11px] font-normal text-slate-500">
                      ({tech.cylinders300BarExact})
                    </span>
                  </div>
                </div>
              </div>

              <dl className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
                <div className="py-1.5 flex justify-between">
                  <dt className="text-slate-600">250-Bar Cylinders</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {tech.cylinders250BarRounded} ({tech.cylinders250BarExact})
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between">
                  <dt className="text-slate-600">Escape POB / Schedule G</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {tech.escapePob} / {tech.escapePobScheduleG}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between">
                  <dt className="text-slate-600">Common Outlets</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {tech.commonOutlets}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between">
                  <dt className="text-slate-600">Muster Outlets (Base / G)</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {tech.totalMusterOutlets} / {tech.totalMusterOutletsG}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between">
                  <dt className="text-slate-600">Lifeboat Outlets</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {tech.totalLifeboatOutlets}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between">
                  <dt className="text-slate-600">Total Regulators</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {tech.totalRegulators}
                  </dd>
                </div>
                <div className="py-2 flex justify-between font-semibold text-slate-900">
                  <dt>Total Outlets (Excl / Incl G)</dt>
                  <dd className="font-mono tabular-nums">
                    {tech.totalOutletsExclG} / {tech.totalOutletsInclG}
                  </dd>
                </div>
              </dl>

              {preview && (
                <div className="pt-3 border-t border-slate-200">
                  <div className="text-[11px] text-slate-500">Estimated Commercial Total</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatMoney(preview.commercialBoq.grandTotal, preview.commercialBoq.currency)}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-500">
              Calculating engineering outputs...
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
