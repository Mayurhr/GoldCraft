import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../config/database.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { roundWeight } from '../services/calculationService.ts';
import { fetchExternalMetalRates, storeJewelleryImage } from '../services/integrationService.ts';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, and WEBP image files are permitted.'));
    }
  },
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

// ─── IMAGE UPLOAD ─────────────────────────────────────────────────────────────
router.post('/uploads/image', requireAuth, (req, res) => {
  upload.single('image')(req, res, async (err: any) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Invalid image upload.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select an image file to upload.' });
    }
    try {
      const result = await storeJewelleryImage({
        buffer: req.file.buffer,
        mimetype: req.file.mimetype,
        originalname: req.file.originalname,
      });
      res.status(201).json(result);
    } catch (uploadErr: any) {
      res.status(500).json({ error: uploadErr?.message || 'Image upload failed.' });
    }
  });
});

// ─── CUSTOMERS ────────────────────────────────────────────────────────────────
const customerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required').max(100),
  phone: z
    .string()
    .trim()
    .min(10, 'Enter a valid 10-digit mobile number')
    .max(20)
    .regex(/^[+0-9\s-]+$/, 'Phone number contains invalid characters'),
  email: z.string().trim().email('Invalid email').or(z.literal('')).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  smsConsent: z.boolean().optional().default(true),
  whatsappConsent: z.boolean().optional().default(true),
  callConsent: z.boolean().optional().default(true),
  preferredLanguage: z.string().trim().max(16).optional().default('kn-IN'),
});

function normalizePhoneKey(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

router.get('/customers/search', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const customers = await db.findAll('customers');
  const matches = !q
    ? customers.slice(0, 15)
    : customers
        .filter((c) => {
          const nameMatch = String(c.name || '').toLowerCase().includes(q);
          const phoneDigits = String(c.phone || '').replace(/\D/g, '');
          const phoneMatch = digits.length > 0 && phoneDigits.includes(digits);
          return nameMatch || phoneMatch;
        })
        .slice(0, 15);
  res.json({ customers: matches });
});

router.get('/customers', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const [customers, bills] = await Promise.all([db.findAll('customers'), db.findAll('bills')]);

  const statsMap = new Map<string, { billCount: number; totalSpent: number; balance: number; lastPurchase: string | null }>();
  for (const b of bills) {
    if (b.status === 'cancelled') continue;
    const prev = statsMap.get(b.customerId) || { billCount: 0, totalSpent: 0, balance: 0, lastPurchase: null };
    prev.billCount += 1;
    prev.totalSpent += Number(b.grandTotal || 0);
    prev.balance += Number(b.balanceAmount || 0);
    if (!prev.lastPurchase || String(b.billDate) > prev.lastPurchase) {
      prev.lastPurchase = String(b.billDate);
    }
    statsMap.set(b.customerId, prev);
  }

  let list = customers.map((c) => {
    const s = statsMap.get(c.id) || { billCount: 0, totalSpent: 0, balance: 0, lastPurchase: null };
    return {
      ...c,
      totalBills: s.billCount,
      totalPurchaseAmount: Math.round(s.totalSpent * 100) / 100,
      outstandingBalance: Math.round(s.balance * 100) / 100,
      lastPurchaseDate: s.lastPurchase,
    };
  });

  if (q) {
    const digits = q.replace(/\D/g, '');
    list = list.filter(
      (c) =>
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q) ||
        (digits && String(c.phone || '').replace(/\D/g, '').includes(digits))
    );
  }

  list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  res.json({ customers: list });
});

