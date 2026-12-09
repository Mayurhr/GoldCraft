import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import {
  AuditLogModel,
  BillItemModel,
  BillModel,
  CategoryModel,
  CustomerModel,
  ExpenseModel,
  InventoryLogModel,
  MetalRateModel,
  NotificationModel,
  PaymentModel,
  ProductModel,
  ScheduledCallModel,
  ShopSettingsModel,
  UserModel,
} from '../models/index.ts';
import { calculateBillServerSide } from '../services/calculationService.ts';

export type CollectionName =
  | 'users'
  | 'customers'
  | 'categories'
  | 'products'
  | 'inventoryLogs'
  | 'metalRates'
  | 'bills'
  | 'billItems'
  | 'payments'
  | 'notifications'
  | 'scheduledCalls'
  | 'shopSettings'
  | 'expenses'
  | 'auditLogs';

type StoreShape = Record<CollectionName, any[]>;

const MODEL_MAP: Record<CollectionName, mongoose.Model<any>> = {
  users: UserModel,
  customers: CustomerModel,
  categories: CategoryModel,
  products: ProductModel,
  inventoryLogs: InventoryLogModel,
  metalRates: MetalRateModel,
  bills: BillModel,
  billItems: BillItemModel,
  payments: PaymentModel,
  notifications: NotificationModel,
  scheduledCalls: ScheduledCallModel,
  shopSettings: ShopSettingsModel,
  expenses: ExpenseModel,
  auditLogs: AuditLogModel,
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'goldcraft-db.json');

export const DEFAULT_GOLD_CATEGORIES = [
  'Necklace',
  'Chain',
  'Ring',
  'Bangles',
  'Earrings',
  'Bracelet',
  'Mangalsutra',
  'Pendant',
  'Anklet',
  'Other / Custom Jewellery',
];

export const DEFAULT_SILVER_CATEGORIES = [
  'Silver Chain',
  'Silver Ring',
  'Silver Anklet',
  'Silver Bracelet',
  'Silver Articles',
  'Silver Utensils',
  'Silver Coins',
  'Silver Gifts',
  'Other / Custom Silver',
];

export const DEFAULT_SHOP_SETTINGS = {
  key: 'primary',
  shopName: 'Shri Sidhi Vinayaka',
  tagline: 'BIS Hallmarked Gold & Fine Silver Jewellery',
  address: 'Main Market Road, Karnataka',
  phone: '+91 98200 11223',
  secondaryPhone: '',
  email: 'care@shrisidhivinayaka.in',
  gstin: '',
  openingHours: 'Mon – Sun, 10:30 AM – 8:30 PM',
  logoUrl: '',
  thankYouMessage:
    'Thank you for choosing Shri Sidhi Vinayaka. We wish you happiness, health, and lasting prosperity.',
  invoicePrefix: 'SSV',
  nextInvoiceSequence: 1001,
  defaultGstEnabled: true,
  defaultGstPercent: 3,
  defaultGoldMakingType: 'percentage',
  defaultGoldMakingValue: 10,
  defaultSilverMakingType: 'per_gram',
  defaultSilverMakingValue: 15,
  defaultWastageType: 'percentage',
  defaultWastageValue: 0,
  defaultDiscount: 0,
  defaultRoundingMode: 'down_10',
  roundOffEnabled: true,
  defaultPaymentMethod: 'upi',
  upiId: '',
  upiPayeeName: 'Shri Sidhi Vinayaka',
  metalRateProvider: 'manual',
  metalRateApiEndpoint: '',
  whatsappProvider: 'meta_cloud',
  congratulationsTemplate:
    'Dear {customer_name}, thank you for purchasing from {shop_name}! Your bill amount is ₹{bill_amount}. Please find your invoice here: {invoice_link}. We appreciate your visit. Visit us again!',
  smsSenderId: 'SSVJWL',
  whatsappTemplateName: 'ssv_invoice_receipt',
  aiCallEnabled: false,
  aiCallDelayMinutes: 15,
  aiCallLanguage: 'kn-IN',
  aiCallVoiceName: 'Kore',
  aiCallScript:
    'ನಮಸ್ಕಾರ! ಶ್ರೀ ಸಿದ್ಧಿ ವಿನಾಯಕ ಜ್ಯುವೆಲ್ಲರ್ಸ್‌ನಿಂದ ಮಾತನಾಡುತ್ತಿದ್ದೇವೆ. ನಮ್ಮ ಅಂಗಡಿಯಲ್ಲಿ ಚಿನ್ನಾಭರಣ ಖರೀದಿಸಿದ್ದಕ್ಕಾಗಿ ನಿಮಗೆ ಹೃತ್ಪೂರ್ವಕ ಧನ್ಯವಾದಗಳು. ನೀವು ಖರೀದಿಸಿದ ಆಭರಣ ನಿಮಗೆ ಇಷ್ಟವಾಗುತ್ತದೆ ಎಂದು ಭಾವಿಸುತ್ತೇವೆ. ಮತ್ತೊಮ್ಮೆ ನಮ್ಮ ಅಂಗಡಿಗೆ ಭೇಟಿ ನೀಡಿ. ಧನ್ಯವಾದಗಳು! ಶುಭ ದಿನ.',
  aiCallWindowStartHour: 9,
  aiCallWindowEndHour: 20,
  notifyOnPurchase: true,
};

