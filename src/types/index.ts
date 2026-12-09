export type UserRole = 'admin' | 'manager' | 'staff';
export type MetalType = 'gold' | 'silver';
export type MakingChargeType = 'per_gram' | 'percentage' | 'fixed';
export type WastageChargeType = 'percentage' | 'weight';
export type RoundingMode = 'none' | 'nearest_1' | 'down_10' | 'down_100' | 'down_1000';
export type PaymentMethod = 'cash' | 'upi' | 'qr_code' | 'card' | 'bank_transfer';
export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid' | 'pending' | 'failed';
export type BillStatus = 'finalized' | 'cancelled';

export interface AuthUser {
  id: string;
  name: string;
  username?: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  smsConsent: boolean;
  whatsappConsent: boolean;
  callConsent?: boolean;
  preferredLanguage?: string;
  isDemo?: boolean;
  createdAt: string;
  totalBills?: number;
  totalPurchaseAmount?: number;
  totalPaid?: number;
  outstandingBalance?: number;
  lastPurchaseDate?: string | null;
}

export interface Category {
  id: string;
  name: string;
  metalType: MetalType;
  description?: string;
  isActive: boolean;
}

export interface Product {
  id: string;
  sku: string;
  productName: string;
  category: string;
  metalType: MetalType;
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netMetalWeight: number;
  makingChargeType: MakingChargeType;
  makingChargeValue: number;
  wastageType: WastageChargeType;
  wastageValue: number;
  stoneCharge: number;
  stockQuantity: number;
  soldQuantity: number;
  lowStockThreshold: number;
  costPrice: number;
  images: string[];
  description: string;
  status: 'available' | 'low_stock' | 'sold_out' | 'archived';
  isDemo?: boolean;
  createdAt: string;
}