router.post('/customers', requireAuth, async (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer details.' });
  }
  const phoneKey = normalizePhoneKey(parsed.data.phone);
  const all = await db.findAll('customers');
  const dup = all.find((c) => normalizePhoneKey(String(c.phone || '')) === phoneKey);
  if (dup) {
    return res.status(409).json({
      error: `Customer "${dup.name}" is already registered with this mobile number.`,
      customer: dup,
    });
  }

  const created = await db.create('customers', {
    ...parsed.data,
    isDemo: false,
  });
  await db.logAudit({
    action: 'CUSTOMER_CREATED',
    entityType: 'customer',
    entityId: created.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Registered customer ${created.name} (${created.phone})`,
    ipAddress: req.ip,
  });
  res.status(201).json({ customer: created });
});

router.get('/customers/:id', requireAuth, async (req, res) => {
  const customer = await db.findById('customers', String(req.params.id));
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const [bills, payments, notifications, scheduledCalls] = await Promise.all([
    db.findWhere('bills', { customerId: customer.id }),
    db.findWhere('payments', { customerId: customer.id }),
    db.findWhere('notifications', { customerId: customer.id }),
    db.findWhere('scheduledCalls', { customerId: customer.id }),
  ]);

  bills.sort((a, b) => String(b.billDate).localeCompare(String(a.billDate)));
  payments.sort((a, b) => String(b.paymentDate).localeCompare(String(a.paymentDate)));
  notifications.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  scheduledCalls.sort((a, b) => String(b.scheduledFor || b.createdAt).localeCompare(String(a.scheduledFor || a.createdAt)));

  const activeBills = bills.filter((b) => b.status !== 'cancelled');
  const totalPurchaseAmount = activeBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0);
  const totalPaid = activeBills.reduce((s, b) => s + Number(b.amountPaid || 0), 0);
  const outstandingBalance = activeBills.reduce((s, b) => s + Number(b.balanceAmount || 0), 0);

  res.json({
    customer: {
      ...customer,
      totalBills: activeBills.length,
      totalPurchaseAmount: Math.round(totalPurchaseAmount * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      outstandingBalance: Math.round(outstandingBalance * 100) / 100,
    },
    bills,
    payments,
    notifications,
    scheduledCalls,
  });
});

router.get('/customers/:id/bills', requireAuth, async (req, res) => {
  const bills = await db.findWhere('bills', { customerId: String(req.params.id) });
  bills.sort((a, b) => String(b.billDate).localeCompare(String(a.billDate)));
  res.json({ bills });
});

router.put('/customers/:id', requireAuth, async (req, res) => {
  const parsed = customerSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update input.' });
  }
  const id = String(req.params.id);
  const existing = await db.findById('customers', id);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });

  if (parsed.data.phone) {
    const phoneKey = normalizePhoneKey(parsed.data.phone);
    const all = await db.findAll('customers');
    const dup = all.find((c) => c.id !== id && normalizePhoneKey(String(c.phone || '')) === phoneKey);
    if (dup) {
      return res.status(409).json({ error: `Phone number already belongs to ${dup.name}.` });
    }
  }

  const updated = await db.updateById('customers', id, parsed.data);
  await db.logAudit({
    action: 'CUSTOMER_UPDATED',
    entityType: 'customer',
    entityId: id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Updated customer ${updated.name}`,
    ipAddress: req.ip,
  });
  res.json({ customer: updated });
});

// ─── CATEGORIES ───────────────────────────────────────────────────────────────
const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  metalType: z.enum(['gold', 'silver']),
  description: z.string().trim().max(200).optional().default(''),
});

router.get('/categories', requireAuth, async (req, res) => {
  const metalType = String(req.query.metalType || '').trim();
  let categories = await db.findAll('categories');
  if (metalType === 'gold' || metalType === 'silver') {
    categories = categories.filter((c) => c.metalType === metalType);
  }
  categories.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  res.json({ categories });
});

router.post('/categories', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category.' });
  }
  const all = await db.findAll('categories');
  const dup = all.find(
    (c) =>
      c.metalType === parsed.data.metalType &&
      String(c.name).toLowerCase() === parsed.data.name.toLowerCase()
  );
  if (dup) {
    return res.status(409).json({ error: 'Category already exists for this metal type.' });
  }
  const created = await db.create('categories', { ...parsed.data, isActive: true });
  res.status(201).json({ category: created });
});

