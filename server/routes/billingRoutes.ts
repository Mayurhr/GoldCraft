import crypto from 'crypto';
import net from 'net';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../config/database.ts';
import { isJwtSecretConfigured, requireAuth, requireRole } from '../middleware/auth.ts';
import { calculateBillServerSide, roundMoney, roundWeight } from '../services/calculationService.ts';
import {
  buildUpiIntentUri,
  dispatchSmsMessage,
  dispatchWhatsAppMessage,
  generateUpiQrDataUrl,
  getIntegrationStatuses,
} from '../services/integrationService.ts';
import { generateInvoicePdfBuffer, generateSalesReportPdfBuffer } from '../services/pdfService.ts';
import {
  executeScheduledCall,
  getPublicBaseUrl,
  scheduleFollowUpCallForBill,
  syncVoiceNotificationStatus,
} from '../services/schedulerService.ts';
import { escapeXml, synthesizeVoiceWav } from '../services/voiceCallService.ts';
import { computeProductStatus } from './coreRoutes.ts';

const router = Router();

const publicInvoiceLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many invoice requests. Please try again shortly.' },
});

const safeImageUrl = z
  .string()
  .trim()
  .refine(
    (v) =>
      v === '' ||
      v.startsWith('/uploads/') ||
      v.startsWith('/src/assets/images/') ||
      v.startsWith('https://') ||
      v.startsWith('http://'),
    'Invalid image URL scheme'
  );