function emptyStore(): StoreShape {
  return {
    users: [],
    customers: [],
    categories: [],
    products: [],
    inventoryLogs: [],
    metalRates: [],
    bills: [],
    billItems: [],
    payments: [],
    notifications: [],
    scheduledCalls: [],
    shopSettings: [],
    expenses: [],
    auditLogs: [],
  };
}

function normalizeDoc(doc: any): any {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = plain.id || (plain._id ? String(plain._id) : undefined);
  const { _id, __v, ...rest } = plain;
  return { id, ...rest };
}

class GoldCraftDatabase {
  private useMongo = false;
  private statusMessage = 'Initializing database...';
  private localStore: StoreShape = emptyStore();
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;

    const uri = (process.env.MONGODB_URI || '').trim();
    if (uri) {
      try {
        await mongoose.connect(uri, {
          serverSelectionTimeoutMS: 5000,
        });
        this.useMongo = true;
        this.statusMessage = 'Connected to MongoDB Atlas';
        console.log('[GoldCraft DB] Connected to MongoDB Atlas via Mongoose');
      } catch (err: any) {
        this.useMongo = false;
        this.statusMessage = `MongoDB Atlas connection failed (${err?.message || 'unreachable'}). Running with local persistent JSON storage.`;
        console.warn(`[GoldCraft DB] ${this.statusMessage}`);
        this.loadLocalStore();
      }
    } else {
      this.useMongo = false;
      this.statusMessage =
        'MONGODB_URI not configured. Running with local persistent JSON storage (/data/goldcraft-db.json). Set MONGODB_URI to switch to MongoDB Atlas.';
      console.log('[GoldCraft DB] Running with local persistent JSON storage (set MONGODB_URI for MongoDB Atlas)');
      this.loadLocalStore();
    }