router.put('/categories/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const parsed = categorySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category update.' });
  }
  const updated = await db.updateById('categories', String(req.params.id), parsed.data);
  if (!updated) return res.status(404).json({ error: 'Category not found.' });
  res.json({ category: updated });
});

router.delete('/categories/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const ok = await db.deleteById('categories', String(req.params.id));
  if (!ok) return res.status(404).json({ error: 'Category not found.' });
  res.json({ ok: true });
});

// ─── PRODUCTS & INVENTORY ─────────────────────────────────────────────────────
const productSchema = z.object({
  sku: z.string().trim().min(2).max(40).optional(),
  productName: z.string().trim().min(2, 'Product name is required').max(120),
  category: z.string().trim().min(2, 'Category is required').max(60),
  metalType: z.enum(['gold', 'silver']),
  purity: z.string().trim().min(1, 'Purity is required').max(24),
  grossWeight: z.coerce.number().min(0.001, 'Gross weight must be > 0').max(100000),
  stoneWeight: z.coerce.number().min(0).max(100000).default(0),
  makingChargeType: z.enum(['per_gram', 'percentage', 'fixed']).default('percentage'),
  makingChargeValue: z.coerce.number().min(0).default(0),
  wastageType: z.enum(['percentage', 'weight']).default('percentage'),
  wastageValue: z.coerce.number().min(0).default(0),
  stoneCharge: z.coerce.number().min(0).default(0),
  stockQuantity: z.coerce.number().int().min(0).default(1),
  lowStockThreshold: z.coerce.number().int().min(0).default(2),
  costPrice: z.coerce.number().min(0).default(0),
  images: z.array(safeImageUrl).max(6).optional().default([]),
  description: z.string().trim().max(500).optional().default(''),
});

export function computeProductStatus(qty: number, threshold: number): 'available' | 'low_stock' | 'sold_out' {
  if (qty <= 0) return 'sold_out';
  if (qty <= threshold) return 'low_stock';
  return 'available';
}

router.get('/products', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const metalType = String(req.query.metalType || '').trim();
  const category = String(req.query.category || '').trim();
  const purity = String(req.query.purity || '').trim();
  const status = String(req.query.status || '').trim();

  let products = await db.findAll('products');
  if (metalType === 'gold' || metalType === 'silver') {
    products = products.filter((p) => p.metalType === metalType);
  }
  if (category) {
    products = products.filter((p) => p.category === category);
  }
  if (purity) {
    products = products.filter((p) => p.purity === purity);
  }
  if (status) {
    products = products.filter((p) => p.status === status);
  }
  if (q) {
    products = products.filter(
      (p) =>
        String(p.productName || '').toLowerCase().includes(q) ||
        String(p.sku || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q)
    );
  }

  products.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  res.json({ products });
});

router.get('/products/:id', requireAuth, async (req, res) => {
  const product = await db.findById('products', String(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  const logs = await db.findWhere('inventoryLogs', { productId: product.id });
  logs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  res.json({ product, logs });
});

router.post('/products', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product details.' });
  }
  const d = parsed.data;
  if (d.stoneWeight > d.grossWeight) {
    return res.status(400).json({ error: 'Stone weight cannot exceed gross weight.' });
  }

  const netMetalWeight = roundWeight(d.grossWeight - d.stoneWeight);
  const sku =
    d.sku ||
    `GC-${d.metalType === 'gold' ? 'G' : 'S'}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  const dup = await db.findOne('products', { sku });
  if (dup) return res.status(409).json({ error: `SKU "${sku}" is already in use.` });

  const status = computeProductStatus(d.stockQuantity, d.lowStockThreshold);
  const created = await db.create('products', {
    ...d,
    sku,
    grossWeight: roundWeight(d.grossWeight),
    stoneWeight: roundWeight(d.stoneWeight),
    netMetalWeight,
    soldQuantity: 0,
    images: d.images.filter(Boolean),
    status,
    isDemo: false,
  });

  if (d.stockQuantity > 0) {
    await db.create('inventoryLogs', {
      productId: created.id,
      productName: created.productName,
      metalType: created.metalType,
      changeType: 'stock_in',
      quantityDelta: d.stockQuantity,
      weightDelta: roundWeight(netMetalWeight * d.stockQuantity),
      previousQty: 0,
      newQty: d.stockQuantity,
      reference: sku,
      reason: 'Initial catalogue entry',
      createdBy: req.user!.name,
    });
  }

  await db.logAudit({
    action: 'PRODUCT_CREATED',
    entityType: 'product',
    entityId: created.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Added ${created.productName} (${sku}) qty ${created.stockQuantity}`,
    ipAddress: req.ip,
  });
  res.status(201).json({ product: created });
});

