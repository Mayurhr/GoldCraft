import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Coins,
  Database,
  Gem,
  Receipt,
  UserPlus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import type { Bill, Customer, MetalRate, Product } from '../types';
import {
  formatDate,
  formatDateTime,
  formatGrams,
  formatInr,
  formatInrCompact,
  formatPaymentStatus,
} from '../utils/format';

interface DashboardData {
  kpis: {
    todaySales: number;
    todayGoldSales?: number;
    todaySilverSales?: number;
    todayBillsCount: number;
    monthlySales: number;
    monthlyBillsCount: number;
    totalBills: number;
    totalCustomers: number;
    goldStockGrams: number;
    goldStockPieces: number;
    silverStockGrams: number;
    silverStockPieces: number;
    pendingPayments: number;
    pendingBillsCount: number;
  };
  currentRates: MetalRate[];
  dailyTrend: { date: string; label: string; sales: number; gold: number; silver: number; bills: number }[];
  monthlyComparison: { month: string; label: string; revenue: number; collected: number; bills: number }[];
  recentBills: Bill[];
  recentCustomers: Customer[];
  lowStockAlerts: Product[];
  hasAnyData: boolean;
  hasDemoData: boolean;
  dbMode: { engine: string; message: string };
}

export function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiRequest<DashboardData>('/reports/dashboard');
      setData(res);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSeedDemo = async () => {
    try {
      setSeeding(true);
      const res = await apiRequest<{ seeded: boolean }>('/settings/demo-seed', { method: 'POST' });
      if (res.seeded) {
        toast.success('Sample demo records loaded (clearly marked as demo data).');
        await load();
      } else {
        toast.info('Demo data is already present.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Unable to load demo data.');
    } finally {
      setSeeding(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-64 bg-[#EDE7D9]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-[#E5DEC9]" />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white border border-[#E5DEC9]" />
          <div className="h-72 bg-white border border-[#E5DEC9]" />
        </div>
      </div>
    );
  }

  const goldRates = data.currentRates.filter((r) => r.metalType === 'gold');
  const silverRates = data.currentRates.filter((r) => r.metalType === 'silver');

  const kpiCards = [
    {
      label: "Today's Sales",
      value: formatInr(data.kpis.todaySales, 0),
      meta: `${data.kpis.todayBillsCount} bills · Gold ${formatInrCompact(data.kpis.todayGoldSales || 0)} · Silver ${formatInrCompact(data.kpis.todaySilverSales || 0)}`,
    },
    {
      label: 'Monthly Sales',
      value: formatInr(data.kpis.monthlySales, 0),
      meta: `${data.kpis.monthlyBillsCount} bills this month`,
    },
    {
      label: 'Total Bills',
      value: String(data.kpis.totalBills),
      meta: 'Finalized invoices',
    },
    {
      label: 'Total Customers',
      value: String(data.kpis.totalCustomers),
      meta: 'Registered profiles',
    },
    {
      label: 'Gold Stock',
      value: formatGrams(data.kpis.goldStockGrams, 2),
      meta: `${data.kpis.goldStockPieces} pieces available`,
    },
    {
      label: 'Silver Stock',
      value: formatGrams(data.kpis.silverStockGrams, 2),
      meta: `${data.kpis.silverStockPieces} pieces available`,
    },
    {
      label: 'Pending Payments',
      value: formatInr(data.kpis.pendingPayments, 0),
      meta: `${data.kpis.pendingBillsCount} open balances`,
      accent: data.kpis.pendingPayments > 0 ? 'text-[#B45309]' : undefined,
    },
  ];

  const hasSalesTrend = data.dailyTrend.some((d) => d.sales > 0);
  const hasMonthlyRev = data.monthlyComparison.some((m) => m.revenue > 0);

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Shop Overview
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Live figures computed from recorded invoices, payments, stock, and shop bullion rates.
            {data.hasDemoData && (
              <span className="ml-2 text-[#8C6621]">
                · Contains labelled demo records (manage in Shop Settings)
              </span>
            )}
          </p>
        </div>

        {/* Quick Action Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/billing')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823] transition-colors whitespace-nowrap shrink-0"
          >
            <Receipt className="w-3.5 h-3.5 text-[#D4AF5A]" />
            <span>Create New Bill</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/customers?action=new')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5] transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#A67C2E]" />
            <span>Add Customer</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/rates?metal=gold')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5] transition-colors whitespace-nowrap shrink-0"
          >
            <Coins className="w-3.5 h-3.5 text-[#A67C2E]" />
            <span>Update Gold Rate</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/rates?metal=silver')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5] transition-colors whitespace-nowrap shrink-0"
          >
            <Coins className="w-3.5 h-3.5 text-[#57534E]" />
            <span>Update Silver Rate</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/catalogue?action=new')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5] transition-colors whitespace-nowrap shrink-0"
          >
            <Gem className="w-3.5 h-3.5 text-[#A67C2E]" />
            <span>Add Jewellery</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5] transition-colors whitespace-nowrap shrink-0"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#A67C2E]" />
            <span>View Reports</span>
          </button>
        </div>
      </div>

      {/* Empty Workspace Notice */}
      {!data.hasAnyData && user?.role === 'admin' && (
        <div className="bg-white border border-[#E5DEC9] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              Your shop ledger is empty
            </h2>
            <p className="text-sm text-[#57534E] mt-1">
              Set today&apos;s gold and silver rates to begin billing immediately, or load clearly marked sample demo data to explore charts and invoices.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/rates')}
              className="px-4 py-2 text-xs font-medium border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3] whitespace-nowrap"
            >
              Enter Rates
            </button>
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#A67C2E] text-white hover:bg-[#8C6621] whitespace-nowrap disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? 'Loading…' : 'Load Sample Demo Data'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Today's Bullion Rates Band (Dark Obsidian Showcase) */}
      <section className="bg-[#111110] text-[#FAF8F3] border border-[#2A2823] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#2A2823]">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAF8F3] leading-none">
              Today&apos;s Shop Rates
            </h2>
            <p className="text-xs text-[#A8A298] mt-1.5">
              {data.currentRates.length > 0
                ? `${data.currentRates[0].source === 'external_api' ? 'External API feed' : data.currentRates[0].sourceLabel || 'Manual shop entry'} · Updated ${formatDateTime(data.currentRates[0].effectiveAt)}`
                : 'No metal rates recorded yet · Click Manage Rates to set today’s bullion prices'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/rates')}
            className="text-xs font-medium text-[#D4AF5A] hover:underline self-start sm:self-auto whitespace-nowrap"
          >
            Manage Rates →
          </button>
        </div>

        {data.currentRates.length === 0 ? (
          <div className="py-6 text-sm text-[#A8A298]">
            Gold (24K, 22K, 20K, 18K) and Silver (999, 925) rates will display here once entered. GoldCraft never displays fabricated live prices.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-5 pt-5">
            {[...goldRates, ...silverRates].slice(0, 6).map((r) => {
              const up = (r.change || 0) > 0;
              const down = (r.change || 0) < 0;
              return (
                <div key={r.id} className="min-w-0">
                  <p className="text-xs text-[#A8A298] truncate">
                    {r.metalType === 'gold' ? 'Gold' : 'Silver'} · {r.purity}
                  </p>
                  <p className="num text-xl font-semibold text-[#FAF8F3] mt-1">
                    {formatInr(r.ratePerGram, r.metalType === 'silver' ? 2 : 0)}
                    <span className="text-[11px] font-normal text-[#A8A298]">/g</span>
                  </p>
                  <div className="flex items-center gap-2 mt-1 text-[11px]">
                    <span className="num text-[#C8C3B8]">
                      10g: {formatInr(r.ratePerGram * 10, 0)}
                    </span>
                    {(up || down) && (
                      <span
                        className={`inline-flex items-center num ${
                          up ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {up ? (
                          <ArrowUpRight className="w-3 h-3" />
                        ) : (
                          <ArrowDownRight className="w-3 h-3" />
                        )}
                        {Math.abs(r.changePercent || 0)}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Primary KPI Grid — Flat single-elevation hairline matrix */}
      <section className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 bg-white border border-[#E5DEC9] divide-y md:divide-y-0 md:divide-x divide-[#E5DEC9]">
        {kpiCards.map((k) => (
          <div key={k.label} className="p-5 flex flex-col justify-between min-w-0">
            <span className="text-xs text-[#57534E] truncate">{k.label}</span>
            <p className={`num text-xl font-semibold mt-2 truncate ${k.accent || 'text-[#111110]'}`}>
              {k.value}
            </p>
            <span className="text-[11.5px] text-[#78716C] mt-1 truncate">{k.meta}</span>
          </div>
        ))}
      </section>

      {/* Sales Charts Row */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E5DEC9] p-6">
          <div className="flex items-baseline justify-between mb-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#111110]">
                14-Day Sales Trend
              </h2>
              <p className="text-xs text-[#57534E] mt-0.5">
                Daily finalized invoice value (Gold &amp; Silver combined)
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="text-xs font-medium text-[#A67C2E] hover:underline whitespace-nowrap"
            >
              Full Report
            </button>
          </div>
          {hasSalesTrend ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#A67C2E" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#A67C2E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#EDE7D9" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#78716C' }}
                    axisLine={{ stroke: '#E5DEC9' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatInrCompact(v)}
                    tick={{ fontSize: 11, fill: '#78716C' }}
                    axisLine={false}
                    tickLine={false}
                    width={68}
                  />
                  <Tooltip
                    formatter={(value: any) => [formatInr(Number(value)), 'Sales']}
                    contentStyle={{
                      backgroundColor: '#111110',
                      border: '1px solid #2A2823',
                      color: '#FAF8F3',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    stroke="#A67C2E"
                    strokeWidth={2}
                    fill="url(#goldFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-[#78716C] border border-dashed border-[#E5DEC9]">
              No finalized bills in the last 14 days yet.
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E5DEC9] p-6">
          <div className="flex items-baseline justify-between mb-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#111110]">
                Monthly Revenue
              </h2>
              <p className="text-xs text-[#57534E] mt-0.5">Invoiced vs collected (last 6 months)</p>
            </div>
          </div>
          {hasMonthlyRev ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.monthlyComparison} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#EDE7D9" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#78716C' }}
                    axisLine={{ stroke: '#E5DEC9' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatInrCompact(v)}
                    tick={{ fontSize: 11, fill: '#78716C' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    formatter={(value: any, name: any) => [
                      formatInr(Number(value)),
                      name === 'revenue' ? 'Invoiced' : 'Collected',
                    ]}
                    contentStyle={{
                      backgroundColor: '#111110',
                      border: '1px solid #2A2823',
                      color: '#FAF8F3',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="revenue" fill="#111110" radius={[1, 1, 0, 0]} />
                  <Bar dataKey="collected" fill="#C9A24D" radius={[1, 1, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-[#78716C] border border-dashed border-[#E5DEC9]">
              Monthly comparisons populate as bills are generated.
            </div>
          )}
        </div>
      </section>

      {/* Tables Row: Recent Transactions, Recent Customers, Low-Stock Alerts */}
      <section className="grid lg:grid-cols-12 gap-6">
        {/* Recent Bills */}
        <div className="lg:col-span-7 bg-white border border-[#E5DEC9] flex flex-col">
          <div className="px-6 py-4 border-b border-[#E5DEC9] flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              Recent Transactions
            </h2>
            <button
              type="button"
              onClick={() => navigate('/bills')}
              className="text-xs font-medium text-[#A67C2E] hover:underline whitespace-nowrap"
            >
              View All Bills
            </button>
          </div>
          {data.recentBills.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#78716C]">
              No invoices created yet.{' '}
              <button
                type="button"
                onClick={() => navigate('/billing')}
                className="text-[#A67C2E] font-medium hover:underline"
              >
                Create your first bill
              </button>
              .
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E5DEC9] text-left text-xs text-[#78716C]">
                    <th className="py-3 px-6 font-medium">Invoice</th>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                    <th className="py-3 px-6 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  {data.recentBills.map((b) => {
                    const st =
                      b.status === 'cancelled'
                        ? { label: 'Cancelled', className: 'text-[#78716C] line-through' }
                        : formatPaymentStatus(b.paymentStatus);
                    return (
                      <tr
                        key={b.id}
                        onClick={() => navigate(`/bills?view=${b.id}`)}
                        className="hover:bg-[#FAF8F3] cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-6">
                          <span className="num text-xs font-medium text-[#111110]">
                            {b.invoiceNumber}
                          </span>
                          <div className="text-[11px] text-[#78716C]">{formatDate(b.billDate)}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#1C1917] truncate max-w-[180px]">
                            {b.customerSnapshot?.name}
                          </div>
                          <div className="num text-[11px] text-[#78716C]">
                            {b.customerSnapshot?.phone}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right num font-medium text-[#111110]">
                          {formatInr(b.grandTotal)}
                        </td>
                        <td className={`py-3 px-6 text-right text-xs ${st.className}`}>
                          {st.label}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Stacked Lists */}
        <div className="lg:col-span-5 space-y-6">
          {/* Low-Stock Alerts */}
          <div className="bg-white border border-[#E5DEC9]">
            <div className="px-6 py-4 border-b border-[#E5DEC9] flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#111110]">
                Low-Stock Alerts
              </h2>
              <button
                type="button"
                onClick={() => navigate('/inventory')}
                className="text-xs font-medium text-[#A67C2E] hover:underline whitespace-nowrap"
              >
                Inventory
              </button>
            </div>
            {data.lowStockAlerts.length === 0 ? (
              <p className="p-6 text-sm text-[#78716C]">All stocked items are above threshold.</p>
            ) : (
              <ul className="divide-y divide-[#F0EAE0]">
                {data.lowStockAlerts.map((p) => (
                  <li key={p.id} className="px-6 py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">{p.productName}</p>
                      <p className="text-xs text-[#78716C]">
                        {p.sku} · {p.metalType === 'gold' ? 'Gold' : 'Silver'} {p.purity} ·{' '}
                        <span className="num">{formatGrams(p.netMetalWeight, 2)}</span>
                      </p>
                    </div>
                    <span
                      className={`num text-xs font-medium whitespace-nowrap ${
                        p.stockQuantity === 0 ? 'text-[#B91C1C]' : 'text-[#B45309]'
                      }`}
                    >
                      {p.stockQuantity} left
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Recent Customers */}
          <div className="bg-white border border-[#E5DEC9]">
            <div className="px-6 py-4 border-b border-[#E5DEC9] flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#111110]">
                Recent Customers
              </h2>
              <button
                type="button"
                onClick={() => navigate('/customers')}
                className="text-xs font-medium text-[#A67C2E] hover:underline whitespace-nowrap"
              >
                Directory
              </button>
            </div>
            {data.recentCustomers.length === 0 ? (
              <p className="p-6 text-sm text-[#78716C]">No customers registered yet.</p>
            ) : (
              <ul className="divide-y divide-[#F0EAE0]">
                {data.recentCustomers.map((c) => (
                  <li
                    key={c.id}
                    onClick={() => navigate(`/customers?view=${c.id}`)}
                    className="px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#FAF8F3] cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">{c.name}</p>
                      <p className="num text-xs text-[#78716C]">{c.phone}</p>
                    </div>
                    <span className="text-xs text-[#78716C] whitespace-nowrap">
                      {formatDate(c.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
