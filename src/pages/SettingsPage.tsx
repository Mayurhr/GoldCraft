import React, { useCallback, useEffect, useState } from 'react';
import { Camera, Database, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, uploadJewelleryImage } from '../services/api';
import type {
  IntegrationStatuses,
  MakingChargeType,
  PaymentMethod,
  ShopSettings,
  WastageChargeType,
} from '../types';

export function SettingsPage() {
  const { user, refreshStatus } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [dbMode, setDbMode] = useState<{ engine: string; mongoConfigured: boolean; message: string } | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatuses | null>(null);
  const [jwtConfigured, setJwtConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingShop, setSavingShop] = useState(false);
  const [savingBilling, setSavingBilling] = useState(false);
  const [clearDemoConfirm, setClearDemoConfirm] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        settings: ShopSettings;
        dbMode: any;
        integrations: IntegrationStatuses;
        jwtConfigured: boolean;
      }>('/settings/shop');
      setSettings(res.settings);
      setDbMode(res.dbMode);
      setIntegrations(res.integrations);
      setJwtConfigured(Boolean(res.jwtConfigured));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingShop(true);
    try {
      const res = await apiRequest<{ settings: ShopSettings }>('/settings/shop', {
        method: 'PUT',
        body: {
          shopName: settings.shopName,
          tagline: settings.tagline,
          address: settings.address,
          phone: settings.phone,
          secondaryPhone: settings.secondaryPhone,
          email: settings.email,
          gstin: settings.gstin,
          openingHours: settings.openingHours,
          logoUrl: settings.logoUrl,
          thankYouMessage: settings.thankYouMessage,
          congratulationsTemplate: settings.congratulationsTemplate,
          smsSenderId: settings.smsSenderId,
          whatsappTemplateName: settings.whatsappTemplateName,
        },
      });
      setSettings(res.settings);
      await refreshStatus();
      toast.success('Shop profile & messaging settings saved.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save settings.');
    } finally {
      setSavingShop(false);
    }
  };

  const handleSaveBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingBilling(true);
    try {
      const res = await apiRequest<{ settings: ShopSettings }>('/settings/billing', {
        method: 'PUT',
        body: {
          invoicePrefix: settings.invoicePrefix,
          nextInvoiceSequence: Number(settings.nextInvoiceSequence),
          defaultGstPercent: Number(settings.defaultGstPercent),
          defaultGoldMakingType: settings.defaultGoldMakingType,
          defaultGoldMakingValue: Number(settings.defaultGoldMakingValue),
          defaultSilverMakingType: settings.defaultSilverMakingType,
          defaultSilverMakingValue: Number(settings.defaultSilverMakingValue),
          defaultWastageType: settings.defaultWastageType,
          defaultWastageValue: Number(settings.defaultWastageValue),
          roundOffEnabled: settings.roundOffEnabled,
          defaultPaymentMethod: settings.defaultPaymentMethod,
        },
      });
      setSettings(res.settings);
      toast.success('Billing defaults updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save billing settings.');
    } finally {
      setSavingBilling(false);
    }
  };

  const handleLogoUpload = async (file?: File | null) => {
    if (!file || !settings) return;
    try {
      const res = await uploadJewelleryImage(file);
      setSettings({ ...settings, logoUrl: res.url });
      toast.success('Logo uploaded — click Save Shop Profile to apply.');
    } catch (err: any) {
      toast.error(err?.message || 'Logo upload failed.');
    }
  };

  const handleSeedDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await apiRequest<{ seeded: boolean }>('/settings/demo-seed', { method: 'POST' });
      toast.success(res.seeded ? 'Sample demo records populated.' : 'Demo records are already present.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not seed demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await apiRequest<{ removed: number }>('/settings/demo-clear', { method: 'POST' });
      toast.success(`Removed ${res.removed} demo records. Real shop entries remain safe.`);
      setClearDemoConfirm(false);
    } catch (err: any) {
      toast.error(err?.message || 'Could not remove demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  if (loading || !settings) {
    return <div className="h-96 bg-white border border-[#E5DEC9] animate-pulse" />;
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
          Shop Settings
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Configure shop branding, GST and making-charge defaults, congratulations message templates, and external service credentials.
          {!isAdmin && ' (Read-only — only Admin can modify settings.)'}
        </p>
      </div>

      {/* Shop Profile & Messaging Template */}
      <form onSubmit={handleSaveShop} className="bg-white border border-[#E5DEC9] p-6 space-y-5">
        <div className="pb-3 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            Shop Information &amp; Invoice Header
          </h2>
        </div>

        <div className="flex items-center gap-4">
          {settings.logoUrl ? (
            <SafeImage
              src={settings.logoUrl}
              alt="Shop logo"
              className="w-16 h-16 object-contain border border-[#E5DEC9] bg-[#FAF8F3] p-1"
            />
          ) : null}
          {isAdmin && (
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] cursor-pointer hover:bg-[#F3EFE5]">
              <Camera className="w-3.5 h-3.5 text-[#A67C2E]" />
              <span>{settings.logoUrl ? 'Replace Shop Logo' : 'Upload Shop Logo (opt.)'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => handleLogoUpload(e.target.files?.[0])}
              />
            </label>
          )}
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Shop name *</label>
            <input
              type="text"
              required
              disabled={!isAdmin}
              value={settings.shopName}
              onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Tagline</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.tagline}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Showroom address</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Primary phone</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.phone}
              onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Secondary / WhatsApp phone</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.secondaryPhone}
              onChange={(e) => setSettings({ ...settings, secondaryPhone: e.target.value })}
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Email</label>
            <input
              type="email"
              disabled={!isAdmin}
              value={settings.email}
              onChange={(e) => setSettings({ ...settings, email: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">GSTIN (optional)</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.gstin}
              onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
              placeholder="e.g. 27AABCU9603R1ZM"
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Shop opening hours</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.openingHours}
              onChange={(e) => setSettings({ ...settings, openingHours: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Invoice footer thank-you message</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.thankYouMessage}
              onChange={(e) => setSettings({ ...settings, thankYouMessage: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-[#E5DEC9] space-y-3">
          <h3 className="text-sm font-semibold text-[#111110]">
            Default E-Bill &amp; Congratulations Message Template
          </h3>
          <p className="text-xs text-[#78716C]">
            Placeholders: <span className="num">{'{customerName}'}</span>,{' '}
            <span className="num">{'{shopName}'}</span>,{' '}
            <span className="num">{'{metalSummary}'}</span>,{' '}
            <span className="num">{'{invoiceNumber}'}</span>,{' '}
            <span className="num">{'{grandTotal}'}</span>,{' '}
            <span className="num">{'{invoiceLink}'}</span>
          </p>
          <textarea
            rows={7}
            disabled={!isAdmin}
            value={settings.congratulationsTemplate}
            onChange={(e) => setSettings({ ...settings, congratulationsTemplate: e.target.value })}
            className="w-full px-3 py-2 text-xs font-sans bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
          />
        </div>

        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingShop}
              className="px-5 py-2.5 text-xs font-medium bg-[#111110] text-white hover:bg-[#2A2823] disabled:opacity-50"
            >
              {savingShop ? 'Saving…' : 'Save Shop Profile'}
            </button>
          </div>
        )}
      </form>

      {/* Billing Rules */}
      <form onSubmit={handleSaveBilling} className="bg-white border border-[#E5DEC9] p-6 space-y-5">
        <div className="pb-3 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            Billing &amp; Tax Rules
          </h2>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Invoice prefix</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.invoicePrefix}
              onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Next invoice number</label>
            <input
              type="number"
              min="1"
              disabled={!isAdmin}
              value={settings.nextInvoiceSequence}
              onChange={(e) =>
                setSettings({ ...settings, nextInvoiceSequence: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Default GST (%)</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="28"
              disabled={!isAdmin}
              value={settings.defaultGstPercent}
              onChange={(e) =>
                setSettings({ ...settings, defaultGstPercent: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Default Gold making</label>
            <div className="flex">
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!isAdmin}
                value={settings.defaultGoldMakingValue}
                onChange={(e) =>
                  setSettings({ ...settings, defaultGoldMakingValue: Number(e.target.value) })
                }
                className="w-full min-w-0 px-2.5 py-2 text-sm num bg-[#FAF8F3] border border-r-0 border-[#E5DEC9]"
              />
              <select
                disabled={!isAdmin}
                value={settings.defaultGoldMakingType}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    defaultGoldMakingType: e.target.value as MakingChargeType,
                  })
                }
                className="px-2 py-2 text-xs bg-[#F3EFE5] border border-[#E5DEC9]"
              >
                <option value="percentage">%</option>
                <option value="per_gram">₹/g</option>
                <option value="fixed">₹</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Default Silver making</label>
            <div className="flex">
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!isAdmin}
                value={settings.defaultSilverMakingValue}
                onChange={(e) =>
                  setSettings({ ...settings, defaultSilverMakingValue: Number(e.target.value) })
                }
                className="w-full min-w-0 px-2.5 py-2 text-sm num bg-[#FAF8F3] border border-r-0 border-[#E5DEC9]"
              />
              <select
                disabled={!isAdmin}
                value={settings.defaultSilverMakingType}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    defaultSilverMakingType: e.target.value as MakingChargeType,
                  })
                }
                className="px-2 py-2 text-xs bg-[#F3EFE5] border border-[#E5DEC9]"
              >
                <option value="percentage">%</option>
                <option value="per_gram">₹/g</option>
                <option value="fixed">₹</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Default Wastage</label>
            <div className="flex">
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!isAdmin}
                value={settings.defaultWastageValue}
                onChange={(e) =>
                  setSettings({ ...settings, defaultWastageValue: Number(e.target.value) })
                }
                className="w-full min-w-0 px-2.5 py-2 text-sm num bg-[#FAF8F3] border border-r-0 border-[#E5DEC9]"
              />
              <select
                disabled={!isAdmin}
                value={settings.defaultWastageType}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    defaultWastageType: e.target.value as WastageChargeType,
                  })
                }
                className="px-2 py-2 text-xs bg-[#F3EFE5] border border-[#E5DEC9]"
              >
                <option value="percentage">%</option>
                <option value="weight">g</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <label className="inline-flex items-center gap-2 text-xs text-[#57534E]">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={settings.roundOffEnabled}
              onChange={(e) => setSettings({ ...settings, roundOffEnabled: e.target.checked })}
              className="accent-[#A67C2E]"
            />
            <span>Round invoice grand total to nearest ₹1</span>
          </label>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#57534E]">Default payment method:</span>
            <select
              disabled={!isAdmin}
              value={settings.defaultPaymentMethod}
              onChange={(e) =>
                setSettings({ ...settings, defaultPaymentMethod: e.target.value as PaymentMethod })
              }
              className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E5DEC9]"
            >
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </div>
        </div>

        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingBilling}
              className="px-5 py-2.5 text-xs font-medium bg-[#111110] text-white hover:bg-[#2A2823] disabled:opacity-50"
            >
              {savingBilling ? 'Saving…' : 'Save Billing Rules'}
            </button>
          </div>
        )}
      </form>

      {/* Server Environment & External Service Configuration Status (Read-only, never stores secrets in UI) */}
      <section className="bg-white border border-[#E5DEC9] p-6 space-y-4">
        <div className="pb-3 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            Database &amp; External Integrations
          </h2>
          <p className="text-xs text-[#57534E] mt-1">
            All credentials are read strictly from server environment variables (never entered or exposed in the browser). Add them in Settings → Secrets or your server <span className="num">.env</span> file.
          </p>
        </div>

        <dl className="divide-y divide-[#F0EAE0] text-xs">
          <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <dt className="font-semibold text-[#111110]">MongoDB Atlas (Mongoose)</dt>
              <dd className="text-[#57534E] mt-0.5">{dbMode?.message}</dd>
              <dd className="num text-[11px] text-[#78716C] mt-0.5">Env: MONGODB_URI</dd>
            </div>
            <span
              className={`font-medium whitespace-nowrap ${
                dbMode?.engine === 'mongodb' ? 'text-[#15803D]' : 'text-[#B45309]'
              }`}
            >
              {dbMode?.engine === 'mongodb' ? 'Connected' : 'Local Fallback'}
            </span>
          </div>

          <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <dt className="font-semibold text-[#111110]">JWT Signing Secret</dt>
              <dd className="text-[#57534E] mt-0.5">
                {jwtConfigured
                  ? 'Persistent JWT_SECRET configured.'
                  : 'Using ephemeral per-boot random secret. Set JWT_SECRET in production.'}
              </dd>
              <dd className="num text-[11px] text-[#78716C] mt-0.5">Env: JWT_SECRET</dd>
            </div>
            <span
              className={`font-medium whitespace-nowrap ${
                jwtConfigured ? 'text-[#15803D]' : 'text-[#B45309]'
              }`}
            >
              {jwtConfigured ? 'Configured' : 'Ephemeral'}
            </span>
          </div>

          {integrations &&
            [
              { title: 'Cloudinary Image Storage', item: integrations.cloudinary },
              { title: 'External Gold & Silver Rate API', item: integrations.metalRateApi },
              { title: 'WhatsApp Business Cloud API', item: integrations.whatsapp },
              { title: 'SMS Provider (Twilio)', item: integrations.sms },
            ].map(({ title, item }) => (
              <div
                key={title}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <dt className="font-semibold text-[#111110]">{title}</dt>
                  <dd className="text-[#57534E] mt-0.5">{item.label}</dd>
                  <dd className="num text-[11px] text-[#78716C] mt-0.5">
                    Env: {item.requiredEnv.join(', ')}
                  </dd>
                </div>
                <span
                  className={`font-medium whitespace-nowrap ${
                    item.configured ? 'text-[#15803D]' : 'text-[#B45309]'
                  }`}
                >
                  {item.configured ? 'Configured' : 'Setup required'}
                </span>
              </div>
            ))}
        </dl>
      </section>

      {/* Demo Data Controls */}
      {isAdmin && (
        <section className="bg-white border border-[#E5DEC9] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              Sample Demo Data
            </h2>
            <p className="text-xs text-[#57534E] mt-1">
              Populate or cleanly remove labelled sample customers, catalogue items, manual rates, and demo invoices without touching real records.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={demoBusy}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3] disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5 text-[#A67C2E]" />
              <span>Load Demo Data</span>
            </button>
            <button
              type="button"
              disabled={demoBusy}
              onClick={() => setClearDemoConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove Demo Data</span>
            </button>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={clearDemoConfirm}
        title="Remove Sample Demo Data"
        message="This removes only records tagged as demo samples. All real customers, rates, products, and finalized invoices you created will remain untouched."
        confirmLabel="Remove Demo Records"
        destructive
        loading={demoBusy}
        onConfirm={handleClearDemo}
        onCancel={() => setClearDemoConfirm(false)}
      />
    </div>
  );
}
