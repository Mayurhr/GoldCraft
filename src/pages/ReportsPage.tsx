import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, downloadAuthenticatedFile } from '../services/api';
import type { Bill, ExpenseRecord, PaymentMethod } from '../types';
import { formatDate, formatGrams, formatInr, formatInrCompact } from '../utils/format';

interface ReportPayload {
  summary: {
    totalBills: number;
    totalSales: number;
    taxableRevenue: number;
    totalTax: number;
    goldSales: number;
    silverSales: number;
    goldGrams: number;
    silverGrams: number;
    totalCollected: number;
    pendingBalance: number;
    newCustomers: number;
    totalExpenses: number;
    hasCompleteCostData: boolean;
    trackedCostCount: number;
    totalItemsSold: number;
    totalTrackedCost: number;
    estimatedNetProfit: number | null;
  };
  paymentBreakdown: { method: string; label: string; amount: number }[];
  topCategories: { category: string; metalType: string; total: number; count: number; weight: number }[];
  bills: Bill[];
  expenses: ExpenseRecord[];
  outstandingBills: Bill[];
  monthlySeries?: { month: string; sales: number; bills: number }[];
}

export function ReportsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user?.role === 'admin' || user?.role === 'manager';

  const today = new Date().toISOString().slice(0, 10);
  const thisMonth = today.slice(0, 7);
  const thisYear = new Date().getFullYear();

  const [period, setPeriod] = useState<'daily' | 'monthly' | 'yearly'>('monthly');
  const [dateVal, setDateVal] = useState(today);
  const [monthVal, setMonthVal] = useState(thisMonth);
  const [yearVal, setYearVal] = useState(String(thisYear));
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Add Expense modal
  const [expOpen, setExpOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCat, setExpCat] = useState('Craftsmanship');
  const [expAmt, setExpAmt] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('upi');
  const [expDate, setExpDate] = useState(today);
  const [expSaving, setExpSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const endpoint =
        period === 'daily'
          ? `/reports/sales/daily?date=${dateVal}`
          : period === 'monthly'
            ? `/reports/sales/monthly?month=${monthVal}`
            : `/reports/sales/yearly?year=${yearVal}`;
      const res = await apiRequest<ReportPayload>(endpoint);
      setReport(res);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load report.');
    } finally {
      setLoading(false);
    }
  }, [period, dateVal, monthVal, yearVal, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const exportRangeParams = () => {
    if (period === 'daily') return `startDate=${dateVal}&endDate=${dateVal}`;
    if (period === 'monthly') {
      const [y, m] = monthVal.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      return `startDate=${monthVal}-01&endDate=${monthVal}-${String(lastDay).padStart(2, '0')}`;
    }
    return `startDate=${yearVal}-01-01&endDate=${yearVal}-12-31`;
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpSaving(true);
    try {
      await apiRequest('/expenses', {
        method: 'POST',
        body: {
          title: expTitle,
          category: expCat,
          amount: Number(expAmt),
          paymentMethod: expMethod,
          expenseDate: expDate,
        },
      });
      toast.success('Expense recorded.');
      setExpOpen(false);
      setExpTitle('');
      setExpAmt('');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not add expense.');
    } finally {
      setExpSaving(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await apiRequest(`/expenses/${id}`, { method: 'DELETE' });
      toast.success('Expense deleted.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed.');
    }
  };

  const metalSplitData = report
    ? [
        { name: 'Gold', value: report.summary.goldSales, color: '#A67C2E' },
        { name: 'Silver', value: report.summary.silverSales, color: '#57534E' },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Reports &amp; Analytics
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Daily, monthly, and yearly sales reports, payment breakdowns, expenses, and PDF/CSV exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <button
              type="button"
              onClick={() => setExpOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
            >
              <Plus className="w-3.5 h-3.5 text-[#A67C2E]" />
              <span>Log Expense</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/reports/export?format=csv&${exportRangeParams()}`,
                `goldcraft-sales-${period}.csv`
              ).catch((err) => toast.error(err.message))
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV / Excel</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/reports/export?format=pdf&${exportRangeParams()}`,
                `goldcraft-sales-${period}.pdf`
              ).catch((err) => toast.error(err.message))
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111110] text-white hover:bg-[#2A2823]"
          >
            <Download className="w-3.5 h-3.5 text-[#D4AF5A]" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Period Selector */}
      <div className="bg-white border border-[#E5DEC9] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-[#F3EFE5] p-1 text-xs">
          {(['daily', 'monthly', 'yearly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-4 py-1.5 font-medium capitalize ${
                period === p ? 'bg-white text-[#111110]' : 'text-[#57534E]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {period === 'daily' && (
            <input
              type="date"
              value={dateVal}
              onChange={(e) => setDateVal(e.target.value)}
              className="px-3 py-1.5 bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          )}
          {period === 'monthly' && (
            <input
              type="month"
              value={monthVal}
              onChange={(e) => setMonthVal(e.target.value)}
              className="px-3 py-1.5 bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          )}
          {period === 'yearly' && (
            <select
              value={yearVal}
              onChange={(e) => setYearVal(e.target.value)}
              className="px-3 py-1.5 bg-[#FAF8F3] border border-[#E5DEC9]"
            >
              {[thisYear, thisYear - 1, thisYear - 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {loading || !report ? (
        <div className="h-96 bg-white border border-[#E5DEC9] animate-pulse" />
      ) : (
        <>
          {/* KPI Matrix */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 bg-white border border-[#E5DEC9] divide-y md:divide-y-0 md:divide-x divide-[#E5DEC9]">
            <div className="p-5">
              <span className="text-xs text-[#78716C]">Total Sales</span>
              <p className="num text-lg font-semibold mt-1">{formatInr(report.summary.totalSales, 0)}</p>
              <span className="text-[11px] text-[#78716C]">{report.summary.totalBills} bills</span>
            </div>
            <div className="p-5">
              <span className="text-xs text-[#78716C]">Gold Sales</span>
              <p className="num text-lg font-semibold mt-1">{formatInr(report.summary.goldSales, 0)}</p>
              <span className="text-[11px] text-[#78716C] num">
                {formatGrams(report.summary.goldGrams, 2)}
              </span>
            </div>
            <div className="p-5">
              <span className="text-xs text-[#78716C]">Silver Sales</span>
              <p className="num text-lg font-semibold mt-1">{formatInr(report.summary.silverSales, 0)}</p>
              <span className="text-[11px] text-[#78716C] num">
                {formatGrams(report.summary.silverGrams, 2)}
              </span>
            </div>
            <div className="p-5">
              <span className="text-xs text-[#78716C]">Collected</span>
              <p className="num text-lg font-semibold text-[#15803D] mt-1">
                {formatInr(report.summary.totalCollected, 0)}
              </p>
              <span className="text-[11px] text-[#78716C]">
                GST: {formatInr(report.summary.totalTax, 0)}
              </span>
            </div>
            <div className="p-5">
              <span className="text-xs text-[#78716C]">Pending Balance</span>
              <p
                className={`num text-lg font-semibold mt-1 ${
                  report.summary.pendingBalance > 0 ? 'text-[#B91C1C]' : 'text-[#111110]'
                }`}
              >
                {formatInr(report.summary.pendingBalance, 0)}
              </p>
              <span className="text-[11px] text-[#78716C]">
                {report.outstandingBills.length} open bills
              </span>
            </div>
            <div className="p-5">
              <span className="text-xs text-[#78716C]">Expenses</span>
              <p className="num text-lg font-semibold mt-1">
                {formatInr(report.summary.totalExpenses, 0)}
              </p>
              <span className="text-[11px] text-[#78716C]">
                +{report.summary.newCustomers} new customers
              </span>
            </div>
          </div>

          {/* Honest Profit Panel */}
          <div className="bg-white border border-[#E5DEC9] p-6">
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              Profit Estimate
            </h2>
            {report.summary.hasCompleteCostData && report.summary.estimatedNetProfit !== null ? (
              <div className="mt-3 grid sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-[#78716C]">Taxable Revenue</span>
                  <p className="num text-base font-semibold mt-0.5">
                    {formatInr(report.summary.taxableRevenue)}
                  </p>
                </div>
                <div>
                  <span className="text-[#78716C]">Recorded Product Cost</span>
                  <p className="num text-base font-semibold mt-0.5">
                    - {formatInr(report.summary.totalTrackedCost)}
                  </p>
                </div>
                <div>
                  <span className="text-[#78716C]">Logged Shop Expenses</span>
                  <p className="num text-base font-semibold mt-0.5">
                    - {formatInr(report.summary.totalExpenses)}
                  </p>
                </div>
                <div>
                  <span className="text-[#78716C]">Estimated Net Profit</span>
                  <p
                    className={`num text-base font-semibold mt-0.5 ${
                      report.summary.estimatedNetProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatInr(report.summary.estimatedNetProfit)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-1.5 text-sm text-[#57534E]">
                Net profit is only calculated when complete product cost prices are recorded for every sold item in the selected period ({report.summary.trackedCostCount} of {report.summary.totalItemsSold} sold items have cost prices recorded).
              </p>
            )}
          </div>

          {/* Charts */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-[#E5DEC9] p-6">
              <h2 className="font-display text-2xl font-semibold text-[#111110] mb-4">
                Gold vs Silver Sales
              </h2>
              {metalSplitData.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-[#78716C] border border-dashed border-[#E5DEC9]">
                  No sales recorded in this period.
                </div>
              ) : (
                <div className="h-56 flex items-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={metalSplitData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={84}
                        paddingAngle={2}
                      >
                        {metalSplitData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatInr(Number(v))} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="space-y-3 text-xs shrink-0 pr-2">
                    {metalSplitData.map((d) => (
                      <div key={d.name}>
                        <p className="font-medium text-[#111110]">{d.name}</p>
                        <p className="num text-[#57534E]">{formatInr(d.value, 0)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white border border-[#E5DEC9] p-6">
              <h2 className="font-display text-2xl font-semibold text-[#111110] mb-4">
                {period === 'yearly' ? `${yearVal} Monthly Revenue` : 'Payment Method Breakdown'}
              </h2>
              {period === 'yearly' && report.monthlySeries ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.monthlySeries}>
                      <CartesianGrid stroke="#EDE7D9" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#78716C' }} />
                      <YAxis tickFormatter={(v) => formatInrCompact(v)} tick={{ fontSize: 11, fill: '#78716C' }} width={64} />
                      <Tooltip formatter={(v: any) => [formatInr(Number(v)), 'Revenue']} />
                      <Bar dataKey="sales" fill="#111110" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.paymentBreakdown}>
                      <CartesianGrid stroke="#EDE7D9" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78716C' }} />
                      <YAxis tickFormatter={(v) => formatInrCompact(v)} tick={{ fontSize: 11, fill: '#78716C' }} width={64} />
                      <Tooltip formatter={(v: any) => [formatInr(Number(v)), 'Collected']} />
                      <Bar dataKey="amount" fill="#A67C2E" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Best-Selling Categories & Expenses */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E5DEC9]">
              <div className="px-6 py-4 border-b border-[#E5DEC9]">
                <h2 className="font-display text-2xl font-semibold text-[#111110]">
                  Best-Selling Categories
                </h2>
              </div>
              {report.topCategories.length === 0 ? (
                <p className="p-8 text-xs text-center text-[#78716C]">No items sold in this period.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                      <th className="py-2.5 px-6 font-medium">Category</th>
                      <th className="py-2.5 px-4 font-medium text-right">Items</th>
                      <th className="py-2.5 px-4 font-medium text-right">Net Wt</th>
                      <th className="py-2.5 px-6 font-medium text-right">Sales</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EAE0]">
                    {report.topCategories.map((c) => (
                      <tr key={`${c.metalType}:${c.category}`}>
                        <td className="py-2.5 px-6">
                          <span className="font-medium text-[#111110]">{c.category}</span>
                          <span className="ml-2 text-[#78716C] capitalize">· {c.metalType}</span>
                        </td>
                        <td className="py-2.5 px-4 text-right num">{c.count}</td>
                        <td className="py-2.5 px-4 text-right num">{formatGrams(c.weight, 2)}</td>
                        <td className="py-2.5 px-6 text-right num font-medium">
                          {formatInr(c.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bg-white border border-[#E5DEC9]">
              <div className="px-6 py-4 border-b border-[#E5DEC9] flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold text-[#111110]">
                  Recorded Expenses
                </h2>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setExpOpen(true)}
                    className="text-xs font-medium text-[#A67C2E] hover:underline"
                  >
                    + Add
                  </button>
                )}
              </div>
              {report.expenses.length === 0 ? (
                <p className="p-8 text-xs text-center text-[#78716C]">No expenses logged in this period.</p>
              ) : (
                <ul className="divide-y divide-[#F0EAE0] text-xs">
                  {report.expenses.map((ex) => (
                    <li key={ex.id} className="px-6 py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-[#111110]">{ex.title}</p>
                        <p className="text-[#78716C]">
                          {ex.category} · {formatDate(ex.expenseDate)}
                          {ex.isDemo ? ' · Demo' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="num font-medium">{formatInr(ex.amount)}</span>
                        {user?.role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(ex.id)}
                            className="text-[#78716C] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Log Shop Expense" maxWidth="max-w-md">
        <form onSubmit={handleAddExpense} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Expense title *</label>
            <input
              type="text"
              required
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="e.g. Karigar wages / polishing supplies"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option>Craftsmanship</option>
                <option>Hallmarking</option>
                <option>Packaging</option>
                <option>Utilities</option>
                <option>Rent &amp; Security</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Method</label>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setExpOpen(false)}
              className="px-4 py-2 text-xs border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={expSaving}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {expSaving ? 'Saving…' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
