import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Coins,
  CreditCard,
  FileSpreadsheet,
  Gem,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Receipt,
  Settings,
  TrendingUp,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: ('admin' | 'manager' | 'staff')[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Quick Billing', to: '/billing', icon: Receipt },
  { label: 'All Bills', to: '/bills', icon: FileSpreadsheet },
  { label: 'Customers', to: '/customers', icon: Users },
  { label: 'Gold & Silver Rates', to: '/rates', icon: Coins },
  { label: 'Rate History', to: '/rate-history', icon: TrendingUp },
  { label: 'Jewellery Catalogue', to: '/catalogue', icon: Gem },
  { label: 'Inventory Management', to: '/inventory', icon: Package },
  { label: 'Payments', to: '/payments', icon: CreditCard },
  { label: 'Notifications', to: '/notifications', icon: Bell },
  { label: 'Reports & Analytics', to: '/reports', icon: BarChart3 },
  { label: 'Shop Settings', to: '/settings', icon: Settings },
  { label: 'User Management', to: '/users', icon: UserCog, roles: ['admin', 'manager'] },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/billing': 'Quick Billing',
  '/bills': 'All Bills',
  '/customers': 'Customers',
  '/rates': 'Gold & Silver Rates',
  '/rate-history': 'Rate History',
  '/catalogue': 'Jewellery Catalogue',
  '/inventory': 'Inventory Management',
  '/payments': 'Payments',
  '/notifications': 'Notifications',
  '/reports': 'Reports & Analytics',
  '/settings': 'Shop Settings',
  '/users': 'User Management',
};

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, status, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const currentTitle = ROUTE_TITLES[location.pathname] || 'GoldCraft';
  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const handleConfirmLogout = async () => {
    setLogoutConfirm(false);
    await logout();
    navigate('/login');
  };

  const renderNav = (onSelect?: () => void) => (
    <div className="flex flex-col h-full bg-[#111110] text-[#FAF8F3]">
      <div className="px-6 h-16 flex items-center justify-between border-b border-[#2A2823] shrink-0">
        <button
          type="button"
          onClick={() => {
            navigate('/');
            onSelect?.();
          }}
          className="text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D4AF5A]"
        >
          <BrandLogo size="md" tone="light" />
        </button>
        {onSelect && (
          <button
            type="button"
            onClick={onSelect}
            aria-label="Close navigation"
            className="p-1.5 text-neutral-400 hover:text-white lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5" aria-label="Main navigation">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={onSelect}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 text-[13.5px] transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#1F1D18] text-[#D4AF5A] font-medium'
                    : 'text-[#C8C3B8] hover:text-[#FAF8F3] hover:bg-[#191815]'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0 opacity-85" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#2A2823] shrink-0">
        <div className="px-3 py-2 mb-1">
          <p className="text-[13px] font-medium text-[#FAF8F3] truncate">{user?.name}</p>
          <p className="text-[11.5px] text-[#A8A298] capitalize truncate">
            {user?.role} · {status?.shopName || 'Shri Sidhi Vinayaka'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onSelect?.();
            setLogoutConfirm(true);
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 text-[13.5px] text-[#C8C3B8] hover:text-white hover:bg-[#191815] transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0 opacity-85" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF8F3] text-[#1C1917]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:block w-64 shrink-0 sticky top-0 h-screen border-r border-[#2A2823]">
        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#111110]/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {renderNav(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-[#E5DEC9] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-[#1C1917] hover:bg-[#F3EFE5] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#78716C] hidden sm:inline whitespace-nowrap">
                {status?.shopName || 'Shri Sidhi Vinayaka'}
              </span>
              <span className="text-[#D6CEBC] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-[#111110] truncate">{currentTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/billing')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#D4AF5A]" />
              <span>Create Bill</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>

      <ConfirmDialog
        open={logoutConfirm}
        title="Sign Out of GoldCraft"
        message="You will be signed out of this session and returned to the login screen."
        confirmLabel="Sign Out"
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutConfirm(false)}
      />
    </div>
  );
}
