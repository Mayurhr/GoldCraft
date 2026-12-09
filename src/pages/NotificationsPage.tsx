import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  PhoneCall,
  Play,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import type {
  IntegrationStatuses,
  NotificationRecord,
  PurchaseActivityRecord,
  ScheduledCallRecord,
} from '../types';
import {
  formatDateTime,
  formatGrams,
  formatInr,
  formatPaymentStatus,
} from '../utils/format';

export function NotificationsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [tab, setTab] = useState<'activity' | 'messages' | 'calls'>('activity');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [scheduledCalls, setScheduledCalls] = useState<ScheduledCallRecord[]>([]);
  const [activities, setActivities] = useState<PurchaseActivityRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatuses | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        notifications: NotificationRecord[];
        scheduledCalls: ScheduledCallRecord[];
        purchaseActivities: PurchaseActivityRecord[];
        integrations: IntegrationStatuses;
      }>('/notifications');
      setNotifications(res.notifications || []);
      setScheduledCalls(res.scheduledCalls || []);
      setActivities(res.purchaseActivities || []);
      setIntegrations(res.integrations || null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load activity & notifications.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRetryNotification = async (id: string) => {
    setBusyId(id);
    try {
      await apiRequest(`/notifications/${id}/retry`, { method: 'POST' });
      toast.success('Notification delivered on retry.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Delivery failed — check provider credentials.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleSendWhatsAppNow = async (billId: string) => {
    setBusyId(`wa_${billId}`);
    try {
      await apiRequest(`/bills/${billId}/send`, {
        method: 'POST',
        body: { channel: 'whatsapp', messageType: 'ebill' },
      });
      toast.success('WhatsApp digital invoice accepted for delivery.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'WhatsApp dispatch failed — logged in Message Logs.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleCallAction = async (callId: string, action: 'trigger' | 'retry' | 'cancel') => {
    setBusyId(`call_${callId}`);
    try {
      await apiRequest(`/voice-calls/${callId}/${action}`, { method: 'POST' });
      toast.success(
        action === 'cancel'
          ? 'Follow-up call cancelled.'
          : 'Kannada AI voice call initiated via telephony provider.'
      );
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Voice call action failed.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();

  const filteredActivities = useMemo(() => {
    return activities.filter((a) => {
      if (
        q &&
        !a.customerName.toLowerCase().includes(q) &&
        !a.customerPhone.toLowerCase().includes(q) &&
        !a.invoiceNumber.toLowerCase().includes(q) &&
        !a.jewelleryPurchased.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter === 'wa_failed' && a.whatsappStatus !== 'failed') return false;
      if (statusFilter === 'call_pending' && a.callStatus !== 'scheduled') return false;
      if (statusFilter === 'unpaid' && a.paymentStatus === 'paid') return false;
      return true;
    });
  }, [activities, q, statusFilter]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (
        q &&
        !n.customerName.toLowerCase().includes(q) &&
        !n.phone.toLowerCase().includes(q) &&
        !n.invoiceNumber.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter === 'wa_failed' && n.status !== 'failed') return false;
      return true;
    });
  }, [notifications, q, statusFilter]);

  const filteredCalls = useMemo(() => {
    return scheduledCalls.filter((c) => {
      if (
        q &&
        !c.customerName.toLowerCase().includes(q) &&
        !c.phone.toLowerCase().includes(q) &&
        !c.invoiceNumber.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter === 'call_pending' && c.status !== 'scheduled') return false;
      return true;
    });
  }, [scheduledCalls, q, statusFilter]);

  const renderCommBadge = (status: string, kind: 'wa' | 'call') => {
    const clean = status.replace(/_/g, ' ');
    if (['sent', 'delivered', 'read', 'completed'].includes(status)) {
      return <span className="text-[#15803D] font-medium capitalize">{clean}</span>;
    }
    if (['failed', 'no_answer', 'cancelled'].includes(status)) {
      return <span className="text-[#B91C1C] font-medium capitalize">{clean}</span>;
    }
    if (['scheduled', 'in_progress', 'pending'].includes(status)) {
      return <span className="text-[#B45309] font-medium capitalize">{clean}</span>;
    }
    return (
      <span className="text-[#78716C] capitalize">
        {kind === 'wa' && status === 'not_sent' ? 'Not sent' : clean}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Purchase Activity &amp; Notifications
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Monitor every customer purchase, WhatsApp digital invoice delivery, and scheduled Kannada AI follow-up call.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="px-4 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3] self-start sm:self-auto whitespace-nowrap"
        >
          Configure Templates &amp; AI Voice
        </button>
      </div>

      {/* Honest Integration Status Cards */}
      {integrations && (
        <div className="grid md:grid-cols-4 bg-white border border-[#E5DEC9] divide-y md:divide-y-0 md:divide-x divide-[#E5DEC9] text-xs">
          {[
            { title: 'WhatsApp Delivery', item: integrations.whatsapp },
            { title: 'SMS Gateway', item: integrations.sms },
            {
              title: 'Kannada AI Voice (Gemini)',
              item: integrations.geminiTts || {
                configured: false,
                label: 'Requires GEMINI_API_KEY',
                requiredEnv: ['GEMINI_API_KEY'],
              },
            },
            {
              title: 'Voice Calling (Twilio)',
              item: integrations.twilioVoice || {
                configured: false,
                label: 'Requires TWILIO_* env vars',
                requiredEnv: [],
              },
            },
          ].map(({ title, item }) => (
            <div key={title} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#111110] truncate">{title}</span>
                <span
                  className={
                    item.configured ? 'text-[#15803D] font-medium shrink-0' : 'text-[#B45309] font-medium shrink-0'
                  }
                >
                  {item.configured ? 'Ready' : 'Setup req.'}
                </span>
              </div>
              <p className="text-[#57534E] mt-1 line-clamp-2">{item.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Search, Filter & Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex bg-[#F3EFE5] p-1 text-xs self-start">
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`px-4 py-1.5 font-medium whitespace-nowrap ${
              tab === 'activity' ? 'bg-white text-[#111110]' : 'text-[#57534E]'
            }`}
          >
            Purchase Activity ({activities.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('messages')}
            className={`px-4 py-1.5 font-medium whitespace-nowrap ${
              tab === 'messages' ? 'bg-white text-[#111110]' : 'text-[#57534E]'
            }`}
          >
            Message Logs ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('calls')}
            className={`px-4 py-1.5 font-medium whitespace-nowrap ${
              tab === 'calls' ? 'bg-white text-[#111110]' : 'text-[#57534E]'
            }`}
          >
            Kannada AI Calls ({scheduledCalls.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Customer, phone, or invoice #…"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-[#E5DEC9]"
          >
            <option value="">All Statuses</option>
            <option value="wa_failed">Failed Deliveries</option>
            <option value="call_pending">Pending AI Calls</option>
            <option value="unpaid">Unpaid / Pending Bills</option>
          </select>
        </div>
      </div>

      {/* Tab Content */}
      <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
        {loading ? (
          <div className="p-8 h-52 animate-pulse bg-[#FAF8F3]" />
        ) : tab === 'activity' ? (
          filteredActivities.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#78716C]">
              No purchase activity records match your filter.
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                  <th className="py-3 px-4 font-medium">Date &amp; Time</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Jewellery &amp; Metal</th>
                  <th className="py-3 px-4 font-medium">Invoice #</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium">Payment</th>
                  <th className="py-3 px-4 font-medium">WhatsApp</th>
                  <th className="py-3 px-4 font-medium">Kannada AI Call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {filteredActivities.map((a) => {
                  const paySt = formatPaymentStatus(a.paymentStatus);
                  return (
                    <tr key={a.billId} className="align-top hover:bg-[#FAF8F3]">
                      <td className="py-3 px-4 text-[#57534E] whitespace-nowrap">
                        {formatDateTime(a.billDate)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#111110]">{a.customerName}</div>
                        <div className="num text-[#78716C]">{a.customerPhone}</div>
                      </td>
                      <td className="py-3 px-4 max-w-[220px]">
                        <div className="text-[#111110] truncate" title={a.jewelleryPurchased}>
                          {a.jewelleryPurchased}
                        </div>
                        <div className="text-[11px] text-[#78716C] capitalize">
                          {a.metalTypes.join(' + ')} · <span className="num">{formatGrams(a.totalWeightGrams, 2)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => navigate(`/bills?view=${a.billId}`)}
                          className="num font-medium text-[#A67C2E] hover:underline"
                        >
                          {a.invoiceNumber}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right num font-semibold text-[#111110]">
                        {formatInr(a.billAmount)}
                      </td>
                      <td className={`py-3 px-4 whitespace-nowrap ${paySt.className}`}>
                        {paySt.label}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          {renderCommBadge(a.whatsappStatus, 'wa')}
                          {a.whatsappStatus === 'not_sent' && (
                            <button
                              type="button"
                              disabled={busyId === `wa_${a.billId}`}
                              onClick={() => handleSendWhatsAppNow(a.billId)}
                              title="Send WhatsApp Invoice Now"
                              className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E5DEC9] hover:bg-[#EDE7D9] text-[11px]"
                            >
                              <Send className="w-2.5 h-2.5" />
                              Send
                            </button>
                          )}
                          {a.whatsappStatus === 'failed' && a.whatsappId && (
                            <button
                              type="button"
                              disabled={busyId === a.whatsappId}
                              onClick={() => handleRetryNotification(a.whatsappId!)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#FECACA] text-[#B91C1C] text-[11px]"
                            >
                              <RefreshCw className="w-2.5 h-2.5" />
                              Retry
                            </button>
                          )}
                        </div>
                        {a.whatsappError && (
                          <p className="text-[10.5px] text-[#991B1B] mt-0.5 max-w-[160px] truncate" title={a.whatsappError}>
                            {a.whatsappError}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {renderCommBadge(a.callStatus, 'call')}
                          {a.callId && a.callStatus === 'scheduled' && isManagerOrAdmin && (
                            <button
                              type="button"
                              disabled={busyId === `call_${a.callId}`}
                              onClick={() => handleCallAction(a.callId!, 'trigger')}
                              title="Trigger Kannada call immediately"
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#111110] text-white text-[10.5px]"
                            >
                              <Play className="w-2.5 h-2.5" />
                              Call Now
                            </button>
                          )}
                          {a.callId && (a.callStatus === 'failed' || a.callStatus === 'no_answer') && (
                            <button
                              type="button"
                              disabled={busyId === `call_${a.callId}`}
                              onClick={() => handleCallAction(a.callId!, 'retry')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E5DEC9] text-[10.5px]"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                        {a.callScheduledFor && a.callStatus === 'scheduled' && (
                          <p className="text-[10.5px] text-[#78716C] mt-0.5">
                            Due {formatDateTime(a.callScheduledFor)}
                          </p>
                        )}
                        {a.callError && (
                          <p className="text-[10.5px] text-[#991B1B] mt-0.5 max-w-[160px] truncate" title={a.callError}>
                            {a.callError}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : tab === 'messages' ? (
          filteredNotifications.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#78716C]">
              No e-bill messages dispatched yet.
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                  <th className="py-3 px-5 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Invoice · Customer</th>
                  <th className="py-3 px-4 font-medium">Channel · Phone</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Provider Detail</th>
                  <th className="py-3 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {filteredNotifications.map((n) => (
                  <tr key={n.id} className="align-top hover:bg-[#FAF8F3]">
                    <td className="py-3 px-5 text-[#57534E] whitespace-nowrap">
                      {formatDateTime(n.sentAt || n.createdAt)}
                      {n.retryCount > 0 && (
                        <span className="block text-[10.5px] text-[#78716C]">
                          Retries: {n.retryCount}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="num font-medium text-[#111110]">{n.invoiceNumber}</div>
                      <div className="text-[#57534E]">{n.customerName}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="uppercase font-medium text-[#111110]">
                        {n.channel.replace('_', ' ')}
                      </div>
                      <div className="num text-[#57534E]">{n.phone}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {renderCommBadge(n.status, n.channel === 'voice_call' ? 'call' : 'wa')}
                    </td>
                    <td className="py-3 px-4 max-w-xs text-[#57534E]">
                      {n.status === 'sent' || n.status === 'delivered' || n.status === 'read' ? (
                        <span className="num text-[11px]">
                          ID: {n.providerMessageId || 'Confirmed'}
                        </span>
                      ) : (
                        <span className="text-[#991B1B]">{n.errorMessage || 'Pending / failed'}</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(n.messageBody);
                            toast.success('Message text copied.');
                          }}
                          title="Copy message"
                          className="p-1.5 text-[#57534E] hover:text-[#111110] hover:bg-[#EDE7D9]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {n.status === 'failed' && (
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => handleRetryNotification(n.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5DEC9] hover:bg-[#EDE7D9] text-[#111110] disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${busyId === n.id ? 'animate-spin' : ''}`}
                            />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : filteredCalls.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#78716C]">
            No Kannada AI follow-up calls queued yet. Enable follow-up calls in Shop Settings.
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                <th className="py-3 px-5 font-medium">Scheduled For</th>
                <th className="py-3 px-4 font-medium">Customer &amp; Invoice</th>
                <th className="py-3 px-4 font-medium">Kannada Script</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0]">
              {filteredCalls.map((c) => (
                <tr key={c.id} className="align-top hover:bg-[#FAF8F3]">
                  <td className="py-3 px-5 whitespace-nowrap text-[#57534E]">
                    <div>{formatDateTime(c.scheduledFor)}</div>
                    <div className="text-[10.5px] text-[#78716C]">
                      {c.language} · Voice: {c.voiceName}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#111110]">{c.customerName}</div>
                    <div className="num text-[#57534E]">{c.phone}</div>
                    <div className="num text-[11px] text-[#A67C2E]">{c.invoiceNumber}</div>
                  </td>
                  <td className="py-3 px-4 max-w-md text-[#44403C]">
                    <p className="line-clamp-2">{c.scriptText}</p>
                    {c.errorMessage && (
                      <p className="text-[11px] text-[#991B1B] mt-1">{c.errorMessage}</p>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {renderCommBadge(c.status, 'call')}
                    {c.durationSeconds > 0 && (
                      <span className="block text-[10.5px] text-[#78716C] num">
                        {c.durationSeconds}s duration
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {c.status === 'scheduled' && isManagerOrAdmin && (
                        <button
                          type="button"
                          disabled={busyId === `call_${c.id}`}
                          onClick={() => handleCallAction(c.id, 'trigger')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#111110] text-white"
                        >
                          <PhoneCall className="w-3 h-3 text-[#D4AF5A]" />
                          <span>Call Now</span>
                        </button>
                      )}
                      {['failed', 'no_answer'].includes(c.status) && (
                        <button
                          type="button"
                          disabled={busyId === `call_${c.id}`}
                          onClick={() => handleCallAction(c.id, 'retry')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5DEC9]"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                      {c.status === 'scheduled' && (
                        <button
                          type="button"
                          disabled={busyId === `call_${c.id}`}
                          onClick={() => handleCallAction(c.id, 'cancel')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#FECACA] text-[#B91C1C]"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