router.put('/products/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product update.' });
  }
  const id = String(req.params.id);
  const existing = await db.findById('products', id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const gross = roundWeight(parsed.data.grossWeight ?? existing.grossWeight);
  const stone = roundWeight(parsed.data.stoneWeight ?? existing.stoneWeight);
  if (stone > gross) {
    return res.status(400).json({ error: 'Stone weight cannot exceed gross weight.' });
  }
  const netMetalWeight = roundWeight(gross - stone);
  const qty = parsed.data.stockQuantity ?? existing.stockQuantity;
  const threshold = parsed.data.lowStockThreshold ?? existing.lowStockThreshold;
  const status = computeProductStatus(qty, threshold);

  const updated = await db.updateById('products', id, {
    ...parsed.data,
    grossWeight: gross,
    stoneWeight: stone,
    netMetalWeight,
    stockQuantity: qty,
    lowStockThreshold: threshold,
    status,
  });

  if (qty !== existing.stockQuantity) {
    const delta = qty - existing.stockQuantity;
    await db.create('inventoryLogs', {
      productId: id,
      productName: updated.productName,
      metalType: updated.metalType,
      changeType: 'adjustment',
      quantityDelta: delta,
      weightDelta: roundWeight(netMetalWeight * delta),
      previousQty: existing.stockQuantity,
      newQty: qty,
      reference: updated.sku,
      reason: 'Updated via product edit',
      createdBy: req.user!.name,
    });
  }

  res.json({ product: updated });
});

