import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, RefreshCw } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import type { IntegrationStatuses, NotificationRecord } from '../types';
import { formatDateTime } from '../utils/format';

export function NotificationsPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatuses | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        notifications: NotificationRecord[];
        integrations: IntegrationStatuses;
      }>('/notifications');
      setNotifications(res.notifications || []);
      setIntegrations(res.integrations || null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load notification history.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRetry = async (id: string) => {
    setRetryingId(id);
    try {
      await apiRequest(`/notifications/${id}/retry`, { method: 'POST' });
      toast.success('Notification delivered on retry.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Retry failed — check provider credentials.');
      await load();
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Notifications &amp; E-Bills
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Track every WhatsApp and SMS e-bill dispatch. Messages are only marked sent after provider confirmation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="px-4 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3] self-start sm:self-auto whitespace-nowrap"
        >
          Configure Templates &amp; Providers
        </button>
      </div>

      {/* Honest Provider Status Summary */}
      {integrations && (
        <div className="grid md:grid-cols-2 bg-white border border-[#E5DEC9] divide-y md:divide-y-0 md:divide-x divide-[#E5DEC9] text-xs">
          <div className="p-5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#111110]">WhatsApp Business Cloud API</span>
              <span
                className={
                  integrations.whatsapp.configured
                    ? 'text-[#15803D] font-medium'
                    : 'text-[#B45309] font-medium'
                }
              >
                {integrations.whatsapp.configured ? 'Configured' : 'Setup required'}
              </span>
            </div>
            <p className="text-[#57534E] mt-1">{integrations.whatsapp.label}</p>
          </div>
          <div className="p-5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#111110]">SMS Provider (Twilio)</span>
              <span
                className={
                  integrations.sms.configured
                    ? 'text-[#15803D] font-medium'
                    : 'text-[#B45309] font-medium'
                }
              >
                {integrations.sms.configured ? 'Configured' : 'Setup required'}
              </span>
            </div>
            <p className="text-[#57534E] mt-1">{integrations.sms.label}</p>
          </div>
        </div>
      )}

      {/* History Table */}
      <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
        {loading ? (
          <div className="p-8 h-48 animate-pulse bg-[#FAF8F3]" />
        ) : notifications.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#78716C]">
            No e-bill messages dispatched yet. Send a digital invoice from{' '}
            <button
              type="button"
              onClick={() => navigate('/bills')}
              className="text-[#A67C2E] font-medium hover:underline"
            >
              All Bills
            </button>{' '}
            or right after finalizing a bill.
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
              {notifications.map((n) => (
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
                    <div className="uppercase font-medium text-[#111110]">{n.channel}</div>
                    <div className="num text-[#57534E]">{n.phone}</div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={
                        n.status === 'sent'
                          ? 'text-[#15803D] font-medium'
                          : n.status === 'failed'
                            ? 'text-[#B91C1C] font-medium'
                            : 'text-[#B45309] font-medium'
                      }
                    >
                      {n.status === 'sent' ? 'Sent' : n.status === 'failed' ? 'Failed' : 'Queued'}
                    </span>
                  </td>
                  <td className="py-3 px-4 max-w-xs text-[#57534E]">
                    {n.status === 'sent' ? (
                      <span className="num text-[11px]">ID: {n.providerMessageId || 'Confirmed'}</span>
                    ) : (
                      <span className="text-[#991B1B]">{n.errorMessage || 'Delivery failed'}</span>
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
                          disabled={retryingId === n.id}
                          onClick={() => handleRetry(n.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5DEC9] hover:bg-[#EDE7D9] text-[#111110] disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${retryingId === n.id ? 'animate-spin' : ''}`}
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
        )}
      </div>
    </div>
  );
}
