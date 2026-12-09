import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';
import QRCode from 'qrcode';
import { isGeminiTtsConfigured, isTwilioVoiceConfigured } from './voiceCallService.ts';

export interface IntegrationStatus {
  cloudinary: { configured: boolean; label: string; requiredEnv: string[] };
  metalRateApi: { configured: boolean; label: string; requiredEnv: string[] };
  whatsapp: { configured: boolean; label: string; requiredEnv: string[] };
  sms: { configured: boolean; label: string; requiredEnv: string[] };
  geminiTts: { configured: boolean; label: string; requiredEnv: string[] };
  twilioVoice: { configured: boolean; label: string; requiredEnv: string[] };
}

export function getIntegrationStatuses(): IntegrationStatus {
  const cloudinaryConfigured = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
  const metalRateConfigured = Boolean(
    process.env.METAL_RATE_API_URL && process.env.METAL_RATE_API_KEY
  );
  const metaWhatsappConfigured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
  const twilioWhatsappConfigured = Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_WHATSAPP_FROM
  );
  const whatsappConfigured = metaWhatsappConfigured || twilioWhatsappConfigured;
  const smsConfigured = Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER
  );
  const geminiTtsConfigured = isGeminiTtsConfigured();
  const twilioVoiceConfigured = isTwilioVoiceConfigured();

  return {
    cloudinary: {
      configured: cloudinaryConfigured,
      label: cloudinaryConfigured
        ? 'Connected to Cloudinary'
        : 'Local fallback — storing uploads in /uploads/',
      requiredEnv: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
    },
    metalRateApi: {
      configured: metalRateConfigured,
      label: metalRateConfigured
        ? 'Live metal rate API key configured'
        : 'Not configured — using manual shop rate entry',
      requiredEnv: ['METAL_RATE_API_URL', 'METAL_RATE_API_KEY'],
    },
    whatsapp: {
      configured: whatsappConfigured,
      label: metaWhatsappConfigured
        ? 'WhatsApp Business Cloud API configured'
        : twilioWhatsappConfigured
          ? 'Twilio WhatsApp configured'
          : 'Setup required — add WhatsApp credentials in server secrets',
      requiredEnv: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
    },
    sms: {
      configured: smsConfigured,
      label: smsConfigured
        ? 'Twilio SMS provider configured'
        : 'Setup required — add Twilio SMS credentials in server secrets',
      requiredEnv: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'],
    },
    geminiTts: {
      configured: geminiTtsConfigured,
      label: geminiTtsConfigured
        ? 'Gemini Kannada Voice synthesis ready'
        : 'Setup required — add GEMINI_API_KEY for Kannada speech synthesis',
      requiredEnv: ['GEMINI_API_KEY'],
    },
    twilioVoice: {
      configured: twilioVoiceConfigured,
      label: twilioVoiceConfigured
        ? 'Twilio Programmable Voice configured'
        : 'Setup required — add Twilio Voice credentials & APP_URL',
      requiredEnv: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_VOICE_FROM_NUMBER', 'APP_URL'],
    },
  };
}

function normalizeIndianPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  if (raw.trim().startsWith('+')) return `+${digits}`;
  return digits ? `+${digits}` : '';
}

/**
 * Generates an NPCI-compliant UPI deep link for a bill amount.
 */
export function buildUpiIntentUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  invoiceNumber: string;
}): string {
  const pa = String(params.upiId || '').trim();
  if (!pa) return '';
  const pn = String(params.payeeName || 'Shri Sidhi Vinayaka').trim();
  const am = Math.max(0.01, Number(params.amount || 0)).toFixed(2);
  const tn = `Invoice ${params.invoiceNumber}`;
  const query = new URLSearchParams({
    pa,
    pn,
    am,
    cu: 'INR',
    tn,
  });
  return `upi://pay?${query.toString()}`;
}

