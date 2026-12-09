import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Ban,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  MessageSquare,
  Search,
  Send,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, downloadAuthenticatedFile } from '../services/api';
import type { Bill, BillItem, NotificationRecord, PaymentMethod, PaymentRecord } from '../types';
import {
  formatDate,
  formatDateTime,
  formatGrams,
  formatInr,
  formatPaymentMethod,
  formatPaymentStatus,
} from '../utils/format';

interface BillDetail {
  bill: Bill;
  items: BillItem[];
  payments: PaymentRecord[];
  notifications: NotificationRecord[];
  publicInvoiceUrl: string;
  preparedMessage: string;
  upiPaymentLink?: string;
  upiQrDataUrl?: string;
}

export function AllBillsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Detail modal
  const [detail, setDetail] = useState<BillDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Record payment modal
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payRef, setPayRef] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  // Cancel invoice modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [restoreStock, setRestoreStock] = useState(true);
  const [cancelBusy, setCancelBusy] = useState(false);

  // Send e-bill
  const [customPhone, setCustomPhone] = useState('');
  const [sending, setSending] = useState<'whatsapp' | 'sms' | null>(null);

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (paymentFilter) qs.set('paymentStatus', paymentFilter);
      if (statusFilter) qs.set('status', statusFilter);
      const res = await apiRequest<{ bills: Bill[] }>(`/bills?${qs.toString()}`);
      setBills(res.bills || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [query, paymentFilter, statusFilter, toast]);

  useEffect(() => {
    const t = window.setTimeout(loadBills, 150);
    return () => window.clearTimeout(t);
  }, [loadBills]);

  const openDetail = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      try {
        const res = await apiRequest<BillDetail>(`/bills/${id}`);
        setDetail(res);
        setPayAmount(res.bill.balanceAmount > 0 ? String(res.bill.balanceAmount) : '');
        setCustomPhone(res.bill.customerSnapshot?.phone || '');
      } catch (err: any) {
        toast.error(err?.message || 'Unable to load invoice details.');
      } finally {
        setDetailLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    const viewId = searchParams.get('view');
    if (viewId) {
      openDetail(viewId);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, openDetail]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setPayBusy(true);
    try {
      await apiRequest(`/bills/${detail.bill.id}/payments`, {
        method: 'POST',
        body: {
          amount: Number(payAmount),
          paymentMethod: payMethod,
          transactionReference: payRef.trim(),
        },
      });
      toast.success('Payment recorded.');
      setPayRef('');
      await Promise.all([openDetail(detail.bill.id), loadBills()]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not record payment.');
    } finally {
      setPayBusy(false);
    }
  };

  const handleConfirmPendingPayment = async (paymentId: string) => {
    setPayBusy(true);
    try {
      await apiRequest(`/payments/${paymentId}/confirm`, {
        method: 'POST',
        body: { transactionReference: payRef.trim() },
      });
      toast.success('Pending QR/UPI payment confirmed.');
      setPayRef('');
      if (detail) await Promise.all([openDetail(detail.bill.id), loadBills()]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to confirm payment.');
    } finally {
      setPayBusy(false);
    }
  };

  const handleFailPendingPayment = async (paymentId: string) => {
    setPayBusy(true);
    try {
      await apiRequest(`/payments/${paymentId}/fail`, {
        method: 'POST',
        body: { reason: 'Marked failed by staff' },
      });
      toast.info('Pending payment marked Failed.');
      if (detail) await Promise.all([openDetail(detail.bill.id), loadBills()]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update payment status.');
    } finally {
      setPayBusy(false);
    }
  };

  const handleCancelInvoice = async () => {
    if (!detail || cancelReason.trim().length < 4) {
      toast.error('Please enter a cancellation reason (minimum 4 characters).');
      return;
    }
    setCancelBusy(true);
    try {
      await apiRequest(`/bills/${detail.bill.id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason.trim(), restoreInventory: restoreStock },
      });
      toast.success(`Invoice ${detail.bill.invoiceNumber} cancelled.`);
      setCancelOpen(false);
      setCancelReason('');
      await Promise.all([openDetail(detail.bill.id), loadBills()]);
    } catch (err: any) {
      toast.error(err?.message || 'Cancellation failed.');
    } finally {
      setCancelBusy(false);
    }
  };

  const handleSend = async (channel: 'whatsapp' | 'sms') => {
    if (!detail) return;
    setSending(channel);
    try {
      await apiRequest(`/bills/${detail.bill.id}/send`, {
        method: 'POST',
        body: {
          channel,
          phone: customPhone.trim(),
          overrideConsent: customPhone.trim() !== detail.bill.customerSnapshot?.phone,
        },
      });
      toast.success(`${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} invoice delivered.`);
      await openDetail(detail.bill.id);
    } catch (err: any) {
      toast.error(err?.message || 'Delivery failed — recorded in notification history.');
      await openDetail(detail.bill.id);
    } finally {
      setSending(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            All Bills
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Immutable finalized invoice ledger. Old bills preserve original bullion rates and never recalculate.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/billing')}
          className="px-4 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823] self-start sm:self-auto whitespace-nowrap"
        >
          + New Bill
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-[#E5DEC9] p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by invoice number, customer name, or mobile…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
          />
        </div>
        <div className="flex items-center gap-1 bg-[#F3EFE5] p-1 text-xs overflow-x-auto">
          {[
            { v: '', label: 'All Payments' },
            { v: 'paid', label: 'Paid' },
            { v: 'pending', label: 'Pending' },
            { v: 'partially_paid', label: 'Partial' },
            { v: 'unpaid', label: 'Unpaid' },
            { v: 'failed', label: 'Failed' },
          ].map((t) => (
            <button
              key={t.label}
              type="button"
              onClick={() => setPaymentFilter(t.v)}
              className={`px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                paymentFilter === t.v ? 'bg-white text-[#111110]' : 'text-[#57534E] hover:text-[#111110]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9]"
        >
          <option value="">All Statuses</option>
          <option value="finalized">Finalized Only</option>
          <option value="cancelled">Cancelled Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
        {loading ? (
          <div className="p-8 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 bg-[#FAF8F3]" />
            ))}
          </div>
        ) : bills.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-[#57534E]">No invoices match your filters.</p>
            <button
              type="button"
              onClick={() => navigate('/billing')}
              className="mt-4 px-4 py-2 text-xs font-medium bg-[#111110] text-white"
            >
              Create New Bill
            </button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5DEC9] text-left text-xs text-[#78716C] bg-[#FAF8F3]">
                <th className="py-3 px-5 font-medium">Invoice #</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium text-right">Net Wt</th>
                <th className="py-3 px-4 font-medium text-right">Grand Total</th>
                <th className="py-3 px-4 font-medium text-right">Paid</th>
                <th className="py-3 px-4 font-medium text-right">Balance</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0]">
              {bills.map((b) => {
                const st =
                  b.status === 'cancelled'
                    ? { label: 'Cancelled', className: 'text-[#78716C] line-through' }
                    : formatPaymentStatus(b.paymentStatus);
                return (
                  <tr key={b.id} className="hover:bg-[#FAF8F3] transition-colors">
                    <td className="py-3 px-5">
                      <button
                        type="button"
                        onClick={() => openDetail(b.id)}
                        className="num text-xs font-semibold text-[#111110] hover:text-[#A67C2E] text-left"
                      >
                        {b.invoiceNumber}
                      </button>
                      {b.isDemo && (
                        <span className="block text-[10.5px] text-[#8C6621]">Demo invoice</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#57534E] whitespace-nowrap">
                      {formatDate(b.billDate)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#1C1917]">{b.customerSnapshot?.name}</div>
                      <div className="num text-[11px] text-[#78716C]">
                        {b.customerSnapshot?.phone}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right num text-xs text-[#57534E]">
                      {formatGrams(b.totalNetWeight || 0, 2)}
                    </td>
                    <td className="py-3 px-4 text-right num font-medium text-[#111110]">
                      {formatInr(b.grandTotal)}
                    </td>
                    <td className="py-3 px-4 text-right num text-[#15803D]">
                      {formatInr(b.amountPaid)}
                    </td>
                    <td className="py-3 px-4 text-right num text-[#1C1917]">
                      {formatInr(b.balanceAmount)}
                    </td>
                    <td className={`py-3 px-4 text-xs whitespace-nowrap ${st.className}`}>
                      {st.label}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDetail(b.id)}
                          title="View Invoice"
                          className="p-1.5 text-[#57534E] hover:text-[#111110] hover:bg-[#EDE7D9]"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              `/bills/${b.id}/pdf`,
                              `${b.invoiceNumber}.pdf`
                            ).catch((err) => toast.error(err.message))
                          }
                          title="Download PDF"
                          className="p-1.5 text-[#57534E] hover:text-[#A67C2E] hover:bg-[#EDE7D9]"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Invoice Detail Modal */}
      <Modal
        open={Boolean(detail) || detailLoading}
        onClose={() => {
          setDetail(null);
          setCancelOpen(false);
        }}
        title={detail ? `Invoice ${detail.bill.invoiceNumber}` : 'Loading Invoice…'}
        subtitle={
          detail
            ? `${formatDateTime(detail.bill.billDate)} · Prepared by ${detail.bill.createdByName || 'Staff'}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {detailLoading || !detail ? (
          <div className="h-48 bg-[#FAF8F3] animate-pulse" />
        ) : (
          <div className="space-y-6">
            {detail.bill.status === 'cancelled' && (
              <div className="px-4 py-3 text-xs bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]">
                <strong>Cancelled</strong> by {detail.bill.cancelledBy} on{' '}
                {formatDateTime(detail.bill.cancelledAt)} — Reason: {detail.bill.cancelReason}
              </div>
            )}

            {/* Top Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(
                      `/bills/${detail.bill.id}/pdf`,
                      `${detail.bill.invoiceNumber}.pdf`
                    ).catch((err) => toast.error(err.message))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111110] text-white hover:bg-[#2A2823]"
                >
                  <Download className="w-3.5 h-3.5 text-[#D4AF5A]" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/invoice/${detail.bill.publicToken}`)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#A67C2E]" />
                  <span>Customer E-Bill</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(detail.publicInvoiceUrl);
                    toast.success('Secure invoice link copied.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </button>
              </div>
              {detail.bill.status === 'finalized' &&
                (user?.role === 'admin' || user?.role === 'manager') && (
                  <button
                    type="button"
                    onClick={() => setCancelOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEF2F2]"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Cancel Invoice</span>
                  </button>
                )}
            </div>

            {/* Inline Cancel Confirmation */}
            {cancelOpen && (
              <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] space-y-3">
                <p className="text-xs font-medium text-[#991B1B]">
                  Finalized invoices cannot be silently edited or deleted. Record a cancellation reason for the audit log:
                </p>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Reason (e.g. Incorrect weight entry, customer cancelled order)…"
                  className="w-full px-3 py-2 text-xs bg-white border border-[#FECACA]"
                />
                <label className="inline-flex items-center gap-2 text-xs text-[#7F1D1D]">
                  <input
                    type="checkbox"
                    checked={restoreStock}
                    onChange={(e) => setRestoreStock(e.target.checked)}
                  />
                  <span>Restore deducted inventory stock quantities</span>
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCancelOpen(false)}
                    className="px-3 py-1.5 text-xs bg-white border border-[#E5DEC9]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={handleCancelInvoice}
                    className="px-3 py-1.5 text-xs bg-[#B91C1C] text-white disabled:opacity-50"
                  >
                    {cancelBusy ? 'Cancelling…' : 'Confirm Cancellation'}
                  </button>
                </div>
              </div>
            )}

            {/* Customer Snapshot */}
            <div className="bg-[#FAF8F3] border border-[#E5DEC9] p-4 flex flex-wrap justify-between gap-4 text-xs">
              <div>
                <p className="text-[#78716C]">Billed To</p>
                <p className="text-sm font-semibold text-[#111110] mt-0.5">
                  {detail.bill.customerSnapshot.name}
                </p>
                <p className="num text-[#57534E]">{detail.bill.customerSnapshot.phone}</p>
                {detail.bill.customerSnapshot.address && (
                  <p className="text-[#57534E] mt-0.5">{detail.bill.customerSnapshot.address}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-[#78716C]">Payment Status</p>
                <p className={`text-sm mt-0.5 ${formatPaymentStatus(detail.bill.paymentStatus).className}`}>
                  {formatPaymentStatus(detail.bill.paymentStatus).label}
                </p>
                <p className="text-[#57534E] mt-0.5">
                  Method: {formatPaymentMethod(detail.bill.paymentMethod)}
                </p>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto border border-[#E5DEC9]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#111110] text-[#FAF8F3] text-left">
                    <th className="py-2.5 px-3 font-medium">Item</th>
                    <th className="py-2.5 px-3 font-medium text-right">Net Wt</th>
                    <th className="py-2.5 px-3 font-medium text-right">Rate/g</th>
                    <th className="py-2.5 px-3 font-medium text-right">Metal Val</th>
                    <th className="py-2.5 px-3 font-medium text-right">Making/Wast/Stn</th>
                    <th className="py-2.5 px-3 font-medium text-right">Taxable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DEC9]">
                  {detail.items.map((it, idx) => (
                    <tr key={it.id || idx}>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          {it.imageUrl && (
                            <SafeImage
                              src={it.imageUrl}
                              alt={it.itemName}
                              className="w-9 h-9 object-cover border border-[#E5DEC9] shrink-0"
                            />
                          )}
                          <div>
                            <p className="font-medium text-[#111110]">{it.itemName}</p>
                            <p className="text-[11px] text-[#78716C]">
                              {it.metalType === 'gold' ? 'Gold' : 'Silver'} · {it.purity} ·{' '}
                              {it.category}
                            </p>
                            {it.remarks && (
                              <p className="text-[10.5px] text-[#57534E]">Note: {it.remarks}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right num">
                        {formatGrams(it.netMetalWeight, 3)}
                        <span className="block text-[10px] text-[#78716C]">
                          G {it.grossWeight.toFixed(2)} / S {it.stoneWeight.toFixed(2)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right num">{formatInr(it.ratePerGram)}</td>
                      <td className="py-2.5 px-3 text-right num">{formatInr(it.metalValue)}</td>
                      <td className="py-2.5 px-3 text-right num">
                        {formatInr(
                          Number(it.makingCharge || 0) +
                            Number(it.wastageCharge || 0) +
                            Number(it.stoneCharge || 0)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right num font-semibold text-[#111110]">
                        {formatInr(it.taxableValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Summary */}
            <div className="flex flex-col sm:flex-row justify-between gap-4 items-start">
              {detail.bill.status === 'finalized' &&
                detail.bill.balanceAmount > 0 &&
                detail.upiQrDataUrl && (
                  <div className="flex items-center gap-3 p-3 bg-[#FAF8F3] border border-[#E5DEC9]">
                    <img
                      src={detail.upiQrDataUrl}
                      alt="UPI QR"
                      className="w-24 h-24 border border-[#E5DEC9] bg-white p-1 shrink-0"
                    />
                    <div className="text-[11px] text-[#57534E] space-y-1 max-w-[180px]">
                      <p className="font-semibold text-[#111110]">Scan UPI QR to Pay</p>
                      <p>Pending receipt verification. Never auto-confirmed.</p>
                    </div>
                  </div>
                )}
              <dl className="w-full sm:w-72 space-y-1.5 text-xs sm:ml-auto">
                <div className="flex justify-between">
                  <dt className="text-[#57534E]">Subtotal</dt>
                  <dd className="num">{formatInr(detail.bill.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#57534E]">Discount</dt>
                  <dd className="num text-[#15803D]">- {formatInr(detail.bill.discount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#57534E]">
                    {detail.bill.gstEnabled === false
                      ? 'GST (Not applied)'
                      : `GST (${detail.bill.gstPercent}%)`}
                  </dt>
                  <dd className="num">{formatInr(detail.bill.taxAmount)}</dd>
                </div>
                {detail.bill.roundOff !== 0 && (
                  <div className="flex justify-between">
                    <dt className="text-[#57534E]">Rounding Adjustment</dt>
                    <dd className="num">
                      {detail.bill.roundOff > 0 ? '+' : ''}
                      {formatInr(detail.bill.roundOff)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between font-semibold text-sm pt-2 border-t border-[#E5DEC9]">
                  <dt>Grand Total</dt>
                  <dd className="num">{formatInr(detail.bill.grandTotal)}</dd>
                </div>
                <div className="flex justify-between text-[#15803D]">
                  <dt>Amount Paid</dt>
                  <dd className="num">{formatInr(detail.bill.amountPaid)}</dd>
                </div>
                <div className="flex justify-between font-semibold text-[#B91C1C]">
                  <dt>Balance Due</dt>
                  <dd className="num">{formatInr(detail.bill.balanceAmount)}</dd>
                </div>
              </dl>
            </div>

            {/* Pending QR / UPI Verification Box */}
            {detail.payments.some((p) => p.status === 'pending') && (
              <div className="p-4 bg-[#FEFCE8] border border-[#FDE047] space-y-2.5 text-xs">
                <p className="font-semibold text-[#854D0E]">
                  Pending QR / UPI Payment Confirmation
                </p>
                {detail.payments
                  .filter((p) => p.status === 'pending')
                  .map((p) => (
                    <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                      <span>
                        <strong className="num">{formatInr(p.amount)}</strong> via{' '}
                        {formatPaymentMethod(p.paymentMethod)} · Initiated {formatDateTime(p.paymentDate)}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          placeholder="UTR ref (opt.)"
                          className="px-2 py-1 bg-white border border-[#E5DEC9] w-32"
                        />
                        <button
                          type="button"
                          disabled={payBusy}
                          onClick={() => handleConfirmPendingPayment(p.id)}
                          className="px-3 py-1 bg-[#15803D] text-white font-medium disabled:opacity-50"
                        >
                          Confirm Paid
                        </button>
                        <button
                          type="button"
                          disabled={payBusy}
                          onClick={() => handleFailPendingPayment(p.id)}
                          className="px-2.5 py-1 border border-[#FECACA] bg-white text-[#B91C1C]"
                        >
                          Fail
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {/* Record Additional Payment */}
            {detail.bill.status === 'finalized' && detail.bill.balanceAmount > 0 && (
              <form
                onSubmit={handleRecordPayment}
                className="p-4 bg-[#FAF8F3] border border-[#E5DEC9] space-y-3"
              >
                <h3 className="text-xs font-semibold text-[#111110] inline-flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#A67C2E]" />
                  <span>Record Balance Payment</span>
                </h3>
                <div className="grid sm:grid-cols-4 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={detail.bill.balanceAmount}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Amount ₹"
                    className="px-2.5 py-1.5 text-xs num bg-white border border-[#E5DEC9]"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-[#E5DEC9]"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="qr_code">QR Code (UPI)</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Ref / UTR"
                    className="px-2.5 py-1.5 text-xs bg-white border border-[#E5DEC9]"
                  />
                  <button
                    type="submit"
                    disabled={payBusy}
                    className="px-3 py-1.5 text-xs font-medium bg-[#A67C2E] text-white hover:bg-[#8C6621] disabled:opacity-50"
                  >
                    {payBusy ? 'Saving…' : payMethod === 'qr_code' ? 'Generate Pending QR' : 'Record Payment'}
                  </button>
                </div>
              </form>
            )}

            {/* Resend E-Bill */}
            <div className="pt-4 border-t border-[#E5DEC9] space-y-2.5">
              <h3 className="text-xs font-semibold text-[#111110]">Send / Resend Digital Invoice</h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  placeholder="Phone number"
                  className="flex-1 px-3 py-1.5 text-xs num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
                <button
                  type="button"
                  disabled={sending !== null}
                  onClick={() => handleSend('whatsapp')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#15803D] text-white disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending === 'whatsapp' ? 'Sending…' : 'WhatsApp'}</span>
                </button>
                <button
                  type="button"
                  disabled={sending !== null}
                  onClick={() => handleSend('sms')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{sending === 'sms' ? 'Sending…' : 'SMS'}</span>
                </button>
              </div>
              {detail.notifications.length > 0 && (
                <div className="text-[11px] text-[#57534E] space-y-1 pt-1">
                  {detail.notifications.slice(0, 3).map((n) => (
                    <div key={n.id} className="flex items-center justify-between">
                      <span>
                        {n.channel.toUpperCase()} to <span className="num">{n.phone}</span> ·{' '}
                        {formatDateTime(n.createdAt)}
                      </span>
                      <span
                        className={
                          n.status === 'sent' ? 'text-[#15803D] font-medium' : 'text-[#B91C1C]'
                        }
                      >
                        {n.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