    await this.ensureBootstrapDefaults();
    this.initialized = true;
  }

  getMode() {
    return {
      engine: this.useMongo ? 'mongodb' : 'local_fallback',
      connected: true,
      mongoConfigured: Boolean((process.env.MONGODB_URI || '').trim()),
      message: this.statusMessage,
    };
  }

  private loadLocalStore() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        this.localStore = { ...emptyStore(), ...parsed };
      } else {
        this.localStore = emptyStore();
        this.saveLocalStore();
      }
    } catch (err) {
      console.error('[GoldCraft DB] Failed to load local store, starting fresh:', err);
      this.localStore = emptyStore();
      this.saveLocalStore();
    }
  }

  private saveLocalStore() {
    if (this.useMongo) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.localStore, null, 2), 'utf-8');
    fs.renameSync(tmp, DATA_FILE);
  }

  async findAll(collection: CollectionName): Promise<any[]> {
    if (this.useMongo) {
      const docs = await MODEL_MAP[collection].find({}).lean();
      return docs.map(normalizeDoc);
    }
    return this.localStore[collection].map((d) => ({ ...d }));
  }

  async findById(collection: CollectionName, id: string): Promise<any | null> {
    if (!id || typeof id !== 'string') return null;
    if (this.useMongo) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await MODEL_MAP[collection].findById(id).lean();
      return normalizeDoc(doc);
    }
    const found = this.localStore[collection].find((d) => d.id === id);
    return found ? { ...found } : null;
  }

  async findOne(collection: CollectionName, predicate: Record<string, any>): Promise<any | null> {
    if (this.useMongo) {
      const doc = await MODEL_MAP[collection].findOne(predicate).lean();
      return normalizeDoc(doc);
    }
    const found = this.localStore[collection].find((item) =>
      Object.entries(predicate).every(([k, v]) => item[k] === v)
    );
    return found ? { ...found } : null;
  }

  async findWhere(collection: CollectionName, predicate: Record<string, any>): Promise<any[]> {
    if (this.useMongo) {
      const docs = await MODEL_MAP[collection].find(predicate).lean();
      return docs.map(normalizeDoc);
    }
    return this.localStore[collection]
      .filter((item) => Object.entries(predicate).every(([k, v]) => item[k] === v))
      .map((d) => ({ ...d }));
  }

  async create(collection: CollectionName, data: Record<string, any>): Promise<any> {
    if (this.useMongo) {
      const created = await MODEL_MAP[collection].create(data);
      return normalizeDoc(created);
    }
    const now = new Date().toISOString();
    const record = {
      id: data.id || crypto.randomBytes(12).toString('hex'),
      ...data,
      createdAt: data.createdAt || now,
      updatedAt: now,
    };
    this.localStore[collection].push(record);
    this.saveLocalStore();
    return { ...record };
  }

  async updateById(
    collection: CollectionName,
    id: string,
    updates: Record<string, any>
  ): Promise<any | null> {
    if (!id || typeof id !== 'string') return null;
    if (this.useMongo) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const updated = await MODEL_MAP[collection]
        .findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true })
        .lean();
      return normalizeDoc(updated);
    }
    const idx = this.localStore[collection].findIndex((d) => d.id === id);
    if (idx === -1) return null;
    const updated = {
      ...this.localStore[collection][idx],
      ...updates,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.localStore[collection][idx] = updated;
    this.saveLocalStore();
    return { ...updated };
  }

  async deleteById(collection: CollectionName, id: string): Promise<boolean> {
    if (!id || typeof id !== 'string') return false;
    if (this.useMongo) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const res = await MODEL_MAP[collection].findByIdAndDelete(id);
      return Boolean(res);
    }
    const before = this.localStore[collection].length;
    this.localStore[collection] = this.localStore[collection].filter((d) => d.id !== id);
    const changed = this.localStore[collection].length !== before;
    if (changed) this.saveLocalStore();
    return changed;
  }

  async count(collection: CollectionName): Promise<number> {
    if (this.useMongo) {
      return MODEL_MAP[collection].countDocuments();
    }
    return this.localStore[collection].length;
  }

  async getSettings(): Promise<any> {
    const existing = await this.findOne('shopSettings', { key: 'primary' });
    if (existing) return { ...DEFAULT_SHOP_SETTINGS, ...existing };
    return this.create('shopSettings', { ...DEFAULT_SHOP_SETTINGS });
  }

  async allocateInvoiceNumber(): Promise<string> {
    const year = new Date().getFullYear();
    if (this.useMongo) {
      const updated = await ShopSettingsModel.findOneAndUpdate(
        { key: 'primary' },
        { $inc: { nextInvoiceSequence: 1 } },
        { new: false, upsert: true }
      ).lean();
      const seq = (updated as any)?.nextInvoiceSequence || 1001;
      const prefix = (updated as any)?.invoicePrefix || 'SSV';
      return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
    }
    const settings = await this.getSettings();
    const seq = Number(settings.nextInvoiceSequence) || 1001;
    const prefix = String(settings.invoicePrefix || 'SSV').toUpperCase();
    await this.updateById('shopSettings', settings.id, { nextInvoiceSequence: seq + 1 });
    return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
  }

  async logAudit(entry: {
    action: string;
    entityType: string;
    entityId?: string;
    userId?: string;
    userName?: string;
    details?: string;
    ipAddress?: string;
  }) {
    try {
      await this.create('auditLogs', {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId || '',
        userId: entry.userId || '',
        userName: entry.userName || '',
        details: entry.details || '',
        ipAddress: entry.ipAddress || '',
      });
    } catch {
      // Never crash primary transaction due to audit write failure
    }
  }

  private async ensureBootstrapDefaults() {
    // 1. Ensure primary ShopSettings exist (and upgrade untouched Turn-1 default name to Shri Sidhi Vinayaka)
    const existingSettings = await this.findOne('shopSettings', { key: 'primary' });
    if (!existingSettings) {
      await this.create('shopSettings', { ...DEFAULT_SHOP_SETTINGS });
    } else if (existingSettings.shopName === 'GoldCraft Jewellers') {
      await this.updateById('shopSettings', existingSettings.id, {
        shopName: DEFAULT_SHOP_SETTINGS.shopName,
        upiPayeeName: DEFAULT_SHOP_SETTINGS.upiPayeeName,
        invoicePrefix: existingSettings.invoicePrefix === 'GC' ? 'SSV' : existingSettings.invoicePrefix,
        thankYouMessage: DEFAULT_SHOP_SETTINGS.thankYouMessage,
        aiCallScript: existingSettings.aiCallScript || DEFAULT_SHOP_SETTINGS.aiCallScript,
      });
    }

    // 2. Ensure default Gold & Silver categories exist
    const catCount = await this.count('categories');
    if (catCount === 0) {
      for (const name of DEFAULT_GOLD_CATEGORIES) {
        await this.create('categories', { name, metalType: 'gold', description: '', isActive: true });
      }
      for (const name of DEFAULT_SILVER_CATEGORIES) {
        await this.create('categories', { name, metalType: 'silver', description: '', isActive: true });
      }
    }

    // 3. If env ADMIN_INITIAL_PASSWORD is set, ensure an admin user exists & syncs
    const envPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
    const envEmail = (process.env.ADMIN_INITIAL_EMAIL || 'admin@shrisidhivinayaka.in')
      .trim()
      .toLowerCase();
    const envUsername = (process.env.ADMIN_INITIAL_USERNAME || 'admin').trim().toLowerCase();
    if (envPass && envPass.length >= 8) {
      const existingAdmin =
        (await this.findOne('users', { email: envEmail })) ||
        (await this.findOne('users', { username: envUsername }));
      const passwordHash = await bcrypt.hash(envPass, 12);
      if (!existingAdmin) {
        await this.create('users', {
          name: 'Shop Owner',
          username: envUsername,
          email: envEmail,
          phone: '+91 98200 11223',
          passwordHash,
          role: 'admin',
          isActive: true,
        });
      }
    }
  }

  async clearDemoData(): Promise<{ removed: number }> {
    const targets: CollectionName[] = [
      'customers',
      'products',
      'metalRates',
      'bills',
      'payments',
      'expenses',
      'scheduledCalls',
    ];
    let removed = 0;
    const demoBillIds = new Set<string>();
    const allBills = await this.findAll('bills');
    for (const b of allBills) {
      if (b.isDemo) demoBillIds.add(b.id);
    }

    if (this.useMongo) {
      for (const col of targets) {
        const res = await MODEL_MAP[col].deleteMany({ isDemo: true });
        removed += res.deletedCount || 0;
      }
      if (demoBillIds.size > 0) {
        await BillItemModel.deleteMany({ billId: { $in: Array.from(demoBillIds) } });
        await NotificationModel.deleteMany({ billId: { $in: Array.from(demoBillIds) } });
      }
      await InventoryLogModel.deleteMany({ reference: { $regex: /^DEMO/ } });
      return { removed };
    }

    for (const col of targets) {
      const before = this.localStore[col].length;
      this.localStore[col] = this.localStore[col].filter((d) => !d.isDemo);
      removed += before - this.localStore[col].length;
    }
    this.localStore.billItems = this.localStore.billItems.filter((i) => !demoBillIds.has(i.billId));
    this.localStore.notifications = this.localStore.notifications.filter(
      (n) => !demoBillIds.has(n.billId)
    );
    this.localStore.inventoryLogs = this.localStore.inventoryLogs.filter(
      (l) => !String(l.reference || '').startsWith('DEMO')
    );
    this.saveLocalStore();
    return { removed };
  }

  async seedDemoData(actor: { id: string; name: string }): Promise<{ seeded: boolean; counts: Record<string, number> }> {
    const existingDemoCustomers = await this.findWhere('customers', { isDemo: true });
    if (existingDemoCustomers.length > 0) {
      return {
        seeded: false,
        counts: { customers: existingDemoCustomers.length },
      };
    }

    const now = new Date();
    const daysAgo = (d: number, hour = 11) => {
      const dt = new Date(now);
      dt.setDate(dt.getDate() - d);
      dt.setHours(hour, 15, 0, 0);
      return dt.toISOString();
    };

    // 1. Seed clearly marked manual demo historical rates (last 30 days)
    const rateSeries = [
      { day: 30, g24: 7580, s999: 91.5 },
      { day: 25, g24: 7620, s999: 92.0 },
      { day: 20, g24: 7595, s999: 91.2 },
      { day: 14, g24: 7690, s999: 93.4 },
      { day: 10, g24: 7740, s999: 94.0 },
      { day: 7, g24: 7710, s999: 93.8 },
      { day: 5, g24: 7785, s999: 94.9 },
      { day: 3, g24: 7820, s999: 95.5 },
      { day: 1, g24: 7860, s999: 96.2 },
      { day: 0, g24: 7910, s999: 97.0 },
    ];

    let rateCount = 0;
    for (const pt of rateSeries) {
      const eff = daysAgo(pt.day, 10);
      const entries = [
        { metalType: 'gold', purity: '24K', ratePerGram: pt.g24 },
        { metalType: 'gold', purity: '22K', ratePerGram: Math.round(pt.g24 * 0.916) },
        { metalType: 'gold', purity: '20K', ratePerGram: Math.round(pt.g24 * 0.833) },
        { metalType: 'gold', purity: '18K', ratePerGram: Math.round(pt.g24 * 0.75) },
        { metalType: 'silver', purity: '999', ratePerGram: pt.s999 },
        { metalType: 'silver', purity: '925', ratePerGram: Number((pt.s999 * 0.925).toFixed(2)) },
      ];
      for (const e of entries) {
        await this.create('metalRates', {
          ...e,
          currency: 'INR',
          source: 'manual',
          sourceLabel: 'Demo manual rate (sample data)',
          effectiveAt: eff,
          notes: 'Sample historical entry for demonstration — update with actual daily rates.',
          updatedBy: actor.id,
          updatedByName: actor.name,
          isDemo: true,
        });
        rateCount++;
      }
    }

    // 2. Seed sample customers
    const demoCustomersInput = [
      {
        name: 'Ananya Deshmukh',
        phone: '9820411290',
        email: 'ananya.deshmukh@example.in',
        address: '14 Pali Hill, Bandra West, Mumbai 400050',
        notes: 'Prefers antique 22K bridal sets (Demo customer)',
        smsConsent: true,
        whatsappConsent: true,
      },
      {
        name: 'Rajeshwar Kulkarni',
        phone: '9819277410',
        email: 'r.kulkarni@example.in',
        address: '88 Shivaji Park, Dadar, Mumbai 400028',
        notes: 'Regular Dhanteras silver coin buyer (Demo customer)',
        smsConsent: true,
        whatsappConsent: true,
      },
      {
        name: 'Meera Nair',
        phone: '9867533201',
        email: 'meera.nair@example.in',
        address: '302 Emerald Heights, Powai, Mumbai 400076',
        notes: 'Interested in lightweight daily-wear rings (Demo customer)',
        smsConsent: true,
        whatsappConsent: false,
      },
      {
        name: 'Vikramjit Mehta',
        phone: '9920188455',
        email: 'vikram.mehta@example.in',
        address: '19 Marine Drive, Churchgate, Mumbai 400020',
        notes: 'Family wedding orders (Demo customer)',
        smsConsent: true,
        whatsappConsent: true,
      },
    ];
    const customers: any[] = [];
    for (const c of demoCustomersInput) {
      const existing = await this.findOne('customers', { phone: c.phone });
      if (existing) {
        customers.push(existing);
      } else {
        customers.push(await this.create('customers', { ...c, isDemo: true }));
      }
    }

    // 3. Seed sample jewellery catalogue using our generated studio images
    const demoProductsInput = [
      {
        sku: 'GC-G-NK101',
        productName: 'Rajwada Heritage Kundan Choker',
        category: 'Necklace',
        metalType: 'gold',
        purity: '22K',
        grossWeight: 38.45,
        stoneWeight: 4.2,
        netMetalWeight: 34.25,
        makingChargeType: 'percentage',
        makingChargeValue: 12,
        wastageType: 'percentage',
        wastageValue: 1.5,
        stoneCharge: 18500,
        stockQuantity: 2,
        soldQuantity: 1,
        lowStockThreshold: 2,
        costPrice: 245000,
        images: ['/src/assets/images/gold_necklace_kundan_1796730804038.jpg'],
        description: 'Handcrafted 22K BIS hallmarked filigree choker set with polki & cabochon stones.',
        status: 'low_stock',
      },
      {
        sku: 'GC-G-BG204',
        productName: 'Mayuri Floral Carved Kada Pair',
        category: 'Bangles',
        metalType: 'gold',
        purity: '22K',
        grossWeight: 26.8,
        stoneWeight: 0,
        netMetalWeight: 26.8,
        makingChargeType: 'percentage',
        makingChargeValue: 10,
        wastageType: 'percentage',
        wastageValue: 1,
        stoneCharge: 0,
        stockQuantity: 4,
        soldQuantity: 2,
        lowStockThreshold: 2,
        costPrice: 185000,
        images: ['/src/assets/images/gold_bangles_set_1796730804739.jpg'],
        description: 'Solid 22K traditional screw-clasp floral kada pair with deep relief engraving.',
        status: 'available',
      },
      {
        sku: 'GC-G-RG309',
        productName: 'Rava Granulation Solitaire Ring',
        category: 'Ring',
        metalType: 'gold',
        purity: '22K',
        grossWeight: 6.45,
        stoneWeight: 0.35,
        netMetalWeight: 6.1,
        makingChargeType: 'per_gram',
        makingChargeValue: 650,
        wastageType: 'percentage',
        wastageValue: 0,
        stoneCharge: 12000,
        stockQuantity: 1,
        soldQuantity: 3,
        lowStockThreshold: 2,
        costPrice: 49000,
        images: ['/src/assets/images/gold_ring_solitaire_1796730804418.jpg'],
        description: 'Fine rava beadwork cocktail ring in 22K yellow gold with prong-set solitaire.',
        status: 'low_stock',
      },
      {
        sku: 'GC-G-CH412',
        productName: 'Classic Box Link Gold Chain',
        category: 'Chain',
        metalType: 'gold',
        purity: '22K',
        grossWeight: 14.2,
        stoneWeight: 0,
        netMetalWeight: 14.2,
        makingChargeType: 'percentage',
        makingChargeValue: 8.5,
        wastageType: 'percentage',
        wastageValue: 0,
        stoneCharge: 0,
        stockQuantity: 6,
        soldQuantity: 2,
        lowStockThreshold: 2,
        costPrice: 98000,
        images: ['/src/assets/images/gold_bangles_set_1796730804739.jpg'],
        description: '20-inch daily wear solid 22K machine-finished box chain with S-hook clasp.',
        status: 'available',
      },
      {
        sku: 'GC-S-AK501',
        productName: 'Ghungroo Heritage Silver Payal Pair',
        category: 'Silver Anklet',
        metalType: 'silver',
        purity: '925',
        grossWeight: 64.5,
        stoneWeight: 0,
        netMetalWeight: 64.5,
        makingChargeType: 'per_gram',
        makingChargeValue: 22,
        wastageType: 'percentage',
        wastageValue: 0,
        stoneCharge: 0,
        stockQuantity: 9,
        soldQuantity: 4,
        lowStockThreshold: 3,
        costPrice: 5400,
        images: ['/src/assets/images/silver_anklet_coins_1796730804686.jpg'],
        description: 'Oxidized 925 sterling silver bridal anklets with delicate hand-linked bells.',
        status: 'available',
      },
      {
        sku: 'GC-S-CN602',
        productName: 'Pure 999 Silver Bullion Coin (10g)',
        category: 'Silver Coins',
        metalType: 'silver',
        purity: '999',
        grossWeight: 10,
        stoneWeight: 0,
        netMetalWeight: 10,
        makingChargeType: 'fixed',
        makingChargeValue: 150,
        wastageType: 'percentage',
        wastageValue: 0,
        stoneCharge: 0,
        stockQuantity: 24,
        soldQuantity: 15,
        lowStockThreshold: 5,
        costPrice: 930,
        images: ['/src/assets/images/silver_anklet_coins_1796730804686.jpg'],
        description: 'Assay-certified 999 fine silver minted 10g coin in velvet presentation box.',
        status: 'available',
      },
    ];

    const products: any[] = [];
    for (const p of demoProductsInput) {
      const existing = await this.findOne('products', { sku: p.sku });
      if (existing) {
        products.push(existing);
      } else {
        const created = await this.create('products', { ...p, isDemo: true });
        products.push(created);
        await this.create('inventoryLogs', {
          productId: created.id,
          productName: created.productName,
          metalType: created.metalType,
          changeType: 'stock_in',
          quantityDelta: created.stockQuantity,
          weightDelta: Number((created.netMetalWeight * created.stockQuantity).toFixed(3)),
          previousQty: 0,
          newQty: created.stockQuantity,
          reference: `DEMO-INIT-${created.sku}`,
          reason: 'Initial demo stock entry',
          createdBy: actor.name,
        });
      }
    }

    // 4. Seed sample finalized bills with server-calculated snapshots
    const settings = await this.getSettings();
    const demoBillSpecs = [
      {
        dayAgo: 18,
        customer: customers[3],
        paymentMethod: 'bank_transfer' as const,
        paidRatio: 1,
        remarks: 'Demo invoice — bridal trousseau purchase',
        items: [
          {
            productId: products[0].id,
            itemName: products[0].productName,
            category: products[0].category,
            metalType: 'gold' as const,
            purity: '22K',
            grossWeight: 38.45,
            stoneWeight: 4.2,
            ratePerGram: 6995,
            makingChargeType: 'percentage' as const,
            makingChargeInput: 12,
            wastageType: 'percentage' as const,
            wastageInput: 1.5,
            stoneCharge: 18500,
            discount: 2500,
            imageUrl: products[0].images[0],
            remarks: 'HUID stamped',
          },
        ],
      },
      {
        dayAgo: 9,
        customer: customers[1],
        paymentMethod: 'upi' as const,
        paidRatio: 1,
        remarks: 'Demo invoice — auspicious gifting',
        items: [
          {
            productId: products[4].id,
            itemName: products[4].productName,
            category: products[4].category,
            metalType: 'silver' as const,
            purity: '925',
            grossWeight: 64.5,
            stoneWeight: 0,
            ratePerGram: 86.95,
            makingChargeType: 'per_gram' as const,
            makingChargeInput: 22,
            wastageType: 'percentage' as const,
            wastageInput: 0,
            stoneCharge: 0,
            discount: 0,
            imageUrl: products[4].images[0],
            remarks: 'Gift packed',
          },
          {
            productId: products[5].id,
            itemName: 'Pure 999 Silver Bullion Coin (2 × 10g)',
            category: 'Silver Coins',
            metalType: 'silver' as const,
            purity: '999',
            grossWeight: 20,
            stoneWeight: 0,
            ratePerGram: 94.0,
            makingChargeType: 'fixed' as const,
            makingChargeInput: 300,
            wastageType: 'percentage' as const,
            wastageInput: 0,
            stoneCharge: 0,
            discount: 0,
            imageUrl: products[5].images[0],
            remarks: 'Two 10g coins',
          },
        ],
      },
      {
        dayAgo: 3,
        customer: customers[0],
        paymentMethod: 'card' as const,
        paidRatio: 0.65,
        remarks: 'Demo invoice — partial advance paid, balance on pickup',
        items: [
          {
            productId: products[1].id,
            itemName: products[1].productName,
            category: products[1].category,
            metalType: 'gold' as const,
            purity: '22K',
            grossWeight: 26.8,
            stoneWeight: 0,
            ratePerGram: 7163,
            makingChargeType: 'percentage' as const,
            makingChargeInput: 10,
            wastageType: 'percentage' as const,
            wastageInput: 1,
            stoneCharge: 0,
            discount: 1000,
            imageUrl: products[1].images[0],
            remarks: 'Size 2.4',
          },
        ],
      },
      {
        dayAgo: 0,
        customer: customers[2],
        paymentMethod: 'upi' as const,
        paidRatio: 1,
        remarks: 'Demo invoice — today sale',
        items: [
          {
            productId: products[2].id,
            itemName: products[2].productName,
            category: products[2].category,
            metalType: 'gold' as const,
            purity: '22K',
            grossWeight: 6.45,
            stoneWeight: 0.35,
            ratePerGram: 7246,
            makingChargeType: 'per_gram' as const,
            makingChargeInput: 650,
            wastageType: 'percentage' as const,
            wastageInput: 0,
            stoneCharge: 12000,
            discount: 500,
            imageUrl: products[2].images[0],
            remarks: 'Ring size 12',
          },
        ],
      },
    ];

    let billCount = 0;
    for (const spec of demoBillSpecs) {
      const pre = calculateBillServerSide({
        items: spec.items,
        billDiscount: 0,
        gstEnabled: settings.defaultGstEnabled ?? true,
        gstPercent: settings.defaultGstPercent ?? 3,
        roundingMode: (settings.defaultRoundingMode as any) ?? 'down_10',
        amountPaid: 0,
      });
      const paid = Math.round(pre.grandTotal * spec.paidRatio);
      const calc = calculateBillServerSide({
        items: spec.items,
        billDiscount: 0,
        gstEnabled: settings.defaultGstEnabled ?? true,
        gstPercent: settings.defaultGstPercent ?? 3,
        roundingMode: (settings.defaultRoundingMode as any) ?? 'down_10',
        amountPaid: paid,
      });
      const invoiceNumber = await this.allocateInvoiceNumber();
      const billDate = daysAgo(spec.dayAgo, 14);
      const bill = await this.create('bills', {
        invoiceNumber,
        publicToken: crypto.randomBytes(24).toString('base64url'),
        customerId: spec.customer.id,
        customerSnapshot: {
          name: spec.customer.name,
          phone: spec.customer.phone,
          email: spec.customer.email,
          address: spec.customer.address,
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
        paymentMethod: spec.paymentMethod,
        paymentStatus: calc.paymentStatus,
        status: 'finalized',
        remarks: spec.remarks,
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
        createdBy: actor.id,
        createdByName: actor.name,
        isDemo: true,
      });

      for (const item of calc.items) {
        await this.create('billItems', {
          billId: bill.id,
          ...item,
        });
      }

      if (calc.amountPaid > 0) {
        await this.create('payments', {
          billId: bill.id,
          invoiceNumber,
          customerId: spec.customer.id,
          customerName: spec.customer.name,
          amount: calc.amountPaid,
          paymentType: calc.balanceAmount === 0 ? 'full' : 'partial',
          paymentMethod: spec.paymentMethod,
          status: 'confirmed',
          transactionReference: `DEMO-TXN-${invoiceNumber.slice(-4)}`,
          notes: 'Initial bill payment (Demo)',
          paymentDate: billDate,
          receivedBy: actor.id,
          receivedByName: actor.name,
          confirmedBy: actor.name,
          confirmedAt: billDate,
          isDemo: true,
        });
      }
      billCount++;
    }

    // 5. Seed sample shop expenses (for honest profit report demonstration)
    const demoExpenses = [
      { title: 'Karigar Artisan Wages', category: 'Craftsmanship', amount: 28000, dayAgo: 12, paymentMethod: 'bank_transfer' },
      { title: 'Showroom Electricity & Security', category: 'Utilities', amount: 11400, dayAgo: 6, paymentMethod: 'upi' },
      { title: 'Velvet Boxes & Packaging', category: 'Packaging', amount: 6800, dayAgo: 2, paymentMethod: 'cash' },
    ];
    for (const ex of demoExpenses) {
      await this.create('expenses', {
        title: ex.title,
        category: ex.category,
        amount: ex.amount,
        expenseDate: daysAgo(ex.dayAgo, 17),
        paymentMethod: ex.paymentMethod,
        notes: 'Demo expense record',
        createdBy: actor.name,
        isDemo: true,
      });
    }

    await this.logAudit({
      action: 'DEMO_DATA_SEEDED',
      entityType: 'system',
      userId: actor.id,
      userName: actor.name,
      details: `Seeded ${customers.length} customers, ${products.length} products, ${rateCount} manual rate records, ${billCount} bills`,
    });

    return {
      seeded: true,
      counts: {
        customers: customers.length,
        products: products.length,
        metalRates: rateCount,
        bills: billCount,
        expenses: demoExpenses.length,
      },
    };
  }
}

export const db = new GoldCraftDatabase();
