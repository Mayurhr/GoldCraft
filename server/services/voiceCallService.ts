import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// Dedicated v1beta client for Gemini 3.8 TTS as required by @google/genai >= 3.0.0
const ttsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const TTS_DIR = path.resolve(process.cwd(), 'uploads', 'tts');

export function isGeminiTtsConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

export function isTwilioVoiceConfigured(): boolean {
  return Boolean(
    (process.env.TWILIO_ACCOUNT_SID || '').trim() &&
      (process.env.TWILIO_AUTH_TOKEN || '').trim() &&
      ((process.env.TWILIO_VOICE_FROM_NUMBER || '').trim() ||
        (process.env.TWILIO_FROM_NUMBER || '').trim())
  );
}

/**
 * Generates natural spoken Kannada (or configured language) WAV audio using Gemini 3.8 Flash Lite TTS.
 * Returns a Buffer containing a complete 24kHz mono 16-bit WAV file.
 */
export async function synthesizeVoiceWav(params: {
  text: string;
  language?: string;
  voiceName?: string;
}): Promise<{ wavBuffer: Buffer; model: string }> {
  if (!ttsAi) {
    throw new Error(
      'GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY to synthesize natural Kannada speech.'
    );
  }

  const language = params.language || 'kn-IN';
  const voiceName = params.voiceName || 'Kore';
  const styleHint =
    language.startsWith('kn')
      ? 'Warm, natural, polite native Kannada speaker representing a traditional Indian family jewellery showroom. Clear pronunciation, unhurried welcoming tone.'
      : language.startsWith('hi')
        ? 'Warm, polite native Hindi speaker from an Indian fine jewellery store.'
        : 'Warm, polite Indian English speaker from a heritage jewellery showroom.';

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: params.text,
            speechMetadata: {
              style: styleHint,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Speech synthesis returned empty audio data.');
  }

  return {
    wavBuffer: Buffer.from(base64Audio, 'base64'),
    model: 'gemini-3.8-flash-lite-tts',
  };
}

/**
 * Generates and persists a WAV file for a specific scheduled call ID, returning its public path.
 */
export async function generateAndSaveCallAudio(params: {
  callId: string;
  scriptText: string;
  language: string;
  voiceName: string;
}): Promise<string> {
  const { wavBuffer } = await synthesizeVoiceWav({
    text: params.scriptText,
    language: params.language,
    voiceName: params.voiceName,
  });

  if (!fs.existsSync(TTS_DIR)) {
    fs.mkdirSync(TTS_DIR, { recursive: true });
  }
  const safeId = params.callId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `call_${safeId}_${crypto.randomBytes(4).toString('hex')}.wav`;
  const target = path.resolve(TTS_DIR, filename);
  if (!target.startsWith(TTS_DIR + path.sep)) {
    throw new Error('Invalid audio storage path.');
  }
  fs.writeFileSync(target, wavBuffer);
  return `/uploads/tts/${filename}`;
}

export function normalizeIndianPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  if (String(raw || '').trim().startsWith('+')) return `+${digits}`;
  return digits ? `+${digits}` : '';
}

export function escapeXml(unsafe: string): string {
  return String(unsafe || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Initiates a real outbound phone call via Twilio Programmable Voice REST API.
 * Never fabricates call completion; returns error if credentials are missing or public callback URL is unavailable.
 */
export async function placeTwilioVoiceCall(params: {
  toPhone: string;
  twimlUrl: string;
  statusCallbackUrl: string;
}): Promise<{ ok: boolean; callSid?: string; error?: string }> {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (
    process.env.TWILIO_VOICE_FROM_NUMBER ||
    process.env.TWILIO_FROM_NUMBER ||
    ''
  ).trim();

  if (!sid || !token || !from) {
    return {
      ok: false,
      error:
        'Twilio Voice credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VOICE_FROM_NUMBER) are not configured on the server.',
    };
  }

  const to = normalizeIndianPhone(params.toPhone);
  if (!to || to.length < 11) {
    return { ok: false, error: 'Invalid customer phone number for voice call.' };
  }

  if (!params.twimlUrl.startsWith('https://')) {
    return {
      ok: false,
      error:
        'APP_URL must be a publicly reachable HTTPS URL so Twilio can fetch the Kannada TwiML audio webhook.',
    };
  }

  try {
    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`;
    const body = new URLSearchParams({
      To: to,
      From: from,
      Url: params.twimlUrl,
      Method: 'GET',
      StatusCallback: params.statusCallbackUrl,
      StatusCallbackMethod: 'POST',
      Timeout: '25',
    });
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
        error: data?.message || `Twilio Voice API error (${resp.status})`,
      };
    }
    return { ok: true, callSid: data?.sid || '' };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error placing Twilio voice call.' };
  }
}
