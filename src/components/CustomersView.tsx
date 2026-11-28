import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { CustomerRecord, UserProfile } from '../types/client';

interface CustomersViewProps {
  user: UserProfile;
}

export function CustomersView({ user }: CustomersViewProps) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('Saudi Arabia');
  const [error, setError] = useState<string | null>(null);

  const canCreate =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'PRICING_MANAGER' ||
    user.role === 'SALES_ENGINEER';

  async function loadCustomers() {
    setLoading(true);
    try {
      const res = await apiRequest<{ customers: CustomerRecord[] }>('/api/customers');
      setCustomers(res.customers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCustomers();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/customers', {
        method: 'POST',
        body: { companyName, contactName, email, phone, address, country },
      });
      setCompanyName('');
      setContactName('');
      setEmail('');
      setPhone('');
      setAddress('');
      setShowForm(false);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.');
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/api/customers/${id}`, { method: 'DELETE' });
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete customer.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Customer Master</h1>
          <p className="text-sm text-slate-600 mt-1">
            Offshore drilling contractors, EPC clients, and marine vessel operators.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Add Customer</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-lg p-6 grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <div>
            <label htmlFor="cust-company" className="block text-xs font-medium text-slate-700 mb-1">
              Company Name *
            </label>
            <input
              id="cust-company"
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="cust-contact" className="block text-xs font-medium text-slate-700 mb-1">
              Primary Contact *
            </label>
            <input
              id="cust-contact"
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="cust-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email *
            </label>
            <input
              id="cust-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-700 mb-1">
              Phone
            </label>
            <input
              id="cust-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="cust-address" className="block text-xs font-medium text-slate-700 mb-1">
              Address
            </label>
            <input
              id="cust-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="cust-country" className="block text-xs font-medium text-slate-700 mb-1">
              Country
            </label>
            <input
              id="cust-country"
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
            >
              Save Customer
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading customers...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Company</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Email / Phone</th>
                  <th className="py-3 px-4">Location</th>
                  {user.role === 'SUPER_ADMIN' && <th className="py-3 px-4 text-right">Remove</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-medium text-slate-900">{c.companyName}</td>
                    <td className="py-3 px-4 text-slate-700">{c.contactName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <div>{c.email}</div>
                      <div className="font-mono text-slate-500">{c.phone}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {c.address} · {c.country}
                    </td>
                    {user.role === 'SUPER_ADMIN' && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(c.id)}
                          aria-label={`Delete ${c.companyName}`}
                          className="p-1.5 text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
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