router.delete('/products/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = String(req.params.id);
  const existing = await db.findById('products', id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  await db.deleteById('products', id);
  await db.logAudit({
    action: 'PRODUCT_DELETED',
    entityType: 'product',
    entityId: id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `Deleted product ${existing.productName} (${existing.sku})`,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

router.post('/inventory/:productId/adjust', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const schema = z.object({
    changeType: z.enum(['stock_in', 'stock_out', 'adjustment']),
    quantityDelta: z.coerce.number().int().refine((n) => n !== 0, 'Quantity change must be non-zero'),
    reason: z.string().trim().min(2, 'Please enter a reason for this stock adjustment').max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid adjustment.' });
  }
  const product = await db.findById('products', String(req.params.productId));
  if (!product) return res.status(404).json({ error: 'Product not found.' });

  const newQty = Number(product.stockQuantity) + parsed.data.quantityDelta;
  if (newQty < 0) {
    return res.status(400).json({ error: 'Stock quantity cannot become negative.' });
  }
  const status = computeProductStatus(newQty, Number(product.lowStockThreshold ?? 2));
  const updated = await db.updateById('products', product.id, { stockQuantity: newQty, status });

  const log = await db.create('inventoryLogs', {
    productId: product.id,
    productName: product.productName,
    metalType: product.metalType,
    changeType: parsed.data.changeType,
    quantityDelta: parsed.data.quantityDelta,
    weightDelta: roundWeight(Number(product.netMetalWeight) * parsed.data.quantityDelta),
    previousQty: product.stockQuantity,
    newQty,
    reference: product.sku,
    reason: parsed.data.reason,
    createdBy: req.user!.name,
  });

  res.json({ product: updated, log });
});

router.get('/inventory', requireAuth, async (_req, res) => {
  const [products, logs] = await Promise.all([db.findAll('products'), db.findAll('inventoryLogs')]);
  const goldStockPieces = products
    .filter((p) => p.metalType === 'gold')
    .reduce((s, p) => s + Number(p.stockQuantity || 0), 0);
  const goldStockGrams = roundWeight(
    products
      .filter((p) => p.metalType === 'gold')
      .reduce((s, p) => s + Number(p.netMetalWeight || 0) * Number(p.stockQuantity || 0), 0)
  );
  const silverStockPieces = products
    .filter((p) => p.metalType === 'silver')
    .reduce((s, p) => s + Number(p.stockQuantity || 0), 0);
  const silverStockGrams = roundWeight(
    products
      .filter((p) => p.metalType === 'silver')
      .reduce((s, p) => s + Number(p.netMetalWeight || 0) * Number(p.stockQuantity || 0), 0)
  );
  const totalSoldPieces = products.reduce((s, p) => s + Number(p.soldQuantity || 0), 0);
  const lowStock = products.filter((p) => Number(p.stockQuantity) <= Number(p.lowStockThreshold ?? 2));

  logs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  res.json({
    summary: {
      totalSkus: products.length,
      goldStockPieces,
      goldStockGrams,
      silverStockPieces,
      silverStockGrams,
      totalSoldPieces,
      lowStockCount: lowStock.length,
    },
    products,
    lowStock,
    logs: logs.slice(0, 100),
  });
});

router.get('/inventory/low-stock', requireAuth, async (_req, res) => {
  const products = await db.findAll('products');
  const lowStock = products.filter((p) => Number(p.stockQuantity) <= Number(p.lowStockThreshold ?? 2));
  res.json({ products: lowStock });
});

// ─── GOLD & SILVER RATES ──────────────────────────────────────────────────────
const rateSchema = z.object({
  metalType: z.enum(['gold', 'silver']),
  purity: z.string().trim().min(1, 'Purity is required').max(20),
  ratePerGram: z.coerce.number().positive('Rate per gram must be greater than 0').max(1000000),
  effectiveAt: z.string().optional(),
  notes: z.string().trim().max(240).optional().default(''),
});

const batchRateSchema = z.object({
  rates: z.array(rateSchema).min(1),
});

router.post('/rates', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  // Supports single rate object or { rates: [...] } batch update
  if (Array.isArray(req.body?.rates)) {
    const parsed = batchRateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid rate data.' });
    }
    const created: any[] = [];
    for (const r of parsed.data.rates) {
      const eff = r.effectiveAt ? new Date(r.effectiveAt) : new Date();
      const rec = await db.create('metalRates', {
        metalType: r.metalType,
        purity: r.purity,
        ratePerGram: Math.round(r.ratePerGram * 100) / 100,
        currency: 'INR',
        source: 'manual',
        sourceLabel: 'Manual shop entry',
        effectiveAt: Number.isNaN(eff.getTime()) ? new Date().toISOString() : eff.toISOString(),
        notes: r.notes,
        updatedBy: req.user!.id,
        updatedByName: req.user!.name,
        isDemo: false,
      });
      created.push(rec);
    }
    await db.logAudit({
      action: 'RATES_UPDATED',
      entityType: 'metalRate',
      userId: req.user!.id,
      userName: req.user!.name,
      details: `Recorded ${created.length} manual metal rate entries`,
      ipAddress: req.ip,
    });
    return res.status(201).json({ rates: created });
  }

  const parsed = rateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid rate data.' });
  }
  const r = parsed.data;
  const eff = r.effectiveAt ? new Date(r.effectiveAt) : new Date();
  const created = await db.create('metalRates', {
    metalType: r.metalType,
    purity: r.purity,
    ratePerGram: Math.round(r.ratePerGram * 100) / 100,
    currency: 'INR',
    source: 'manual',
    sourceLabel: 'Manual shop entry',
    effectiveAt: Number.isNaN(eff.getTime()) ? new Date().toISOString() : eff.toISOString(),
    notes: r.notes,
    updatedBy: req.user!.id,
    updatedByName: req.user!.name,
    isDemo: false,
  });
  await db.logAudit({
    action: 'RATE_UPDATED',
    entityType: 'metalRate',
    entityId: created.id,
    userId: req.user!.id,
    userName: req.user!.name,
    details: `${r.metalType.toUpperCase()} ${r.purity} set to ₹${created.ratePerGram}/g`,
    ipAddress: req.ip,
  });
  res.status(201).json({ rate: created });
});

router.post('/rates/sync-external', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const settings = await db.getSettings();
  const fetched = await fetchExternalMetalRates(settings.metalRateApiEndpoint || undefined);
  if (!fetched.ok || !fetched.rates) {
    return res.status(400).json({ error: fetched.error || 'External rate API unavailable.' });
  }
  const now = new Date().toISOString();
  const created: any[] = [];
  for (const r of fetched.rates) {
    created.push(
      await db.create('metalRates', {
        metalType: r.metalType,
        purity: r.purity,
        ratePerGram: r.ratePerGram,
        currency: 'INR',
        source: 'external_api',
        sourceLabel: fetched.sourceLabel || 'External API',
        effectiveAt: now,
        notes: 'Synced from external rate API',
        updatedBy: req.user!.id,
        updatedByName: req.user!.name,
        isDemo: false,
      })
    );
  }
  res.json({ ok: true, rates: created, sourceLabel: fetched.sourceLabel });
});