export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  if (!upiUri) return '';
  return QRCode.toDataURL(upiUri, {
    width: 280,
    margin: 2,
    color: {
      dark: '#111110',
      light: '#FFFFFF',
    },
  });
}

/**
 * Uploads an image buffer to Cloudinary if configured, otherwise stores safely in /uploads/.
 */
export async function storeJewelleryImage(file: {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}): Promise<{ url: string; storage: 'cloudinary' | 'local' }> {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if (cloudName && apiKey && apiSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'goldcraft/jewellery';
    const sigPayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(sigPayload).digest('hex');

    const form = new FormData();
    const base64 = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    form.append('file', base64);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('folder', folder);
    form.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;
    const resp = await fetch(endpoint, { method: 'POST', body: form });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Cloudinary upload failed (${resp.status}): ${errText.slice(0, 180)}`);
    }
    const json = (await resp.json()) as { secure_url?: string };
    if (!json.secure_url) {
      throw new Error('Cloudinary did not return a secure image URL.');
    }
    return { url: json.secure_url, storage: 'cloudinary' };
  }

  // Local safe storage fallback with strict extension allowlist and random filename
  const extMap: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
  };
  const ext = extMap[file.mimetype] || '.jpg';
  const uploadDir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const safeName = `gc_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
  const targetPath = path.resolve(uploadDir, safeName);
  if (!targetPath.startsWith(uploadDir + path.sep)) {
    throw new Error('Invalid upload destination path.');
  }
  fs.writeFileSync(targetPath, file.buffer);
  return { url: `/uploads/${safeName}`, storage: 'local' };
}

/**
 * Honestly dispatches a WhatsApp message using Meta Cloud API or Twilio WhatsApp ONLY when configured.
 * Never fabricates a "sent" result if credentials are missing or API returns error.
 */
export async function dispatchWhatsAppMessage(params: {
  phone: string;
  body: string;
  provider?: 'meta_cloud' | 'twilio_whatsapp';
  pdfUrl?: string;
  invoiceNumber?: string;
}): Promise<{ ok: boolean; providerName: string; providerMessageId?: string; error?: string }> {
  const preferred = params.provider || 'meta_cloud';
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioWaFrom = (process.env.TWILIO_WHATSAPP_FROM || '').trim();

  if (preferred === 'twilio_whatsapp') {
    if (!twilioSid || !twilioToken || !twilioWaFrom) {
      return {
        ok: false,
        providerName: 'twilio_whatsapp',
        error:
          'Twilio WhatsApp credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM) are not configured on the server.',
      };
    }
    const toE164 = normalizeIndianPhone(params.phone);
    if (!toE164 || toE164.length < 11) {
      return { ok: false, providerName: 'twilio_whatsapp', error: 'Invalid recipient phone number.' };
    }
    const to = toE164.startsWith('whatsapp:') ? toE164 : `whatsapp:${toE164}`;
    const from = twilioWaFrom.startsWith('whatsapp:') ? twilioWaFrom : `whatsapp:${twilioWaFrom}`;
    try {
      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`;
      const payload = new URLSearchParams({ To: to, From: from, Body: params.body });
      if (params.pdfUrl && params.pdfUrl.startsWith('https://')) {
        payload.append('MediaUrl', params.pdfUrl);
      }
      const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: payload.toString(),
      });
      const data = (await resp.json()) as any;
      if (!resp.ok) {
        return {
          ok: false,
          providerName: 'twilio_whatsapp',
          error: data?.message || `Twilio WhatsApp error (${resp.status})`,
        };
      }
      return { ok: true, providerName: 'twilio_whatsapp', providerMessageId: data?.sid || '' };
    } catch (err: any) {
      return {
        ok: false,
        providerName: 'twilio_whatsapp',
        error: err?.message || 'Network error contacting Twilio WhatsApp.',
      };
    }
  }

  // Default: Meta WhatsApp Business Cloud API
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const version = (process.env.WHATSAPP_API_VERSION || 'v20.0').trim();

  if (!token || !phoneNumberId) {
    return {
      ok: false,
      providerName: 'whatsapp_cloud_api',
      error:
        'WhatsApp Business API credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are not configured on the server. Message was not sent.',
    };
  }

  const to = normalizeIndianPhone(params.phone).replace('+', '');
  if (!to || to.length < 10) {
    return { ok: false, providerName: 'whatsapp_cloud_api', error: 'Invalid recipient phone number.' };
  }

  try {
    const endpoint = `https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(phoneNumberId)}/messages`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { preview_url: true, body: params.body },
      }),
    });
    const data = (await resp.json()) as any;
    if (!resp.ok) {
      return {
        ok: false,
        providerName: 'whatsapp_cloud_api',
        error: data?.error?.message || `WhatsApp API error (${resp.status})`,
      };
    }
    const messageId = data?.messages?.[0]?.id || '';

    // Optionally also attach public HTTPS invoice PDF document when available
    if (params.pdfUrl && params.pdfUrl.startsWith('https://')) {
      await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'document',
          document: {
            link: params.pdfUrl,
            filename: `${params.invoiceNumber || 'Invoice'}.pdf`,
          },
        }),
      }).catch(() => {});
    }

    return {
      ok: true,
      providerName: 'whatsapp_cloud_api',
      providerMessageId: messageId,
    };
  } catch (err: any) {
    return {
      ok: false,
      providerName: 'whatsapp_cloud_api',
      error: err?.message || 'Network error while contacting WhatsApp Business API.',
    };
  }
}

/**
 * Honestly dispatches a Twilio SMS message ONLY when configured.
 * Never fabricates a "sent" result if credentials are missing or API returns error.
 */
export async function dispatchSmsMessage(params: {
  phone: string;
  body: string;
}): Promise<{ ok: boolean; providerName: string; providerMessageId?: string; error?: string }> {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (process.env.TWILIO_FROM_NUMBER || '').trim();

  if (!sid || !token || !from) {
    return {
      ok: false,
      providerName: 'twilio_sms',
      error:
        'SMS provider credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER) are not configured on the server. SMS was not sent.',
    };
  }

  const to = normalizeIndianPhone(params.phone);
  if (!to || to.length < 11) {
    return { ok: false, providerName: 'twilio_sms', error: 'Invalid recipient phone number.' };
  }

  try {
    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
    const body = new URLSearchParams({ To: to, From: from, Body: params.body });
    const basicAuth = Buffer.from(`${sid}:${token}`).toString('base64');
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const data = (await resp.json()) as any;
    if (!resp.ok) {
      return {
        ok: false,
        providerName: 'twilio_sms',
        error: data?.message || `Twilio API error (${resp.status})`,
      };
    }
    return {
      ok: true,
      providerName: 'twilio_sms',
      providerMessageId: data?.sid || '',
    };
  } catch (err: any) {
    return {
      ok: false,
      providerName: 'twilio_sms',
      error: err?.message || 'Network error while contacting SMS provider.',
    };
  }
}

function isDisallowedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  const ipVer = net.isIP(host);
  if (ipVer === 4) {
    const parts = host.split('.').map(Number);
    if (
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168)
    ) {
      return true;
    }
  }
  if (ipVer === 6 && (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80'))) {
    return true;
  }
  return false;
}

/**
 * Fetches live gold & silver rates from a configured external API URL (GoldAPI, MetalpriceAPI, or custom HTTPS endpoint).
 * Strict SSRF guard: HTTPS only, non-private hostnames only, and API key kept strictly in process.env.
 */
export async function fetchExternalMetalRates(endpointOverride?: string): Promise<{
  ok: boolean;
  rates?: { metalType: 'gold' | 'silver'; purity: string; ratePerGram: number }[];
  sourceLabel?: string;
  error?: string;
}> {
  const apiUrl = (endpointOverride || process.env.METAL_RATE_API_URL || '').trim();
  const apiKey = (process.env.METAL_RATE_API_KEY || '').trim();
  if (!apiUrl || !apiKey) {
    return {
      ok: false,
      error:
        'External metal rate API is not configured. Set METAL_RATE_API_URL and METAL_RATE_API_KEY in server environment secrets, or enter shop rates manually.',
    };
  }

  try {
    const parsed = new URL(apiUrl);
    if (parsed.protocol !== 'https:' || isDisallowedHostname(parsed.hostname)) {
      return { ok: false, error: 'Metal rate API URL must be a valid public HTTPS endpoint.' };
    }

    const resp = await fetch(parsed.toString(), {
      headers: {
        'x-access-token': apiKey,
        Authorization: `Bearer ${apiKey}`,
      },
    });
    if (!resp.ok) {
      return { ok: false, error: `External rate API returned HTTP ${resp.status}.` };
    }
    const json = (await resp.json()) as any;

    const TROY_OZ_TO_GRAMS = 31.1034768;
    let g24 = Number(json?.price_gram_24k || json?.gold_24k_inr || 0);
    let s999 = Number(json?.silver_gram_999 || json?.silver_999_inr || 0);

    // Support GoldAPI single metal response (e.g. XAU/INR returning `price` per troy oz)
    if (g24 === 0 && json?.metal === 'XAU' && Number(json?.price) > 0) {
      g24 = Number(json.price) / TROY_OZ_TO_GRAMS;
    }
    if (s999 === 0 && json?.metal === 'XAG' && Number(json?.price) > 0) {
      s999 = Number(json.price) / TROY_OZ_TO_GRAMS;
    }

    // Support MetalpriceAPI format (e.g. base=INR with rates.XAU / rates.XAG or INRXAU / INRXAG)
    if (g24 === 0 && json?.rates) {
      if (Number(json.rates.INRXAU) > 0) {
        g24 = Number(json.rates.INRXAU) / TROY_OZ_TO_GRAMS;
      } else if (Number(json.rates.XAU) > 0 && Number(json.rates.XAU) < 1) {
        g24 = (1 / Number(json.rates.XAU)) / TROY_OZ_TO_GRAMS;
      }
      if (Number(json.rates.INRXAG) > 0) {
        s999 = Number(json.rates.INRXAG) / TROY_OZ_TO_GRAMS;
      } else if (Number(json.rates.XAG) > 0 && Number(json.rates.XAG) < 1) {
        s999 = (1 / Number(json.rates.XAG)) / TROY_OZ_TO_GRAMS;
      }
    }

    const results: { metalType: 'gold' | 'silver'; purity: string; ratePerGram: number }[] = [];
    if (g24 > 0) {
      results.push(
        { metalType: 'gold', purity: '24K', ratePerGram: Number(g24.toFixed(2)) },
        { metalType: 'gold', purity: '22K', ratePerGram: Number((json?.price_gram_22k || g24 * 0.916).toFixed(2)) },
        { metalType: 'gold', purity: '20K', ratePerGram: Number((json?.price_gram_20k || g24 * 0.833).toFixed(2)) },
        { metalType: 'gold', purity: '18K', ratePerGram: Number((json?.price_gram_18k || g24 * 0.75).toFixed(2)) }
      );
    }
    if (s999 > 0) {
      results.push(
        { metalType: 'silver', purity: '999', ratePerGram: Number(s999.toFixed(2)) },
        { metalType: 'silver', purity: '925', ratePerGram: Number((s999 * 0.925).toFixed(2)) }
      );
    }
    if (results.length === 0) {
      return {
        ok: false,
        error: 'External API response did not include recognized INR gold/silver rate fields.',
      };
    }
    return { ok: true, rates: results, sourceLabel: `External API (${parsed.hostname})` };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Unable to reach external rate provider.' };
  }
}
