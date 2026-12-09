import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { SafeImage } from '../components/SafeImage';
import { useToast } from '../context/ToastContext';
import {
  apiRequest,
  downloadAuthenticatedFile,
  uploadJewelleryImage,
} from '../services/api';
import type {
  Bill,
  Category,
  Customer,
  MakingChargeType,
  MetalRate,
  MetalType,
  PaymentMethod,
  Product,
  RoundingMode,
  ShopSettings,
  WastageChargeType,
} from '../types';
import { formatDateTime, formatGrams, formatInr, formatPaymentStatus, formatRoundingMode } from '../utils/format';

interface DraftItem {
  key: string;
  mode: 'catalogue' | 'custom';
  productId: string | null;
  deductInventory: boolean;
  quantity: number;
  itemName: string;
  metalType: MetalType;
  category: string;
  purity: string;
  grossWeight: string;
  stoneWeight: string;
  ratePerGram: string;
  makingChargeType: MakingChargeType;
  makingChargeInput: string;
  wastageType: WastageChargeType;
  wastageInput: string;
  stoneCharge: string;
  discount: string;
  imageUrl: string;
  remarks: string;
  uploading?: boolean;
}

interface ServerCalc {
  items: {
    netMetalWeight: number;
    metalValue: number;
    makingCharge: number;
    wastageCharge: number;
    stoneCharge: number;
    discount: number;
    taxableValue: number;
    taxAmount: number;
    itemTotal: number;
  }[];
  subtotal: number;
  itemDiscounts: number;
  billDiscount: number;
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
  paymentStatus: 'paid' | 'partially_paid' | 'unpaid';
}

const GOLD_PURITIES = ['24K', '22K', '20K', '18K', '14K'];
const SILVER_PURITIES = ['999', '925', '900', '800'];

function createEmptyItem(
  metalType: MetalType,
  rates: MetalRate[],
  categories: Category[],
  settings: ShopSettings | null
): DraftItem {
  const purity = metalType === 'gold' ? '22K' : '999';
  const matchedRate = rates.find((r) => r.metalType === metalType && r.purity === purity);
  const firstCat =
    categories.find((c) => c.metalType === metalType)?.name ||
    (metalType === 'gold' ? 'Necklace' : 'Silver Chain');

  return {
    key: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    mode: 'custom',
    productId: null,
    deductInventory: false,
    quantity: 1,
    itemName: '',
    metalType,
    category: firstCat,
    purity,
    grossWeight: '',
    stoneWeight: '0',
    ratePerGram: matchedRate ? String(matchedRate.ratePerGram) : '',
    makingChargeType:
      metalType === 'gold'
        ? settings?.defaultGoldMakingType || 'percentage'
        : settings?.defaultSilverMakingType || 'per_gram',
    makingChargeInput: String(
      metalType === 'gold'
        ? settings?.defaultGoldMakingValue ?? 10
        : settings?.defaultSilverMakingValue ?? 15
    ),
    wastageType: settings?.defaultWastageType || 'percentage',
    wastageInput: String(settings?.defaultWastageValue ?? 0),
    stoneCharge: '0',
    discount: '0',
    imageUrl: '',
    remarks: '',
  };
}

