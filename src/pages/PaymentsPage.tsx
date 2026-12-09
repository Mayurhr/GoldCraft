import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import type { Bill, PaymentMethod, PaymentRecord } from '../types';
import {
  formatDate,
  formatDateTime,
  formatInr,
  formatPaymentMethod,
  formatPaymentStatus,
} from '../utils/format';

interface PaymentsData {
  summary: {
    totalInvoiced: number;
    totalCollected: number;
    totalPending: number;
    paidBills: number;
    partialBills: number;
    pendingConfirmationBills?: number;
    unpaidBills: number;
  };
  bills: Bill[];
  payments: PaymentRecord[];
}

export function PaymentsPage() {
  const toast = useToast();
  const [data, setData] = useState<PaymentsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'balances' | 'history'>('balances');
  const [statusFilter, setStatusFilter] = useState('');

  // Record payment modal
  const [payBill, setPayBill] = useState<Bill | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [paymentType, setPaymentType] = useState<'full' | 'partial' | 'advance'>('partial');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      const res = await apiRequest<PaymentsData>(`/payments${qs}`);
      setData(res);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openPaymentModal = (bill: Bill) => {
    setPayBill(bill);
    setAmount(String(bill.balanceAmount));
    setPaymentType('full');
    setMethod('upi');
    setReference('');
    setNotes('');
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBill) return;
    setSaving(true);
    try {
      await apiRequest(`/bills/${payBill.id}/payments`, {
        method: 'POST',
        body: {
          amount: Number(amount),
          paymentMethod: method,
          paymentType,
          transactionReference: reference.trim(),
          notes: notes.trim(),
        },
      });
      toast.success(
        method === 'qr_code' && !reference.trim()
          ? `Pending QR payment initiated for ${payBill.invoiceNumber}. Confirm once received.`
          : `Payment recorded for ${payBill.invoiceNumber}.`
      );
      setPayBill(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPayment = async (paymentId: string) => {
    try {
      await apiRequest(`/payments/${paymentId}/confirm`, { method: 'POST', body: {} });
      toast.success('Payment verified and settled.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not confirm payment.');
    }
  };

  const handleFailPayment = async (paymentId: string) => {
    try {
      await apiRequest(`/payments/${paymentId}/fail`, {
        method: 'POST',
        body: { reason: 'Marked failed during reconciliation' },
      });
      toast.info('Payment marked Failed.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not mark payment failed.');
    }
  };

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#E5DEC9] animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
          Payments &amp; Reconciliation
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Track full, partial, advance, and multi-installment payments against finalized invoices.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-[#E5DEC9] divide-y sm:divide-y-0 sm:divide-x divide-[#E5DEC9]">
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Total Invoiced</span>
          <p className="num text-2xl font-semibold mt-1 text-[#111110]">
            {formatInr(data.summary.totalInvoiced)}
          </p>
          <span className="text-[11px] text-[#78716C]">
            {data.summary.paidBills} paid · {data.summary.partialBills} partial ·{' '}
            {data.summary.unpaidBills} unpaid
          </span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Total Collected</span>
          <p className="num text-2xl font-semibold mt-1 text-[#15803D]">
            {formatInr(data.summary.totalCollected)}
          </p>
          <span className="text-[11px] text-[#78716C]">{data.payments.length} receipt entries</span>
        </div>
        <div className="p-5">
          <span className="text-xs text-[#78716C]">Pending Balance</span>
          <p
            className={`num text-2xl font-semibold mt-1 ${
              data.summary.totalPending > 0 ? 'text-[#B91C1C]' : 'text-[#111110]'
            }`}
          >
            {formatInr(data.summary.totalPending)}
          </p>
          <span className="text-[11px] text-[#78716C]">
            {data.summary.partialBills + data.summary.unpaidBills} bills with balance due
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-[#F3EFE5] p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('balances')}
            className={`px-4 py-1.5 font-medium ${tab === 'balances' ? 'bg-white text-[#111110]' : 'text-[#57534E]'}`}
          >
            Invoice Balances
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-4 py-1.5 font-medium ${tab === 'history' ? 'bg-white text-[#111110]' : 'text-[#57534E]'}`}
          >
            Payment Receipts ({data.payments.length})
          </button>
        </div>

        {tab === 'balances' && (
          <div className="inline-flex bg-white border border-[#E5DEC9] p-0.5 text-xs overflow-x-auto">
            {[
              { v: '', l: 'All' },
              { v: 'pending', l: 'Pending QR' },
              { v: 'partially_paid', l: 'Partially Paid' },
              { v: 'unpaid', l: 'Unpaid' },
              { v: 'failed', l: 'Failed' },
              { v: 'paid', l: 'Paid' },
            ].map((s) => (
              <button
                key={s.l}
                type="button"
                onClick={() => setStatusFilter(s.v)}
                className={`px-3 py-1 font-medium whitespace-nowrap ${
                  statusFilter === s.v ? 'bg-[#111110] text-white' : 'text-[#57534E]'
                }`}
              >
                {s.l}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'balances' ? (
        <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
          {data.bills.length === 0 ? (
            <p className="p-10 text-center text-sm text-[#78716C]">No invoices in this filter.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DEC9] text-left text-xs text-[#78716C] bg-[#FAF8F3]">
                  <th className="py-3 px-5 font-medium">Invoice #</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium text-right">Invoice Amt</th>
                  <th className="py-3 px-4 font-medium text-right">Paid</th>
                  <th className="py-3 px-4 font-medium text-right">Balance</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0] text-xs">
                {data.bills.map((b) => {
                  const st = formatPaymentStatus(b.paymentStatus);
                  return (
                    <tr key={b.id} className="hover:bg-[#FAF8F3]">
                      <td className="py-3 px-5 num font-medium text-[#111110]">
                        {b.invoiceNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#1C1917]">{b.customerSnapshot?.name}</div>
                        <div className="num text-[11px] text-[#78716C]">
                          {b.customerSnapshot?.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#57534E]">{formatDate(b.billDate)}</td>
                      <td className="py-3 px-4 text-right num font-medium">
                        {formatInr(b.grandTotal)}
                      </td>
                      <td className="py-3 px-4 text-right num text-[#15803D]">
                        {formatInr(b.amountPaid)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right num font-semibold ${
                          b.balanceAmount > 0 ? 'text-[#B91C1C]' : 'text-[#78716C]'
                        }`}
                      >
                        {formatInr(b.balanceAmount)}
                      </td>
                      <td className={`py-3 px-4 ${st.className}`}>{st.label}</td>
                      <td className="py-3 px-5 text-right">
                        {b.balanceAmount > 0 ? (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#A67C2E] text-white hover:bg-[#8C6621] whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Receive</span>
                          </button>
                        ) : (
                          <span className="text-[#78716C]">Settled</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
          {data.payments.length === 0 ? (
            <p className="p-10 text-center text-sm text-[#78716C]">No payment receipts yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                  <th className="py-3 px-5 font-medium">Payment Date</th>
                  <th className="py-3 px-4 font-medium">Invoice #</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Type · Method</th>
                  <th className="py-3 px-4 font-medium">Reference</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-5 font-medium text-right">Staff / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 px-5 text-[#57534E] whitespace-nowrap">
                      {formatDateTime(p.paymentDate)}
                    </td>
                    <td className="py-2.5 px-4 num font-medium text-[#111110]">
                      {p.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-4 text-[#1C1917]">{p.customerName}</td>
                    <td className="py-2.5 px-4 capitalize text-[#57534E]">
                      {p.paymentType} · {formatPaymentMethod(p.paymentMethod)}
                    </td>
                    <td className="py-2.5 px-4 num text-[#78716C]">
                      {p.transactionReference || '—'}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={
                          p.status === 'pending'
                            ? 'text-[#B45309] font-medium'
                            : p.status === 'failed'
                              ? 'text-[#B91C1C] font-medium'
                              : 'text-[#15803D] font-medium'
                        }
                      >
                        {p.status === 'pending'
                          ? 'Pending'
                          : p.status === 'failed'
                            ? 'Failed'
                            : 'Confirmed'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right num font-semibold text-[#111110]">
                      {formatInr(p.amount)}
                    </td>
                    <td className="py-2.5 px-5 text-right text-[#78716C]">
                      {p.status === 'pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleConfirmPayment(p.id)}
                            className="px-2 py-1 text-[11px] font-medium bg-[#15803D] text-white"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFailPayment(p.id)}
                            className="px-2 py-1 text-[11px] border border-[#FECACA] text-[#B91C1C]"
                          >
                            Fail
                          </button>
                        </div>
                      ) : (
                        p.receivedByName
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Modal
        open={Boolean(payBill)}
        onClose={() => setPayBill(null)}
        title="Record Payment"
        subtitle={
          payBill
            ? `${payBill.invoiceNumber} · ${payBill.customerSnapshot.name} · Balance due: ${formatInr(payBill.balanceAmount)}`
            : ''
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmitPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Amount received (₹) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={payBill?.balanceAmount}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="qr_code">QR Code (UPI)</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Payment type</label>
              <select
                value={paymentType}
                onChange={(e) => setPaymentType(e.target.value as any)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="full">Full Settlement</option>
                <option value="partial">Partial Installment</option>
                <option value="advance">Advance</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Transaction reference / UTR</label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Optional UTR / cheque / card auth"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setPayBill(null)}
              className="px-4 py-2 text-xs border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {saving ? 'Recording…' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
