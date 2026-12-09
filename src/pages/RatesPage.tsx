import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Plus, RefreshCw, TrendingUp } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import type { MetalRate, MetalType } from '../types';
import { formatDateTime, formatInr } from '../utils/format';

export function RatesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [gold, setGold] = useState<MetalRate[]>([]);
  const [silver, setSilver] = useState<MetalRate[]>([]);
  const [recentLog, setRecentLog] = useState<MetalRate[]>([]);
  const [externalConfigured, setExternalConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Batch / Quick update modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'gold_batch' | 'silver_batch' | 'custom'>('gold_batch');
  const [g24, setG24] = useState('');
  const [g22, setG22] = useState('');
  const [g20, setG20] = useState('');
  const [g18, setG18] = useState('');
  const [s999, setS999] = useState('');
  const [s925, setS925] = useState('');
  const [customMetal, setCustomMetal] = useState<MetalType>('silver');
  const [customPurity, setCustomPurity] = useState('800');
  const [customRate, setCustomRate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = user?.role === 'admin' || user?.role === 'manager';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cur, hist] = await Promise.all([
        apiRequest<{ gold: MetalRate[]; silver: MetalRate[]; externalApiConfigured: boolean }>(
          '/rates/current'
        ),
        apiRequest<{ history: MetalRate[] }>('/rates/history'),
      ]);
      setGold(cur.gold || []);
      setSilver(cur.silver || []);
      setExternalConfigured(Boolean(cur.externalApiConfigured));
      const sorted = [...(hist.history || [])].sort(
        (a, b) => new Date(b.effectiveAt).getTime() - new Date(a.effectiveAt).getTime()
      );
      setRecentLog(sorted.slice(0, 20));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load rates.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openModal = useCallback(
    (mode: 'gold_batch' | 'silver_batch' | 'custom') => {
      setModalMode(mode);
      setNotes('');
      const find = (arr: MetalRate[], p: string) =>
        arr.find((r) => r.purity === p)?.ratePerGram;
      setG24(find(gold, '24K') ? String(find(gold, '24K')) : '');
      setG22(find(gold, '22K') ? String(find(gold, '22K')) : '');
      setG20(find(gold, '20K') ? String(find(gold, '20K')) : '');
      setG18(find(gold, '18K') ? String(find(gold, '18K')) : '');
      setS999(find(silver, '999') ? String(find(silver, '999')) : '');
      setS925(find(silver, '925') ? String(find(silver, '925')) : '');
      setCustomRate('');
      setModalOpen(true);
    },
    [gold, silver]
  );

  useEffect(() => {
    const m = searchParams.get('metal');
    if (m === 'gold' && !loading && canEdit) openModal('gold_batch');
    if (m === 'silver' && !loading && canEdit) openModal('silver_batch');
  }, [searchParams, loading, canEdit, openModal]);

  const autoDeriveGold = (val24: string) => {
    setG24(val24);
    const n = Number(val24);
    if (n > 0) {
      setG22(String(Math.round(n * 0.916)));
      setG20(String(Math.round(n * 0.833)));
      setG18(String(Math.round(n * 0.75)));
    }
  };

  const autoDeriveSilver = (val999: string) => {
    setS999(val999);
    const n = Number(val999);
    if (n > 0) {
      setS925(String(Number((n * 0.925).toFixed(2))));
    }
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (modalMode === 'gold_batch') {
        const entries = [
          { purity: '24K', rate: Number(g24) },
          { purity: '22K', rate: Number(g22) },
          { purity: '20K', rate: Number(g20) },
          { purity: '18K', rate: Number(g18) },
        ].filter((x) => x.rate > 0);
        if (entries.length === 0) {
          toast.error('Enter at least one gold rate.');
          setSaving(false);
          return;
        }
        await apiRequest('/rates', {
          method: 'POST',
          body: {
            rates: entries.map((x) => ({
              metalType: 'gold',
              purity: x.purity,
              ratePerGram: x.rate,
              notes,
            })),
          },
        });
      } else if (modalMode === 'silver_batch') {
        const entries = [
          { purity: '999', rate: Number(s999) },
          { purity: '925', rate: Number(s925) },
        ].filter((x) => x.rate > 0);
        if (entries.length === 0) {
          toast.error('Enter at least one silver rate.');
          setSaving(false);
          return;
        }
        await apiRequest('/rates', {
          method: 'POST',
          body: {
            rates: entries.map((x) => ({
              metalType: 'silver',
              purity: x.purity,
              ratePerGram: x.rate,
              notes,
            })),
          },
        });
      } else {
        await apiRequest('/rates', {
          method: 'POST',
          body: {
            metalType: customMetal,
            purity: customPurity.trim(),
            ratePerGram: Number(customRate),
            notes,
          },
        });
      }
      toast.success('New rate snapshot saved. Previous historical rates preserved.');
      setModalOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save rates.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncExternal = async () => {
    setSyncing(true);
    try {
      const res = await apiRequest<{ sourceLabel: string }>('/rates/sync-external', {
        method: 'POST',
      });
      toast.success(`Rates refreshed from ${res.sourceLabel}.`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'External rate API is not configured.');
    } finally {
      setSyncing(false);
    }
  };

  const renderRateCards = (list: MetalRate[], metal: MetalType) => {
    if (list.length === 0) {
      return (
        <div className="bg-white border border-[#E5DEC9] p-8 text-sm text-[#78716C]">
          No {metal} rates entered yet.{' '}
          {canEdit && (
            <button
              type="button"
              onClick={() => openModal(metal === 'gold' ? 'gold_batch' : 'silver_batch')}
              className="text-[#A67C2E] font-medium hover:underline"
            >
              Enter {metal} rates manually
            </button>
          )}
        </div>
      );
    }
    return (
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 bg-white border border-[#E5DEC9] divide-y sm:divide-y-0 sm:divide-x divide-[#E5DEC9]">
        {list.map((r) => {
          const up = (r.change || 0) > 0;
          const down = (r.change || 0) < 0;
          return (
            <div key={r.id} className="p-6 flex flex-col justify-between">
              <div className="flex items-baseline justify-between">
                <span className="font-display text-2xl font-semibold text-[#111110]">
                  {metal === 'gold' ? `${r.purity} Gold` : `${r.purity} Silver`}
                </span>
                <span className="text-[11px] text-[#78716C]">
                  {r.source === 'external_api' ? 'API Feed' : 'Manual'}
                </span>
              </div>
              <div className="mt-4">
                <p className="num text-3xl font-semibold text-[#111110]">
                  {formatInr(r.ratePerGram, metal === 'silver' ? 2 : 0)}
                  <span className="text-xs font-normal text-[#78716C]"> / g</span>
                </p>
                <p className="num text-xs text-[#57534E] mt-1">
                  Per 10g: {formatInr(r.ratePerGram * 10, metal === 'silver' ? 2 : 0)}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#F0EAE0] flex items-center justify-between text-xs">
                {up || down ? (
                  <span
                    className={`inline-flex items-center gap-0.5 num font-medium ${
                      up ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {up ? (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    )}
                    {up ? '+' : ''}
                    {formatInr(r.change || 0, metal === 'silver' ? 2 : 0)} (
                    {Math.abs(r.changePercent || 0)}%)
                  </span>
                ) : (
                  <span className="text-[#78716C]">No prior change</span>
                )}
                <span className="text-[11px] text-[#78716C]">{formatDateTime(r.effectiveAt)}</span>
              </div>
              {r.isDemo && (
                <p className="text-[10.5px] text-[#8C6621] mt-1.5">Demo manual entry</p>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Gold &amp; Silver Rates
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            {externalConfigured
              ? 'External rate API connected · Manual shop overrides also preserve full history.'
              : 'External live rate API not configured — showing manual shop rates (marked Manual fallback).'}
            {gold[0]?.effectiveAt ? ` · Last updated ${formatDateTime(gold[0].effectiveAt)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/rate-history')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
          >
            <TrendingUp className="w-3.5 h-3.5 text-[#A67C2E]" />
            <span>Compare History</span>
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={handleSyncExternal}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sync API</span>
              </button>
              <button
                type="button"
                onClick={() => openModal('gold_batch')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823]"
              >
                <Plus className="w-3.5 h-3.5 text-[#D4AF5A]" />
                <span>Update Gold</span>
              </button>
              <button
                type="button"
                onClick={() => openModal('silver_batch')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#A67C2E] text-white hover:bg-[#8C6621]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Update Silver</span>
              </button>
              <button
                type="button"
                onClick={() => openModal('custom')}
                className="px-3 py-2 text-xs font-medium border border-[#E5DEC9] bg-white hover:bg-[#FAF8F3]"
              >
                Custom Purity
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-64 bg-white border border-[#E5DEC9] animate-pulse" />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              Gold Rates (INR)
            </h2>
            {renderRateCards(gold, 'gold')}
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              Silver Rates (INR)
            </h2>
            {renderRateCards(silver, 'silver')}
          </section>

          <section className="bg-white border border-[#E5DEC9]">
            <div className="px-6 py-4 border-b border-[#E5DEC9] flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#111110]">
                Recent Rate Entries
              </h2>
              <button
                type="button"
                onClick={() => navigate('/rate-history')}
                className="text-xs font-medium text-[#A67C2E] hover:underline"
              >
                Full Historical Analytics →
              </button>
            </div>
            {recentLog.length === 0 ? (
              <p className="p-8 text-sm text-[#78716C] text-center">No historical rate snapshots recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E5DEC9] text-left text-xs text-[#78716C] bg-[#FAF8F3]">
                      <th className="py-2.5 px-6 font-medium">Effective Date</th>
                      <th className="py-2.5 px-4 font-medium">Metal · Purity</th>
                      <th className="py-2.5 px-4 font-medium text-right">Rate / g</th>
                      <th className="py-2.5 px-4 font-medium text-right">Rate / 10g</th>
                      <th className="py-2.5 px-4 font-medium">Source</th>
                      <th className="py-2.5 px-6 font-medium">Updated By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EAE0] text-xs">
                    {recentLog.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 px-6 text-[#57534E] whitespace-nowrap">
                          {formatDateTime(r.effectiveAt)}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-[#111110] capitalize">
                          {r.metalType} · {r.purity}
                        </td>
                        <td className="py-2.5 px-4 text-right num font-medium">
                          {formatInr(r.ratePerGram, r.metalType === 'silver' ? 2 : 0)}
                        </td>
                        <td className="py-2.5 px-4 text-right num text-[#57534E]">
                          {formatInr(r.ratePerGram * 10, r.metalType === 'silver' ? 2 : 0)}
                        </td>
                        <td className="py-2.5 px-4 text-[#57534E]">{r.sourceLabel}</td>
                        <td className="py-2.5 px-6 text-[#57534E]">{r.updatedByName || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Update Rate Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          modalMode === 'gold_batch'
            ? 'Update Gold Shop Rates'
            : modalMode === 'silver_batch'
              ? 'Update Silver Shop Rates'
              : 'Add Custom Purity Rate'
        }
        subtitle="New records are appended to history — existing finalized bills remain untouched"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveRates} className="space-y-4">
          {modalMode === 'gold_batch' && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1">
                  24K Gold rate per gram (₹) — auto-calculates 22K/20K/18K below
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  value={g24}
                  onChange={(e) => autoDeriveGold(e.target.value)}
                  placeholder="e.g. 7950"
                  className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">22K / g (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={g22}
                    onChange={(e) => setG22(e.target.value)}
                    className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">20K / g (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={g20}
                    onChange={(e) => setG20(e.target.value)}
                    className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">18K / g (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={g18}
                    onChange={(e) => setG18(e.target.value)}
                    className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                  />
                </div>
              </div>
            </>
          )}

          {modalMode === 'silver_batch' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">999 Silver / g (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.1"
                  value={s999}
                  onChange={(e) => autoDeriveSilver(e.target.value)}
                  placeholder="e.g. 97.50"
                  className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">925 Silver / g (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={s925}
                  onChange={(e) => setS925(e.target.value)}
                  className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
              </div>
            </div>
          )}

          {modalMode === 'custom' && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Metal</label>
                <select
                  value={customMetal}
                  onChange={(e) => setCustomMetal(e.target.value as MetalType)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
                >
                  <option value="gold">Gold</option>
                  <option value="silver">Silver</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Purity code *</label>
                <input
                  type="text"
                  required
                  value={customPurity}
                  onChange={(e) => setCustomPurity(e.target.value)}
                  placeholder="e.g. 14K or 800"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Rate / g (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={customRate}
                  onChange={(e) => setCustomRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Notes (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Morning Zaveri Bazaar opening rate"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Rate Snapshot'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
