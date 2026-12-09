import { db } from '../config/database.ts';
import {
  generateAndSaveCallAudio,
  isGeminiTtsConfigured,
  placeTwilioVoiceCall,
} from './voiceCallService.ts';

let workerTimer: NodeJS.Timeout | null = null;
let processing = false;

export function getPublicBaseUrl(): string {
  return (process.env.APP_URL || '').trim().replace(/\/$/, '');
}

/**
 * Checks whether current IST hour is inside the shop's permitted calling hours (e.g. 9 AM - 8 PM IST).
 */
function isWithinCallingHours(startHour: number, endHour: number): boolean {
  const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const hour = nowIst.getHours();
  return hour >= startHour && hour < endHour;
}

function nextWindowStartDate(startHour: number): Date {
  const now = new Date();
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const ist = new Date(istString);
  const diffMs = ist.getTime() - now.getTime();
  const nextIst = new Date(ist);
  if (ist.getHours() >= startHour) {
    nextIst.setDate(nextIst.getDate() + 1);
  }
  nextIst.setHours(startHour, 5, 0, 0);
  return new Date(nextIst.getTime() - diffMs);
}

/**
 * Schedules a post-purchase Kannada AI follow-up call if enabled, consented, and not duplicated.
 */
export async function scheduleFollowUpCallForBill(params: {
  bill: any;
  customer: any;
  items: any[];
  createdBy: string;
}): Promise<{ scheduled: boolean; reason?: string; call?: any }> {
  const settings = await db.getSettings();
  if (!settings.aiCallEnabled) {
    return { scheduled: false, reason: 'Automatic AI follow-up calls are disabled in Shop Settings.' };
  }

  if (params.customer.callConsent === false) {
    return { scheduled: false, reason: 'Customer has opted out of phone calls.' };
  }

  // Prevent duplicate calls for the same invoice
  const existingForBill = await db.findOne('scheduledCalls', { billId: params.bill.id });
  if (existingForBill) {
    return { scheduled: false, reason: 'Follow-up call already scheduled for this invoice.' };
  }

  // Respect per-customer daily calling limit (max 1 automated follow-up call in 24 hours)
  const customerCalls = await db.findWhere('scheduledCalls', { customerId: params.customer.id });
  const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
  const recentActive = customerCalls.find(
    (c) =>
      c.status !== 'cancelled' &&
      c.status !== 'failed' &&
      new Date(c.scheduledFor).getTime() > twentyFourHoursAgo
  );
  if (recentActive) {
    return {
      scheduled: false,
      reason: 'Customer already has a follow-up call within the last 24 hours (calling limit applied).',
    };
  }

  const delayMinutes = Math.max(1, Math.min(180, Number(settings.aiCallDelayMinutes) || 15));
  let targetTime = new Date(Date.now() + delayMinutes * 60 * 1000);

  const startHour = Number(settings.aiCallWindowStartHour ?? 9);
  const endHour = Number(settings.aiCallWindowEndHour ?? 20);
  const istHourAtTarget = new Date(
    targetTime.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })
  ).getHours();
  if (istHourAtTarget < startHour || istHourAtTarget >= endHour) {
    targetTime = nextWindowStartDate(startHour);
  }

  const jewellerySummary = params.items
    .map((i) => `${i.itemName} (${i.metalType} ${i.purity}, ${Number(i.netMetalWeight).toFixed(2)}g)`)
    .join(', ');

  const scriptTemplate =
    settings.aiCallScript ||
    'ನಮಸ್ಕಾರ! ಶ್ರೀ ಸಿದ್ಧಿ ವಿನಾಯಕ ಜ್ಯುವೆಲ್ಲರ್ಸ್‌ನಿಂದ ಮಾತನಾಡುತ್ತಿದ್ದೇವೆ. ನಮ್ಮ ಅಂಗಡಿಯಲ್ಲಿ ಚಿನ್ನಾಭರಣ ಖರೀದಿಸಿದ್ದಕ್ಕಾಗಿ ನಿಮಗೆ ಹೃತ್ಪೂರ್ವಕ ಧನ್ಯವಾದಗಳು. ನೀವು ಖರೀದಿಸಿದ ಆಭರಣ ನಿಮಗೆ ಇಷ್ಟವಾಗುತ್ತದೆ ಎಂದು ಭಾವಿಸುತ್ತೇವೆ. ಮತ್ತೊಮ್ಮೆ ನಮ್ಮ ಅಂಗಡಿಗೆ ಭೇಟಿ ನೀಡಿ. ಧನ್ಯವಾದಗಳು! ಶುಭ ದಿನ.';

  const scriptText = scriptTemplate
    .replaceAll('{customer_name}', params.customer.name || '')
    .replaceAll('{shop_name}', settings.shopName || 'Shri Sidhi Vinayaka')
    .replaceAll('{invoice_number}', params.bill.invoiceNumber || '')
    .replaceAll('{jewellery_summary}', jewellerySummary);

  const call = await db.create('scheduledCalls', {
    customerId: params.customer.id,
    customerName: params.customer.name,
    phone: params.customer.phone,
    billId: params.bill.id,
    invoiceNumber: params.bill.invoiceNumber,
    jewellerySummary,
    language: settings.aiCallLanguage || 'kn-IN',
    scriptText,
    voiceName: settings.aiCallVoiceName || 'Kore',
    scheduledFor: targetTime.toISOString(),
    status: 'scheduled',
    providerName: 'twilio_voice',
    providerCallSid: '',
    audioPath: '',
    errorMessage: '',
    durationSeconds: 0,
    calledAt: null,
    completedAt: null,
    createdBy: params.createdBy,
    isDemo: false,
  });

  await db.create('notifications', {
    customerId: params.customer.id,
    customerName: params.customer.name,
    billId: params.bill.id,
    invoiceNumber: params.bill.invoiceNumber,
    jewellerySummary,
    billAmount: params.bill.grandTotal,
    channel: 'voice_call',
    phone: params.customer.phone,
    messageType: 'followup_call',
    messageBody: scriptText,
    status: 'pending',
    providerName: 'twilio_voice',
    providerMessageId: '',
    errorMessage: `Scheduled for ${targetTime.toLocaleString('en-IN')}`,
    sentAt: null,
    retryCount: 0,
    createdBy: params.createdBy,
  });

  return { scheduled: true, call };
}