router.get('/rates/current', requireAuth, async (_req, res) => {
  const all = await db.findAll('metalRates');
  all.sort((a, b) => new Date(b.effectiveAt).getTime() - new Date(a.effectiveAt).getTime());

  const grouped = new Map<string, any[]>();
  for (const r of all) {
    const key = `${r.metalType}:${r.purity}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(r);
  }

  const current: any[] = [];
  for (const [, list] of grouped.entries()) {
    const latest = list[0];
    const previous = list[1] || null;
    const change = previous ? Math.round((latest.ratePerGram - previous.ratePerGram) * 100) / 100 : 0;
    const changePercent =
      previous && previous.ratePerGram > 0
        ? Math.round(((latest.ratePerGram - previous.ratePerGram) / previous.ratePerGram) * 10000) / 100
        : 0;
    current.push({
      ...latest,
      ratePer10Gram: Math.round(latest.ratePerGram * 10 * 100) / 100,
      previousRatePerGram: previous ? previous.ratePerGram : null,
      change,
      changePercent,
    });
  }

  const order = ['24K', '22K', '20K', '18K', '999', '925'];
  current.sort((a, b) => {
    if (a.metalType !== b.metalType) return a.metalType === 'gold' ? -1 : 1;
    const ia = order.indexOf(a.purity);
    const ib = order.indexOf(b.purity);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const externalConfigured = Boolean(process.env.METAL_RATE_API_URL && process.env.METAL_RATE_API_KEY);
  res.json({
    gold: current.filter((r) => r.metalType === 'gold'),
    silver: current.filter((r) => r.metalType === 'silver'),
    all: current,
    externalApiConfigured: externalConfigured,
  });
});

router.get('/rates/history', requireAuth, async (req, res) => {
  const metalType = String(req.query.metalType || '').trim();
  const purity = String(req.query.purity || '').trim();
  const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : null;
  const endDate = req.query.endDate ? new Date(String(req.query.endDate)) : null;
  if (endDate && !Number.isNaN(endDate.getTime())) {
    endDate.setHours(23, 59, 59, 999);
  }

  let list = await db.findAll('metalRates');
  if (metalType === 'gold' || metalType === 'silver') {
    list = list.filter((r) => r.metalType === metalType);
  }
  if (purity) {
    list = list.filter((r) => r.purity === purity);
  }
  if (startDate && !Number.isNaN(startDate.getTime())) {
    list = list.filter((r) => new Date(r.effectiveAt).getTime() >= startDate.getTime());
  }
  if (endDate && !Number.isNaN(endDate.getTime())) {
    list = list.filter((r) => new Date(r.effectiveAt).getTime() <= endDate.getTime());
  }

  list.sort((a, b) => new Date(a.effectiveAt).getTime() - new Date(b.effectiveAt).getTime());

  const ratesValues = list.map((r) => Number(r.ratePerGram));
  const stats =
    ratesValues.length > 0
      ? {
          count: ratesValues.length,
          highest: Math.max(...ratesValues),
          lowest: Math.min(...ratesValues),
          average: Math.round((ratesValues.reduce((s, v) => s + v, 0) / ratesValues.length) * 100) / 100,
          firstRate: ratesValues[0],
          latestRate: ratesValues[ratesValues.length - 1],
          change: Math.round((ratesValues[ratesValues.length - 1] - ratesValues[0]) * 100) / 100,
          changePercent:
            ratesValues[0] > 0
              ? Math.round(((ratesValues[ratesValues.length - 1] - ratesValues[0]) / ratesValues[0]) * 10000) /
                100
              : 0,
        }
      : null;

  res.json({ history: list, stats });
});

router.get('/rates/compare', requireAuth, async (req, res) => {
  const metalType = req.query.metalType === 'silver' ? 'silver' : 'gold';
  const purity = String(req.query.purity || (metalType === 'gold' ? '22K' : '999'));
  const range = String(req.query.range || '30d');

  const now = new Date();
  let start = new Date(now);
  let end = new Date(now);

  switch (range) {
    case 'today_vs_yesterday':
      start.setDate(now.getDate() - 2);
      start.setHours(0, 0, 0, 0);
      break;
    case '7d':
      start.setDate(now.getDate() - 7);
      break;
    case '30d':
      start.setDate(now.getDate() - 30);
      break;
    case 'month_vs_prev':
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      break;
    case '3m':
      start.setMonth(now.getMonth() - 3);
      break;
    case '6m':
      start.setMonth(now.getMonth() - 6);
      break;
    case 'year_vs_prev':
      start = new Date(now.getFullYear() - 1, 0, 1);
      break;
    case 'custom':
      if (req.query.startDate) start = new Date(String(req.query.startDate));
      if (req.query.endDate) {
        end = new Date(String(req.query.endDate));
        end.setHours(23, 59, 59, 999);
      }
      break;
    default:
      start.setDate(now.getDate() - 30);
  }

  const all = await db.findAll('metalRates');
  const filtered = all
    .filter(
      (r) =>
        r.metalType === metalType &&
        r.purity === purity &&
        new Date(r.effectiveAt).getTime() >= start.getTime() &&
        new Date(r.effectiveAt).getTime() <= end.getTime()
    )
    .sort((a, b) => new Date(a.effectiveAt).getTime() - new Date(b.effectiveAt).getTime());

  const values = filtered.map((r) => Number(r.ratePerGram));
  const stats =
    values.length > 0
      ? {
          count: values.length,
          highest: Math.max(...values),
          lowest: Math.min(...values),
          average: Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 100) / 100,
          firstRate: values[0],
          latestRate: values[values.length - 1],
          change: Math.round((values[values.length - 1] - values[0]) * 100) / 100,
          changePercent:
            values[0] > 0
              ? Math.round(((values[values.length - 1] - values[0]) / values[0]) * 10000) / 100
              : 0,
        }
      : null;

  // Monthly & yearly averages from available real records only
  const sameSeries = all.filter((r) => r.metalType === metalType && r.purity === purity);
  const byMonth = new Map<string, number[]>();
  for (const r of sameSeries) {
    const dt = new Date(r.effectiveAt);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key)!.push(Number(r.ratePerGram));
  }
  const monthlyComparison = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, arr]) => ({
      month,
      average: Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 100) / 100,
      high: Math.max(...arr),
      low: Math.min(...arr),
      entries: arr.length,
    }));

  res.json({
    metalType,
    purity,
    range,
    series: filtered,
    stats,
    monthlyComparison,
  });
});

router.get('/rates/:id', requireAuth, async (req, res) => {
  const rate = await db.findById('metalRates', String(req.params.id));
  if (!rate) return res.status(404).json({ error: 'Rate record not found.' });
  res.json({ rate });
});

export default router;
