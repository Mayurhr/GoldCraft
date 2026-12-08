import mongoose, { Schema, type Model } from 'mongoose';

export type UserRole = 'admin' | 'manager' | 'staff';
export type MetalType = 'gold' | 'silver';
export type MakingChargeType = 'per_gram' | 'percentage' | 'fixed';
export type WastageChargeType = 'percentage' | 'weight';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer';
export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid';
export type BillStatus = 'finalized' | 'cancelled';
export type ProductStatus = 'available' | 'low_stock' | 'sold_out' | 'archived';
export type NotificationChannel = 'whatsapp' | 'sms';
export type NotificationStatus = 'sent' | 'failed' | 'queued';

const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    phone: { type: String, default: '', trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'manager', 'staff'], default: 'staff', index: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const CustomerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    phone: { type: String, required: true, unique: true, trim: true, index: true },
    email: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    notes: { type: String, default: '' },
    smsConsent: { type: Boolean, default: true },
    whatsappConsent: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const CategorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    metalType: { type: String, enum: ['gold', 'silver'], required: true, index: true },
    description: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
CategorySchema.index({ name: 1, metalType: 1 }, { unique: true });

const ProductSchema = new Schema(
  {
    sku: { type: String, required: true, unique: true, trim: true },
    productName: { type: String, required: true, trim: true, index: true },
    category: { type: String, required: true, trim: true, index: true },
    metalType: { type: String, enum: ['gold', 'silver'], required: true, index: true },
    purity: { type: String, required: true, trim: true, index: true },
    grossWeight: { type: Number, required: true, min: 0 },
    stoneWeight: { type: Number, default: 0, min: 0 },
    netMetalWeight: { type: Number, required: true, min: 0 },
    makingChargeType: { type: String, enum: ['per_gram', 'percentage', 'fixed'], default: 'percentage' },
    makingChargeValue: { type: Number, default: 0, min: 0 },
    wastageType: { type: String, enum: ['percentage', 'weight'], default: 'percentage' },
    wastageValue: { type: Number, default: 0, min: 0 },
    stoneCharge: { type: Number, default: 0, min: 0 },
    stockQuantity: { type: Number, default: 1, min: 0 },
    soldQuantity: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 2, min: 0 },
    costPrice: { type: Number, default: 0, min: 0 },
    images: { type: [String], default: [] },
    description: { type: String, default: '' },
    status: { type: String, enum: ['available', 'low_stock', 'sold_out', 'archived'], default: 'available', index: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const InventoryLogSchema = new Schema(
  {
    productId: { type: String, required: true, index: true },
    productName: { type: String, required: true },
    metalType: { type: String, enum: ['gold', 'silver'], required: true },
    changeType: { type: String, enum: ['stock_in', 'stock_out', 'sale', 'cancellation_restore', 'adjustment'], required: true },
    quantityDelta: { type: Number, required: true },
    weightDelta: { type: Number, default: 0 },
    previousQty: { type: Number, required: true },
    newQty: { type: Number, required: true },
    reference: { type: String, default: '' },
    reason: { type: String, default: '' },
    createdBy: { type: String, required: true },
  },
  { timestamps: true }
);

const MetalRateSchema = new Schema(
  {
    metalType: { type: String, enum: ['gold', 'silver'], required: true, index: true },
    purity: { type: String, required: true, trim: true, index: true },
    ratePerGram: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    source: { type: String, enum: ['manual', 'external_api'], default: 'manual' },
    sourceLabel: { type: String, default: 'Manual shop entry' },
    effectiveAt: { type: Date, required: true, index: true },
    notes: { type: String, default: '' },
    updatedBy: { type: String, required: true },
    updatedByName: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);
MetalRateSchema.index({ metalType: 1, purity: 1, effectiveAt: -1 });

const BillSchema = new Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, index: true },
    publicToken: { type: String, required: true, unique: true, index: true },
    customerId: { type: String, required: true, index: true },
    customerSnapshot: {
      name: String,
      phone: String,
      email: String,
      address: String,
    },
    billDate: { type: Date, required: true, index: true },
    subtotal: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    taxableAmount: { type: Number, required: true },
    gstPercent: { type: Number, required: true },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    taxAmount: { type: Number, required: true },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    amountPaid: { type: Number, default: 0 },
    balanceAmount: { type: Number, required: true },
    paymentMethod: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer'], default: 'cash' },
    paymentStatus: { type: String, enum: ['paid', 'partially_paid', 'unpaid'], required: true, index: true },
    status: { type: String, enum: ['finalized', 'cancelled'], default: 'finalized', index: true },
    cancelReason: { type: String, default: '' },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, default: '' },
    remarks: { type: String, default: '' },
    shopDetailsSnapshot: {
      shopName: String,
      tagline: String,
      address: String,
      phone: String,
      secondaryPhone: String,
      email: String,
      gstin: String,
      openingHours: String,
      logoUrl: String,
      thankYouMessage: String,
    },
    billingRulesSnapshot: {
      gstPercent: Number,
      roundOffEnabled: Boolean,
    },
    createdBy: { type: String, required: true },
    createdByName: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const BillItemSchema = new Schema(
  {
    billId: { type: String, required: true, index: true },
    productId: { type: String, default: null },
    isCustom: { type: Boolean, default: false },
    deductInventory: { type: Boolean, default: false },
    quantity: { type: Number, default: 1, min: 1 },
    itemName: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    metalType: { type: String, enum: ['gold', 'silver'], required: true },
    purity: { type: String, required: true, trim: true },
    grossWeight: { type: Number, required: true, min: 0 },
    stoneWeight: { type: Number, default: 0, min: 0 },
    netMetalWeight: { type: Number, required: true, min: 0 },
    ratePerGram: { type: Number, required: true, min: 0 },
    metalValue: { type: Number, required: true },
    makingChargeType: { type: String, enum: ['per_gram', 'percentage', 'fixed'], default: 'percentage' },
    makingChargeInput: { type: Number, default: 0 },
    makingCharge: { type: Number, default: 0 },
    wastageType: { type: String, enum: ['percentage', 'weight'], default: 'percentage' },
    wastageInput: { type: Number, default: 0 },
    wastageCharge: { type: Number, default: 0 },
    stoneCharge: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    taxableValue: { type: Number, required: true },
    taxAmount: { type: Number, required: true },
    itemTotal: { type: Number, required: true },
    imageUrl: { type: String, default: '' },
    remarks: { type: String, default: '' },
  },
  { timestamps: true }
);

const PaymentSchema = new Schema(
  {
    billId: { type: String, required: true, index: true },
    invoiceNumber: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0.01 },
    paymentType: { type: String, enum: ['full', 'partial', 'advance'], default: 'full' },
    paymentMethod: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer'], required: true },
    transactionReference: { type: String, default: '' },
    notes: { type: String, default: '' },
    paymentDate: { type: Date, required: true, index: true },
    receivedBy: { type: String, required: true },
    receivedByName: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const NotificationSchema = new Schema(
  {
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, default: '' },
    billId: { type: String, required: true, index: true },
    invoiceNumber: { type: String, default: '' },
    channel: { type: String, enum: ['whatsapp', 'sms'], required: true },
    phone: { type: String, required: true },
    messageType: { type: String, enum: ['ebill', 'congratulations', 'payment_receipt'], default: 'ebill' },
    messageBody: { type: String, required: true },
    status: { type: String, enum: ['sent', 'failed', 'queued'], required: true, index: true },
    providerName: { type: String, default: 'unconfigured' },
    providerMessageId: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    sentAt: { type: Date, default: null },
    retryCount: { type: Number, default: 0 },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);

const ShopSettingsSchema = new Schema(
  {
    key: { type: String, default: 'primary', unique: true },
    shopName: { type: String, default: 'GoldCraft Jewellers' },
    tagline: { type: String, default: 'BIS Hallmarked Gold & Fine Silver' },
    address: { type: String, default: '42 Zaveri Bazaar, Kalbadevi, Mumbai, Maharashtra 400002' },
    phone: { type: String, default: '+91 22 2342 8890' },
    secondaryPhone: { type: String, default: '+91 98200 11223' },
    email: { type: String, default: 'care@goldcraftjewellers.in' },
    gstin: { type: String, default: '' },
    openingHours: { type: String, default: 'Mon – Sun, 10:30 AM – 8:30 PM (Tue Closed)' },
    logoUrl: { type: String, default: '' },
    thankYouMessage: { type: String, default: 'Thank you for choosing GoldCraft. We wish you happiness and lasting prosperity.' },
    invoicePrefix: { type: String, default: 'GC' },
    nextInvoiceSequence: { type: Number, default: 1001 },
    defaultGstPercent: { type: Number, default: 3 },
    defaultGoldMakingType: { type: String, enum: ['per_gram', 'percentage', 'fixed'], default: 'percentage' },
    defaultGoldMakingValue: { type: Number, default: 10 },
    defaultSilverMakingType: { type: String, enum: ['per_gram', 'percentage', 'fixed'], default: 'per_gram' },
    defaultSilverMakingValue: { type: Number, default: 15 },
    defaultWastageType: { type: String, enum: ['percentage', 'weight'], default: 'percentage' },
    defaultWastageValue: { type: Number, default: 0 },
    roundOffEnabled: { type: Boolean, default: true },
    defaultPaymentMethod: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer'], default: 'upi' },
    congratulationsTemplate: {
      type: String,
      default:
        'Dear {customerName},\n\nThank you for choosing {shopName}!\n\nCongratulations on your beautiful new {metalSummary} purchase. We wish you happiness and prosperity.\n\nYour digital purchase invoice is ready.\nInvoice Number: {invoiceNumber}\nTotal Amount: {grandTotal}\nView your invoice: {invoiceLink}\n\nThank you for shopping with us!',
    },
    smsSenderId: { type: String, default: 'GLDCRF' },
    whatsappTemplateName: { type: String, default: 'goldcraft_invoice_receipt' },
  },
  { timestamps: true }
);

const ExpenseSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    expenseDate: { type: Date, required: true, index: true },
    paymentMethod: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer'], default: 'cash' },
    notes: { type: String, default: '' },
    createdBy: { type: String, required: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const AuditLogSchema = new Schema(
  {
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: String, default: '' },
    userId: { type: String, default: '' },
    userName: { type: String, default: '' },
    details: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
  },
  { timestamps: true }
);

function getModel<T>(name: string, schema: Schema): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema);
}

export const UserModel = getModel<any>('User', UserSchema);
export const CustomerModel = getModel<any>('Customer', CustomerSchema);
export const CategoryModel = getModel<any>('Category', CategorySchema);
export const ProductModel = getModel<any>('Product', ProductSchema);
export const InventoryLogModel = getModel<any>('InventoryLog', InventoryLogSchema);
export const MetalRateModel = getModel<any>('MetalRate', MetalRateSchema);
export const BillModel = getModel<any>('Bill', BillSchema);
export const BillItemModel = getModel<any>('BillItem', BillItemSchema);
export const PaymentModel = getModel<any>('Payment', PaymentSchema);
export const NotificationModel = getModel<any>('Notification', NotificationSchema);
export const ShopSettingsModel = getModel<any>('ShopSettings', ShopSettingsSchema);
export const ExpenseModel = getModel<any>('Expense', ExpenseSchema);
export const AuditLogModel = getModel<any>('AuditLog', AuditLogSchema);