export interface InventoryLog {
  id: string;
  productId: string;
  productName: string;
  metalType: MetalType;
  changeType: 'stock_in' | 'stock_out' | 'sale' | 'cancellation_restore' | 'adjustment';
  quantityDelta: number;
  weightDelta: number;
  previousQty: number;
  newQty: number;
  reference: string;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface MetalRate {
  id: string;
  metalType: MetalType;
  purity: string;
  ratePerGram: number;
  ratePer10Gram?: number;
  previousRatePerGram?: number | null;
  change?: number;
  changePercent?: number;
  currency: string;
  source: 'manual' | 'external_api';
  sourceLabel: string;
  effectiveAt: string;
  notes?: string;
  updatedByName?: string;
  isDemo?: boolean;
}

export interface BillItem {
  id?: string;
  productId?: string | null;
  isCustom?: boolean;
  deductInventory?: boolean;
  quantity: number;
  itemName: string;
  category: string;
  metalType: MetalType;
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netMetalWeight: number;
  ratePerGram: number;
  metalValue: number;
  makingChargeType: MakingChargeType;
  makingChargeInput: number;
  makingCharge: number;
  wastageType: WastageChargeType;
  wastageInput: number;
  wastageCharge: number;
  stoneCharge: number;
  discount: number;
  taxableValue: number;
  taxAmount: number;
  itemTotal: number;
  imageUrl?: string;
  remarks?: string;
}

export interface Bill {
  id: string;
  invoiceNumber: string;
  publicToken: string;
  customerId: string;
  customerSnapshot: {
    name: string;
    phone: string;
    email?: string;
    address?: string;
  };
  billDate: string;
  subtotal: number;
  discount: number;
  taxableAmount: number;
  gstEnabled?: boolean;
  gstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  taxAmount: number;
  roundingMode?: RoundingMode;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balanceAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  upiPaymentLink?: string;
  status: BillStatus;
  cancelReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  remarks?: string;
  shopDetailsSnapshot?: {
    shopName?: string;
    tagline?: string;
    address?: string;
    phone?: string;
    secondaryPhone?: string;
    email?: string;
    gstin?: string;
    openingHours?: string;
    logoUrl?: string;
    thankYouMessage?: string;
    upiId?: string;
    upiPayeeName?: string;
  };
  createdByName?: string;
  itemCount?: number;
  metals?: MetalType[];
  totalNetWeight?: number;
  itemsSummary?: string;
  isDemo?: boolean;
}

export interface PaymentRecord {
  id: string;
  billId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  amount: number;
  paymentType: 'full' | 'partial' | 'advance';
  paymentMethod: PaymentMethod;
  status?: 'confirmed' | 'pending' | 'failed';
  transactionReference: string;
  upiUri?: string;
  notes: string;
  paymentDate: string;
  receivedByName: string;
  confirmedBy?: string;
  confirmedAt?: string | null;
  isDemo?: boolean;
}

export interface NotificationRecord {
  id: string;
  customerId: string;
  customerName: string;
  billId: string;
  invoiceNumber: string;
  jewellerySummary?: string;
  billAmount?: number;
  channel: 'whatsapp' | 'sms' | 'voice_call';
  phone: string;
  messageType: 'ebill' | 'congratulations' | 'payment_receipt' | 'followup_call';
  messageBody: string;
  status: 'sent' | 'delivered' | 'failed' | 'pending' | 'read';
  providerName: string;
  providerMessageId: string;
  errorMessage: string;
  sentAt: string | null;
  deliveredAt?: string | null;
  retryCount: number;
  createdBy: string;
  createdAt: string;
}

export interface ScheduledCallRecord {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  billId: string;
  invoiceNumber: string;
  jewellerySummary: string;
  language: string;
  scriptText: string;
  voiceName: string;
  scheduledFor: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'no_answer' | 'failed' | 'cancelled';
  providerName: string;
  providerCallSid: string;
  audioPath: string;
  errorMessage: string;
  durationSeconds: number;
  calledAt: string | null;
  completedAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface PurchaseActivityRecord {
  billId: string;
  billDate: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  jewelleryPurchased: string;
  metalTypes: MetalType[];
  totalWeightGrams: number;
  billAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  whatsappStatus: string;
  whatsappError: string;
  whatsappId: string | null;
  callStatus: string;
  callError: string;
  callId: string | null;
  callScheduledFor: string | null;
}

export interface ShopSettings {
  id?: string;
  shopName: string;
  tagline: string;
  address: string;
  phone: string;
  secondaryPhone: string;
  email: string;
  gstin: string;
  openingHours: string;
  logoUrl: string;
  thankYouMessage: string;
  invoicePrefix: string;
  nextInvoiceSequence: number;
  defaultGstEnabled: boolean;
  defaultGstPercent: number;
  defaultGoldMakingType: MakingChargeType;
  defaultGoldMakingValue: number;
  defaultSilverMakingType: MakingChargeType;
  defaultSilverMakingValue: number;
  defaultWastageType: WastageChargeType;
  defaultWastageValue: number;
  defaultDiscount: number;
  defaultRoundingMode: RoundingMode;
  roundOffEnabled: boolean;
  defaultPaymentMethod: PaymentMethod;
  upiId: string;
  upiPayeeName: string;
  metalRateProvider: 'manual' | 'goldapi' | 'metalpriceapi' | 'custom';
  metalRateApiEndpoint: string;
  whatsappProvider: 'meta_cloud' | 'twilio_whatsapp';
  congratulationsTemplate: string;
  smsSenderId: string;
  whatsappTemplateName: string;
  aiCallEnabled: boolean;
  aiCallDelayMinutes: number;
  aiCallLanguage: string;
  aiCallVoiceName: string;
  aiCallScript: string;
  aiCallWindowStartHour: number;
  aiCallWindowEndHour: number;
  notifyOnPurchase: boolean;
}

export interface IntegrationStatuses {
  cloudinary: { configured: boolean; label: string; requiredEnv: string[] };
  metalRateApi: { configured: boolean; label: string; requiredEnv: string[] };
  whatsapp: { configured: boolean; label: string; requiredEnv: string[] };
  sms: { configured: boolean; label: string; requiredEnv: string[] };
  geminiTts?: { configured: boolean; label: string; requiredEnv: string[] };
  twilioVoice?: { configured: boolean; label: string; requiredEnv: string[] };
}

export interface ExpenseRecord {
  id: string;
  title: string;
  category: string;
  amount: number;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  notes: string;
  createdBy: string;
  isDemo?: boolean;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  userName: string;
  details: string;
  createdAt: string;
}
