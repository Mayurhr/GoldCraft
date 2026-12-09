import React, { useCallback, useEffect, useState } from 'react';
import { Camera, Database, KeyRound, Trash2, Volume2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, uploadJewelleryImage } from '../services/api';
import type {
  IntegrationStatuses,
  MakingChargeType,
  PaymentMethod,
  RoundingMode,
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

  // Admin account security form
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileUsername, setProfileUsername] = useState(user?.username || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  // Live Kannada voice preview state
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState('');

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

  useEffect(() => {
    if (user) {
      setProfileName(user.name || '');
      setProfileUsername(user.username || '');
      setProfilePhone(user.phone || '');
    }
  }, [user]);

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
          upiId: settings.upiId || '',
          upiPayeeName: settings.upiPayeeName || '',
          metalRateProvider: settings.metalRateProvider || 'manual',
          metalRateApiEndpoint: settings.metalRateApiEndpoint || '',
          whatsappProvider: settings.whatsappProvider || 'meta_cloud',
          congratulationsTemplate: settings.congratulationsTemplate,
          smsSenderId: settings.smsSenderId,
          whatsappTemplateName: settings.whatsappTemplateName,
          aiCallEnabled: Boolean(settings.aiCallEnabled),
          aiCallDelayMinutes: Number(settings.aiCallDelayMinutes) || 15,
          aiCallLanguage: settings.aiCallLanguage || 'kn-IN',
          aiCallVoiceName: settings.aiCallVoiceName || 'Kore',
          aiCallScript: settings.aiCallScript || '',
          aiCallWindowStartHour: Number(settings.aiCallWindowStartHour) || 9,
          aiCallWindowEndHour: Number(settings.aiCallWindowEndHour) || 20,
          notifyOnPurchase: Boolean(settings.notifyOnPurchase),
        },
      });
      setSettings(res.settings);
      await refreshStatus();
      toast.success('Shop, UPI, Rate API, WhatsApp & Kannada AI settings saved.');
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
          defaultGstEnabled: settings.defaultGstEnabled ?? true,
          defaultGstPercent: Number(settings.defaultGstPercent),
          defaultGoldMakingType: settings.defaultGoldMakingType,
          defaultGoldMakingValue: Number(settings.defaultGoldMakingValue),
          defaultSilverMakingType: settings.defaultSilverMakingType,
          defaultSilverMakingValue: Number(settings.defaultSilverMakingValue),
          defaultWastageType: settings.defaultWastageType,
          defaultWastageValue: Number(settings.defaultWastageValue),
          defaultDiscount: Number(settings.defaultDiscount || 0),
          defaultRoundingMode: settings.defaultRoundingMode || 'nearest_1',
          roundOffEnabled: settings.roundOffEnabled,
          defaultPaymentMethod: settings.defaultPaymentMethod,
        },
      });
      setSettings(res.settings);
      toast.success('Billing, GST & rounding defaults updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save billing settings.');
    } finally {
      setSavingBilling(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest('/auth/profile', {
        method: 'PUT',
        body: {
          name: profileName.trim(),
          username: profileUsername.trim(),
          phone: profilePhone.trim(),
        },
      });
      toast.success('Admin username & profile updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPw(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: curPw, newPassword: newPw },
      });
      toast.success('Password updated successfully.');
      setCurPw('');
      setNewPw('');
    } catch (err: any) {
      toast.error(err?.message || 'Could not change password.');
    } finally {
      setSavingPw(false);
    }
  };

  const handlePreviewKannadaVoice = async () => {
    if (!settings) return;
    setPreviewBusy(true);
    setPreviewError('');
    try {
      const sampleScript = (settings.aiCallScript || '')
        .replaceAll('{customer_name}', 'ರಮೇಶ್')
        .replaceAll('{shop_name}', settings.shopName || 'Shri Sidhi Vinayaka')
        .replaceAll('{jewellery_item}', 'ಗೋಲ್ಡ್ ನೆಕ್ಲೇಸ್');

      const res = await apiRequest<{ audioBase64: string; mimeType: string; model: string }>(
        '/voice-calls/preview',
        {
          method: 'POST',
          body: {
            text: sampleScript,
            language: settings.aiCallLanguage || 'kn-IN',
            voiceName: settings.aiCallVoiceName || 'Kore',
          },
        }
      );
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
      const bin = atob(res.audioBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: res.mimeType || 'audio/wav' });
      setPreviewAudioUrl(URL.createObjectURL(blob));
      toast.success('Kannada AI voice synthesized using Gemini TTS.');
    } catch (err: any) {
      setPreviewError(err?.message || 'Unable to preview voice.');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleLogoUpload = async (file?: File | null) => {
    if (!file || !settings) return;
    try {
      const res = await uploadJewelleryImage(file);
      setSettings({ ...settings, logoUrl: res.url });
      toast.success('Logo uploaded — click Save Settings below to apply.');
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
          Admin &amp; Shop Settings
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Manage shop details, UPI QR merchant settings, live rate feeds, GST &amp; rounding rules, WhatsApp templates, Kannada AI voice calls, and admin credentials.
          {!isAdmin && ' (Read-only — only Admin can modify shop settings.)'}
        </p>
      </div>

      {/* 1. Shop Information, UPI QR, Live Rate Feed, WhatsApp & Kannada AI Voice */}
      <form onSubmit={handleSaveShop} className="bg-white border border-[#E5DEC9] p-6 space-y-6">
        <div className="pb-3 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            1. Shop Profile &amp; UPI QR Payment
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
              placeholder="e.g. 29AABCS1234F1Z5"
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Shop UPI ID (for QR Code billing)</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.upiId || ''}
              onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
              placeholder="e.g. shrisidhivinayaka@okicici"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">UPI Payee Display Name</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={settings.upiPayeeName || ''}
              onChange={(e) => setSettings({ ...settings, upiPayeeName: e.target.value })}
              placeholder="Shri Sidhi Vinayaka"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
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

        {/* Live Gold & Silver Rate API */}
        <div className="pt-5 border-t border-[#E5DEC9] space-y-3">
          <h3 className="font-display text-xl font-semibold text-[#111110]">
            Gold &amp; Silver Rate API Configuration
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Rate Source Provider</label>
              <select
                disabled={!isAdmin}
                value={settings.metalRateProvider || 'manual'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    metalRateProvider: e.target.value as ShopSettings['metalRateProvider'],
                  })
                }
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="manual">Manual Shop Entry Only</option>
                <option value="goldapi">GoldAPI.io (XAU / XAG in INR)</option>
                <option value="metalpriceapi">MetalpriceAPI (INR Rates)</option>
                <option value="custom">Custom HTTPS JSON Endpoint</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Endpoint URL override (HTTPS, optional)
              </label>
              <input
                type="url"
                disabled={!isAdmin}
                value={settings.metalRateApiEndpoint || ''}
                onChange={(e) => setSettings({ ...settings, metalRateApiEndpoint: e.target.value })}
                placeholder="https://www.goldapi.io/api/XAU/INR"
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>
          <p className="text-[11px] text-[#78716C]">
            API key is read strictly from server environment variable <span className="num">METAL_RATE_API_KEY</span>.
          </p>
        </div>

        {/* WhatsApp Delivery & Template */}
        <div className="pt-5 border-t border-[#E5DEC9] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-display text-xl font-semibold text-[#111110]">
              WhatsApp Digital Invoice &amp; Message Template
            </h3>
            <select
              disabled={!isAdmin}
              value={settings.whatsappProvider || 'meta_cloud'}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsappProvider: e.target.value as 'meta_cloud' | 'twilio_whatsapp',
                })
              }
              className="px-3 py-1.5 text-xs bg-[#FAF8F3] border border-[#E5DEC9]"
            >
              <option value="meta_cloud">Meta WhatsApp Cloud API</option>
              <option value="twilio_whatsapp">Twilio WhatsApp</option>
            </select>
          </div>
          <p className="text-xs text-[#78716C]">
            Supported placeholders: <span className="num">{'{customer_name}'}</span>,{' '}
            <span className="num">{'{shop_name}'}</span>,{' '}
            <span className="num">{'{bill_amount}'}</span>,{' '}
            <span className="num">{'{invoice_link}'}</span>,{' '}
            <span className="num">{'{invoice_number}'}</span>
          </p>
          <textarea
            rows={6}
            disabled={!isAdmin}
            value={settings.congratulationsTemplate}
            onChange={(e) => setSettings({ ...settings, congratulationsTemplate: e.target.value })}
            className="w-full px-3 py-2 text-xs font-sans bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
          />
        </div>

        {/* Kannada AI Voice Follow-up Agent */}
        <div className="pt-5 border-t border-[#E5DEC9] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#111110]">
                Kannada AI Follow-up Voice Agent
              </h3>
              <p className="text-xs text-[#57534E]">
                Automatically calls consented customers in Kannada after purchase to thank them and verify experience.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111110] cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={Boolean(settings.aiCallEnabled)}
                onChange={(e) => setSettings({ ...settings, aiCallEnabled: e.target.checked })}
                className="accent-[#A67C2E]"
              />
              <span>Enable Post-Purchase AI Calls</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Delay (minutes)</label>
              <input
                type="number"
                min="1"
                max="180"
                disabled={!isAdmin}
                value={settings.aiCallDelayMinutes ?? 15}
                onChange={(e) =>
                  setSettings({ ...settings, aiCallDelayMinutes: Number(e.target.value) || 15 })
                }
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Language</label>
              <select
                disabled={!isAdmin}
                value={settings.aiCallLanguage || 'kn-IN'}
                onChange={(e) => setSettings({ ...settings, aiCallLanguage: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="kn-IN">Kannada (kn-IN)</option>
                <option value="en-IN">English India (en-IN)</option>
                <option value="hi-IN">Hindi (hi-IN)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Gemini AI Voice</label>
              <select
                disabled={!isAdmin}
                value={settings.aiCallVoiceName || 'Kore'}
                onChange={(e) => setSettings({ ...settings, aiCallVoiceName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="Kore">Kore (Warm Female)</option>
                <option value="Aoede">Aoede (Expressive Female)</option>
                <option value="Puck">Puck (Clear Male)</option>
                <option value="Charon">Charon (Deep Male)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">IST Calling Hours</label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="6"
                  max="21"
                  disabled={!isAdmin}
                  value={settings.aiCallWindowStartHour ?? 9}
                  onChange={(e) =>
                    setSettings({ ...settings, aiCallWindowStartHour: Number(e.target.value) })
                  }
                  className="w-full px-2 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
                <span className="text-xs text-[#78716C]">–</span>
                <input
                  type="number"
                  min="8"
                  max="23"
                  disabled={!isAdmin}
                  value={settings.aiCallWindowEndHour ?? 20}
                  onChange={(e) =>
                    setSettings({ ...settings, aiCallWindowEndHour: Number(e.target.value) })
                  }
                  className="w-full px-2 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-medium">
                Kannada Greeting &amp; Thank-You Script (placeholders: {'{customer_name}'},{' '}
                {'{shop_name}'}, {'{jewellery_item}'})
              </label>
              <button
                type="button"
                disabled={previewBusy}
                onClick={handlePreviewKannadaVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-[#111110] text-[#D4AF5A] hover:bg-[#2A2823] disabled:opacity-50"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{previewBusy ? 'Synthesizing…' : 'Preview Kannada Voice'}</span>
              </button>
            </div>
            <textarea
              rows={3}
              disabled={!isAdmin}
              value={settings.aiCallScript || ''}
              onChange={(e) => setSettings({ ...settings, aiCallScript: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] disabled:opacity-65"
            />
            {previewError && (
              <p className="text-xs text-[#B91C1C] mt-1.5">{previewError}</p>
            )}
            {previewAudioUrl && (
              <div className="mt-2 p-2.5 bg-[#FAF8F3] border border-[#E5DEC9]">
                <audio controls src={previewAudioUrl} className="w-full h-9" />
              </div>
            )}
          </div>
        </div>

        {isAdmin && (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingShop}
              className="px-5 py-2.5 text-xs font-medium bg-[#111110] text-white hover:bg-[#2A2823] disabled:opacity-50"
            >
              {savingShop ? 'Saving…' : 'Save Shop & Communication Settings'}
            </button>
          </div>
        )}
      </form>

      {/* 2. Billing, GST, Discount & Rounding Rules */}
      <form onSubmit={handleSaveBilling} className="bg-white border border-[#E5DEC9] p-6 space-y-5">
        <div className="pb-3 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            2. Billing, Tax &amp; Rounding Defaults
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

          <div>
            <label className="block text-xs font-medium mb-1">Default rounding rule</label>
            <select
              disabled={!isAdmin}
              value={settings.defaultRoundingMode || 'nearest_1'}
              onChange={(e) =>
                setSettings({ ...settings, defaultRoundingMode: e.target.value as RoundingMode })
              }
              className="w-full px-2.5 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9]"
            >
              <option value="none">None (Exact paise)</option>
              <option value="nearest_1">Nearest ₹1</option>
              <option value="down_10">Round down to ₹10</option>
              <option value="down_100">Round down to ₹100</option>
              <option value="down_1000">Round down to ₹1,000</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Default discount (₹)</label>
            <input
              type="number"
              min="0"
              step="1"
              disabled={!isAdmin}
              value={settings.defaultDiscount ?? 0}
              onChange={(e) =>
                setSettings({ ...settings, defaultDiscount: Number(e.target.value) || 0 })
              }
              className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Default payment method</label>
            <select
              disabled={!isAdmin}
              value={settings.defaultPaymentMethod}
              onChange={(e) =>
                setSettings({ ...settings, defaultPaymentMethod: e.target.value as PaymentMethod })
              }
              className="w-full px-2.5 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="qr_code">QR Code (UPI)</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#57534E]">
          <input
            type="checkbox"
            disabled={!isAdmin}
            checked={settings.defaultGstEnabled ?? true}
            onChange={(e) => setSettings({ ...settings, defaultGstEnabled: e.target.checked })}
            className="accent-[#A67C2E]"
          />
          <span>Apply GST by default on new bills (staff can still toggle per bill)</span>
        </label>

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

      {/* 3. Admin Account Security */}
      <section className="bg-white border border-[#E5DEC9] p-6 space-y-5">
        <div className="pb-3 border-b border-[#E5DEC9] flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#A67C2E]" />
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            3. Admin Login Username &amp; Password
          </h2>
        </div>
        <div className="grid md:grid-cols-2 gap-6">
          <form onSubmit={handleSaveAccount} className="space-y-3">
            <p className="text-xs font-semibold text-[#111110]">Update Login Username &amp; Profile</p>
            <div>
              <label className="block text-xs text-[#57534E] mb-1">Username *</label>
              <input
                type="text"
                required
                minLength={3}
                value={profileUsername}
                onChange={(e) => setProfileUsername(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] mb-1">Display Name *</label>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] mb-1">Phone</label>
              <input
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {savingProfile ? 'Saving…' : 'Update Username & Profile'}
            </button>
          </form>

          <form onSubmit={handleChangePassword} className="space-y-3">
            <p className="text-xs font-semibold text-[#111110]">Change Account Password</p>
            <div>
              <label className="block text-xs text-[#57534E] mb-1">Current Password *</label>
              <input
                type="password"
                required
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] mb-1">New Password (min 8 chars) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <button
              type="submit"
              disabled={savingPw}
              className="px-4 py-2 text-xs font-medium bg-[#A67C2E] text-white hover:bg-[#8C6621] disabled:opacity-50"
            >
              {savingPw ? 'Updating…' : 'Change Password'}
            </button>
          </form>
        </div>
      </section>

      {/* 4. Server Environment & External Service Configuration Status */}
      <section className="bg-white border border-[#E5DEC9] p-6 space-y-4">
        <div className="pb-3 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            4. Database &amp; Server Secret Status
          </h2>
          <p className="text-xs text-[#57534E] mt-1">
            All API keys are read strictly from server environment variables (never stored or exposed in browser state).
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
              { title: 'WhatsApp Business / Twilio', item: integrations.whatsapp },
              { title: 'SMS Provider (Twilio)', item: integrations.sms },
              integrations.geminiTts
                ? { title: 'Gemini Kannada AI Speech (TTS)', item: integrations.geminiTts }
                : null,
              integrations.twilioVoice
                ? { title: 'Twilio Programmable Voice Calls', item: integrations.twilioVoice }
                : null,
            ]
              .filter(Boolean)
              .map((row) => {
                const { title, item } = row!;
                return (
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
                );
              })}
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
