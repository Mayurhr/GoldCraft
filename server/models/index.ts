import mongoose, { Schema, type Model } from 'mongoose';

export type UserRole = 'admin' | 'manager' | 'staff';
export type MetalType = 'gold' | 'silver';
export type MakingChargeType = 'per_gram' | 'percentage' | 'fixed';
export type WastageChargeType = 'percentage' | 'weight';
export type RoundingMode = 'none' | 'nearest_1' | 'down_10' | 'down_100' | 'down_1000';
export type PaymentMethod = 'cash' | 'upi' | 'qr_code' | 'card' | 'bank_transfer';
export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid' | 'pending' | 'failed';
export type BillStatus = 'finalized' | 'cancelled';
export type ProductStatus = 'available' | 'low_stock' | 'sold_out' | 'archived';
export type NotificationChannel = 'whatsapp' | 'sms' | 'voice_call';
export type NotificationStatus = 'sent' | 'delivered' | 'failed' | 'pending' | 'read';

const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, trim: true, lowercase: true, index: true },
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
    callConsent: { type: Boolean, default: true },
    preferredLanguage: { type: String, default: 'kn-IN' },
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
    gstEnabled: { type: Boolean, default: true },
    gstPercent: { type: Number, required: true },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    taxAmount: { type: Number, required: true },
    roundingMode: { type: String, enum: ['none', 'nearest_1', 'down_10', 'down_100', 'down_1000'], default: 'none' },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    amountPaid: { type: Number, default: 0 },
    balanceAmount: { type: Number, required: true },
    paymentMethod: { type: String, enum: ['cash', 'upi', 'qr_code', 'card', 'bank_transfer'], default: 'cash' },
    paymentStatus: { type: String, enum: ['paid', 'partially_paid', 'unpaid', 'pending', 'failed'], required: true, index: true },
    upiPaymentLink: { type: String, default: '' },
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
      upiId: String,
      upiPayeeName: String,
    },
    billingRulesSnapshot: {
      gstEnabled: Boolean,
      gstPercent: Number,
      roundingMode: String,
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
    paymentMethod: { type: String, enum: ['cash', 'upi', 'qr_code', 'card', 'bank_transfer'], required: true },
    status: { type: String, enum: ['confirmed', 'pending', 'failed'], default: 'confirmed', index: true },
    transactionReference: { type: String, default: '' },
    upiUri: { type: String, default: '' },
    notes: { type: String, default: '' },
    paymentDate: { type: Date, required: true, index: true },
    receivedBy: { type: String, required: true },
    receivedByName: { type: String, default: '' },
    confirmedBy: { type: String, default: '' },
    confirmedAt: { type: Date, default: null },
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
    jewellerySummary: { type: String, default: '' },
    billAmount: { type: Number, default: 0 },
    channel: { type: String, enum: ['whatsapp', 'sms', 'voice_call'], required: true },
    phone: { type: String, required: true },
    messageType: { type: String, enum: ['ebill', 'congratulations', 'payment_receipt', 'followup_call'], default: 'ebill' },
    messageBody: { type: String, required: true },
    status: { type: String, enum: ['sent', 'delivered', 'failed', 'pending', 'read'], required: true, index: true },
    providerName: { type: String, default: 'unconfigured' },
    providerMessageId: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    retryCount: { type: Number, default: 0 },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);

