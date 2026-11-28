import React, { useEffect, useState } from 'react';
import { Plus, Shield, Unlock } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface AdminUserRow {
  id: number;
  email: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'PRICING_MANAGER' | 'SALES_ENGINEER' | 'VIEWER_APPROVER';
  totpEnabled: boolean;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
}

interface AuditLogRow {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValueJson: unknown;
  newValueJson: unknown;
  ipAddress: string;
  createdAt: string;
}

export function UsersAuditView() {
  const [tab, setTab] = useState<'USERS' | 'AUDIT'>('USERS');
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminUserRow['role']>('SALES_ENGINEER');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadUsers() {
    try {
      const res = await apiRequest<{ users: AdminUserRow[] }>('/api/admin/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    }
  }

  async function loadAudit() {
    try {
      const qs = actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : '';
      const res = await apiRequest<{ logs: AuditLogRow[] }>(`/api/admin/audit-logs${qs}`);
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
    }
  }

  useEffect(() => {
    loadUsers();
    loadAudit();
  }, [actionFilter]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: { fullName, email, password, role },
      });
      setFullName('');
      setEmail('');
      setPassword('');
      setShowAdd(false);
      setNotice('User account created successfully.');
      await loadUsers();
      await loadAudit();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create user.');
    }
  }

  async function updateUser(id: number, payload: Record<string, unknown>) {
    setError(null);
    try {
      await apiRequest(`/api/admin/users/${id}`, { method: 'PUT', body: payload });
      setNotice('User permissions updated.');
      await loadUsers();
      await loadAudit();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            User Governance & Immutable Audit Log
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage RBAC access roles, mandatory 2FA status, and inspect read-only system audit
            records.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('USERS')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
              tab === 'USERS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Users & RBAC ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('AUDIT')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
              tab === 'AUDIT' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Audit Log ({logs.length})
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

      {tab === 'USERS' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>Provision User</span>
            </button>
          </div>

          {showAdd && (
            <form
              onSubmit={handleCreateUser}
              className="bg-white border border-slate-200 rounded-lg p-6 grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                <label htmlFor="u-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="u-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label htmlFor="u-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Corporate Email *
                </label>
                <input
                  id="u-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label htmlFor="u-pass" className="block text-xs font-medium text-slate-700 mb-1">
                  Temporary Strong Password *
                </label>
                <input
                  id="u-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 10 chars, upper, lower, digit, symbol"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label htmlFor="u-role" className="block text-xs font-medium text-slate-700 mb-1">
                  RBAC Role *
                </label>
                <select
                  id="u-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as AdminUserRow['role'])}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                >
                  <option value="SALES_ENGINEER">Sales / Estimation Engineer</option>
                  <option value="VIEWER_APPROVER">Viewer / Approver</option>
                  <option value="PRICING_MANAGER">Pricing Manager (Mandatory 2FA)</option>
                  <option value="SUPER_ADMIN">Super Admin (Mandatory 2FA)</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-3.5 py-2 text-xs text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md"
                >
                  Create Account
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-3">2FA (TOTP)</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{u.fullName}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Role for ${u.email}`}
                          value={u.role}
                          onChange={(e) => updateUser(u.id, { role: e.target.value })}
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        >
                          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                          <option value="PRICING_MANAGER">PRICING_MANAGER</option>
                          <option value="SALES_ENGINEER">SALES_ENGINEER</option>
                          <option value="VIEWER_APPROVER">VIEWER_APPROVER</option>
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <span className={u.totpEnabled ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                          {u.totpEnabled ? 'Enrolled' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className={u.isActive ? 'text-emerald-700' : 'text-red-700'}>
                          {u.isActive ? 'Active' : 'Disabled'}
                        </span>
                        {u.lockedUntil && new Date(u.lockedUntil) > new Date() && (
                          <span className="ml-2 text-red-700 font-semibold">(Locked)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {u.lockedUntil && (
                          <button
                            type="button"
                            onClick={() => updateUser(u.id, { unlockAccount: true })}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-amber-100 text-amber-900 rounded"
                          >
                            <Unlock className="w-3 h-3" /> Unlock
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { isActive: !u.isActive })}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded"
                        >
                          {u.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'AUDIT' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white border border-slate-200 rounded-lg p-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Shield className="w-4 h-4 text-slate-500" />
              <span>Read-only append-only ledger. Entries cannot be modified or deleted.</span>
            </div>
            <select
              aria-label="Filter audit events by action"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="">All Actions</option>
              <option value="LOGIN">LOGIN</option>
              <option value="LOGIN_FAILED">LOGIN_FAILED</option>
              <option value="CALCULATE">CALCULATE</option>
              <option value="QUOTE_CREATED">QUOTE_CREATED</option>
              <option value="QUOTE_APPROVED">QUOTE_APPROVED</option>
              <option value="PDF_DOWNLOADED">PDF_DOWNLOADED</option>
              <option value="PDF_EMAILED">PDF_EMAILED</option>
              <option value="PRICE_UPDATED">PRICE_UPDATED</option>
              <option value="RULE_UPDATED">RULE_UPDATED</option>
              <option value="QTY_OVERRIDDEN">QTY_OVERRIDDEN</option>
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3">Actor</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Entity</th>
                    <th className="py-2.5 px-3">Change Details</th>
                    <th className="py-2.5 px-3">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {log.createdAt.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{log.actorEmail}</div>
                        <div className="text-[10px] text-slate-500">{log.actorRole}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 max-w-xs truncate">
                        {log.oldValueJson ? `${JSON.stringify(log.oldValueJson)} → ` : ''}
                        {log.newValueJson ? JSON.stringify(log.newValueJson) : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {log.ipAddress}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
