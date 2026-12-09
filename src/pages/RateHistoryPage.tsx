import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useToast } from '../context/ToastContext';
import { apiRequest, downloadAuthenticatedFile } from '../services/api';
import type { MetalRate, MetalType } from '../types';
import { formatDate, formatDateTime, formatInr } from '../utils/format';

const RANGES = [
  { id: 'today_vs_yesterday', label: 'Today vs Yesterday' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'month_vs_prev', label: 'Month vs Prev' },
  { id: '3m', label: '3 Months' },
  { id: '6m', label: '6 Months' },
  { id: 'year_vs_prev', label: 'Year vs Prev' },
  { id: 'custom', label: 'Custom Range' },
];

interface CompareResponse {
  metalType: MetalType;
  purity: string;
  range: string;
  series: MetalRate[];
  stats: {
    count: number;
    highest: number;
    lowest: number;
    average: number;
    firstRate: number;
    latestRate: number;
    change: number;
    changePercent: number;
  } | null;
  monthlyComparison: { month: string; average: number; high: number; low: number; entries: number }[];
}

export function RateHistoryPage() {
  const toast = useToast();
  const [metalType, setMetalType] = useState<MetalType>('gold');
  const [compareMetals, setCompareMetals] = useState(false);
  const [purity, setPurity] = useState('22K');
  const [range, setRange] = useState('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState<CompareResponse | null>(null);
  const [silverCompareData, setSilverCompareData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const purityOptions = metalType === 'gold' ? ['24K', '22K', '20K', '18K'] : ['999', '925'];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        metalType: compareMetals ? 'gold' : metalType,
        purity: compareMetals ? '22K' : purity,
        range,
      });
      if (range === 'custom' && startDate) qs.set('startDate', startDate);
      if (range === 'custom' && endDate) qs.set('endDate', endDate);

      if (compareMetals) {
        const sQs = new URLSearchParams({ metalType: 'silver', purity: '999', range });
        if (range === 'custom' && startDate) sQs.set('startDate', startDate);
        if (range === 'custom' && endDate) sQs.set('endDate', endDate);
        const [goldRes, silverRes] = await Promise.all([
          apiRequest<CompareResponse>(`/rates/compare?${qs.toString()}`),
          apiRequest<CompareResponse>(`/rates/compare?${sQs.toString()}`),
        ]);
        setData(goldRes);
        setSilverCompareData(silverRes);
      } else {
        const res = await apiRequest<CompareResponse>(`/rates/compare?${qs.toString()}`);
        setData(res);
        setSilverCompareData(null);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load historical rates.');
    } finally {
      setLoading(false);
    }
  }, [metalType, compareMetals, purity, range, startDate, endDate, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMetalSwitch = (m: MetalType) => {
    setCompareMetals(false);
    setMetalType(m);
    setPurity(m === 'gold' ? '22K' : '999');
  };

  const chartSeries = (data?.series || []).map((r) => ({
    date: formatDate(r.effectiveAt),
    fullDate: formatDateTime(r.effectiveAt),
    rate: r.ratePerGram,
    rate10g: Number((r.ratePerGram * 10).toFixed(2)),
  }));

  const combinedComparisonSeries = (() => {
    if (!compareMetals) return [];
    const byDay = new Map<string, { date: string; fullDate: string; gold22k?: number; silver999?: number }>();
    for (const g of data?.series || []) {
      const key = String(g.effectiveAt).slice(0, 10);
      byDay.set(key, {
        date: formatDate(g.effectiveAt),
        fullDate: formatDateTime(g.effectiveAt),
        gold22k: g.ratePerGram,
      });
    }
    for (const s of silverCompareData?.series || []) {
      const key = String(s.effectiveAt).slice(0, 10);
      const prev = byDay.get(key) || { date: formatDate(s.effectiveAt), fullDate: formatDateTime(s.effectiveAt) };
      prev.silver999 = s.ratePerGram;
      byDay.set(key, prev);
    }
    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  })();

  const decimals = metalType === 'silver' && !compareMetals ? 2 : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Rate History &amp; Analytics
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Compare stored historical gold and silver rates across days, months, and years with interactive hover inspection.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadAuthenticatedFile('/reports/export?type=rates&format=csv', 'shri-sidhi-vinayaka-rates.csv').catch(
              (err) => toast.error(err.message)
            )
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3] self-start sm:self-auto whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-[#A67C2E]" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E5DEC9] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-[#F3EFE5] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => handleMetalSwitch('gold')}
              className={`px-3.5 py-1.5 font-medium ${
                !compareMetals && metalType === 'gold' ? 'bg-[#111110] text-[#D4AF5A]' : 'text-[#57534E]'
              }`}
            >
              Gold
            </button>
            <button
              type="button"
              onClick={() => handleMetalSwitch('silver')}
              className={`px-3.5 py-1.5 font-medium ${
                !compareMetals && metalType === 'silver' ? 'bg-[#111110] text-white' : 'text-[#57534E]'
              }`}
            >
              Silver
            </button>
            <button
              type="button"
              onClick={() => setCompareMetals(true)}
              className={`px-3.5 py-1.5 font-medium ${
                compareMetals ? 'bg-[#A67C2E] text-white' : 'text-[#57534E]'
              }`}
            >
              Gold vs Silver
            </button>
          </div>

          {!compareMetals && (
            <div className="inline-flex bg-[#F3EFE5] p-0.5 text-xs">
              {purityOptions.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPurity(p)}
                  className={`px-3 py-1.5 font-medium ${
                    purity === p ? 'bg-white text-[#111110]' : 'text-[#57534E]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`px-3 py-1.5 text-xs border transition-colors whitespace-nowrap ${
                range === r.id
                  ? 'bg-[#111110] text-[#FAF8F3] border-[#111110]'
                  : 'bg-[#FAF8F3] text-[#57534E] border-[#E5DEC9] hover:text-[#111110]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <label className="flex items-center gap-2">
              <span className="text-[#57534E]">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-[#57534E]">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </label>
          </div>
        )}
      </div>

      {/* Stats Strip */}
      {data?.stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 bg-white border border-[#E5DEC9] divide-y md:divide-y-0 md:divide-x divide-[#E5DEC9]">
          <div className="p-5">
            <span className="text-xs text-[#78716C]">
              {compareMetals ? 'Latest Gold 22K / g' : 'Latest Rate / g'}
            </span>
            <p className="num text-xl font-semibold mt-1">{formatInr(data.stats.latestRate, decimals)}</p>
          </div>
          <div className="p-5">
            <span className="text-xs text-[#78716C]">
              {compareMetals ? 'Latest Silver 999 / g' : 'Period High'}
            </span>
            <p className="num text-xl font-semibold mt-1">
              {compareMetals
                ? formatInr(silverCompareData?.stats?.latestRate || 0, 2)
                : formatInr(data.stats.highest, decimals)}
            </p>
          </div>
          <div className="p-5">
            <span className="text-xs text-[#78716C]">Period Low</span>
            <p className="num text-xl font-semibold mt-1">{formatInr(data.stats.lowest, decimals)}</p>
          </div>
          <div className="p-5">
            <span className="text-xs text-[#78716C]">Average Rate</span>
            <p className="num text-xl font-semibold mt-1">{formatInr(data.stats.average, decimals)}</p>
          </div>
          <div className="p-5">
            <span className="text-xs text-[#78716C]">Period Change</span>
            <p
              className={`num text-xl font-semibold mt-1 ${
                data.stats.change > 0
                  ? 'text-[#15803D]'
                  : data.stats.change < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#111110]'
              }`}
            >
              {data.stats.change > 0 ? '+' : ''}
              {data.stats.changePercent}%
            </p>
            <span className="num text-[11px] text-[#78716C]">
              {data.stats.change > 0 ? '+' : ''}
              {formatInr(data.stats.change, decimals)} / g
            </span>
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-[#E5DEC9] p-6">
          <h2 className="font-display text-2xl font-semibold text-[#111110] mb-4 capitalize">
            {compareMetals
              ? 'Gold (22K) vs Silver (999) Comparison (₹ / gram)'
              : `${metalType} ${purity} Trend (₹ / gram)`}
          </h2>
          {loading ? (
            <div className="h-72 bg-[#FAF8F3] animate-pulse" />
          ) : compareMetals ? (
            combinedComparisonSeries.length === 0 ? (
              <div className="h-72 flex items-center justify-center text-sm text-[#78716C] border border-dashed border-[#E5DEC9]">
                No comparison records exist in this selected date range.
              </div>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={combinedComparisonSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#EDE7D9" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#78716C' }} />
                    <YAxis
                      yAxisId="gold"
                      domain={['auto', 'auto']}
                      tickFormatter={(v) => `₹${v}`}
                      tick={{ fontSize: 11, fill: '#A67C2E' }}
                      width={64}
                    />
                    <YAxis
                      yAxisId="silver"
                      orientation="right"
                      domain={['auto', 'auto']}
                      tickFormatter={(v) => `₹${v}`}
                      tick={{ fontSize: 11, fill: '#44403C' }}
                      width={54}
                    />
                    <Tooltip
                      labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullDate || _label}
                      formatter={(value: any, name: any) => [
                        formatInr(Number(value), name === 'silver999' ? 2 : 0),
                        name === 'gold22k' ? 'Gold 22K / g' : 'Silver 999 / g',
                      ]}
                      contentStyle={{
                        backgroundColor: '#111110',
                        border: '1px solid #2A2823',
                        color: '#FAF8F3',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      yAxisId="gold"
                      type="monotone"
                      dataKey="gold22k"
                      stroke="#A67C2E"
                      strokeWidth={2.2}
                      connectNulls
                      dot={{ r: 3.5, fill: '#A67C2E' }}
                    />
                    <Line
                      yAxisId="silver"
                      type="monotone"
                      dataKey="silver999"
                      stroke="#44403C"
                      strokeWidth={2.2}
                      connectNulls
                      dot={{ r: 3.5, fill: '#44403C' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )
          ) : chartSeries.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#78716C] border border-dashed border-[#E5DEC9]">
              No historical rate records exist for {metalType} {purity} in this selected date range.
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#EDE7D9" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#78716C' }} />
                  <YAxis
                    domain={['auto', 'auto']}
                    tickFormatter={(v) => `₹${v}`}
                    tick={{ fontSize: 11, fill: '#78716C' }}
                    width={64}
                  />
                  <Tooltip
                    labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullDate || _label}
                    formatter={(value: any) => [formatInr(Number(value), decimals), 'Rate / g']}
                    contentStyle={{
                      backgroundColor: '#111110',
                      border: '1px solid #2A2823',
                      color: '#FAF8F3',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="rate"
                    stroke={metalType === 'gold' ? '#A67C2E' : '#44403C'}
                    strokeWidth={2.2}
                    dot={{ r: 3.5, fill: metalType === 'gold' ? '#A67C2E' : '#111110' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E5DEC9] p-6">
          <h2 className="font-display text-2xl font-semibold text-[#111110] mb-4">
            Monthly Average
          </h2>
          {!data?.monthlyComparison?.length ? (
            <div className="h-72 flex items-center justify-center text-xs text-[#78716C] border border-dashed border-[#E5DEC9]">
              Monthly averages will appear once rates span recorded months.
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.monthlyComparison}>
                  <CartesianGrid stroke="#EDE7D9" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#78716C' }} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#78716C' }} width={56} />
                  <Tooltip
                    formatter={(v: any) => [formatInr(Number(v), decimals), 'Avg / g']}
                    contentStyle={{
                      backgroundColor: '#111110',
                      border: '1px solid #2A2823',
                      color: '#FAF8F3',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="average" fill="#111110" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Historical Table */}
      <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
        <div className="px-6 py-4 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            Recorded Snapshots ({data?.series?.length || 0})
          </h2>
        </div>
        {!data?.series?.length ? (
          <p className="p-8 text-sm text-center text-[#78716C]">No records to display.</p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                <th className="py-2.5 px-6 font-medium">Date &amp; Time</th>
                <th className="py-2.5 px-4 font-medium text-right">Rate / g</th>
                <th className="py-2.5 px-4 font-medium text-right">Rate / 10g</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
                <th className="py-2.5 px-6 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0]">
              {[...data.series].reverse().map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-6 text-[#57534E] whitespace-nowrap">
                    {formatDateTime(r.effectiveAt)}
                  </td>
                  <td className="py-2.5 px-4 text-right num font-medium text-[#111110]">
                    {formatInr(r.ratePerGram, decimals)}
                  </td>
                  <td className="py-2.5 px-4 text-right num text-[#57534E]">
                    {formatInr(r.ratePerGram * 10, decimals)}
                  </td>
                  <td className="py-2.5 px-4 text-[#57534E]">{r.sourceLabel}</td>
                  <td className="py-2.5 px-6 text-[#78716C]">{r.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
