import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface IntegrationStatus {
  cloudinary: { configured: boolean; label: string; requiredEnv: string[] };
  metalRateApi: { configured: boolean; label: string; requiredEnv: string[] };
  whatsapp: { configured: boolean; label: string; requiredEnv: string[] };
  sms: { configured: boolean; label: string; requiredEnv: string[] };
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
  const whatsappConfigured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
  const smsConfigured = Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER
  );

  return {
    cloudinary: {
      configured: cloudinaryConfigured,
      label: cloudinaryConfigured
        ? 'Connected to Cloudinary'
        : 'Setup required — storing uploads locally in /uploads/',
      requiredEnv: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
    },
    metalRateApi: {
      configured: metalRateConfigured,
      label: metalRateConfigured
        ? 'External rate feed configured'
        : 'Not configured — using manual shop rate entry',
      requiredEnv: ['METAL_RATE_API_URL', 'METAL_RATE_API_KEY'],
    },
    whatsapp: {
      configured: whatsappConfigured,
      label: whatsappConfigured
        ? 'WhatsApp Business Cloud API configured'
        : 'Setup required — delivery will fail until credentials are added',
      requiredEnv: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
    },
    sms: {
      configured: smsConfigured,
      label: smsConfigured
        ? 'Twilio SMS provider configured'
        : 'Setup required — delivery will fail until credentials are added',
      requiredEnv: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'],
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
 * Honestly dispatches a WhatsApp Business Cloud API message ONLY when configured.
 * Never fabricates a "sent" result if credentials are missing or API returns error.
 */
export async function dispatchWhatsAppMessage(params: {
  phone: string;
  body: string;
}): Promise<{ ok: boolean; providerName: string; providerMessageId?: string; error?: string }> {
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
    return {
      ok: true,
      providerName: 'whatsapp_cloud_api',
      providerMessageId: data?.messages?.[0]?.id || '',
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

/**
 * Attempts to fetch live metal rates from a configured external API URL (server env only — never user-supplied URLs to prevent SSRF).
 */
export async function fetchExternalMetalRates(): Promise<{
  ok: boolean;
  rates?: { metalType: 'gold' | 'silver'; purity: string; ratePerGram: number }[];
  sourceLabel?: string;
  error?: string;
}> {
  const apiUrl = (process.env.METAL_RATE_API_URL || '').trim();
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
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'METAL_RATE_API_URL must use HTTPS.' };
    }
    const resp = await fetch(parsed.toString(), {
      headers: { 'x-access-token': apiKey, Authorization: `Bearer ${apiKey}` },
    });
    if (!resp.ok) {
      return { ok: false, error: `External rate API returned HTTP ${resp.status}.` };
    }
    const json = (await resp.json()) as any;
    // Support standard GoldAPI / Metalprice style payloads returning gram rates in INR
    const g24 = Number(json?.price_gram_24k || json?.gold_24k_inr || 0);
    const s999 = Number(json?.silver_gram_999 || json?.silver_999_inr || 0);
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
      return { ok: false, error: 'External API response did not include recognized INR per-gram rate fields.' };
    }
    return { ok: true, rates: results, sourceLabel: `External API (${parsed.hostname})` };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Unable to reach external rate provider.' };
  }
}
