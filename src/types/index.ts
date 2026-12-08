export type UserRole = 'admin' | 'manager' | 'staff';
export type MetalType = 'gold' | 'silver';
export type MakingChargeType = 'per_gram' | 'percentage' | 'fixed';
export type WastageChargeType = 'percentage' | 'weight';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer';
export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid';
export type BillStatus = 'finalized' | 'cancelled';

export interface AuthUser {
  id: string;
  name: string;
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
  gstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  taxAmount: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balanceAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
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
  };
  createdByName?: string;
  itemCount?: number;
  metals?: MetalType[];
  totalNetWeight?: number;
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
  transactionReference: string;
  notes: string;
  paymentDate: string;
  receivedByName: string;
  isDemo?: boolean;
}

export interface NotificationRecord {
  id: string;
  customerId: string;
  customerName: string;
  billId: string;
  invoiceNumber: string;
  channel: 'whatsapp' | 'sms';
  phone: string;
  messageType: 'ebill' | 'congratulations' | 'payment_receipt';
  messageBody: string;
  status: 'sent' | 'failed' | 'queued';
  providerName: string;
  providerMessageId: string;
  errorMessage: string;
  sentAt: string | null;
  retryCount: number;
  createdBy: string;
  createdAt: string;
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
  defaultGstPercent: number;
  defaultGoldMakingType: MakingChargeType;
  defaultGoldMakingValue: number;
  defaultSilverMakingType: MakingChargeType;
  defaultSilverMakingValue: number;
  defaultWastageType: WastageChargeType;
  defaultWastageValue: number;
  roundOffEnabled: boolean;
  defaultPaymentMethod: PaymentMethod;
  congratulationsTemplate: string;
  smsSenderId: string;
  whatsappTemplateName: string;
}

export interface IntegrationStatuses {
  cloudinary: { configured: boolean; label: string; requiredEnv: string[] };
  metalRateApi: { configured: boolean; label: string; requiredEnv: string[] };
  whatsapp: { configured: boolean; label: string; requiredEnv: string[] };
  sms: { configured: boolean; label: string; requiredEnv: string[] };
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