export async function executeScheduledCall(callId: string): Promise<{ ok: boolean; call: any; error?: string }> {
  const call = await db.findById('scheduledCalls', callId);
  if (!call) {
    return { ok: false, call: null, error: 'Scheduled call record not found.' };
  }

  const customer = await db.findById('customers', call.customerId);
  if (customer && customer.callConsent === false) {
    const cancelled = await db.updateById('scheduledCalls', call.id, {
      status: 'cancelled',
      errorMessage: 'Cancelled because customer opted out of phone calls.',
    });
    return { ok: false, call: cancelled, error: 'Customer opted out of phone calls.' };
  }

  // Synthesize natural Kannada audio WAV via Gemini TTS if configured
  let audioPath = call.audioPath || '';
  if (!audioPath && isGeminiTtsConfigured()) {
    try {
      audioPath = await generateAndSaveCallAudio({
        callId: call.id,
        scriptText: call.scriptText,
        language: call.language || 'kn-IN',
        voiceName: call.voiceName || 'Kore',
      });
    } catch (ttsErr: any) {
      // Log TTS failure clearly, continue if Twilio <Say> fallback can still attempt or fail below
      await db.logAudit({
        action: 'KANNADA_TTS_WARNING',
        entityType: 'scheduledCall',
        entityId: call.id,
        details: ttsErr?.message || 'Gemini TTS failed',
      });
    }
  }

  const baseUrl = getPublicBaseUrl();
  const twimlUrl = `${baseUrl}/api/v1/webhooks/twilio/twiml/${encodeURIComponent(call.id)}`;
  const statusCallbackUrl = `${baseUrl}/api/v1/webhooks/twilio/status/${encodeURIComponent(call.id)}`;

  const dispatch = await placeTwilioVoiceCall({
    toPhone: call.phone,
    twimlUrl,
    statusCallbackUrl,
  });

  const nowIso = new Date().toISOString();
  if (!dispatch.ok) {
    const updated = await db.updateById('scheduledCalls', call.id, {
      status: 'failed',
      audioPath,
      calledAt: nowIso,
      errorMessage: dispatch.error || 'Voice call failed.',
    });
    await syncVoiceNotificationStatus(call.billId, 'failed', dispatch.error || 'Voice call failed.');
    return { ok: false, call: updated, error: dispatch.error };
  }

  const updated = await db.updateById('scheduledCalls', call.id, {
    status: 'in_progress',
    audioPath,
    providerCallSid: dispatch.callSid || '',
    calledAt: nowIso,
    errorMessage: '',
  });
  await syncVoiceNotificationStatus(call.billId, 'sent', '', dispatch.callSid);
  return { ok: true, call: updated };
}

export async function syncVoiceNotificationStatus(
  billId: string,
  status: 'sent' | 'delivered' | 'failed' | 'pending',
  errorMessage = '',
  providerMessageId = ''
) {
  const existing = await db.findWhere('notifications', { billId, channel: 'voice_call' });
  const latest = existing[existing.length - 1];
  if (latest) {
    await db.updateById('notifications', latest.id, {
      status,
      errorMessage,
      providerMessageId: providerMessageId || latest.providerMessageId,
      sentAt: status === 'sent' || status === 'delivered' ? latest.sentAt || new Date().toISOString() : latest.sentAt,
    });
  }
}

export function startBackgroundCallWorker() {
  if (workerTimer) return;
  workerTimer = setInterval(async () => {
    if (processing) return;
    processing = true;
    try {
      const settings = await db.getSettings();
      if (!settings.aiCallEnabled) return;

      const startHour = Number(settings.aiCallWindowStartHour ?? 9);
      const endHour = Number(settings.aiCallWindowEndHour ?? 20);
      if (!isWithinCallingHours(startHour, endHour)) return;

      const due = await db.findWhere('scheduledCalls', { status: 'scheduled' });
      const nowMs = Date.now();
      for (const call of due) {
        if (new Date(call.scheduledFor).getTime() <= nowMs) {
          await executeScheduledCall(call.id);
        }
      }
    } catch (err) {
      console.error('[GoldCraft Call Scheduler] Tick error:', err);
    } finally {
      processing = false;
    }
  }, 20000);
}
