import React, { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import type { InventoryLog, Product } from '../types';
import { formatDateTime, formatGrams, formatStockStatus } from '../utils/format';

interface InventoryResponse {
  summary: {
    totalSkus: number;
    goldStockPieces: number;
    goldStockGrams: number;
    silverStockPieces: number;
    silverStockGrams: number;
    totalSoldPieces: number;
    lowStockCount: number;
  };
  products: Product[];
  lowStock: Product[];
  logs: InventoryLog[];
}

export function InventoryPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user?.role === 'admin' || user?.role === 'manager';

  const [data, setData] = useState<InventoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'stock' | 'low' | 'history'>('stock');

  // Stock adjustment modal
  const [target, setTarget] = useState<Product | null>(null);
  const [changeType, setChangeType] = useState<'stock_in' | 'stock_out' | 'adjustment'>('stock_in');
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<InventoryResponse>('/inventory');
      setData(res);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    const rawQty = Math.abs(parseInt(qty, 10) || 0);
    if (rawQty === 0) {
      toast.error('Enter a non-zero quantity.');
      return;
    }
    const delta = changeType === 'stock_out' ? -rawQty : rawQty;
    setBusy(true);
    try {
      await apiRequest(`/inventory/${target.id}/adjust`, {
        method: 'POST',
        body: { changeType, quantityDelta: delta, reason },
      });
      toast.success('Inventory updated and logged.');
      setTarget(null);
      setReason('');
      setQty('1');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Adjustment failed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#E5DEC9] animate-pulse" />;
  }

  const rows = tab === 'low' ? data.lowStock : data.products;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
          Inventory Management
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Stock automatically deducts when inventoried pieces are billed and restores if an invoice is cancelled. Custom jewellery does not auto-deduct.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-[#E5DEC9] divide-y lg:divide-y-0 lg:divide-x divide-[#E5DEC9]">
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Gold Stock</span>
          <p className="num text-xl font-semibold mt-1">
            {formatGrams(data.summary.goldStockGrams, 2)}
          </p>
          <span className="text-[11px] text-[#78716C]">{data.summary.goldStockPieces} pcs</span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Silver Stock</span>
          <p className="num text-xl font-semibold mt-1">
            {formatGrams(data.summary.silverStockGrams, 2)}
          </p>
          <span className="text-[11px] text-[#78716C]">{data.summary.silverStockPieces} pcs</span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Total SKUs</span>
          <p className="num text-xl font-semibold mt-1">{data.summary.totalSkus}</p>
          <span className="text-[11px] text-[#78716C]">Tracked designs</span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Pieces Sold</span>
          <p className="num text-xl font-semibold mt-1">{data.summary.totalSoldPieces}</p>
          <span className="text-[11px] text-[#78716C]">Cumulative units</span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Low-Stock Alerts</span>
          <p
            className={`num text-xl font-semibold mt-1 ${
              data.summary.lowStockCount > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
            }`}
          >
            {data.summary.lowStockCount}
          </p>
          <span className="text-[11px] text-[#78716C]">At or below threshold</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex bg-[#F3EFE5] p-1 text-xs">
        <button
          type="button"
          onClick={() => setTab('stock')}
          className={`px-4 py-1.5 font-medium ${tab === 'stock' ? 'bg-white text-[#111110]' : 'text-[#57534E]'}`}
        >
          All Stock ({data.products.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('low')}
          className={`px-4 py-1.5 font-medium ${tab === 'low' ? 'bg-white text-[#111110]' : 'text-[#57534E]'}`}
        >
          Low Stock ({data.lowStock.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`px-4 py-1.5 font-medium ${tab === 'history' ? 'bg-white text-[#111110]' : 'text-[#57534E]'}`}
        >
          Stock History ({data.logs.length})
        </button>
      </div>

      {tab === 'history' ? (
        <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
          {data.logs.length === 0 ? (
            <p className="p-10 text-center text-sm text-[#78716C]">No stock movements recorded yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                  <th className="py-3 px-5 font-medium">Date &amp; Time</th>
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium text-right">Qty Change</th>
                  <th className="py-3 px-4 font-medium text-right">Before → After</th>
                  <th className="py-3 px-4 font-medium">Reason / Ref</th>
                  <th className="py-3 px-5 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {data.logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-5 text-[#57534E] whitespace-nowrap">
                      {formatDateTime(l.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#111110]">{l.productName}</td>
                    <td className="py-2.5 px-4 capitalize text-[#57534E]">
                      {l.changeType.replace('_', ' ')}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right num font-semibold ${
                        l.quantityDelta > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {l.quantityDelta > 0 ? '+' : ''}
                      {l.quantityDelta}
                    </td>
                    <td className="py-2.5 px-4 text-right num text-[#57534E]">
                      {l.previousQty} → {l.newQty}
                    </td>
                    <td className="py-2.5 px-4 text-[#57534E]">
                      {l.reason} {l.reference ? `(${l.reference})` : ''}
                    </td>
                    <td className="py-2.5 px-5 text-[#78716C]">{l.createdBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
          {rows.length === 0 ? (
            <p className="p-10 text-center text-sm text-[#78716C]">
              {tab === 'low' ? 'All products are well-stocked.' : 'No inventory items yet.'}
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DEC9] text-left text-xs text-[#78716C] bg-[#FAF8F3]">
                  <th className="py-3 px-5 font-medium">SKU / Product</th>
                  <th className="py-3 px-4 font-medium">Metal · Purity</th>
                  <th className="py-3 px-4 font-medium text-right">Unit Net Wt</th>
                  <th className="py-3 px-4 font-medium text-right">Total Wt</th>
                  <th className="py-3 px-4 font-medium text-right">Available</th>
                  <th className="py-3 px-4 font-medium text-right">Sold</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  {canManage && <th className="py-3 px-5 font-medium text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0] text-xs">
                {rows.map((p) => {
                  const st = formatStockStatus(p.status);
                  return (
                    <tr key={p.id} className="hover:bg-[#FAF8F3]">
                      <td className="py-3 px-5">
                        <div className="font-medium text-sm text-[#111110]">{p.productName}</div>
                        <div className="num text-[11px] text-[#78716C]">
                          {p.sku} · {p.category}
                        </div>
                      </td>
                      <td className="py-3 px-4 capitalize text-[#57534E]">
                        {p.metalType} · {p.purity}
                      </td>
                      <td className="py-3 px-4 text-right num">{formatGrams(p.netMetalWeight, 2)}</td>
                      <td className="py-3 px-4 text-right num font-medium">
                        {formatGrams(p.netMetalWeight * p.stockQuantity, 2)}
                      </td>
                      <td className="py-3 px-4 text-right num font-semibold text-[#111110]">
                        {p.stockQuantity}
                      </td>
                      <td className="py-3 px-4 text-right num text-[#57534E]">
                        {p.soldQuantity || 0}
                      </td>
                      <td className={`py-3 px-4 ${st.className}`}>{st.label}</td>
                      {canManage && (
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setTarget(p);
                              setChangeType('stock_in');
                              setQty('1');
                              setReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5DEC9] hover:bg-[#F3EFE5] text-[#111110]"
                          >
                            <SlidersHorizontal className="w-3 h-3 text-[#A67C2E]" />
                            <span>Adjust</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Adjust Stock Quantity"
        subtitle={target ? `${target.productName} · Current stock: ${target.stockQuantity} pcs` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Action</label>
              <select
                value={changeType}
                onChange={(e) => setChangeType(e.target.value as any)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="stock_in">Stock In (+)</option>
                <option value="stock_out">Stock Out (-)</option>
                <option value="adjustment">Manual Add (+)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Quantity (pcs) *</label>
              <input
                type="number"
                min="1"
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason *</label>
            <input
              type="text"
              required
              minLength={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Received from workshop / sent for hallmarking"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setTarget(null)}
              className="px-4 py-2 text-xs border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {busy ? 'Updating…' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