const ScheduledCallSchema = new Schema(
  {
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    phone: { type: String, required: true },
    billId: { type: String, required: true, unique: true, index: true },
    invoiceNumber: { type: String, required: true },
    jewellerySummary: { type: String, default: '' },
    language: { type: String, default: 'kn-IN' },
    scriptText: { type: String, required: true },
    voiceName: { type: String, default: 'Kore' },
    scheduledFor: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['scheduled', 'in_progress', 'completed', 'no_answer', 'failed', 'cancelled'],
      default: 'scheduled',
      index: true,
    },
    providerName: { type: String, default: 'twilio_voice' },
    providerCallSid: { type: String, default: '' },
    audioPath: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    durationSeconds: { type: Number, default: 0 },
    calledAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    createdBy: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const ShopSettingsSchema = new Schema(
  {
    key: { type: String, default: 'primary', unique: true },
    shopName: { type: String, default: 'Shri Sidhi Vinayaka' },
    tagline: { type: String, default: 'BIS Hallmarked Gold & Fine Silver Jewellery' },
    address: { type: String, default: 'Main Market Road, Karnataka' },
    phone: { type: String, default: '+91 98200 11223' },
    secondaryPhone: { type: String, default: '' },
    email: { type: String, default: 'care@shrisidhivinayaka.in' },
    gstin: { type: String, default: '' },
    openingHours: { type: String, default: 'Mon – Sun, 10:30 AM – 8:30 PM' },
    logoUrl: { type: String, default: '' },
    thankYouMessage: { type: String, default: 'Thank you for choosing Shri Sidhi Vinayaka. We wish you happiness and lasting prosperity.' },
    invoicePrefix: { type: String, default: 'SSV' },
    nextInvoiceSequence: { type: Number, default: 1001 },
    defaultGstEnabled: { type: Boolean, default: true },
    defaultGstPercent: { type: Number, default: 3 },
    defaultGoldMakingType: { type: String, enum: ['per_gram', 'percentage', 'fixed'], default: 'percentage' },
    defaultGoldMakingValue: { type: Number, default: 10 },
    defaultSilverMakingType: { type: String, enum: ['per_gram', 'percentage', 'fixed'], default: 'per_gram' },
    defaultSilverMakingValue: { type: Number, default: 15 },
    defaultWastageType: { type: String, enum: ['percentage', 'weight'], default: 'percentage' },
    defaultWastageValue: { type: Number, default: 0 },
    defaultDiscount: { type: Number, default: 0 },
    defaultRoundingMode: { type: String, enum: ['none', 'nearest_1', 'down_10', 'down_100', 'down_1000'], default: 'down_10' },
    roundOffEnabled: { type: Boolean, default: true },
    defaultPaymentMethod: { type: String, enum: ['cash', 'upi', 'qr_code', 'card', 'bank_transfer'], default: 'upi' },
    upiId: { type: String, default: '' },
    upiPayeeName: { type: String, default: 'Shri Sidhi Vinayaka' },
    metalRateProvider: { type: String, enum: ['manual', 'goldapi', 'metalpriceapi', 'custom'], default: 'manual' },
    metalRateApiEndpoint: { type: String, default: '' },
    whatsappProvider: { type: String, enum: ['meta_cloud', 'twilio_whatsapp'], default: 'meta_cloud' },
    congratulationsTemplate: {
      type: String,
      default:
        'Dear {customer_name}, thank you for purchasing from {shop_name}! Your bill amount is ₹{bill_amount}. Please find your invoice here: {invoice_link}. We appreciate your visit. Visit us again!',
    },
    smsSenderId: { type: String, default: 'SSVJWL' },
    whatsappTemplateName: { type: String, default: 'ssv_invoice_receipt' },
    aiCallEnabled: { type: Boolean, default: false },
    aiCallDelayMinutes: { type: Number, default: 15 },
    aiCallLanguage: { type: String, default: 'kn-IN' },
    aiCallVoiceName: { type: String, default: 'Kore' },
    aiCallScript: {
      type: String,
      default:
        'ನಮಸ್ಕಾರ! ಶ್ರೀ ಸಿದ್ಧಿ ವಿನಾಯಕ ಜ್ಯುವೆಲ್ಲರ್ಸ್‌ನಿಂದ ಮಾತನಾಡುತ್ತಿದ್ದೇವೆ. ನಮ್ಮ ಅಂಗಡಿಯಲ್ಲಿ ಚಿನ್ನಾಭರಣ ಖರೀದಿಸಿದ್ದಕ್ಕಾಗಿ ನಿಮಗೆ ಹೃತ್ಪೂರ್ವಕ ಧನ್ಯವಾದಗಳು. ನೀವು ಖರೀದಿಸಿದ ಆಭರಣ ನಿಮಗೆ ಇಷ್ಟವಾಗುತ್ತದೆ ಎಂದು ಭಾವಿಸುತ್ತೇವೆ. ಮತ್ತೊಮ್ಮೆ ನಮ್ಮ ಅಂಗಡಿಗೆ ಭೇಟಿ ನೀಡಿ. ಧನ್ಯವಾದಗಳು! ಶುಭ ದಿನ.',
    },
    aiCallWindowStartHour: { type: Number, default: 9 },
    aiCallWindowEndHour: { type: Number, default: 20 },
    notifyOnPurchase: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const ExpenseSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    expenseDate: { type: Date, required: true, index: true },
    paymentMethod: { type: String, enum: ['cash', 'upi', 'qr_code', 'card', 'bank_transfer'], default: 'cash' },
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
export const ScheduledCallModel = getModel<any>('ScheduledCall', ScheduledCallSchema);
export const ShopSettingsModel = getModel<any>('ShopSettings', ShopSettingsSchema);
export const ExpenseModel = getModel<any>('Expense', ExpenseSchema);
export const AuditLogModel = getModel<any>('AuditLog', AuditLogSchema);
