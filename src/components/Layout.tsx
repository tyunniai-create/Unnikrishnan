import React, { useState } from 'react';
import {
  Building2,
  Calculator,
  ClipboardList,
  DollarSign,
  LayoutDashboard,
  Menu,
  Plus,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import type { ActiveNavSection, AppBranding, UserProfile, UserRole } from '../types/client';

interface LayoutProps {
  user: UserProfile;
  branding: AppBranding;
  activeSection: ActiveNavSection;
  breadcrumbs: string[];
  onNavigate: (section: ActiveNavSection) => void;
  onNewQuotation: () => void;
  onChangeRole: (role: UserRole) => void;
  children: React.ReactNode;
}

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  PRICING_MANAGER: 'Pricing Manager',
  SALES_ENGINEER: 'Sales Engineer',
  VIEWER_APPROVER: 'Viewer / Approver',
};

export function Layout({
  user,
  branding,
  activeSection,
  breadcrumbs,
  onNavigate,
  onNewQuotation,
  onChangeRole,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const canCreateQuote =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'PRICING_MANAGER' ||
    user.role === 'SALES_ENGINEER';
  const canAccessPriceMaster =
    user.role === 'SUPER_ADMIN' || user.role === 'PRICING_MANAGER';
  const isSuperAdmin = user.role === 'SUPER_ADMIN';

  const navItems: {
    id: ActiveNavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
    group: 'OPERATIONS' | 'ADMINISTRATION';
  }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      visible: true,
      group: 'OPERATIONS',
    },
    {
      id: 'projects',
      label: 'Projects & Quotes',
      icon: ClipboardList,
      visible: true,
      group: 'OPERATIONS',
    },
    {
      id: 'wizard',
      label: 'Estimation Wizard',
      icon: Calculator,
      visible: canCreateQuote,
      group: 'OPERATIONS',
    },
    {
      id: 'customers',
      label: 'Customers',
      icon: Building2,
      visible: true,
      group: 'OPERATIONS',
    },
    {
      id: 'verify',
      label: 'Verify PDF Hash',
      icon: ShieldCheck,
      visible: true,
      group: 'OPERATIONS',
    },
    {
      id: 'price-master',
      label: 'Price Master',
      icon: DollarSign,
      visible: canAccessPriceMaster,
      group: 'ADMINISTRATION',
    },
    {
      id: 'engineering-rules',
      label: 'Engineering & Qty Rules',
      icon: Sliders,
      visible: isSuperAdmin,
      group: 'ADMINISTRATION',
    },
    {
      id: 'users-audit',
      label: 'Users & Audit Log',
      icon: Shield,
      visible: isSuperAdmin,
      group: 'ADMINISTRATION',
    },
    {
      id: 'settings',
      label: 'Settings & Branding',
      icon: Settings,
      visible: isSuperAdmin,
      group: 'ADMINISTRATION',
    },
  ];

  const opsItems = navItems.filter((i) => i.visible && i.group === 'OPERATIONS');
  const adminItems = navItems.filter((i) => i.visible && i.group === 'ADMINISTRATION');

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="bg-white rounded-md px-2.5 py-2 shadow-sm inline-flex items-center max-w-full">
            <img
              src="/assets/aistudio/SERVEGAS_LOGO_36ad392b.jpg"
              alt="SERVEGAS"
              className="h-6 w-auto object-contain"
            />
          </div>
          {branding.companyName.trim().toUpperCase() !== 'SERVEGAS' && (
            <div className="text-xs font-semibold text-white tracking-tight truncate mt-2">
              {branding.companyName}
            </div>
          )}
          <div className="text-[11px] text-amber-400 font-medium mt-1.5 truncate">
            BA Cascade Estimator
          </div>
        </div>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white self-start"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Main navigation">
        <div>
          <div className="px-3 mb-2 text-[11px] font-medium text-slate-400">
            Estimation Workspace
          </div>
          <div className="space-y-1">
            {opsItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeSection === item.id ||
                (activeSection === 'quotation' && item.id === 'projects');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-800 text-white font-medium'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {adminItems.length > 0 && (
          <div className="pt-4 border-t border-slate-800">
            <div className="px-3 mb-2 text-[11px] font-medium text-slate-400">
              Pricing & Governance
            </div>
            <div className="space-y-1">
              {adminItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-slate-800">
        <div className="text-xs font-medium text-white truncate">{user.fullName}</div>
        <div className="text-[11px] text-slate-400 truncate mt-0.5 mb-2.5">
          {ROLE_LABELS[user.role] || user.role}
        </div>
        <label htmlFor="workspace-role-select" className="block text-[10px] font-medium text-slate-400 mb-1">
          Workspace Role View
        </label>
        <select
          id="workspace-role-select"
          value={user.role}
          onChange={(e) => onChangeRole(e.target.value as UserRole)}
          className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 border border-slate-700 rounded-md focus:outline-none focus:border-amber-400"
        >
          <option value="SUPER_ADMIN">Super Admin (Full Access)</option>
          <option value="PRICING_MANAGER">Pricing Manager</option>
          <option value="SALES_ENGINEER">Sales Engineer (No Costs)</option>
          <option value="VIEWER_APPROVER">Viewer / Approver</option>
        </select>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full shadow-xl">{renderSidebarContent()}</div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumbs left, 1 primary CTA right */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb}-${idx}`}>
                  {idx > 0 && <span className="text-slate-400">/</span>}
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-900 truncate'
                        : 'text-slate-500 truncate'
                    }
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {canCreateQuote && activeSection !== 'wizard' && (
              <button
                type="button"
                onClick={onNewQuotation}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-amber-400" />
                <span>New Quotation</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