function isSafeHttpsUrl(val: string): boolean {
  if (!val) return true;
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    if (h === 'localhost' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal')) {
      return false;
    }
    if (net.isIP(h) === 4) {
      const p = h.split('.').map(Number);
      if (
        p[0] === 10 ||
        p[0] === 127 ||
        (p[0] === 169 && p[1] === 254) ||
        (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
        (p[0] === 192 && p[1] === 168)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

const billItemInputSchema = z.object({
  productId: z.string().nullable().optional(),
  isCustom: z.boolean().optional().default(false),
  deductInventory: z.boolean().optional().default(false),
  quantity: z.coerce.number().int().min(1).max(1000).default(1),
  itemName: z.string().trim().min(1, 'Item name is required').max(140),
  category: z.string().trim().min(1, 'Category is required').max(80),
  metalType: z.enum(['gold', 'silver']),
  purity: z.string().trim().min(1, 'Purity is required').max(24),
  grossWeight: z.coerce.number().positive('Gross weight must be > 0').max(100000),
  stoneWeight: z.coerce.number().min(0).max(100000).default(0),
  ratePerGram: z.coerce.number().positive('Metal rate per gram must be > 0').max(1000000),
  makingChargeType: z.enum(['per_gram', 'percentage', 'fixed']).default('percentage'),
  makingChargeInput: z.coerce.number().min(0).default(0),
  wastageType: z.enum(['percentage', 'weight']).default('percentage'),
  wastageInput: z.coerce.number().min(0).default(0),
  stoneCharge: z.coerce.number().min(0).default(0),
  discount: z.coerce.number().min(0).default(0),
  imageUrl: safeImageUrl.optional().default(''),
  remarks: z.string().trim().max(300).optional().default(''),
});

const roundingModeSchema = z.enum(['none', 'nearest_1', 'down_10', 'down_100', 'down_1000']);
const paymentMethodSchema = z.enum(['cash', 'upi', 'qr_code', 'card', 'bank_transfer']);

const calculateSchema = z.object({
  items: z.array(billItemInputSchema).min(1),
  billDiscount: z.coerce.number().min(0).optional().default(0),
  gstEnabled: z.boolean().optional(),
  gstPercent: z.coerce.number().min(0).max(28).optional(),
  roundingMode: roundingModeSchema.optional(),
  roundOffEnabled: z.boolean().optional(),
  amountPaid: z.coerce.number().min(0).optional().default(0),
});

const createBillSchema = z.object({
  customerId: z.string().optional(),
  customer: z
    .object({
      name: z.string().trim().min(2).max(100),
      phone: z.string().trim().min(10).max(20),
      email: z.string().trim().email().or(z.literal('')).optional().default(''),
      address: z.string().trim().max(300).optional().default(''),
      smsConsent: z.boolean().optional().default(true),
      whatsappConsent: z.boolean().optional().default(true),
      callConsent: z.boolean().optional().default(true),
      preferredLanguage: z.string().trim().max(16).optional().default('kn-IN'),
    })
    .optional(),
  items: z.array(billItemInputSchema).min(1, 'Add at least one jewellery item to the bill'),
  billDiscount: z.coerce.number().min(0).optional().default(0),
  gstEnabled: z.boolean().optional(),
  gstPercent: z.coerce.number().min(0).max(28).optional(),
  roundingMode: roundingModeSchema.optional(),
  roundOffEnabled: z.boolean().optional(),
  amountPaid: z.coerce.number().min(0).default(0),
  paymentMethod: paymentMethodSchema.default('cash'),
  confirmPaymentImmediately: z.boolean().optional(),
  transactionReference: z.string().trim().max(100).optional().default(''),
  remarks: z.string().trim().max(500).optional().default(''),
  billDate: z.string().optional(),
  sendWhatsappOnFinalize: z.boolean().optional().default(false),
});

function buildInvoiceUrl(req: any, token: string): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (configured && configured.startsWith('http')) {
    return `${configured}/invoice/${token}`;
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}/invoice/${token}`;
}

function buildPublicPdfUrl(req: any, token: string): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (configured && configured.startsWith('http')) {
    return `${configured}/api/v1/public/invoices/${token}/pdf`;
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}/api/v1/public/invoices/${token}/pdf`;
}

function formatCongratsMessage(
  template: string,
  params: {
    customerName: string;
    shopName: string;
    metalSummary: string;
    invoiceNumber: string;
    grandTotalNumber: string;
    grandTotalFormatted: string;
    invoiceLink: string;
  }
): string {
  return template
    .replaceAll('{customer_name}', params.customerName)
    .replaceAll('{customerName}', params.customerName)
    .replaceAll('{shop_name}', params.shopName)
    .replaceAll('{shopName}', params.shopName)
    .replaceAll('{metalSummary}', params.metalSummary)
    .replaceAll('{invoice_number}', params.invoiceNumber)
    .replaceAll('{invoiceNumber}', params.invoiceNumber)
    .replaceAll('{bill_amount}', params.grandTotalNumber)
    .replaceAll('{grandTotal}', params.grandTotalFormatted)
    .replaceAll('{invoice_link}', params.invoiceLink)
    .replaceAll('{invoiceLink}', params.invoiceLink);
}

function escapeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// ─── BILLING CALCULATION & FINALIZATION ───────────────────────────────────────
router.post('/bills/calculate', requireAuth, async (req, res) => {
  const parsed = calculateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid calculation input.' });
  }
  for (const item of parsed.data.items) {
    if (item.stoneWeight > item.grossWeight) {
      return res.status(400).json({ error: `Stone weight exceeds gross weight on "${item.itemName}".` });
    }
  }
  const settings = await db.getSettings();
  const summary = calculateBillServerSide({
    items: parsed.data.items,
    billDiscount: parsed.data.billDiscount,
    gstEnabled: parsed.data.gstEnabled ?? settings.defaultGstEnabled ?? true,
    gstPercent: parsed.data.gstPercent ?? settings.defaultGstPercent ?? 3,
    roundingMode:
      parsed.data.roundingMode ??
      (settings.defaultRoundingMode as any) ??
      (parsed.data.roundOffEnabled === false ? 'none' : 'nearest_1'),
    roundOffEnabled: parsed.data.roundOffEnabled,
    amountPaid: parsed.data.amountPaid,
  });
  res.json({ calculation: summary });
});

router.post('/bills', requireAuth, async (req, res) => {
  try {
    const parsed = createBillSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bill payload.' });
    }
    const d = parsed.data;

    for (const item of d.items) {
      if (item.stoneWeight > item.grossWeight) {
        return res.status(400).json({ error: `Stone weight exceeds gross weight for "${item.itemName}".` });
      }
    }

    // 1. Resolve or create customer
    let customer: any = null;
    if (d.customerId) {
      customer = await db.findById('customers', d.customerId);
    }
    if (!customer && d.customer) {
      const digits = d.customer.phone.replace(/\D/g, '').slice(-10);
      const allCust = await db.findAll('customers');
      customer = allCust.find((c) => String(c.phone || '').replace(/\D/g, '').slice(-10) === digits) || null;
      if (!customer) {
        customer = await db.create('customers', {
          name: d.customer.name,
          phone: d.customer.phone,
          email: d.customer.email || '',
          address: d.customer.address || '',
          notes: '',
          smsConsent: d.customer.smsConsent ?? true,
          whatsappConsent: d.customer.whatsappConsent ?? true,
          callConsent: d.customer.callConsent ?? true,
          preferredLanguage: d.customer.preferredLanguage || 'kn-IN',
          isDemo: false,
        });
      }
    }
    if (!customer) {
      return res.status(400).json({ error: 'Please select an existing customer or enter new customer details.' });
    }

    // 2. Verify stock availability BEFORE creating invoice for inventoried items
    const deductions: { product: any; qty: number }[] = [];
    for (const item of d.items) {
      if (item.productId && (!item.isCustom || item.deductInventory)) {
        const product = await db.findById('products', item.productId);
        if (!product) {
          return res.status(404).json({ error: `Linked inventory item for "${item.itemName}" was not found.` });
        }
        const needQty = Math.max(1, item.quantity || 1);
        const alreadyQueued = deductions
          .filter((x) => x.product.id === product.id)
          .reduce((s, x) => s + x.qty, 0);
        if (Number(product.stockQuantity) < alreadyQueued + needQty) {
          return res.status(400).json({
            error: `Insufficient stock for "${product.productName}". Available: ${product.stockQuantity}.`,
          });
        }
        deductions.push({ product, qty: needQty });
      }
    }

    // 3. Recompute ALL totals authoritatively on the backend
    const settings = await db.getSettings();
    const gstEnabled = d.gstEnabled ?? settings.defaultGstEnabled ?? true;
    const gstPercent = d.gstPercent ?? settings.defaultGstPercent ?? 3;
    const roundingMode =
      d.roundingMode ??
      (settings.defaultRoundingMode as any) ??
      (d.roundOffEnabled === false ? 'none' : 'nearest_1');

    // Never auto-confirm QR Code payments unless explicit confirmPaymentImmediately=true
    const isPendingQrFlow =
      (d.paymentMethod === 'qr_code' || (d.paymentMethod === 'upi' && d.confirmPaymentImmediately === false)) &&
      d.confirmPaymentImmediately !== true;

    const intendedAmount = roundMoney(Number(d.amountPaid || 0));
    const confirmedPaidAtCreation = isPendingQrFlow ? 0 : intendedAmount;

    const calc = calculateBillServerSide({
      items: d.items,
      billDiscount: d.billDiscount,
      gstEnabled,
      gstPercent,
      roundingMode,
      roundOffEnabled: d.roundOffEnabled,
      amountPaid: confirmedPaidAtCreation,
    });

    const invoiceNumber = await db.allocateInvoiceNumber();
    const publicToken = crypto.randomBytes(24).toString('base64url');
    const billDateObj = d.billDate ? new Date(d.billDate) : new Date();
    const billDate = Number.isNaN(billDateObj.getTime())
      ? new Date().toISOString()
      : billDateObj.toISOString();

    const qrPayAmount = intendedAmount > 0 ? Math.min(intendedAmount, calc.grandTotal) : calc.grandTotal;
    const upiPaymentLink =
      settings.upiId && (d.paymentMethod === 'qr_code' || d.paymentMethod === 'upi')
        ? buildUpiIntentUri({
            upiId: settings.upiId,
            payeeName: settings.upiPayeeName || settings.shopName || 'Shri Sidhi Vinayaka',
            amount: qrPayAmount,
            invoiceNumber,
          })
        : '';

    const finalPaymentStatus = isPendingQrFlow ? 'pending' : calc.paymentStatus;

    const bill = await db.create('bills', {
      invoiceNumber,
      publicToken,
      customerId: customer.id,
      customerSnapshot: {
        name: customer.name,
        phone: customer.phone,
        email: customer.email || '',
        address: customer.address || '',
      },
      billDate,
      subtotal: calc.subtotal,
      discount: calc.discount,
      taxableAmount: calc.taxableAmount,
      gstEnabled: calc.gstEnabled,
      gstPercent: calc.gstPercent,
      cgstAmount: calc.cgstAmount,
      sgstAmount: calc.sgstAmount,
      taxAmount: calc.taxAmount,
      roundingMode: calc.roundingMode,
      roundOff: calc.roundOff,
      grandTotal: calc.grandTotal,
      amountPaid: calc.amountPaid,
      balanceAmount: calc.balanceAmount,
      paymentMethod: d.paymentMethod,
      paymentStatus: finalPaymentStatus,
      upiPaymentLink,
      status: 'finalized',
      remarks: d.remarks || '',
      shopDetailsSnapshot: {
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
        upiPayeeName: settings.upiPayeeName || settings.shopName,
      },
      billingRulesSnapshot: {
        gstEnabled: calc.gstEnabled,
        gstPercent: calc.gstPercent,
        roundingMode: calc.roundingMode,
      },
      createdBy: req.user!.id,
      createdByName: req.user!.name,
      isDemo: false,
    });

    const createdItems: any[] = [];
    for (const item of calc.items) {
      createdItems.push(await db.create('billItems', { billId: bill.id, ...item }));
    }

    // 4. Deduct inventory safely and record InventoryLogs
    for (const { product, qty } of deductions) {
      const fresh = await db.findById('products', product.id);
      if (!fresh) continue;
      const prevQty = Number(fresh.stockQuantity || 0);
      const nextQty = Math.max(0, prevQty - qty);
      const nextSold = Number(fresh.soldQuantity || 0) + qty;
      const status = computeProductStatus(nextQty, Number(fresh.lowStockThreshold ?? 2));
      await db.updateById('products', fresh.id, {
        stockQuantity: nextQty,
        soldQuantity: nextSold,
        status,
      });
      await db.create('inventoryLogs', {
        productId: fresh.id,
        productName: fresh.productName,
        metalType: fresh.metalType,
        changeType: 'sale',
        quantityDelta: -qty,
        weightDelta: roundWeight(-Number(fresh.netMetalWeight || 0) * qty),
        previousQty: prevQty,
        newQty: nextQty,
        reference: invoiceNumber,
        reason: `Sold on invoice ${invoiceNumber}`,
        createdBy: req.user!.name,
      });
    }

    // 5. Record payment entry (pending for unverified QR / confirmed when explicitly received)
    let payment: any = null;
    if (isPendingQrFlow && qrPayAmount > 0) {
      payment = await db.create('payments', {
        billId: bill.id,
        invoiceNumber,
        customerId: customer.id,
        customerName: customer.name,
        amount: qrPayAmount,
        paymentType: qrPayAmount >= calc.grandTotal ? 'full' : 'partial',
        paymentMethod: d.paymentMethod,
        status: 'pending',
        transactionReference: d.transactionReference || '',
        upiUri: upiPaymentLink,
        notes: 'Awaiting QR / UPI payment confirmation',
        paymentDate: billDate,
        receivedBy: req.user!.id,
        receivedByName: req.user!.name,
        confirmedBy: '',
        confirmedAt: null,
        isDemo: false,
      });
    } else if (calc.amountPaid > 0) {
      payment = await db.create('payments', {
        billId: bill.id,
        invoiceNumber,
        customerId: customer.id,
        customerName: customer.name,
        amount: calc.amountPaid,
        paymentType: calc.balanceAmount === 0 ? 'full' : 'partial',
        paymentMethod: d.paymentMethod,
        status: 'confirmed',
        transactionReference: d.transactionReference || '',
        upiUri: upiPaymentLink,
        notes: 'Payment confirmed at billing',
        paymentDate: billDate,
        receivedBy: req.user!.id,
        receivedByName: req.user!.name,
        confirmedBy: req.user!.name,
        confirmedAt: billDate,
        isDemo: false,
      });
    }

    const upiQrDataUrl = upiPaymentLink ? await generateUpiQrDataUrl(upiPaymentLink) : '';
    const publicInvoiceUrl = buildInvoiceUrl(req, publicToken);

    // 6. Schedule post-purchase Kannada AI follow-up call if enabled & consented
    const callScheduleResult = await scheduleFollowUpCallForBill({
      bill,
      customer,
      items: createdItems,
      createdBy: req.user!.name,
    });

    // 7. Optional automatic WhatsApp dispatch upon billing (strictly honest provider status)
    let whatsappNotification: any = null;
    if (d.sendWhatsappOnFinalize && customer.whatsappConsent !== false) {
      const metals = Array.from(new Set(createdItems.map((i) => i.metalType)));
      const metalSummary =
        metals.length === 2 ? 'gold and silver' : metals[0] === 'silver' ? 'silver' : 'gold';
      const jewellerySummary = createdItems
        .map((i) => `${i.itemName} (${i.metalType} ${i.purity}, ${Number(i.netMetalWeight).toFixed(2)}g)`)
        .join(', ');
      const messageBody = formatCongratsMessage(settings.congratulationsTemplate || '', {
        customerName: customer.name,
        shopName: settings.shopName || 'Shri Sidhi Vinayaka',
        metalSummary,
        invoiceNumber,
        grandTotalNumber: Number(calc.grandTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        grandTotalFormatted: `₹${Number(calc.grandTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
        invoiceLink: publicInvoiceUrl,
      });
      const dispatch = await dispatchWhatsAppMessage({
        phone: customer.phone,
        body: messageBody,
        provider: settings.whatsappProvider || 'meta_cloud',
        pdfUrl: buildPublicPdfUrl(req, publicToken),
        invoiceNumber,
      });
      whatsappNotification = await db.create('notifications', {
        customerId: customer.id,
        customerName: customer.name,
        billId: bill.id,
        invoiceNumber,
        jewellerySummary,
        billAmount: calc.grandTotal,
        channel: 'whatsapp',
        phone: customer.phone,
        messageType: 'ebill',
        messageBody,
        status: dispatch.ok ? 'sent' : 'failed',
        providerName: dispatch.providerName,
        providerMessageId: dispatch.providerMessageId || '',
        errorMessage: dispatch.error || '',
        sentAt: dispatch.ok ? new Date().toISOString() : null,
        retryCount: 0,
        createdBy: req.user!.name,
      });
    }

    await db.logAudit({
      action: 'BILL_FINALIZED',
      entityType: 'bill',
      entityId: bill.id,
      userId: req.user!.id,
      userName: req.user!.name,
      details: `Finalized ${invoiceNumber} for ${customer.name} — Total ₹${calc.grandTotal} (${finalPaymentStatus})`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      bill,
      items: createdItems,
      payment,
      upiPaymentLink,
      upiQrDataUrl,
      publicInvoiceUrl,
      callSchedule: callScheduleResult,
      whatsappNotification,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to finalize bill.' });
  }
});

router.get('/bills', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const paymentStatus = String(req.query.paymentStatus || '').trim();
  const status = String(req.query.status || '').trim();
  const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : null;
  const endDate = req.query.endDate ? new Date(String(req.query.endDate)) : null;
  if (endDate && !Number.isNaN(endDate.getTime())) endDate.setHours(23, 59, 59, 999);

  const [bills, allItems] = await Promise.all([db.findAll('bills'), db.findAll('billItems')]);
  const itemCountMap = new Map<string, { count: number; metals: Set<string>; netGrams: number; summary: string[] }>();
  for (const it of allItems) {
    const prev = itemCountMap.get(it.billId) || { count: 0, metals: new Set(), netGrams: 0, summary: [] };
    prev.count += 1;
    prev.metals.add(it.metalType);
    prev.netGrams += Number(it.netMetalWeight || 0);
    prev.summary.push(`${it.itemName}`);
    itemCountMap.set(it.billId, prev);
  }

  let list = bills.map((b) => {
    const meta = itemCountMap.get(b.id);
    return {
      ...b,
      itemCount: meta?.count || 0,
      metals: meta ? Array.from(meta.metals) : [],
      totalNetWeight: roundWeight(meta?.netGrams || 0),
      itemsSummary: meta ? meta.summary.join(', ') : '',
    };
  });

  if (paymentStatus) list = list.filter((b) => b.paymentStatus === paymentStatus);
  if (status) list = list.filter((b) => b.status === status);
  if (startDate && !Number.isNaN(startDate.getTime())) {
    list = list.filter((b) => new Date(b.billDate).getTime() >= startDate.getTime());
  }
  if (endDate && !Number.isNaN(endDate.getTime())) {
    list = list.filter((b) => new Date(b.billDate).getTime() <= endDate.getTime());
  }
  if (q) {
    list = list.filter(
      (b) =>
        String(b.invoiceNumber || '').toLowerCase().includes(q) ||
        String(b.customerSnapshot?.name || '').toLowerCase().includes(q) ||
        String(b.customerSnapshot?.phone || '').toLowerCase().includes(q)
    );
  }

  list.sort((a, b) => new Date(b.billDate).getTime() - new Date(a.billDate).getTime());
  res.json({ bills: list });
});

router.get('/bills/:id', requireAuth, async (req, res) => {
  const bill = await db.findById('bills', String(req.params.id));
  if (!bill) return res.status(404).json({ error: 'Invoice not found.' });
  const [items, payments, notifications, scheduledCalls, settings] = await Promise.all([
    db.findWhere('billItems', { billId: bill.id }),
    db.findWhere('payments', { billId: bill.id }),
    db.findWhere('notifications', { billId: bill.id }),
    db.findWhere('scheduledCalls', { billId: bill.id }),
    db.getSettings(),
  ]);
  payments.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
  notifications.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const metals = Array.from(new Set(items.map((i) => i.metalType)));
  const metalSummary =
    metals.length === 2 ? 'gold and silver' : metals[0] === 'silver' ? 'silver' : 'gold';
  const publicInvoiceUrl = buildInvoiceUrl(req, bill.publicToken);
  const preparedMessage = formatCongratsMessage(settings.congratulationsTemplate || '', {
    customerName: bill.customerSnapshot?.name || 'Customer',
    shopName: bill.shopDetailsSnapshot?.shopName || settings.shopName || 'Shri Sidhi Vinayaka',
    metalSummary,
    invoiceNumber: bill.invoiceNumber,
    grandTotalNumber: Number(bill.grandTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
    grandTotalFormatted: `₹${Number(bill.grandTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
    invoiceLink: publicInvoiceUrl,
  });

  const qrAmount = Number(bill.balanceAmount) > 0 ? Number(bill.balanceAmount) : Number(bill.grandTotal);
  const upiPaymentLink =
    bill.upiPaymentLink ||
    (settings.upiId
      ? buildUpiIntentUri({
          upiId: settings.upiId,
          payeeName: settings.upiPayeeName || settings.shopName || 'Shri Sidhi Vinayaka',
          amount: qrAmount,
          invoiceNumber: bill.invoiceNumber,
        })
      : '');
  const upiQrDataUrl = upiPaymentLink ? await generateUpiQrDataUrl(upiPaymentLink) : '';

  res.json({
    bill,
    items,
    payments,
    notifications,
    scheduledCall: scheduledCalls[0] || null,
    publicInvoiceUrl,
    preparedMessage,
    upiPaymentLink,
    upiQrDataUrl,
  });
});

router.get('/bills/:id/upi-qr', requireAuth, async (req, res) => {
  const bill = await db.findById('bills', String(req.params.id));
  if (!bill) return res.status(404).json({ error: 'Invoice not found.' });
  const settings = await db.getSettings();
  if (!settings.upiId) {
    return res.status(400).json({
      error: 'Shop UPI ID is not configured. Please enter your UPI ID in Admin Settings → Shop & UPI.',
    });
  }
  const amount = Math.max(
    0.01,
    Number(req.query.amount) || Number(bill.balanceAmount) || Number(bill.grandTotal)
  );
  const upiUri = buildUpiIntentUri({
    upiId: settings.upiId,
    payeeName: settings.upiPayeeName || settings.shopName || 'Shri Sidhi Vinayaka',
    amount,
    invoiceNumber: bill.invoiceNumber,
  });
  const qrDataUrl = await generateUpiQrDataUrl(upiUri);
  res.json({ upiUri, qrDataUrl, amount, payeeName: settings.upiPayeeName || settings.shopName });
});

router.get('/bills/:id/pdf', requireAuth, async (req, res) => {
  const bill = await db.findById('bills', String(req.params.id));
  if (!bill) return res.status(404).json({ error: 'Invoice not found.' });
  const [items, payments] = await Promise.all([
    db.findWhere('billItems', { billId: bill.id }),
    db.findWhere('payments', { billId: bill.id }),
  ]);
  const buffer = await generateInvoicePdfBuffer(bill, items, payments);
  const safeFile = String(bill.invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.pdf"`);
  res.send(buffer);
});

router.post('/bills/:id/payments', requireAuth, async (req, res) => {
  const schema = z.object({
    amount: z.coerce.number().positive('Payment amount must be greater than zero'),
    paymentMethod: paymentMethodSchema,
    paymentType: z.enum(['full', 'partial', 'advance']).optional(),
    transactionReference: z.string().trim().max(100).optional().default(''),
    notes: z.string().trim().max(240).optional().default(''),
    paymentDate: z.string().optional(),
    awaitConfirmation: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment input.' });
  }
  const bill = await db.findById('bills', String(req.params.id));
  if (!bill) return res.status(404).json({ error: 'Invoice not found.' });
  if (bill.status === 'cancelled') {
    return res.status(400).json({ error: 'Cannot record payment against a cancelled invoice.' });
  }

  const remaining = roundMoney(Number(bill.balanceAmount));
  const amount = roundMoney(parsed.data.amount);
  if (remaining <= 0) {
    return res.status(400).json({ error: 'This invoice is already paid in full.' });
  }
  if (amount > remaining + 0.01) {
    return res.status(400).json({ error: `Amount exceeds remaining balance of ₹${remaining}.` });
  }

  const dt = parsed.data.paymentDate ? new Date(parsed.data.paymentDate) : new Date();
  const isoDate = Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
  const settings = await db.getSettings();

  if (parsed.data.awaitConfirmation || (parsed.data.paymentMethod === 'qr_code' && !parsed.data.transactionReference)) {
    const upiUri = settings.upiId
      ? buildUpiIntentUri({
          upiId: settings.upiId,
          payeeName: settings.upiPayeeName || settings.shopName || 'Shri Sidhi Vinayaka',
          amount,
          invoiceNumber: bill.invoiceNumber,
        })
      : '';
    const qrDataUrl = upiUri ? await generateUpiQrDataUrl(upiUri) : '';
    const pendingPayment = await db.create('payments', {
      billId: bill.id,
      invoiceNumber: bill.invoiceNumber,
      customerId: bill.customerId,
      customerName: bill.customerSnapshot?.name || 'Customer',
      amount,
      paymentType: parsed.data.paymentType || (amount >= remaining ? 'full' : 'partial'),
      paymentMethod: parsed.data.paymentMethod,
      status: 'pending',
      transactionReference: parsed.data.transactionReference,
      upiUri,
      notes: parsed.data.notes || 'Awaiting QR / UPI verification',
      paymentDate: isoDate,
      receivedBy: req.user!.id,
      receivedByName: req.user!.name,
      confirmedBy: '',
      confirmedAt: null,
      isDemo: false,
    });
    const updatedBill = await db.updateById('bills', bill.id, {
      paymentMethod: parsed.data.paymentMethod,
      paymentStatus: Number(bill.amountPaid) > 0 ? 'partially_paid' : 'pending',
      upiPaymentLink: upiUri || bill.upiPaymentLink || '',
    });
    return res.status(201).json({ payment: pendingPayment, bill: updatedBill, upiUri, qrDataUrl });
  }

  const newPaid = roundMoney(Number(bill.amountPaid) + amount);
  const newBalance = roundMoney(Math.max(0, Number(bill.grandTotal) - newPaid));
  const paymentStatus = newBalance === 0 ? 'paid' : newPaid > 0 ? 'partially_paid' : 'unpaid';

  const payment = await db.create('payments', {
    billId: bill.id,
    invoiceNumber: bill.invoiceNumber,
    customerId: bill.customerId,
    customerName: bill.customerSnapshot?.name || 'Customer',
    amount,
    paymentType: parsed.data.paymentType || (newBalance === 0 ? 'full' : 'partial'),
    paymentMethod: parsed.data.paymentMethod,
    status: 'confirmed',
    transactionReference: parsed.data.transactionReference,
    notes: parsed.data.notes,
    paymentDate: isoDate,
    receivedBy: req.user!.id,
    receivedByName: req.user!.name,
    confirmedBy: req.user!.name,
    confirmedAt: isoDate,
    isDemo: false,
  });

  const updatedBill = await db.updateById('bills', bill.id, {
    amountPaid: newPaid,
    balanceAmount: newBalance,
    paymentStatus,
  });

  await db.logAudit({
    action: 'PAYMENT_RECORDED',
    entityType: 'payment',
    entityId: payment.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Confirmed ₹${amount} via ${parsed.data.paymentMethod} for ${bill.invoiceNumber}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ payment, bill: updatedBill });
});

// Explicit Admin confirmation of pending UPI / QR payment
router.post('/payments/:paymentId/confirm', requireAuth, async (req, res) => {
  const schema = z.object({
    transactionReference: z.string().trim().max(100).optional().default(''),
    notes: z.string().trim().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid confirmation input.' });
  }
  const payment = await db.findById('payments', String(req.params.paymentId));
  if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
  if (payment.status === 'confirmed') {
    return res.status(400).json({ error: 'This payment is already confirmed.' });
  }

  const bill = await db.findById('bills', payment.billId);
  if (!bill) return res.status(404).json({ error: 'Associated invoice not found.' });

  const nowIso = new Date().toISOString();
  const updatedPayment = await db.updateById('payments', payment.id, {
    status: 'confirmed',
    transactionReference: parsed.data.transactionReference || payment.transactionReference || '',
    notes: parsed.data.notes ?? 'Confirmed by staff after verifying receipt',
    confirmedBy: req.user!.name,
    confirmedAt: nowIso,
    paymentDate: nowIso,
  });

  const newPaid = roundMoney(Math.min(Number(bill.grandTotal), Number(bill.amountPaid || 0) + Number(payment.amount)));
  const newBalance = roundMoney(Math.max(0, Number(bill.grandTotal) - newPaid));
  const paymentStatus = newBalance === 0 ? 'paid' : newPaid > 0 ? 'partially_paid' : 'pending';

  const updatedBill = await db.updateById('bills', bill.id, {
    amountPaid: newPaid,
    balanceAmount: newBalance,
    paymentStatus,
  });

  await db.logAudit({
    action: 'QR_PAYMENT_CONFIRMED',
    entityType: 'payment',
    entityId: payment.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Verified ₹${payment.amount} for ${bill.invoiceNumber} (Ref: ${parsed.data.transactionReference || 'Manual'})`,
    ipAddress: req.ip,
  });

  res.json({ payment: updatedPayment, bill: updatedBill });
});

router.post('/payments/:paymentId/fail', requireAuth, async (req, res) => {
  const schema = z.object({ reason: z.string().trim().max(240).optional().default('Payment failed or cancelled by payer') });
  const parsed = schema.safeParse(req.body);
  const payment = await db.findById('payments', String(req.params.paymentId));
  if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
  if (payment.status === 'confirmed') {
    return res.status(400).json({ error: 'Cannot mark a confirmed payment as failed.' });
  }
  const bill = await db.findById('bills', payment.billId);

  const updatedPayment = await db.updateById('payments', payment.id, {
    status: 'failed',
    notes: parsed.success ? parsed.data.reason : 'Payment failed',
  });

  let updatedBill = bill;
  if (bill) {
    const nextStatus = Number(bill.amountPaid || 0) > 0 ? 'partially_paid' : 'failed';
    updatedBill = await db.updateById('bills', bill.id, { paymentStatus: nextStatus });
  }

  res.json({ payment: updatedPayment, bill: updatedBill });
});

// Payment Gateway HMAC Webhook (never auto-confirms without verified secret signature)
router.post('/webhooks/payment', async (req, res) => {
  const secret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    return res.status(503).json({ error: 'Payment webhook secret is not configured.' });
  }
  const sigHeader = String(req.headers['x-webhook-signature'] || '');
  const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(req.body || {})).digest('hex');
  if (!sigHeader || sigHeader.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sigHeader), Buffer.from(expected))) {
    return res.status(401).json({ error: 'Invalid webhook signature.' });
  }

  const { paymentId, status, transactionReference } = req.body || {};
  const payment = paymentId ? await db.findById('payments', String(paymentId)) : null;
  if (!payment) return res.status(404).json({ error: 'Payment not found.' });

  const bill = await db.findById('bills', payment.billId);
  if (!bill) return res.status(404).json({ error: 'Invoice not found.' });

  if (status === 'paid' || status === 'captured' || status === 'confirmed') {
    if (payment.status !== 'confirmed') {
      const nowIso = new Date().toISOString();
      await db.updateById('payments', payment.id, {
        status: 'confirmed',
        transactionReference: String(transactionReference || payment.transactionReference || ''),
        confirmedBy: 'Payment Gateway Webhook',
        confirmedAt: nowIso,
      });
      const newPaid = roundMoney(Math.min(Number(bill.grandTotal), Number(bill.amountPaid || 0) + Number(payment.amount)));
      const newBalance = roundMoney(Math.max(0, Number(bill.grandTotal) - newPaid));
      await db.updateById('bills', bill.id, {
        amountPaid: newPaid,
        balanceAmount: newBalance,
        paymentStatus: newBalance === 0 ? 'paid' : 'partially_paid',
      });
    }
  } else if (status === 'failed') {
    await db.updateById('payments', payment.id, { status: 'failed' });
    await db.updateById('bills', bill.id, {
      paymentStatus: Number(bill.amountPaid || 0) > 0 ? 'partially_paid' : 'failed',
    });
  }

  res.json({ ok: true });
});

router.post('/bills/:id/cancel', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const schema = z.object({
    reason: z.string().trim().min(4, 'Cancellation reason is required (min 4 chars)').max(300),
    restoreInventory: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Reason is required.' });
  }
  const bill = await db.findById('bills', String(req.params.id));
  if (!bill) return res.status(404).json({ error: 'Invoice not found.' });
  if (bill.status === 'cancelled') {
    return res.status(400).json({ error: 'Invoice is already cancelled.' });
  }

  const updated = await db.updateById('bills', bill.id, {
    status: 'cancelled',
    cancelReason: parsed.data.reason,
    cancelledAt: new Date().toISOString(),
    cancelledBy: req.user!.name,
  });

  // Cancel any pending follow-up call on a cancelled invoice
  const pendingCall = await db.findOne('scheduledCalls', { billId: bill.id });
  if (pendingCall && pendingCall.status === 'scheduled') {
    await db.updateById('scheduledCalls', pendingCall.id, {
      status: 'cancelled',
      errorMessage: 'Invoice was cancelled.',
    });
  }

  if (parsed.data.restoreInventory) {
    const items = await db.findWhere('billItems', { billId: bill.id });
    for (const it of items) {
      if (it.productId && (!it.isCustom || it.deductInventory)) {
        const prod = await db.findById('products', it.productId);
        if (!prod) continue;
        const qty = Math.max(1, Number(it.quantity || 1));
        const prevQty = Number(prod.stockQuantity || 0);
        const nextQty = prevQty + qty;
        const nextSold = Math.max(0, Number(prod.soldQuantity || 0) - qty);
        await db.updateById('products', prod.id, {
          stockQuantity: nextQty,
          soldQuantity: nextSold,
          status: computeProductStatus(nextQty, Number(prod.lowStockThreshold ?? 2)),
        });
        await db.create('inventoryLogs', {
          productId: prod.id,
          productName: prod.productName,
          metalType: prod.metalType,
          changeType: 'cancellation_restore',
          quantityDelta: qty,
          weightDelta: roundWeight(Number(prod.netMetalWeight || 0) * qty),
          previousQty: prevQty,
          newQty: nextQty,
          reference: bill.invoiceNumber,
          reason: `Restored from cancelled invoice: ${parsed.data.reason}`,
          createdBy: req.user!.name,
        });
      }
    }
  }

  await db.logAudit({
    action: 'BILL_CANCELLED',
    entityType: 'bill',
    entityId: bill.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Cancelled ${bill.invoiceNumber}. Reason: ${parsed.data.reason}`,
    ipAddress: req.ip,
  });

  res.json({ bill: updated });
});

router.post('/bills/:id/send', requireAuth, async (req, res) => {
  const schema = z.object({
    channel: z.enum(['whatsapp', 'sms']),
    phone: z.string().trim().min(10, 'Valid recipient phone is required').max(20).optional(),
    messageType: z.enum(['ebill', 'congratulations', 'payment_receipt']).default('congratulations'),
    customMessage: z.string().trim().max(1500).optional(),
    overrideConsent: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid messaging payload.' });
  }
  const bill = await db.findById('bills', String(req.params.id));
  if (!bill) return res.status(404).json({ error: 'Invoice not found.' });

  const [customer, items, settings] = await Promise.all([
    db.findById('customers', bill.customerId),
    db.findWhere('billItems', { billId: bill.id }),
    db.getSettings(),
  ]);

  const targetPhone = parsed.data.phone || bill.customerSnapshot?.phone || customer?.phone || '';
  if (customer && !parsed.data.overrideConsent) {
    if (parsed.data.channel === 'whatsapp' && customer.whatsappConsent === false) {
      return res.status(400).json({
        error: `${customer.name} has opted out of WhatsApp messages. Update consent on their profile first.`,
      });
    }
    if (parsed.data.channel === 'sms' && customer.smsConsent === false) {
      return res.status(400).json({
        error: `${customer.name} has opted out of SMS messages. Update consent on their profile first.`,
      });
    }
  }

  const metals = Array.from(new Set(items.map((i) => i.metalType)));
  const metalSummary =
    metals.length === 2 ? 'gold and silver' : metals[0] === 'silver' ? 'silver' : 'gold';
  const jewellerySummary = items
    .map((i) => `${i.itemName} (${i.metalType} ${i.purity}, ${Number(i.netMetalWeight).toFixed(2)}g)`)
    .join(', ');
  const invoiceLink = buildInvoiceUrl(req, bill.publicToken);
  const messageBody =
    parsed.data.customMessage ||
    formatCongratsMessage(settings.congratulationsTemplate || '', {
      customerName: bill.customerSnapshot?.name || 'Customer',
      shopName: bill.shopDetailsSnapshot?.shopName || settings.shopName || 'Shri Sidhi Vinayaka',
      metalSummary,
      invoiceNumber: bill.invoiceNumber,
      grandTotalNumber: Number(bill.grandTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      grandTotalFormatted: `₹${Number(bill.grandTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
      invoiceLink,
    });

  const dispatch =
    parsed.data.channel === 'whatsapp'
      ? await dispatchWhatsAppMessage({
          phone: targetPhone,
          body: messageBody,
          provider: settings.whatsappProvider || 'meta_cloud',
          pdfUrl: buildPublicPdfUrl(req, bill.publicToken),
          invoiceNumber: bill.invoiceNumber,
        })
      : await dispatchSmsMessage({ phone: targetPhone, body: messageBody });

  const notification = await db.create('notifications', {
    customerId: bill.customerId,
    customerName: bill.customerSnapshot?.name || 'Customer',
    billId: bill.id,
    invoiceNumber: bill.invoiceNumber,
    jewellerySummary,
    billAmount: bill.grandTotal,
    channel: parsed.data.channel,
    phone: targetPhone,
    messageType: parsed.data.messageType,
    messageBody,
    status: dispatch.ok ? 'sent' : 'failed',
    providerName: dispatch.providerName,
    providerMessageId: dispatch.providerMessageId || '',
    errorMessage: dispatch.error || '',
    sentAt: dispatch.ok ? new Date().toISOString() : null,
    retryCount: 0,
    createdBy: req.user!.name,
  });

  if (!dispatch.ok) {
    return res.status(502).json({
      error: dispatch.error,
      notification,
      invoiceLink,
    });
  }
  res.json({ ok: true, notification, invoiceLink });
});

// ─── KANNADA AI VOICE CALLS & WEBHOOKS ────────────────────────────────────────
router.post('/voice-calls/preview', requireAuth, async (req, res) => {
  const schema = z.object({
    text: z.string().trim().min(5, 'Enter Kannada or script text to preview').max(1000),
    language: z.string().trim().max(16).optional().default('kn-IN'),
    voiceName: z.string().trim().max(40).optional().default('Kore'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid script input.' });
  }
  try {
    const { wavBuffer, model } = await synthesizeVoiceWav({
      text: parsed.data.text,
      language: parsed.data.language,
      voiceName: parsed.data.voiceName,
    });
    res.json({
      audioBase64: wavBuffer.toString('base64'),
      mimeType: 'audio/wav',
      model,
    });
  } catch (err: any) {
    res.status(502).json({
      error: err?.message || 'Unable to synthesize voice preview. Check GEMINI_API_KEY configuration.',
    });
  }
});

router.get('/voice-calls', requireAuth, async (_req, res) => {
  const calls = await db.findAll('scheduledCalls');
  calls.sort((a, b) => String(b.scheduledFor || b.createdAt).localeCompare(String(a.scheduledFor || a.createdAt)));
  res.json({ calls, integrations: getIntegrationStatuses() });
});

router.post('/voice-calls/:id/trigger', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const result = await executeScheduledCall(String(req.params.id));
  if (!result.call) return res.status(404).json({ error: result.error || 'Call record not found.' });
  if (!result.ok) {
    return res.status(502).json({ error: result.error, call: result.call });
  }
  res.json({ ok: true, call: result.call });
});

router.post('/voice-calls/:id/cancel', requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const existing = await db.findById('scheduledCalls', id);
  if (!existing) return res.status(404).json({ error: 'Call record not found.' });
  const updated = await db.updateById('scheduledCalls', id, {
    status: 'cancelled',
    errorMessage: `Cancelled by ${req.user!.name}`,
  });
  await syncVoiceNotificationStatus(existing.billId, 'failed', `Cancelled by ${req.user!.name}`);
  res.json({ ok: true, call: updated });
});

router.post('/voice-calls/:id/retry', requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const existing = await db.findById('scheduledCalls', id);
  if (!existing) return res.status(404).json({ error: 'Call record not found.' });
  const result = await executeScheduledCall(id);
  if (!result.ok) {
    return res.status(502).json({ error: result.error, call: result.call });
  }
  res.json({ ok: true, call: result.call });
});

router.get('/webhooks/twilio/twiml/:callId', async (req, res) => {
  const call = await db.findById('scheduledCalls', String(req.params.callId));
  res.setHeader('Content-Type', 'text/xml; charset=utf-8');
  if (!call) {
    return res.send('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
  }
  const baseUrl = getPublicBaseUrl();
  if (call.audioPath && baseUrl.startsWith('https://')) {
    const audioUrl = `${baseUrl}${call.audioPath}`;
    return res.send(
      `<?xml version="1.0" encoding="UTF-8"?><Response><Play>${escapeXml(audioUrl)}</Play></Response>`
    );
  }
  return res.send(
    `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="${escapeXml(call.language || 'kn-IN')}">${escapeXml(call.scriptText)}</Say></Response>`
  );
});

router.post('/webhooks/twilio/status/:callId', async (req, res) => {
  const callId = String(req.params.callId);
  const call = await db.findById('scheduledCalls', callId);
  if (!call) return res.status(200).send('OK');

  const twilioStatus = String(req.body?.CallStatus || '').toLowerCase();
  const duration = Number(req.body?.CallDuration || 0);
  let nextStatus = call.status;
  let notifStatus: 'sent' | 'delivered' | 'failed' | 'pending' = 'sent';

  if (twilioStatus === 'completed') {
    nextStatus = 'completed';
    notifStatus = 'delivered';
  } else if (twilioStatus === 'no-answer' || twilioStatus === 'busy') {
    nextStatus = 'no_answer';
    notifStatus = 'failed';
  } else if (twilioStatus === 'failed') {
    nextStatus = 'failed';
    notifStatus = 'failed';
  } else if (twilioStatus === 'canceled') {
    nextStatus = 'cancelled';
    notifStatus = 'failed';
  }

  await db.updateById('scheduledCalls', call.id, {
    status: nextStatus,
    durationSeconds: duration,
    completedAt: ['completed', 'no_answer', 'failed', 'cancelled'].includes(nextStatus)
      ? new Date().toISOString()
      : call.completedAt,
    errorMessage:
      nextStatus === 'completed'
        ? ''
        : nextStatus === 'no_answer'
          ? 'Customer did not answer'
          : call.errorMessage,
  });
  await syncVoiceNotificationStatus(
    call.billId,
    notifStatus,
    nextStatus === 'completed' ? '' : `Call status: ${twilioStatus}`,
    String(req.body?.CallSid || call.providerCallSid || '')
  );
  res.status(200).send('OK');
});

// WhatsApp Delivery Status Webhooks (Meta Cloud API + Twilio WhatsApp)
router.get('/webhooks/whatsapp', (req, res) => {
  const verifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    return res.status(200).send(String(challenge || ''));
  }
  res.status(403).json({ error: 'Webhook verification failed.' });
});

router.post('/webhooks/whatsapp', async (req, res) => {
  try {
    // Handle Meta Cloud API status updates
    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        for (const st of change?.value?.statuses || []) {
          const msgId = String(st.id || '');
          const status = String(st.status || '').toLowerCase();
          if (!msgId) continue;
          const matched = await db.findOne('notifications', { providerMessageId: msgId });
          if (matched) {
            const mapped =
              status === 'read'
                ? 'read'
                : status === 'delivered'
                  ? 'delivered'
                  : status === 'failed'
                    ? 'failed'
                    : 'sent';
            await db.updateById('notifications', matched.id, {
              status: mapped,
              deliveredAt: mapped === 'delivered' || mapped === 'read' ? new Date().toISOString() : matched.deliveredAt,
              errorMessage: st?.errors?.[0]?.message || matched.errorMessage || '',
            });
          }
        }
      }
    }

    // Handle Twilio WhatsApp / SMS status callback
    const twilioSid = String(req.body?.MessageSid || '');
    const twilioStatus = String(req.body?.MessageStatus || '').toLowerCase();
    if (twilioSid && twilioStatus) {
      const matched = await db.findOne('notifications', { providerMessageId: twilioSid });
      if (matched) {
        const mapped =
          twilioStatus === 'read'
            ? 'read'
            : twilioStatus === 'delivered'
              ? 'delivered'
              : ['failed', 'undelivered'].includes(twilioStatus)
                ? 'failed'
                : 'sent';
        await db.updateById('notifications', matched.id, {
          status: mapped,
          deliveredAt: mapped === 'delivered' || mapped === 'read' ? new Date().toISOString() : matched.deliveredAt,
          errorMessage: req.body?.ErrorMessage || matched.errorMessage || '',
        });
      }
    }
    res.status(200).send('OK');
  } catch {
    res.status(200).send('OK');
  }
});

// ─── PAYMENTS & NOTIFICATIONS ─────────────────────────────────────────────────
router.get('/payments', requireAuth, async (req, res) => {
  const status = String(req.query.status || '').trim();
  const method = String(req.query.method || '').trim();
  const [payments, bills] = await Promise.all([db.findAll('payments'), db.findAll('bills')]);

  const activeBills = bills.filter((b) => b.status !== 'cancelled');
  let filteredBills = activeBills;
  if (status) filteredBills = filteredBills.filter((b) => b.paymentStatus === status);

  let filteredPayments = payments;
  if (method) filteredPayments = filteredPayments.filter((p) => p.paymentMethod === method);

  filteredPayments.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
  filteredBills.sort((a, b) => new Date(b.billDate).getTime() - new Date(a.billDate).getTime());

  const totalInvoiced = roundMoney(activeBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0));
  const totalCollected = roundMoney(activeBills.reduce((s, b) => s + Number(b.amountPaid || 0), 0));
  const totalPending = roundMoney(activeBills.reduce((s, b) => s + Number(b.balanceAmount || 0), 0));

  res.json({
    summary: {
      totalInvoiced,
      totalCollected,
      totalPending,
      paidBills: activeBills.filter((b) => b.paymentStatus === 'paid').length,
      partialBills: activeBills.filter((b) => b.paymentStatus === 'partially_paid').length,
      pendingConfirmationBills: activeBills.filter((b) => b.paymentStatus === 'pending').length,
      unpaidBills: activeBills.filter((b) => b.paymentStatus === 'unpaid' || b.paymentStatus === 'failed').length,
    },
    bills: filteredBills,
    payments: filteredPayments,
  });
});

router.get('/notifications', requireAuth, async (_req, res) => {
  const [notifications, scheduledCalls, bills, allItems] = await Promise.all([
    db.findAll('notifications'),
    db.findAll('scheduledCalls'),
    db.findAll('bills'),
    db.findAll('billItems'),
  ]);

  notifications.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  scheduledCalls.sort((a, b) =>
    String(b.scheduledFor || b.createdAt).localeCompare(String(a.scheduledFor || a.createdAt))
  );

  // Build unified Customer Purchase Activity rows
  const itemsByBill = new Map<string, any[]>();
  for (const it of allItems) {
    if (!itemsByBill.has(it.billId)) itemsByBill.set(it.billId, []);
    itemsByBill.get(it.billId)!.push(it);
  }
  const waByBill = new Map<string, any>();
  for (const n of notifications) {
    if (n.channel === 'whatsapp' && !waByBill.has(n.billId)) waByBill.set(n.billId, n);
  }
  const callByBill = new Map<string, any>();
  for (const c of scheduledCalls) {
    callByBill.set(c.billId, c);
  }

  const purchaseActivities = bills
    .filter((b) => b.status !== 'cancelled')
    .sort((a, b) => new Date(b.billDate).getTime() - new Date(a.billDate).getTime())
    .slice(0, 120)
    .map((b) => {
      const billItems = itemsByBill.get(b.id) || [];
      const metals = Array.from(new Set(billItems.map((i) => i.metalType)));
      const totalGrams = roundWeight(billItems.reduce((s, i) => s + Number(i.netMetalWeight || 0), 0));
      const wa = waByBill.get(b.id);
      const call = callByBill.get(b.id);
      return {
        billId: b.id,
        billDate: b.billDate,
        invoiceNumber: b.invoiceNumber,
        customerId: b.customerId,
        customerName: b.customerSnapshot?.name || 'Customer',
        customerPhone: b.customerSnapshot?.phone || '',
        jewelleryPurchased: billItems.map((i) => i.itemName).join(', ') || 'Jewellery Item',
        metalTypes: metals,
        totalWeightGrams: totalGrams,
        billAmount: b.grandTotal,
        paymentStatus: b.paymentStatus,
        paymentMethod: b.paymentMethod,
        whatsappStatus: wa ? wa.status : 'not_sent',
        whatsappError: wa?.errorMessage || '',
        whatsappId: wa?.id || null,
        callStatus: call ? call.status : 'not_scheduled',
        callError: call?.errorMessage || '',
        callId: call?.id || null,
        callScheduledFor: call?.scheduledFor || null,
      };
    });

  res.json({
    notifications,
    scheduledCalls,
    purchaseActivities,
    integrations: getIntegrationStatuses(),
  });
});

router.post('/notifications/:id/retry', requireAuth, async (req, res) => {
  const note = await db.findById('notifications', String(req.params.id));
  if (!note) return res.status(404).json({ error: 'Notification not found.' });

  if (note.channel === 'voice_call') {
    const call = await db.findOne('scheduledCalls', { billId: note.billId });
    if (!call) return res.status(404).json({ error: 'Associated scheduled voice call not found.' });
    const result = await executeScheduledCall(call.id);
    if (!result.ok) {
      return res.status(502).json({ error: result.error, call: result.call });
    }
    return res.json({ ok: true, call: result.call });
  }

  const settings = await db.getSettings();
  const bill = await db.findById('bills', note.billId);
  const dispatch =
    note.channel === 'whatsapp'
      ? await dispatchWhatsAppMessage({
          phone: note.phone,
          body: note.messageBody,
          provider: settings.whatsappProvider || 'meta_cloud',
          pdfUrl: bill ? buildPublicPdfUrl(req, bill.publicToken) : undefined,
          invoiceNumber: bill?.invoiceNumber,
        })
      : await dispatchSmsMessage({ phone: note.phone, body: note.messageBody });

  const updated = await db.updateById('notifications', note.id, {
    status: dispatch.ok ? 'sent' : 'failed',
    providerName: dispatch.providerName,
    providerMessageId: dispatch.providerMessageId || note.providerMessageId || '',
    errorMessage: dispatch.error || '',
    sentAt: dispatch.ok ? new Date().toISOString() : note.sentAt,
    retryCount: Number(note.retryCount || 0) + 1,
  });

  if (!dispatch.ok) {
    return res.status(502).json({ error: dispatch.error, notification: updated });
  }
  res.json({ ok: true, notification: updated });
});

// ─── EXPENSES ─────────────────────────────────────────────────────────────────
const expenseSchema = z.object({
  title: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  amount: z.coerce.number().positive(),
  expenseDate: z.string().optional(),
  paymentMethod: paymentMethodSchema.default('cash'),
  notes: z.string().trim().max(300).optional().default(''),
});

router.get('/expenses', requireAuth, async (_req, res) => {
  const expenses = await db.findAll('expenses');
  expenses.sort((a, b) => new Date(b.expenseDate).getTime() - new Date(a.expenseDate).getTime());
  res.json({ expenses });
});

router.post('/expenses', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense input.' });
  }
  const dt = parsed.data.expenseDate ? new Date(parsed.data.expenseDate) : new Date();
  const created = await db.create('expenses', {
    ...parsed.data,
    amount: roundMoney(parsed.data.amount),
    expenseDate: Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString(),
    createdBy: req.user!.name,
    isDemo: false,
  });
  res.status(201).json({ expense: created });
});

router.delete('/expenses/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const ok = await db.deleteById('expenses', String(req.params.id));
  if (!ok) return res.status(404).json({ error: 'Expense not found.' });
  res.json({ ok: true });
});

// ─── REPORTS & ANALYTICS ──────────────────────────────────────────────────────
function aggregateMetalSales(bills: any[], allItems: any[]) {
  const billIds = new Set(bills.map((b) => b.id));
  let goldSales = 0;
  let silverSales = 0;
  let goldGrams = 0;
  let silverGrams = 0;
  const catMap = new Map<string, { category: string; metalType: string; total: number; count: number; weight: number }>();

  for (const it of allItems) {
    if (!billIds.has(it.billId)) continue;
    const total = Number(it.itemTotal || 0);
    const wt = Number(it.netMetalWeight || 0);
    if (it.metalType === 'gold') {
      goldSales += total;
      goldGrams += wt;
    } else {
      silverSales += total;
      silverGrams += wt;
    }
    const key = `${it.metalType}:${it.category}`;
    const prev = catMap.get(key) || {
      category: it.category,
      metalType: it.metalType,
      total: 0,
      count: 0,
      weight: 0,
    };
    prev.total = roundMoney(prev.total + total);
    prev.count += 1;
    prev.weight = roundWeight(prev.weight + wt);
    catMap.set(key, prev);
  }

  return {
    goldSales: roundMoney(goldSales),
    silverSales: roundMoney(silverSales),
    goldGrams: roundWeight(goldGrams),
    silverGrams: roundWeight(silverGrams),
    topCategories: Array.from(catMap.values()).sort((a, b) => b.total - a.total),
  };
}

router.get('/reports/dashboard', requireAuth, async (_req, res) => {
  const [bills, items, customers, products, rates] = await Promise.all([
    db.findAll('bills'),
    db.findAll('billItems'),
    db.findAll('customers'),
    db.findAll('products'),
    db.findAll('metalRates'),
  ]);

  const activeBills = bills.filter((b) => b.status !== 'cancelled');
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const todayBills = activeBills.filter((b) => String(b.billDate).slice(0, 10) === todayStr);
  const monthBills = activeBills.filter((b) => String(b.billDate).slice(0, 7) === monthKey);

  const todaySales = roundMoney(todayBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0));
  const todayMetals = aggregateMetalSales(todayBills, items);
  const monthlySales = roundMoney(monthBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0));
  const pendingPayments = roundMoney(activeBills.reduce((s, b) => s + Number(b.balanceAmount || 0), 0));

  const goldStockGrams = roundWeight(
    products
      .filter((p) => p.metalType === 'gold')
      .reduce((s, p) => s + Number(p.netMetalWeight || 0) * Number(p.stockQuantity || 0), 0)
  );
  const goldStockPieces = products
    .filter((p) => p.metalType === 'gold')
    .reduce((s, p) => s + Number(p.stockQuantity || 0), 0);
  const silverStockGrams = roundWeight(
    products
      .filter((p) => p.metalType === 'silver')
      .reduce((s, p) => s + Number(p.netMetalWeight || 0) * Number(p.stockQuantity || 0), 0)
  );
  const silverStockPieces = products
    .filter((p) => p.metalType === 'silver')
    .reduce((s, p) => s + Number(p.stockQuantity || 0), 0);

  rates.sort((a, b) => new Date(b.effectiveAt).getTime() - new Date(a.effectiveAt).getTime());
  const latestMap = new Map<string, any>();
  const prevMap = new Map<string, any>();
  for (const r of rates) {
    const k = `${r.metalType}:${r.purity}`;
    if (!latestMap.has(k)) latestMap.set(k, r);
    else if (!prevMap.has(k)) prevMap.set(k, r);
  }
  const currentRates = Array.from(latestMap.entries()).map(([k, r]) => {
    const prev = prevMap.get(k);
    const change = prev ? roundMoney(r.ratePerGram - prev.ratePerGram) : 0;
    const changePercent =
      prev && prev.ratePerGram > 0 ? Math.round((change / prev.ratePerGram) * 10000) / 100 : 0;
    return { ...r, change, changePercent, ratePer10Gram: roundMoney(r.ratePerGram * 10) };
  });

  const dailyTrend: { date: string; label: string; sales: number; gold: number; silver: number; bills: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    const dayBills = activeBills.filter((b) => String(b.billDate).slice(0, 10) === iso);
    const metal = aggregateMetalSales(dayBills, items);
    dailyTrend.push({
      date: iso,
      label: dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      sales: roundMoney(dayBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0)),
      gold: metal.goldSales,
      silver: metal.silverSales,
      bills: dayBills.length,
    });
  }

  const monthlyComparison: { month: string; label: string; revenue: number; collected: number; bills: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const mBills = activeBills.filter((b) => String(b.billDate).slice(0, 7) === key);
    monthlyComparison.push({
      month: key,
      label: dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      revenue: roundMoney(mBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0)),
      collected: roundMoney(mBills.reduce((s, b) => s + Number(b.amountPaid || 0), 0)),
      bills: mBills.length,
    });
  }

  const recentBills = [...bills]
    .sort((a, b) => new Date(b.billDate).getTime() - new Date(a.billDate).getTime())
    .slice(0, 6);
  const recentCustomers = [...customers]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5);
  const lowStockAlerts = products
    .filter((p) => Number(p.stockQuantity) <= Number(p.lowStockThreshold ?? 2))
    .slice(0, 6);

  const hasDemoData =
    bills.some((b) => b.isDemo) || customers.some((c) => c.isDemo) || products.some((p) => p.isDemo);

  res.json({
    kpis: {
      todaySales,
      todayGoldSales: todayMetals.goldSales,
      todaySilverSales: todayMetals.silverSales,
      todayBillsCount: todayBills.length,
      monthlySales,
      monthlyBillsCount: monthBills.length,
      totalBills: activeBills.length,
      totalCustomers: customers.length,
      goldStockGrams,
      goldStockPieces,
      silverStockGrams,
      silverStockPieces,
      pendingPayments,
      pendingBillsCount: activeBills.filter((b) => Number(b.balanceAmount) > 0).length,
    },
    currentRates,
    dailyTrend,
    monthlyComparison,
    recentBills,
    recentCustomers,
    lowStockAlerts,
    hasAnyData: activeBills.length > 0 || customers.length > 0 || products.length > 0 || rates.length > 0,
    hasDemoData,
    dbMode: db.getMode(),
  });
});

async function buildSalesReport(start: Date, end: Date) {
  const [bills, items, payments, expenses, customers, products] = await Promise.all([
    db.findAll('bills'),
    db.findAll('billItems'),
    db.findAll('payments'),
    db.findAll('expenses'),
    db.findAll('customers'),
    db.findAll('products'),
  ]);

  const activeBills = bills.filter((b) => {
    if (b.status === 'cancelled') return false;
    const t = new Date(b.billDate).getTime();
    return t >= start.getTime() && t <= end.getTime();
  });

  const periodPayments = payments.filter((p) => {
    if (p.status === 'pending' || p.status === 'failed') return false;
    const t = new Date(p.paymentDate).getTime();
    return t >= start.getTime() && t <= end.getTime();
  });

  const periodExpenses = expenses.filter((e) => {
    const t = new Date(e.expenseDate).getTime();
    return t >= start.getTime() && t <= end.getTime();
  });

  const newCustomers = customers.filter((c) => {
    const t = new Date(c.createdAt).getTime();
    return t >= start.getTime() && t <= end.getTime();
  }).length;

  const metal = aggregateMetalSales(activeBills, items);

  const methodTotals: Record<string, number> = {
    cash: 0,
    upi: 0,
    qr_code: 0,
    card: 0,
    bank_transfer: 0,
  };
  for (const p of periodPayments) {
    methodTotals[p.paymentMethod] = roundMoney((methodTotals[p.paymentMethod] || 0) + Number(p.amount || 0));
  }

  const totalSales = roundMoney(activeBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0));
  const totalCollected = roundMoney(periodPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
  const pendingBalance = roundMoney(activeBills.reduce((s, b) => s + Number(b.balanceAmount || 0), 0));
  const totalTax = roundMoney(activeBills.reduce((s, b) => s + Number(b.taxAmount || 0), 0));
  const totalExpenses = roundMoney(periodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0));

  const prodCostMap = new Map<string, number>();
  for (const p of products) {
    if (Number(p.costPrice) > 0) prodCostMap.set(p.id, Number(p.costPrice));
  }
  const activeIds = new Set(activeBills.map((b) => b.id));
  const periodItems = items.filter((i) => activeIds.has(i.billId));
  let trackedCostCount = 0;
  let totalTrackedCost = 0;
  for (const it of periodItems) {
    if (it.productId && prodCostMap.has(it.productId)) {
      trackedCostCount++;
      totalTrackedCost += prodCostMap.get(it.productId)! * Math.max(1, Number(it.quantity || 1));
    }
  }
  const hasCompleteCostData = periodItems.length > 0 && trackedCostCount === periodItems.length;
  const taxableRevenue = roundMoney(activeBills.reduce((s, b) => s + Number(b.taxableAmount || 0), 0));

  return {
    summary: {
      totalBills: activeBills.length,
      totalSales,
      taxableRevenue,
      totalTax,
      goldSales: metal.goldSales,
      silverSales: metal.silverSales,
      goldGrams: metal.goldGrams,
      silverGrams: metal.silverGrams,
      totalCollected,
      pendingBalance,
      newCustomers,
      totalExpenses,
      profitAvailable: hasCompleteCostData || periodExpenses.length > 0,
      hasCompleteCostData,
      trackedCostCount,
      totalItemsSold: periodItems.length,
      totalTrackedCost: roundMoney(totalTrackedCost),
      estimatedNetProfit: hasCompleteCostData
        ? roundMoney(taxableRevenue - totalTrackedCost - totalExpenses)
        : null,
    },
    paymentBreakdown: Object.entries(methodTotals).map(([method, amount]) => ({
      method,
      label: method.replace('_', ' ').toUpperCase(),
      amount,
    })),
    topCategories: metal.topCategories,
    bills: activeBills.sort((a, b) => new Date(b.billDate).getTime() - new Date(a.billDate).getTime()),
    expenses: periodExpenses,
    outstandingBills: activeBills.filter((b) => Number(b.balanceAmount) > 0),
  };
}

router.get('/reports/sales/daily', requireAuth, async (req, res) => {
  const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10));
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const end = new Date(`${dateStr}T23:59:59.999Z`);
  res.json(await buildSalesReport(start, end));
});

router.get('/reports/sales/monthly', requireAuth, async (req, res) => {
  const now = new Date();
  const monthStr = String(req.query.month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [y, m] = monthStr.split('-').map(Number);
  const start = new Date(y || now.getFullYear(), (m || now.getMonth() + 1) - 1, 1);
  const end = new Date(y || now.getFullYear(), m || now.getMonth() + 1, 0, 23, 59, 59, 999);
  res.json(await buildSalesReport(start, end));
});

router.get('/reports/sales/yearly', requireAuth, async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31, 23, 59, 59, 999);
  const report = await buildSalesReport(start, end);

  const monthlySeries = Array.from({ length: 12 }, (_, idx) => {
    const dt = new Date(year, idx, 1);
    const key = `${year}-${String(idx + 1).padStart(2, '0')}`;
    const mb = report.bills.filter((b) => String(b.billDate).slice(0, 7) === key);
    return {
      month: dt.toLocaleDateString('en-IN', { month: 'short' }),
      sales: roundMoney(mb.reduce((s, b) => s + Number(b.grandTotal || 0), 0)),
      bills: mb.length,
    };
  });

  res.json({ ...report, year, monthlySeries });
});

router.get('/reports/payments', requireAuth, async (_req, res) => {
  const [payments, bills] = await Promise.all([db.findAll('payments'), db.findAll('bills')]);
  const outstanding = bills.filter((b) => b.status !== 'cancelled' && Number(b.balanceAmount) > 0);
  res.json({ payments, outstanding });
});

router.get('/reports/inventory', requireAuth, async (_req, res) => {
  const products = await db.findAll('products');
  res.json({ products });
});

router.get('/reports/export', requireAuth, async (req, res) => {
  const format = String(req.query.format || 'csv').toLowerCase();
  const type = String(req.query.type || 'sales').toLowerCase();
  const start = req.query.startDate ? new Date(String(req.query.startDate)) : new Date(new Date().getFullYear(), 0, 1);
  const end = req.query.endDate ? new Date(String(req.query.endDate)) : new Date();
  end.setHours(23, 59, 59, 999);

  if (type === 'rates') {
    const rates = await db.findAll('metalRates');
    rates.sort((a, b) => new Date(b.effectiveAt).getTime() - new Date(a.effectiveAt).getTime());
    const header = ['Date', 'Metal', 'Purity', 'RatePerGram_INR', 'RatePer10g_INR', 'Source', 'UpdatedBy', 'Notes'];
    const rows = rates.map((r) => [
      new Date(r.effectiveAt).toISOString(),
      r.metalType,
      r.purity,
      r.ratePerGram,
      roundMoney(r.ratePerGram * 10),
      r.sourceLabel || r.source,
      r.updatedByName || '',
      r.notes || '',
    ]);
    const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="shri-sidhi-vinayaka-rates.csv"');
    return res.send(csv);
  }

  const [report, settings] = await Promise.all([buildSalesReport(start, end), db.getSettings()]);

  if (format === 'pdf') {
    const pdf = await generateSalesReportPdfBuffer({
      title: 'Sales & Revenue Report',
      shopName: settings.shopName || 'Shri Sidhi Vinayaka',
      periodLabel: `${start.toLocaleDateString('en-IN')} – ${end.toLocaleDateString('en-IN')}`,
      summary: report.summary,
      bills: report.bills,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="shri-sidhi-vinayaka-sales-report.pdf"');
    return res.send(pdf);
  }

  const header = [
    'InvoiceNumber',
    'Date',
    'CustomerName',
    'Phone',
    'Subtotal_INR',
    'Discount_INR',
    'AmountBeforeGST_INR',
    'GST_INR',
    'RoundOff_INR',
    'GrandTotal_INR',
    'AmountPaid_INR',
    'Balance_INR',
    'PaymentStatus',
    'PaymentMethod',
  ];
  const rows = report.bills.map((b) => [
    b.invoiceNumber,
    new Date(b.billDate).toISOString(),
    b.customerSnapshot?.name || '',
    b.customerSnapshot?.phone || '',
    b.subtotal,
    b.discount,
    b.taxableAmount,
    b.taxAmount,
    b.roundOff || 0,
    b.grandTotal,
    b.amountPaid,
    b.balanceAmount,
    b.paymentStatus,
    b.paymentMethod,
  ]);
  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="shri-sidhi-vinayaka-sales-report.csv"');
  res.send(csv);
});

// ─── SHOP & BILLING SETTINGS ──────────────────────────────────────────────────
const shopSettingsSchema = z.object({
  shopName: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().max(140).optional(),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(30).optional(),
  secondaryPhone: z.string().trim().max(30).optional(),
  email: z.string().trim().email().or(z.literal('')).optional(),
  gstin: z.string().trim().max(20).optional(),
  openingHours: z.string().trim().max(120).optional(),
  logoUrl: safeImageUrl.optional(),
  thankYouMessage: z.string().trim().max(400).optional(),
  upiId: z
    .string()
    .trim()
    .max(100)
    .refine((v) => v === '' || /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(v), 'Enter a valid UPI ID (e.g. shop@okicici)')
    .optional(),
  upiPayeeName: z.string().trim().max(100).optional(),
  metalRateProvider: z.enum(['manual', 'goldapi', 'metalpriceapi', 'custom']).optional(),
  metalRateApiEndpoint: z
    .string()
    .trim()
    .max(300)
    .refine(isSafeHttpsUrl, 'Rate API endpoint must be a valid public HTTPS URL')
    .optional(),
  whatsappProvider: z.enum(['meta_cloud', 'twilio_whatsapp']).optional(),
  congratulationsTemplate: z.string().trim().max(1500).optional(),
  smsSenderId: z.string().trim().max(20).optional(),
  whatsappTemplateName: z.string().trim().max(80).optional(),
  aiCallEnabled: z.boolean().optional(),
  aiCallDelayMinutes: z.coerce.number().int().min(1).max(180).optional(),
  aiCallLanguage: z.string().trim().max(16).optional(),
  aiCallVoiceName: z.string().trim().max(40).optional(),
  aiCallScript: z.string().trim().max(1000).optional(),
  aiCallWindowStartHour: z.coerce.number().int().min(6).max(22).optional(),
  aiCallWindowEndHour: z.coerce.number().int().min(7).max(23).optional(),
  notifyOnPurchase: z.boolean().optional(),
});

const billingSettingsSchema = z.object({
  invoicePrefix: z
    .string()
    .trim()
    .min(1)
    .max(10)
    .regex(/^[A-Za-z0-9-]+$/, 'Prefix may only contain letters, numbers, and hyphens')
    .optional(),
  nextInvoiceSequence: z.coerce.number().int().min(1).max(9999999).optional(),
  defaultGstEnabled: z.boolean().optional(),
  defaultGstPercent: z.coerce.number().min(0).max(28).optional(),
  defaultGoldMakingType: z.enum(['per_gram', 'percentage', 'fixed']).optional(),
  defaultGoldMakingValue: z.coerce.number().min(0).max(100000).optional(),
  defaultSilverMakingType: z.enum(['per_gram', 'percentage', 'fixed']).optional(),
  defaultSilverMakingValue: z.coerce.number().min(0).max(100000).optional(),
  defaultWastageType: z.enum(['percentage', 'weight']).optional(),
  defaultWastageValue: z.coerce.number().min(0).max(100).optional(),
  defaultDiscount: z.coerce.number().min(0).max(1000000).optional(),
  defaultRoundingMode: roundingModeSchema.optional(),
  roundOffEnabled: z.boolean().optional(),
  defaultPaymentMethod: paymentMethodSchema.optional(),
});

router.get('/settings/shop', requireAuth, async (_req, res) => {
  const settings = await db.getSettings();
  res.json({
    settings,
    dbMode: db.getMode(),
    jwtConfigured: isJwtSecretConfigured(),
    integrations: getIntegrationStatuses(),
  });
});

router.put('/settings/shop', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = shopSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid shop settings.' });
  }
  const current = await db.getSettings();
  const updated = await db.updateById('shopSettings', current.id, parsed.data);
  await db.logAudit({
    action: 'SHOP_SETTINGS_UPDATED',
    entityType: 'shopSettings',
    entityId: current.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Updated shop profile / UPI / messaging / Kannada AI call settings`,
    ipAddress: req.ip,
  });
  res.json({ settings: updated });
});

router.put('/settings/billing', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = billingSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid billing settings.' });
  }
  const current = await db.getSettings();
  const payload = { ...parsed.data };
  if (payload.invoicePrefix) payload.invoicePrefix = payload.invoicePrefix.toUpperCase();
  const updated = await db.updateById('shopSettings', current.id, payload);
  await db.logAudit({
    action: 'BILLING_SETTINGS_UPDATED',
    entityType: 'shopSettings',
    entityId: current.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Updated billing rules (GST ${updated.defaultGstPercent}%, Rounding ${updated.defaultRoundingMode}, Prefix ${updated.invoicePrefix})`,
    ipAddress: req.ip,
  });
  res.json({ settings: updated });
});

router.post('/settings/demo-seed', requireAuth, requireRole('admin'), async (req, res) => {
  const result = await db.seedDemoData({ id: req.user!.id, name: req.user!.name });
  res.json(result);
});

router.post('/settings/demo-clear', requireAuth, requireRole('admin'), async (req, res) => {
  const result = await db.clearDemoData();
  await db.logAudit({
    action: 'DEMO_DATA_CLEARED',
    entityType: 'system',
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Removed ${result.removed} clearly marked demo records`,
    ipAddress: req.ip,
  });
  res.json(result);
});

// ─── PUBLIC CUSTOMER DIGITAL INVOICE (SECURE TOKEN ONLY) ──────────────────────
router.get('/public/invoices/:token', publicInvoiceLimiter, async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!token || token.length < 16 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return res.status(404).json({ error: 'Invoice link is invalid or expired.' });
  }
  const bill = await db.findOne('bills', { publicToken: token });
  if (!bill) {
    return res.status(404).json({ error: 'Digital invoice not found.' });
  }
  const items = await db.findWhere('billItems', { billId: bill.id });

  const upiUri = bill.upiPaymentLink || '';
  const upiQrDataUrl = upiUri && Number(bill.balanceAmount) > 0 ? await generateUpiQrDataUrl(upiUri) : '';

  res.json({
    invoice: {
      invoiceNumber: bill.invoiceNumber,
      billDate: bill.billDate,
      status: bill.status,
      cancelReason: bill.status === 'cancelled' ? bill.cancelReason : undefined,
      customerName: bill.customerSnapshot?.name || 'Customer',
      customerPhoneMasked: maskPhone(bill.customerSnapshot?.phone || ''),
      shop: bill.shopDetailsSnapshot || {},
      subtotal: bill.subtotal,
      discount: bill.discount,
      taxableAmount: bill.taxableAmount,
      gstEnabled: bill.gstEnabled !== false,
      gstPercent: bill.gstPercent,
      cgstAmount: bill.cgstAmount,
      sgstAmount: bill.sgstAmount,
      taxAmount: bill.taxAmount,
      roundingMode: bill.roundingMode || 'none',
      roundOff: bill.roundOff,
      grandTotal: bill.grandTotal,
      amountPaid: bill.amountPaid,
      balanceAmount: bill.balanceAmount,
      paymentMethod: bill.paymentMethod,
      paymentStatus: bill.paymentStatus,
      upiPaymentLink: Number(bill.balanceAmount) > 0 ? upiUri : '',
      upiQrDataUrl,
      remarks: bill.remarks || '',
      items: items.map((it) => ({
        id: it.id,
        itemName: it.itemName,
        category: it.category,
        metalType: it.metalType,
        purity: it.purity,
        grossWeight: it.grossWeight,
        stoneWeight: it.stoneWeight,
        netMetalWeight: it.netMetalWeight,
        ratePerGram: it.ratePerGram,
        metalValue: it.metalValue,
        makingCharge: it.makingCharge,
        wastageCharge: it.wastageCharge,
        stoneCharge: it.stoneCharge,
        discount: it.discount,
        taxableValue: it.taxableValue,
        taxAmount: it.taxAmount,
        itemTotal: it.itemTotal,
        imageUrl: it.imageUrl || '',
        remarks: it.remarks || '',
      })),
    },
  });
});

router.get('/public/invoices/:token/pdf', publicInvoiceLimiter, async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!token || token.length < 16 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return res.status(404).json({ error: 'Invoice link is invalid.' });
  }
  const bill = await db.findOne('bills', { publicToken: token });
  if (!bill) return res.status(404).json({ error: 'Digital invoice not found.' });
  const [items, payments] = await Promise.all([
    db.findWhere('billItems', { billId: bill.id }),
    db.findWhere('payments', { billId: bill.id }),
  ]);
  const buffer = await generateInvoicePdfBuffer(bill, items, payments);
  const safeFile = String(bill.invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.pdf"`);
  res.send(buffer);
});

function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return '';
  return `${'•'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export default router;