export function QuickBillingPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Reference data
  const [rates, setRates] = useState<MetalRate[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  // Customer state
  const [phoneQuery, setPhoneQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [smsConsent, setSmsConsent] = useState(true);
  const [whatsappConsent, setWhatsappConsent] = useState(true);
  const [callConsent, setCallConsent] = useState(true);

  // Bill items & payment
  const [items, setItems] = useState<DraftItem[]>([]);
  const [billDiscount, setBillDiscount] = useState('0');
  const [gstEnabled, setGstEnabled] = useState(true);
  const [gstPercent, setGstPercent] = useState('3');
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('nearest_1');
  const [paymentMode, setPaymentMode] = useState<'full' | 'partial' | 'unpaid'>('full');
  const [customPaid, setCustomPaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [confirmUpiImmediately, setConfirmUpiImmediately] = useState(true);
  const [transactionRef, setTransactionRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [sendWhatsappOnFinalize, setSendWhatsappOnFinalize] = useState(false);

  // Server calculation & finalize state
  const [serverCalc, setServerCalc] = useState<ServerCalc | null>(null);
  const [calcError, setCalcError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Post-finalize modal
  const [finalized, setFinalized] = useState<{
    bill: Bill;
    paymentId?: string | null;
    upiPaymentLink?: string;
    upiQrDataUrl?: string;
    publicInvoiceUrl: string;
    preparedMessage: string;
    callSchedule?: { scheduled: boolean; scheduledFor?: string; reason?: string } | null;
  } | null>(null);
  const [confirmUtr, setConfirmUtr] = useState('');
  const [confirmingPay, setConfirmingPay] = useState(false);
  const [sendPhone, setSendPhone] = useState('');
  const [sendingChannel, setSendingChannel] = useState<'whatsapp' | 'sms' | null>(null);
  const [sendFeedback, setSendFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const calcTimerRef = useRef<number | null>(null);

  useEffect(() => {
    async function init() {
      try {
        const [rateRes, catRes, prodRes, setRes] = await Promise.all([
          apiRequest<{ all: MetalRate[] }>('/rates/current'),
          apiRequest<{ categories: Category[] }>('/categories'),
          apiRequest<{ products: Product[] }>('/products'),
          apiRequest<{ settings: ShopSettings }>('/settings/shop'),
        ]);
        setRates(rateRes.all || []);
        setCategories(catRes.categories || []);
        setProducts(prodRes.products || []);
        setSettings(setRes.settings);
        setGstEnabled(setRes.settings.defaultGstEnabled ?? true);
        setGstPercent(String(setRes.settings.defaultGstPercent ?? 3));
        setBillDiscount(String(setRes.settings.defaultDiscount ?? 0));
        setRoundingMode(
          setRes.settings.defaultRoundingMode ||
            (setRes.settings.roundOffEnabled === false ? 'none' : 'nearest_1')
        );
        setPaymentMethod(setRes.settings.defaultPaymentMethod || 'upi');
        setItems([createEmptyItem('gold', rateRes.all || [], catRes.categories || [], setRes.settings)]);

        const preCustomerId = searchParams.get('customerId');
        if (preCustomerId) {
          try {
            const cRes = await apiRequest<{ customer: Customer }>(`/customers/${preCustomerId}`);
            if (cRes.customer) {
              setSelectedCustomer(cRes.customer);
              setCustName(cRes.customer.name);
              setCustPhone(cRes.customer.phone);
              setCustEmail(cRes.customer.email || '');
              setCustAddress(cRes.customer.address || '');
              setSmsConsent(cRes.customer.smsConsent ?? true);
              setWhatsappConsent(cRes.customer.whatsappConsent ?? true);
              setCallConsent(cRes.customer.callConsent ?? true);
            }
          } catch {
            // ignore
          }
        }
      } catch (err: any) {
        toast.error(err?.message || 'Failed to initialize billing workspace.');
      } finally {
        setBootLoading(false);
      }
    }
    init();
  }, [searchParams, toast]);

  // Customer search by mobile/name
  useEffect(() => {
    const q = phoneQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ customers: Customer[] }>(
          `/customers/search?q=${encodeURIComponent(q)}`
        );
        setSearchResults(res.customers || []);
      } catch {
        setSearchResults([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [phoneQuery]);

  const applyCustomer = (c: Customer) => {
    setSelectedCustomer(c);
    setCustName(c.name);
    setCustPhone(c.phone);
    setCustEmail(c.email || '');
    setCustAddress(c.address || '');
    setSmsConsent(c.smsConsent ?? true);
    setWhatsappConsent(c.whatsappConsent ?? true);
    setCallConsent(c.callConsent ?? true);
    setPhoneQuery('');
    setSearchResults([]);
  };

  const clearSelectedCustomer = () => {
    setSelectedCustomer(null);
    setCustName('');
    setCustPhone('');
    setCustEmail('');
    setCustAddress('');
    setSmsConsent(true);
    setWhatsappConsent(true);
    setCallConsent(true);
  };

  const findRate = useCallback(
    (metal: MetalType, purity: string) =>
      rates.find((r) => r.metalType === metal && r.purity.toLowerCase() === purity.toLowerCase())
        ?.ratePerGram,
    [rates]
  );

  const updateItem = (key: string, patch: Partial<DraftItem>) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        const next = { ...it, ...patch };
        if (patch.metalType && patch.metalType !== it.metalType) {
          const defaultPurity = patch.metalType === 'gold' ? '22K' : '999';
          next.purity = defaultPurity;
          next.category =
            categories.find((c) => c.metalType === patch.metalType)?.name ||
            (patch.metalType === 'gold' ? 'Necklace' : 'Silver Chain');
          const r = findRate(patch.metalType, defaultPurity);
          if (r) next.ratePerGram = String(r);
          next.makingChargeType =
            patch.metalType === 'gold'
              ? settings?.defaultGoldMakingType || 'percentage'
              : settings?.defaultSilverMakingType || 'per_gram';
          next.makingChargeInput = String(
            patch.metalType === 'gold'
              ? settings?.defaultGoldMakingValue ?? 10
              : settings?.defaultSilverMakingValue ?? 15
          );
          next.productId = null;
          next.deductInventory = false;
        } else if (patch.purity && patch.purity !== it.purity) {
          const r = findRate(next.metalType, patch.purity);
          if (r) next.ratePerGram = String(r);
        }
        return next;
      })
    );
  };

  const selectCatalogueProduct = (key: string, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const rate = findRate(prod.metalType, prod.purity);
    updateItem(key, {
      mode: 'catalogue',
      productId: prod.id,
      deductInventory: true,
      quantity: 1,
      itemName: prod.productName,
      metalType: prod.metalType,
      category: prod.category,
      purity: prod.purity,
      grossWeight: String(prod.grossWeight),
      stoneWeight: String(prod.stoneWeight || 0),
      ratePerGram: rate ? String(rate) : '',
      makingChargeType: prod.makingChargeType,
      makingChargeInput: String(prod.makingChargeValue || 0),
      wastageType: prod.wastageType || 'percentage',
      wastageInput: String(prod.wastageValue || 0),
      stoneCharge: String(prod.stoneCharge || 0),
      imageUrl: prod.images?.[0] || '',
    });
  };

  const handleImageUpload = async (key: string, file?: File | null) => {
    if (!file) return;
    updateItem(key, { uploading: true });
    try {
      const uploaded = await uploadJewelleryImage(file);
      updateItem(key, { imageUrl: uploaded.url, uploading: false });
      toast.success(
        uploaded.storage === 'cloudinary'
          ? 'Jewellery photo uploaded to Cloudinary.'
          : 'Jewellery photo saved.'
      );
    } catch (err: any) {
      updateItem(key, { uploading: false });
      toast.error(err?.message || 'Photo upload failed.');
    }
  };

  // Client-side instant preview for zero-latency responsiveness (authoritative calculation also fetched from backend)
  const validPayloadItems = useMemo(() => {
    return items.map((it) => ({
      productId: it.productId,
      isCustom: it.mode === 'custom',
      deductInventory: it.mode === 'catalogue' ? true : it.deductInventory,
      quantity: Math.max(1, Number(it.quantity) || 1),
      itemName: it.itemName.trim() || `${it.metalType === 'gold' ? 'Gold' : 'Silver'} ${it.category}`,
      category: it.category,
      metalType: it.metalType,
      purity: it.purity,
      grossWeight: Math.max(0, Number(it.grossWeight) || 0),
      stoneWeight: Math.max(0, Number(it.stoneWeight) || 0),
      ratePerGram: Math.max(0, Number(it.ratePerGram) || 0),
      makingChargeType: it.makingChargeType,
      makingChargeInput: Math.max(0, Number(it.makingChargeInput) || 0),
      wastageType: it.wastageType,
      wastageInput: Math.max(0, Number(it.wastageInput) || 0),
      stoneCharge: Math.max(0, Number(it.stoneCharge) || 0),
      discount: Math.max(0, Number(it.discount) || 0),
      imageUrl: it.imageUrl,
      remarks: it.remarks,
    }));
  }, [items]);

  const canCalculate = useMemo(
    () =>
      validPayloadItems.length > 0 &&
      validPayloadItems.every((i) => i.grossWeight > 0 && i.ratePerGram > 0),
    [validPayloadItems]
  );

  // Authoritative server-side live preview calculation
  useEffect(() => {
    if (calcTimerRef.current) window.clearTimeout(calcTimerRef.current);
    if (!canCalculate) {
      setServerCalc(null);
      setCalcError('');
      return;
    }

    calcTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ calculation: ServerCalc }>('/bills/calculate', {
          method: 'POST',
          body: {
            items: validPayloadItems,
            billDiscount: Math.max(0, Number(billDiscount) || 0),
            gstEnabled,
            gstPercent: gstEnabled ? Math.max(0, Number(gstPercent) || 0) : 0,
            roundingMode,
            amountPaid:
              paymentMode === 'unpaid'
                ? 0
                : paymentMode === 'partial'
                  ? Math.max(0, Number(customPaid) || 0)
                  : 999999999,
          },
        });
        setServerCalc(res.calculation);
        setCalcError('');
      } catch (err: any) {
        setCalcError(err?.message || 'Unable to calculate totals.');
      }
    }, 180);

    return () => {
      if (calcTimerRef.current) window.clearTimeout(calcTimerRef.current);
    };
  }, [canCalculate, validPayloadItems, billDiscount, gstEnabled, gstPercent, roundingMode, paymentMode, customPaid]);

  const handleFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim() || custPhone.replace(/\D/g, '').length < 10) {
      toast.error('Enter customer name and a valid 10-digit mobile number.');
      return;
    }
    if (!canCalculate || !serverCalc) {
      toast.error('Ensure every item has a valid gross weight and metal rate per gram.');
      return;
    }
    for (const it of items) {
      if (!it.itemName.trim()) {
        toast.error('Please provide an item name for every jewellery piece.');
        return;
      }
      if ((Number(it.stoneWeight) || 0) > (Number(it.grossWeight) || 0)) {
        toast.error(`Stone weight cannot exceed gross weight on "${it.itemName}".`);
        return;
      }
    }

    const amountPaid =
      paymentMode === 'full'
        ? serverCalc.grandTotal
        : paymentMode === 'unpaid'
          ? 0
          : Math.min(serverCalc.grandTotal, Math.max(0, Number(customPaid) || 0));

    const confirmImmediate =
      paymentMethod === 'qr_code'
        ? false
        : paymentMethod === 'upi'
          ? confirmUpiImmediately
          : true;

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        bill: Bill;
        payment?: { id: string } | null;
        upiPaymentLink?: string;
        upiQrDataUrl?: string;
        publicInvoiceUrl: string;
        callSchedule?: { scheduled: boolean; scheduledFor?: string; reason?: string } | null;
        whatsappNotification?: { status: string; errorMessage?: string } | null;
      }>('/bills', {
        method: 'POST',
        body: {
          customerId: selectedCustomer?.id,
          customer: {
            name: custName.trim(),
            phone: custPhone.trim(),
            email: custEmail.trim(),
            address: custAddress.trim(),
            smsConsent,
            whatsappConsent,
            callConsent,
            preferredLanguage: settings?.aiCallLanguage || 'kn-IN',
          },
          items: validPayloadItems,
          billDiscount: Math.max(0, Number(billDiscount) || 0),
          gstEnabled,
          gstPercent: gstEnabled ? Math.max(0, Number(gstPercent) || 0) : 0,
          roundingMode,
          amountPaid,
          paymentMethod,
          confirmPaymentImmediately: confirmImmediate,
          transactionReference: transactionRef.trim(),
          remarks: remarks.trim(),
          sendWhatsappOnFinalize,
        },
      });

      const detail = await apiRequest<{ preparedMessage: string; publicInvoiceUrl: string }>(
        `/bills/${res.bill.id}`
      );
      setFinalized({
        bill: res.bill,
        paymentId: res.payment?.id || null,
        upiPaymentLink: res.upiPaymentLink || '',
        upiQrDataUrl: res.upiQrDataUrl || '',
        publicInvoiceUrl: detail.publicInvoiceUrl || res.publicInvoiceUrl,
        preparedMessage: detail.preparedMessage,
        callSchedule: res.callSchedule || null,
      });
      setConfirmUtr(transactionRef.trim());
      setSendPhone(custPhone.trim());

      if (res.whatsappNotification) {
        if (res.whatsappNotification.status === 'sent') {
          setSendFeedback({
            kind: 'ok',
            text: 'WhatsApp digital invoice accepted by provider for delivery.',
          });
        } else {
          setSendFeedback({
            kind: 'err',
            text:
              res.whatsappNotification.errorMessage ||
              'WhatsApp delivery failed on finalize — see Notifications to retry.',
          });
        }
      } else {
        setSendFeedback(null);
      }

      toast.success(`Invoice ${res.bill.invoiceNumber} finalized successfully.`);

      // Refresh inventory product stock list silently
      const prodRes = await apiRequest<{ products: Product[] }>('/products');
      setProducts(prodRes.products || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to finalize bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmQrPayment = async () => {
    if (!finalized) return;
    setConfirmingPay(true);
    try {
      let updatedBill: Bill;
      if (finalized.paymentId) {
        const res = await apiRequest<{ bill: Bill }>(`/payments/${finalized.paymentId}/confirm`, {
          method: 'POST',
          body: { transactionReference: confirmUtr.trim() },
        });
        updatedBill = res.bill;
      } else {
        const res = await apiRequest<{ bill: Bill }>(`/bills/${finalized.bill.id}/payments`, {
          method: 'POST',
          body: {
            amount: finalized.bill.balanceAmount,
            paymentMethod: finalized.bill.paymentMethod || 'qr_code',
            transactionReference: confirmUtr.trim(),
          },
        });
        updatedBill = res.bill;
      }
      setFinalized({ ...finalized, bill: updatedBill });
      toast.success('Payment verified and invoice marked Paid.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not confirm payment.');
    } finally {
      setConfirmingPay(false);
    }
  };

  const handleFailQrPayment = async () => {
    if (!finalized?.paymentId) return;
    setConfirmingPay(true);
    try {
      const res = await apiRequest<{ bill: Bill }>(`/payments/${finalized.paymentId}/fail`, {
        method: 'POST',
        body: { reason: 'QR payment not received / cancelled' },
      });
      setFinalized({ ...finalized, bill: res.bill });
      toast.info('Payment marked Failed. You can collect another payment from All Bills.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not mark payment as failed.');
    } finally {
      setConfirmingPay(false);
    }
  };

  const handleResetForm = () => {
    clearSelectedCustomer();
    setItems([createEmptyItem('gold', rates, categories, settings)]);
    setBillDiscount(String(settings?.defaultDiscount ?? 0));
    setCustomPaid('');
    setPaymentMode('full');
    setTransactionRef('');
    setConfirmUtr('');
    setRemarks('');
    setServerCalc(null);
    setFinalized(null);
  };

  const handleSendEbill = async (channel: 'whatsapp' | 'sms') => {
    if (!finalized) return;
    setSendingChannel(channel);
    setSendFeedback(null);
    try {
      await apiRequest(`/bills/${finalized.bill.id}/send`, {
        method: 'POST',
        body: {
          channel,
          phone: sendPhone.trim(),
          messageType: 'congratulations',
        },
      });
      setSendFeedback({
        kind: 'ok',
        text: `${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} e-bill confirmed sent by provider.`,
      });
      toast.success('Digital invoice sent.');
    } catch (err: any) {
      setSendFeedback({
        kind: 'err',
        text: err?.message || 'Provider could not deliver this message. Logged as failed in Notifications.',
      });
    } finally {
      setSendingChannel(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard.`);
    } catch {
      toast.error('Could not copy to clipboard.');
    }
  };

  if (bootLoading) {
    return <div className="h-96 bg-white border border-[#E5DEC9] animate-pulse" />;
  }

  return (
    <form onSubmit={handleFinalize} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Quick Billing
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            All rates, weights, GST, and totals are calculated authoritatively on the server and locked permanently when finalized.
          </p>
        </div>
        {rates.length === 0 && (
          <button
            type="button"
            onClick={() => navigate('/rates')}
            className="text-xs font-medium text-[#B45309] underline self-start sm:self-auto"
          >
            No shop rates set yet — enter rates or type manually per item
          </button>
        )}
      </div>

      <div className="grid xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Customer + Jewellery Items */}
        <div className="xl:col-span-8 space-y-6">
          {/* A. Customer Details */}
          <section className="bg-white border border-[#E5DEC9] p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5DEC9]">
              <h2 className="font-display text-2xl font-semibold text-[#111110]">
                1. Customer Details
              </h2>
              {selectedCustomer ? (
                <div className="flex items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#15803D] font-medium">
                    <UserCheck className="w-3.5 h-3.5" />
                    Returning customer selected
                  </span>
                  <button
                    type="button"
                    onClick={clearSelectedCustomer}
                    className="text-[#57534E] hover:text-[#111110] underline"
                  >
                    Switch / New
                  </button>
                </div>
              ) : (
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={phoneQuery}
                    onChange={(e) => setPhoneQuery(e.target.value)}
                    placeholder="Lookup by mobile or name…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                  />
                  {searchResults.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-[#E5DEC9] shadow-lg max-h-56 overflow-y-auto divide-y divide-[#F0EAE0]">
                      {searchResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => applyCustomer(c)}
                          className="w-full px-3 py-2 text-left hover:bg-[#FAF8F3] flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-[#111110] truncate">{c.name}</span>
                          <span className="num text-[#57534E] ml-2 shrink-0">{c.phone}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-4">
              <div>
                <label className="block text-xs font-medium text-[#1C1917] mb-1">
                  Customer name *
                </label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1917] mb-1">
                  Mobile number *
                </label>
                <input
                  type="tel"
                  required
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="10-digit Indian mobile"
                  className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1917] mb-1">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={custEmail}
                  onChange={(e) => setCustEmail(e.target.value)}
                  placeholder="customer@example.in"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1917] mb-1">
                  Address (optional)
                </label>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  placeholder="Street, city, PIN"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-6 text-xs text-[#57534E]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="accent-[#A67C2E]"
                />
                <span>WhatsApp e-bill consent</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsConsent}
                  onChange={(e) => setSmsConsent(e.target.checked)}
                  className="accent-[#A67C2E]"
                />
                <span>SMS invoice consent</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={callConsent}
                  onChange={(e) => setCallConsent(e.target.checked)}
                  className="accent-[#A67C2E]"
                />
                <span>Kannada AI follow-up call consent</span>
              </label>
            </div>
          </section>

          {/* B, C, D. Jewellery Items */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#111110]">
                2. Jewellery Items ({items.length})
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setItems((p) => [...p, createEmptyItem('gold', rates, categories, settings)])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-[#A67C2E]" />
                  <span>Add Gold Item</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setItems((p) => [...p, createEmptyItem('silver', rates, categories, settings)])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-[#57534E]" />
                  <span>Add Silver Item</span>
                </button>
              </div>
            </div>

            {items.map((item, idx) => {
              const metalCats = categories.filter((c) => c.metalType === item.metalType);
              const metalProducts = products.filter(
                (p) => p.metalType === item.metalType && p.stockQuantity > 0
              );
              const purities = item.metalType === 'gold' ? GOLD_PURITIES : SILVER_PURITIES;
              const gross = Math.max(0, Number(item.grossWeight) || 0);
              const stone = Math.max(0, Math.min(gross, Number(item.stoneWeight) || 0));
              const netWt = Math.max(0, gross - stone);
              const calcLine = serverCalc?.items?.[idx];

              return (
                <div key={item.key} className="bg-white border border-[#E5DEC9] p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0EAE0]">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-[#8C6621]">Item {idx + 1}</span>
                      {/* Metal Segmented Switch */}
                      <div className="inline-flex bg-[#F3EFE5] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => updateItem(item.key, { metalType: 'gold' })}
                          className={`px-3 py-1 font-medium transition-colors ${
                            item.metalType === 'gold'
                              ? 'bg-[#111110] text-[#D4AF5A]'
                              : 'text-[#57534E] hover:text-[#111110]'
                          }`}
                        >
                          Gold
                        </button>
                        <button
                          type="button"
                          onClick={() => updateItem(item.key, { metalType: 'silver' })}
                          className={`px-3 py-1 font-medium transition-colors ${
                            item.metalType === 'silver'
                              ? 'bg-[#111110] text-[#FAF8F3]'
                              : 'text-[#57534E] hover:text-[#111110]'
                          }`}
                        >
                          Silver
                        </button>
                      </div>

                      {/* Source Segmented Switch */}
                      <div className="inline-flex bg-[#F3EFE5] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(item.key, {
                              mode: 'custom',
                              productId: null,
                              deductInventory: false,
                            })
                          }
                          className={`px-2.5 py-1 font-medium transition-colors ${
                            item.mode === 'custom'
                              ? 'bg-white text-[#111110]'
                              : 'text-[#57534E] hover:text-[#111110]'
                          }`}
                        >
                          Custom Jewellery
                        </button>
                        <button
                          type="button"
                          onClick={() => updateItem(item.key, { mode: 'catalogue' })}
                          className={`px-2.5 py-1 font-medium transition-colors ${
                            item.mode === 'catalogue'
                              ? 'bg-white text-[#111110]'
                              : 'text-[#57534E] hover:text-[#111110]'
                          }`}
                        >
                          From Inventory
                        </button>
                      </div>
                    </div>

                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.key !== item.key))}
                        className="inline-flex items-center gap-1 text-xs text-[#B91C1C] hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>

                  {item.mode === 'catalogue' && (
                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Select stocked {item.metalType} piece (auto-deducts inventory on finalize)
                      </label>
                      <select
                        value={item.productId || ''}
                        onChange={(e) => selectCatalogueProduct(item.key, e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      >
                        <option value="">Choose from available stock…</option>
                        {metalProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.productName} ({p.sku}) · {p.purity} · {p.netMetalWeight.toFixed(2)}g ·{' '}
                            {p.stockQuantity} in stock
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Name, Category, Purity, Qty */}
                  <div className="grid sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-5">
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Item description / name *
                      </label>
                      <input
                        type="text"
                        required
                        value={item.itemName}
                        onChange={(e) => updateItem(item.key, { itemName: e.target.value })}
                        placeholder={
                          item.metalType === 'gold'
                            ? 'e.g. 22K Temple Choker Necklace'
                            : 'e.g. 925 Bridal Silver Payal'
                        }
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Category *
                      </label>
                      <select
                        value={item.category}
                        onChange={(e) => updateItem(item.key, { category: e.target.value })}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      >
                        {metalCats.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Purity *
                      </label>
                      <select
                        value={item.purity}
                        onChange={(e) => updateItem(item.key, { purity: e.target.value })}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      >
                        {purities.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Weight & Rate Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Gross weight (g) *
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        value={item.grossWeight}
                        onChange={(e) => updateItem(item.key, { grossWeight: e.target.value })}
                        placeholder="0.000"
                        className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Stone weight (g)
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={item.stoneWeight}
                        onChange={(e) => updateItem(item.key, { stoneWeight: e.target.value })}
                        placeholder="0.000"
                        className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#57534E] mb-1">
                        Net {item.metalType} weight
                      </label>
                      <div className="px-3 py-2 text-sm num font-semibold bg-[#F3EFE5] border border-[#E5DEC9] text-[#111110]">
                        {formatGrams(netWt, 3)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Rate / gram (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={item.ratePerGram}
                        onChange={(e) => updateItem(item.key, { ratePerGram: e.target.value })}
                        placeholder="₹ / g"
                        className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      />
                    </div>
                  </div>

                  {/* Making, Wastage, Stone Charge, Discount */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Making charges
                      </label>
                      <div className="flex">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.makingChargeInput}
                          onChange={(e) =>
                            updateItem(item.key, { makingChargeInput: e.target.value })
                          }
                          className="w-full min-w-0 px-2.5 py-2 text-sm num bg-[#FAF8F3] border border-r-0 border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                        />
                        <select
                          value={item.makingChargeType}
                          onChange={(e) =>
                            updateItem(item.key, {
                              makingChargeType: e.target.value as MakingChargeType,
                            })
                          }
                          className="px-2 py-2 text-xs bg-[#F3EFE5] border border-[#E5DEC9] text-[#1C1917]"
                        >
                          <option value="percentage">%</option>
                          <option value="per_gram">₹/g</option>
                          <option value="fixed">₹ Fix</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Wastage
                      </label>
                      <div className="flex">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={item.wastageInput}
                          onChange={(e) => updateItem(item.key, { wastageInput: e.target.value })}
                          className="w-full min-w-0 px-2.5 py-2 text-sm num bg-[#FAF8F3] border border-r-0 border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                        />
                        <select
                          value={item.wastageType}
                          onChange={(e) =>
                            updateItem(item.key, {
                              wastageType: e.target.value as WastageChargeType,
                            })
                          }
                          className="px-2 py-2 text-xs bg-[#F3EFE5] border border-[#E5DEC9] text-[#1C1917]"
                        >
                          <option value="percentage">%</option>
                          <option value="weight">g Wt</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Stone charges (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.stoneCharge}
                        onChange={(e) => updateItem(item.key, { stoneCharge: e.target.value })}
                        className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#1C1917] mb-1">
                        Item discount (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.discount}
                        onChange={(e) => updateItem(item.key, { discount: e.target.value })}
                        className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      />
                    </div>
                  </div>

                  {/* Photo Upload & Remarks */}
                  <div className="grid sm:grid-cols-12 gap-4 items-center pt-1">
                    <div className="sm:col-span-5 flex items-center gap-3">
                      {item.imageUrl ? (
                        <div className="relative w-14 h-14 shrink-0 border border-[#E5DEC9] overflow-hidden">
                          <SafeImage
                            src={item.imageUrl}
                            alt={item.itemName || 'Jewellery item'}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : null}
                      <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-[#FAF8F3] border border-[#E5DEC9] text-[#1C1917] hover:bg-[#F3EFE5] cursor-pointer whitespace-nowrap">
                        <Camera className="w-3.5 h-3.5 text-[#A67C2E]" />
                        <span>
                          {item.uploading
                            ? 'Uploading…'
                            : item.imageUrl
                              ? 'Replace Photo'
                              : 'Upload / Capture Photo'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          className="sr-only"
                          onChange={(e) => handleImageUpload(item.key, e.target.files?.[0])}
                        />
                      </label>
                      {item.imageUrl && (
                        <button
                          type="button"
                          onClick={() => updateItem(item.key, { imageUrl: '' })}
                          className="text-xs text-[#78716C] hover:text-[#B91C1C]"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <div className="sm:col-span-7">
                      <input
                        type="text"
                        value={item.remarks}
                        onChange={(e) => updateItem(item.key, { remarks: e.target.value })}
                        placeholder="Item remarks (e.g. HUID code, ring size, hallmark stamp)…"
                        className="w-full px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                      />
                    </div>
                  </div>

                  {/* Line Breakdown Strip */}
                  {calcLine && (
                    <div className="pt-3 border-t border-[#F0EAE0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          Metal: <strong className="num text-[#111110]">{formatInr(calcLine.metalValue)}</strong>
                        </span>
                        <span>
                          Making: <strong className="num text-[#111110]">{formatInr(calcLine.makingCharge)}</strong>
                        </span>
                        {calcLine.wastageCharge > 0 && (
                          <span>
                            Wastage:{' '}
                            <strong className="num text-[#111110]">
                              {formatInr(calcLine.wastageCharge)}
                            </strong>
                          </span>
                        )}
                        {calcLine.stoneCharge > 0 && (
                          <span>
                            Stone:{' '}
                            <strong className="num text-[#111110]">
                              {formatInr(calcLine.stoneCharge)}
                            </strong>
                          </span>
                        )}
                      </div>
                      <span className="num font-semibold text-sm text-[#111110]">
                        Taxable: {formatInr(calcLine.taxableValue)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() =>
                setItems((p) => [...p, createEmptyItem('gold', rates, categories, settings)])
              }
              className="w-full py-3 text-xs font-medium text-[#111110] border border-dashed border-[#C9BEA6] hover:border-[#A67C2E] hover:bg-white transition-colors inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4 text-[#A67C2E]" />
              <span>Add Another Jewellery Item</span>
            </button>
          </section>
        </div>

        {/* Right 4 Columns: Live Server Summary & Payment */}
        <aside className="xl:col-span-4 xl:sticky xl:top-24 bg-white border border-[#E5DEC9] p-6 space-y-5">
          <div className="pb-3 border-b border-[#E5DEC9]">
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              Invoice Summary
            </h2>
            <p className="text-xs text-[#78716C] mt-0.5">Live server-verified calculation</p>
          </div>

          {calcError && (
            <div className="px-3 py-2 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA]">
              {calcError}
            </div>
          )}

          {/* Adjustments: Manual Discount, GST Toggle & Rate, Rounding Down */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#57534E] mb-1">Manual discount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={billDiscount}
                  onChange={(e) => setBillDiscount(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#57534E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gstEnabled}
                      onChange={(e) => setGstEnabled(e.target.checked)}
                      className="accent-[#A67C2E]"
                    />
                    <span>Apply GST (%)</span>
                  </label>
                </div>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="28"
                  disabled={!gstEnabled}
                  value={gstEnabled ? gstPercent : '0'}
                  onChange={(e) => setGstPercent(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E] disabled:opacity-55"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#57534E] mb-1">Automatic rounding</label>
              <select
                value={roundingMode}
                onChange={(e) => setRoundingMode(e.target.value as RoundingMode)}
                className="w-full px-2.5 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
              >
                <option value="none">No rounding (Exact paise)</option>
                <option value="nearest_1">Nearest ₹1</option>
                <option value="down_10">Round down to ₹10 (e.g. ₹3,323 → ₹3,320)</option>
                <option value="down_100">Round down to ₹100 (e.g. ₹3,323 → ₹3,300)</option>
                <option value="down_1000">Round down to ₹1,000</option>
              </select>
            </div>
          </div>

          {/* Breakdown Lines */}
          <dl className="space-y-2.5 text-sm pt-3 border-t border-[#E5DEC9]">
            <div className="flex justify-between">
              <dt className="text-[#57534E]">Gross Subtotal</dt>
              <dd className="num text-[#111110]">{formatInr(serverCalc?.subtotal || 0)}</dd>
            </div>
            {(serverCalc?.discount || 0) > 0 && (
              <div className="flex justify-between">
                <dt className="text-[#57534E]">Manual Discount</dt>
                <dd className="num text-[#15803D]">- {formatInr(serverCalc?.discount || 0)}</dd>
              </div>
            )}
            <div className="flex justify-between font-medium pt-1 border-t border-[#F0EAE0]">
              <dt className="text-[#1C1917]">Amount Before GST</dt>
              <dd className="num text-[#111110]">{formatInr(serverCalc?.taxableAmount || 0)}</dd>
            </div>
            {gstEnabled ? (
              <>
                <div className="flex justify-between text-xs">
                  <dt className="text-[#78716C]">
                    CGST ({((Number(gstPercent) || 0) / 2).toFixed(2)}%)
                  </dt>
                  <dd className="num text-[#57534E]">{formatInr(serverCalc?.cgstAmount || 0)}</dd>
                </div>
                <div className="flex justify-between text-xs">
                  <dt className="text-[#78716C]">
                    SGST ({((Number(gstPercent) || 0) / 2).toFixed(2)}%)
                  </dt>
                  <dd className="num text-[#57534E]">{formatInr(serverCalc?.sgstAmount || 0)}</dd>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-xs text-[#78716C]">
                <dt>GST</dt>
                <dd>Not applied</dd>
              </div>
            )}
            {serverCalc && serverCalc.roundOff !== 0 && (
              <div className="flex justify-between text-xs">
                <dt className="text-[#78716C]">
                  Rounding ({formatRoundingMode(roundingMode)})
                </dt>
                <dd className={`num ${serverCalc.roundOff < 0 ? 'text-[#15803D]' : 'text-[#57534E]'}`}>
                  {serverCalc.roundOff > 0 ? '+' : ''}
                  {formatInr(serverCalc.roundOff)}
                </dd>
              </div>
            )}
          </dl>

          {/* Grand Total Band */}
          <div className="bg-[#111110] text-[#FAF8F3] px-4 py-3.5 flex items-baseline justify-between">
            <span className="text-xs font-medium text-[#D4AF5A]">Final Payable</span>
            <span className="num text-2xl font-semibold">
              {formatInr(serverCalc?.grandTotal || 0)}
            </span>
          </div>

          {/* Payment Options */}
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-3 bg-[#F3EFE5] p-0.5 text-xs">
              {(['full', 'partial', 'unpaid'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMode(mode)}
                  className={`py-1.5 font-medium capitalize transition-colors ${
                    paymentMode === mode
                      ? 'bg-white text-[#111110]'
                      : 'text-[#57534E] hover:text-[#111110]'
                  }`}
                >
                  {mode === 'full' ? 'Full Bill' : mode === 'partial' ? 'Partial' : 'Unpaid'}
                </button>
              ))}
            </div>

            {paymentMode === 'partial' && (
              <div>
                <label className="block text-xs font-medium text-[#1C1917] mb-1">
                  Amount to collect now (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={serverCalc?.grandTotal || undefined}
                  value={customPaid}
                  onChange={(e) => setCustomPaid(e.target.value)}
                  placeholder="Enter advance / partial amount"
                  className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#57534E] mb-1">Payment method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-2.5 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="qr_code">QR Code (UPI)</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#57534E] mb-1">Ref / UTR (opt.)</label>
                <input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="UTR / last 4"
                  className="w-full px-2.5 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
                />
              </div>
            </div>

            {paymentMethod === 'qr_code' && paymentMode !== 'unpaid' && (
              <div className="px-3 py-2 text-[11.5px] bg-[#FEFCE8] border border-[#FDE047] text-[#854D0E]">
                A shop UPI QR code will be generated on finalize. Status remains <strong>Pending Verification</strong> until you confirm receipt.
              </div>
            )}

            {paymentMethod === 'upi' && paymentMode !== 'unpaid' && (
              <label className="inline-flex items-center gap-2 text-xs text-[#57534E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmUpiImmediately}
                  onChange={(e) => setConfirmUpiImmediately(e.target.checked)}
                  className="accent-[#A67C2E]"
                />
                <span>UPI payment already received &amp; verified</span>
              </label>
            )}

            <div>
              <label className="block text-xs text-[#57534E] mb-1">Invoice remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Warranty note, exchange remark, pickup schedule…"
                className="w-full px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#111110] cursor-pointer">
              <input
                type="checkbox"
                checked={sendWhatsappOnFinalize}
                onChange={(e) => setSendWhatsappOnFinalize(e.target.checked)}
                className="accent-[#15803D]"
              />
              <span>Send digital invoice on WhatsApp upon finalize</span>
            </label>

            {serverCalc && (
              <div className="flex justify-between text-xs pt-2 border-t border-[#F0EAE0]">
                <span className="text-[#15803D] font-medium">
                  {paymentMethod === 'qr_code' && paymentMode !== 'unpaid' ? 'To Verify:' : 'Paid:'}{' '}
                  <span className="num">{formatInr(serverCalc.amountPaid)}</span>
                </span>
                <span
                  className={`font-medium ${
                    serverCalc.balanceAmount > 0 ? 'text-[#B91C1C]' : 'text-[#57534E]'
                  }`}
                >
                  Balance: <span className="num">{formatInr(serverCalc.balanceAmount)}</span>
                </span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !canCalculate}
            className="w-full py-3.5 text-sm font-medium bg-[#A67C2E] text-white hover:bg-[#8C6621] transition-colors disabled:opacity-45"
          >
            {submitting ? 'Finalizing Invoice…' : 'Finalize & Generate Invoice'}
          </button>
        </aside>
      </div>

      {/* Post-Finalize Invoice Success & E-Bill / QR Payment Modal */}
      <Modal
        open={Boolean(finalized)}
        onClose={handleResetForm}
        title={finalized ? `Invoice ${finalized.bill.invoiceNumber} Finalized` : 'Invoice Finalized'}
        subtitle="Immutable snapshot saved · Metal rates locked as of purchase date"
        maxWidth="max-w-2xl"
      >
        {finalized && (
          <div className="space-y-5">
            <div className="bg-[#FAF8F3] border border-[#E5DEC9] p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-[#57534E]">
                  {finalized.bill.customerSnapshot.name} · {finalized.bill.customerSnapshot.phone}
                </p>
                <p className="num text-2xl font-semibold text-[#111110] mt-0.5">
                  {formatInr(finalized.bill.grandTotal)}
                </p>
              </div>
              <div className="text-right text-xs">
                <p className={formatPaymentStatus(finalized.bill.paymentStatus).className}>
                  {formatPaymentStatus(finalized.bill.paymentStatus).label}
                </p>
                <p className="text-[#15803D] font-medium inline-flex items-center gap-1 mt-0.5">
                  <Check className="w-3.5 h-3.5" />
                  Paid: <span className="num">{formatInr(finalized.bill.amountPaid)}</span>
                </p>
                {finalized.bill.balanceAmount > 0 && (
                  <p className="text-[#B45309] mt-0.5">
                    Balance: <span className="num">{formatInr(finalized.bill.balanceAmount)}</span>
                  </p>
                )}
              </div>
            </div>

            {/* UPI QR Payment Verification Panel */}
            {finalized.bill.balanceAmount > 0 && finalized.upiQrDataUrl && (
              <div className="bg-white border border-[#E5DEC9] p-4 flex flex-col sm:flex-row items-center gap-5">
                <img
                  src={finalized.upiQrDataUrl}
                  alt="UPI Payment QR Code"
                  className="w-36 h-36 border border-[#E5DEC9] bg-white p-1.5 shrink-0"
                />
                <div className="flex-1 space-y-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#111110]">
                      Scan QR to Pay {formatInr(finalized.bill.balanceAmount)}
                    </p>
                    <p className="text-[#57534E] mt-0.5">
                      Displaying this QR code never auto-marks the invoice as Paid. Confirm only after verifying receipt in your UPI app.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={confirmUtr}
                      onChange={(e) => setConfirmUtr(e.target.value)}
                      placeholder="Optional UTR / Reference number"
                      className="flex-1 px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E5DEC9]"
                    />
                    <button
                      type="button"
                      disabled={confirmingPay}
                      onClick={handleConfirmQrPayment}
                      className="px-3.5 py-1.5 font-medium bg-[#15803D] text-white hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap"
                    >
                      {confirmingPay ? 'Confirming…' : 'Confirm Payment Received'}
                    </button>
                    {finalized.paymentId && (
                      <button
                        type="button"
                        disabled={confirmingPay}
                        onClick={handleFailQrPayment}
                        className="px-3 py-1.5 font-medium border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50 whitespace-nowrap"
                      >
                        Payment Failed
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {finalized.bill.balanceAmount > 0 && !finalized.upiQrDataUrl && finalized.bill.paymentMethod === 'qr_code' && (
              <div className="px-3.5 py-2.5 text-xs bg-[#FEFCE8] border border-[#FDE047] text-[#854D0E]">
                Configure your shop UPI ID in <strong>Admin Settings → Shop &amp; UPI</strong> to display dynamic payment QR codes.
              </div>
            )}

            {finalized.callSchedule?.scheduled && finalized.callSchedule.scheduledFor && (
              <div className="px-3.5 py-2.5 text-xs bg-[#FAF8F3] border border-[#E5DEC9] text-[#57534E]">
                Kannada AI follow-up call scheduled for{' '}
                <strong className="text-[#111110]">
                  {formatDateTime(finalized.callSchedule.scheduledFor)}
                </strong>
                . Manage in Notifications &amp; Activity.
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadAuthenticatedFile(
                    `/bills/${finalized.bill.id}/pdf`,
                    `${finalized.bill.invoiceNumber}.pdf`
                  ).catch((err) => toast.error(err.message))
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823]"
              >
                <Download className="w-3.5 h-3.5 text-[#D4AF5A]" />
                <span>Download PDF Invoice</span>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/invoice/${finalized.bill.publicToken}`)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#A67C2E]" />
                <span>Preview Customer E-Bill</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(finalized.publicInvoiceUrl, 'Secure e-bill link')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy E-Bill Link</span>
              </button>
            </div>

            {/* E-Bill & Congratulations Dispatch */}
            <div className="pt-4 border-t border-[#E5DEC9] space-y-3">
              <h3 className="text-sm font-semibold text-[#111110]">
                Send Digital Invoice &amp; Congratulations
              </h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  value={sendPhone}
                  onChange={(e) => setSendPhone(e.target.value)}
                  placeholder="Recipient mobile number"
                  className="flex-1 px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
                />
                <button
                  type="button"
                  disabled={sendingChannel !== null}
                  onClick={() => handleSendEbill('whatsapp')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#15803D] text-white hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingChannel === 'whatsapp' ? 'Sending…' : 'Send WhatsApp'}</span>
                </button>
                <button
                  type="button"
                  disabled={sendingChannel !== null}
                  onClick={() => handleSendEbill('sms')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111110] text-white hover:bg-[#2A2823] disabled:opacity-50 whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{sendingChannel === 'sms' ? 'Sending…' : 'Send SMS'}</span>
                </button>
              </div>

              {sendFeedback && (
                <div
                  className={`px-3.5 py-2.5 text-xs border ${
                    sendFeedback.kind === 'ok'
                      ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                      : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  }`}
                >
                  {sendFeedback.text}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-[#78716C]">Prepared message preview</span>
                  <button
                    type="button"
                    onClick={() => copyText(finalized.preparedMessage, 'Congratulations message')}
                    className="text-xs text-[#A67C2E] hover:underline"
                  >
                    Copy message text
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#44403C] bg-[#FAF8F3] border border-[#E5DEC9] p-3 max-h-40 overflow-y-auto">
                  {finalized.preparedMessage}
                </pre>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E5DEC9] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => navigate('/bills')}
                className="px-4 py-2 text-xs font-medium border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
              >
                Go to All Bills
              </button>
              <button
                type="button"
                onClick={handleResetForm}
                className="px-4 py-2 text-xs font-medium bg-[#A67C2E] text-white hover:bg-[#8C6621]"
              >
                Create Next Bill
              </button>
            </div>
          </div>
        )}
      </Modal>
    </form>
  );
}
