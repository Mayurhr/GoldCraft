import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Edit3, Eye, Plus, Receipt, Search } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useToast } from '../context/ToastContext';
import { apiRequest, downloadAuthenticatedFile } from '../services/api';
import type { Bill, Customer, NotificationRecord, PaymentRecord, ScheduledCallRecord } from '../types';
import {
  formatDate,
  formatDateTime,
  formatInr,
  formatPaymentMethod,
  formatPaymentStatus,
} from '../utils/format';

interface CustomerProfile {
  customer: Customer;
  bills: Bill[];
  payments: PaymentRecord[];
  notifications?: NotificationRecord[];
  scheduledCalls?: ScheduledCallRecord[];
}

export function CustomersPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [smsConsent, setSmsConsent] = useState(true);
  const [whatsappConsent, setWhatsappConsent] = useState(true);
  const [callConsent, setCallConsent] = useState(true);
  const [saving, setSaving] = useState(false);

  // Profile modal
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
      const res = await apiRequest<{ customers: Customer[] }>(`/customers${qs}`);
      setCustomers(res.customers || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [query, toast]);

  useEffect(() => {
    const t = window.setTimeout(load, 150);
    return () => window.clearTimeout(t);
  }, [load]);

  const openProfile = useCallback(
    async (id: string) => {
      setProfileLoading(true);
      try {
        const res = await apiRequest<CustomerProfile>(`/customers/${id}`);
        setProfile(res);
      } catch (err: any) {
        toast.error(err?.message || 'Unable to load customer profile.');
      } finally {
        setProfileLoading(false);
      }
    },
    [toast]
  );

  const openCreate = useCallback(() => {
    setEditing(null);
    setName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setNotes('');
    setSmsConsent(true);
    setWhatsappConsent(true);
    setCallConsent(true);
    setFormOpen(true);
  }, []);

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email || '');
    setAddress(c.address || '');
    setNotes(c.notes || '');
    setSmsConsent(c.smsConsent ?? true);
    setWhatsappConsent(c.whatsappConsent ?? true);
    setCallConsent(c.callConsent ?? true);
    setFormOpen(true);
  };

  useEffect(() => {
    const action = searchParams.get('action');
    const viewId = searchParams.get('view');
    if (action === 'new') {
      openCreate();
      setSearchParams({}, { replace: true });
    } else if (viewId) {
      openProfile(viewId);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, openCreate, openProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { name, phone, email, address, notes, smsConsent, whatsappConsent, callConsent };
      if (editing) {
        await apiRequest(`/customers/${editing.id}`, { method: 'PUT', body });
        toast.success('Customer updated.');
        if (profile?.customer.id === editing.id) openProfile(editing.id);
      } else {
        await apiRequest('/customers', { method: 'POST', body });
        toast.success('Customer registered.');
      }
      setFormOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Customers
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Search returning customers by mobile or name, view purchase history, balances, and communication consent.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823] self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-[#D4AF5A]" />
          <span>Add Customer</span>
        </button>
      </div>

      {/* Search */}
      <div className="bg-white border border-[#E5DEC9] p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by mobile number, name, or email…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
        {loading ? (
          <div className="p-8 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 bg-[#FAF8F3]" />
            ))}
          </div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-[#57534E]">No customers found.</p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 px-4 py-2 text-xs font-medium bg-[#111110] text-white"
            >
              Add First Customer
            </button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5DEC9] text-left text-xs text-[#78716C] bg-[#FAF8F3]">
                <th className="py-3 px-5 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Mobile</th>
                <th className="py-3 px-4 font-medium">Registered</th>
                <th className="py-3 px-4 font-medium text-right">Bills</th>
                <th className="py-3 px-4 font-medium text-right">Total Purchases</th>
                <th className="py-3 px-4 font-medium text-right">Balance Due</th>
                <th className="py-3 px-4 font-medium">Consent</th>
                <th className="py-3 px-5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0]">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-[#FAF8F3] transition-colors">
                  <td className="py-3 px-5">
                    <button
                      type="button"
                      onClick={() => openProfile(c.id)}
                      className="font-medium text-[#111110] hover:text-[#A67C2E] text-left"
                    >
                      {c.name}
                    </button>
                    {c.email && <div className="text-[11px] text-[#78716C]">{c.email}</div>}
                    {c.isDemo && <span className="text-[10.5px] text-[#8C6621]">Demo profile</span>}
                  </td>
                  <td className="py-3 px-4 num text-xs text-[#1C1917]">{c.phone}</td>
                  <td className="py-3 px-4 text-xs text-[#57534E] whitespace-nowrap">
                    {formatDate(c.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-right num text-xs">{c.totalBills || 0}</td>
                  <td className="py-3 px-4 text-right num font-medium text-[#111110]">
                    {formatInr(c.totalPurchaseAmount || 0)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right num text-xs font-medium ${
                      (c.outstandingBalance || 0) > 0 ? 'text-[#B91C1C]' : 'text-[#78716C]'
                    }`}
                  >
                    {formatInr(c.outstandingBalance || 0)}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#57534E] whitespace-nowrap">
                    {[
                      c.whatsappConsent && 'WhatsApp',
                      c.smsConsent && 'SMS',
                      c.callConsent !== false && 'AI Call',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Opted out'}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openProfile(c.id)}
                        title="View Profile"
                        className="p-1.5 text-[#57534E] hover:text-[#111110] hover:bg-[#EDE7D9]"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        title="Edit Customer"
                        className="p-1.5 text-[#57534E] hover:text-[#111110] hover:bg-[#EDE7D9]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/billing?customerId=${c.id}`)}
                        title="Create New Bill"
                        className="p-1.5 text-[#A67C2E] hover:bg-[#EDE7D9]"
                      >
                        <Receipt className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Customer' : 'Add New Customer'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Mobile number *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit Indian mobile"
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email (optional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Remarks / preferences</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
            />
          </div>
          <div className="flex flex-wrap gap-5 pt-1 text-xs text-[#57534E]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={whatsappConsent}
                onChange={(e) => setWhatsappConsent(e.target.checked)}
                className="accent-[#A67C2E]"
              />
              <span>WhatsApp e-bills</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={smsConsent}
                onChange={(e) => setSmsConsent(e.target.checked)}
                className="accent-[#A67C2E]"
              />
              <span>SMS invoices</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={callConsent}
                onChange={(e) => setCallConsent(e.target.checked)}
                className="accent-[#A67C2E]"
              />
              <span>Kannada AI follow-up calls</span>
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Register Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Profile Modal */}
      <Modal
        open={Boolean(profile) || profileLoading}
        onClose={() => setProfile(null)}
        title={profile?.customer.name || 'Loading Profile…'}
        subtitle={
          profile
            ? `${profile.customer.phone}${profile.customer.email ? ` · ${profile.customer.email}` : ''}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {profileLoading || !profile ? (
          <div className="h-44 bg-[#FAF8F3] animate-pulse" />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <p className="text-xs text-[#57534E]">
                Registered {formatDate(profile.customer.createdAt)}
                {profile.customer.address ? ` · ${profile.customer.address}` : ''}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(profile.customer)}
                  className="px-3 py-1.5 text-xs border border-[#E5DEC9] hover:bg-[#FAF8F3]"
                >
                  Edit Profile
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/billing?customerId=${profile.customer.id}`)}
                  className="px-3 py-1.5 text-xs bg-[#111110] text-white"
                >
                  + Bill This Customer
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 bg-[#FAF8F3] border border-[#E5DEC9] divide-x divide-[#E5DEC9]">
              <div className="p-4">
                <p className="text-xs text-[#78716C]">Total Purchases</p>
                <p className="num text-lg font-semibold mt-1">
                  {formatInr(profile.customer.totalPurchaseAmount || 0)}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-[#78716C]">Amount Paid</p>
                <p className="num text-lg font-semibold text-[#15803D] mt-1">
                  {formatInr(profile.customer.totalPaid || 0)}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-[#78716C]">Outstanding Balance</p>
                <p
                  className={`num text-lg font-semibold mt-1 ${
                    (profile.customer.outstandingBalance || 0) > 0
                      ? 'text-[#B91C1C]'
                      : 'text-[#111110]'
                  }`}
                >
                  {formatInr(profile.customer.outstandingBalance || 0)}
                </p>
              </div>
            </div>

            {profile.customer.notes && (
              <p className="text-xs text-[#57534E]">
                <strong className="text-[#111110]">Remarks:</strong> {profile.customer.notes}
              </p>
            )}

            <div>
              <h3 className="text-sm font-semibold text-[#111110] mb-2">
                Purchase History ({profile.bills.length})
              </h3>
              {profile.bills.length === 0 ? (
                <p className="text-xs text-[#78716C]">No invoices recorded for this customer yet.</p>
              ) : (
                <div className="border border-[#E5DEC9] overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#FAF8F3] border-b border-[#E5DEC9] text-left text-[#78716C]">
                        <th className="py-2 px-3 font-medium">Invoice #</th>
                        <th className="py-2 px-3 font-medium">Date</th>
                        <th className="py-2 px-3 font-medium text-right">Total</th>
                        <th className="py-2 px-3 font-medium text-right">Balance</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                        <th className="py-2 px-3 font-medium text-right">PDF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0]">
                      {profile.bills.map((b) => {
                        const st =
                          b.status === 'cancelled'
                            ? { label: 'Cancelled', className: 'text-[#78716C] line-through' }
                            : formatPaymentStatus(b.paymentStatus);
                        return (
                          <tr key={b.id}>
                            <td className="py-2 px-3 num font-medium">{b.invoiceNumber}</td>
                            <td className="py-2 px-3 text-[#57534E]">{formatDate(b.billDate)}</td>
                            <td className="py-2 px-3 text-right num">{formatInr(b.grandTotal)}</td>
                            <td className="py-2 px-3 text-right num">{formatInr(b.balanceAmount)}</td>
                            <td className={`py-2 px-3 ${st.className}`}>{st.label}</td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  downloadAuthenticatedFile(
                                    `/bills/${b.id}/pdf`,
                                    `${b.invoiceNumber}.pdf`
                                  ).catch((err) => toast.error(err.message))
                                }
                                className="text-[#A67C2E] hover:underline inline-flex items-center gap-1"
                              >
                                <Download className="w-3.5 h-3.5" />
                                PDF
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {profile.payments.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[#111110] mb-2">
                  Payment History ({profile.payments.length})
                </h3>
                <div className="border border-[#E5DEC9] divide-y divide-[#F0EAE0] text-xs">
                  {profile.payments.map((p) => (
                    <div key={p.id} className="px-3 py-2 flex items-center justify-between">
                      <span>
                        <span className="num font-medium">{p.invoiceNumber}</span> ·{' '}
                        {formatDate(p.paymentDate)} · {formatPaymentMethod(p.paymentMethod)}
                        {p.transactionReference ? ` (${p.transactionReference})` : ''}
                      </span>
                      <span className="num font-medium text-[#15803D]">{formatInr(p.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(profile.notifications?.length || 0) > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[#111110] mb-2">
                  WhatsApp &amp; Message History ({profile.notifications?.length || 0})
                </h3>
                <div className="border border-[#E5DEC9] divide-y divide-[#F0EAE0] text-xs">
                  {profile.notifications!.map((n) => (
                    <div key={n.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span>
                        <strong className="uppercase">{n.channel}</strong> ·{' '}
                        <span className="num">{n.invoiceNumber}</span> · {formatDateTime(n.sentAt || n.createdAt)}
                      </span>
                      <span
                        className={
                          n.status === 'sent' || n.status === 'delivered' || n.status === 'read'
                            ? 'text-[#15803D] font-medium capitalize'
                            : n.status === 'failed'
                              ? 'text-[#B91C1C] font-medium capitalize'
                              : 'text-[#B45309] font-medium capitalize'
                        }
                      >
                        {n.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(profile.scheduledCalls?.length || 0) > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[#111110] mb-2">
                  Kannada AI Follow-up Calls ({profile.scheduledCalls?.length || 0})
                </h3>
                <div className="border border-[#E5DEC9] divide-y divide-[#F0EAE0] text-xs">
                  {profile.scheduledCalls!.map((c) => (
                    <div key={c.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="num font-medium">{c.invoiceNumber}</span> · Scheduled{' '}
                        {formatDateTime(c.scheduledFor)}
                        {c.errorMessage && (
                          <span className="block text-[11px] text-[#991B1B]">{c.errorMessage}</span>
                        )}
                      </div>
                      <span
                        className={
                          c.status === 'completed'
                            ? 'text-[#15803D] font-medium capitalize'
                            : c.status === 'failed' || c.status === 'no_answer'
                              ? 'text-[#B91C1C] font-medium capitalize'
                              : 'text-[#B45309] font-medium capitalize'
                        }
                      >
                        {c.status.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
