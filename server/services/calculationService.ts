export type MakingChargeType = 'per_gram' | 'percentage' | 'fixed';
export type WastageChargeType = 'percentage' | 'weight';
export type MetalType = 'gold' | 'silver';
export type RoundingMode = 'none' | 'nearest_1' | 'down_10' | 'down_100' | 'down_1000';

export interface BillItemInput {
  productId?: string | null;
  isCustom?: boolean;
  deductInventory?: boolean;
  quantity?: number;
  itemName: string;
  category: string;
  metalType: MetalType;
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  ratePerGram: number;
  makingChargeType: MakingChargeType;
  makingChargeInput: number;
  wastageType: WastageChargeType;
  wastageInput: number;
  stoneCharge: number;
  discount: number;
  imageUrl?: string;
  remarks?: string;
}

export interface CalculatedBillItem {
  productId: string | null;
  isCustom: boolean;
  deductInventory: boolean;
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
  imageUrl: string;
  remarks: string;
}

export interface CalculatedBillSummary {
  items: CalculatedBillItem[];
  subtotal: number;
  itemDiscounts: number;
  billDiscount: number;
  discount: number;
  taxableAmount: number;
  gstEnabled: boolean;
  gstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  taxAmount: number;
  rawTotal: number;
  roundingMode: RoundingMode;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balanceAmount: number;
  paymentStatus: 'paid' | 'partially_paid' | 'unpaid';
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundWeight(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function toPaise(rupees: number): number {
  return Math.round((rupees + Number.EPSILON) * 100);
}

function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function calculateBillServerSide(params: {
  items: BillItemInput[];
  billDiscount?: number;
  gstEnabled?: boolean;
  gstPercent: number;
  roundingMode?: RoundingMode;
  roundOffEnabled?: boolean;
  amountPaid?: number;
}): CalculatedBillSummary {
  const gstEnabled = params.gstEnabled !== false;
  const gstPercent = gstEnabled ? Math.max(0, Math.min(28, Number(params.gstPercent) || 0)) : 0;
  const billDiscountInput = Math.max(0, roundMoney(Number(params.billDiscount) || 0));

  const roundingMode: RoundingMode =
    params.roundingMode || (params.roundOffEnabled === false ? 'none' : 'nearest_1');

  let subtotalPaise = 0;
  let itemDiscountPaise = 0;

  const provisionalItems = params.items.map((item) => {
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const grossWeight = Math.max(0, roundWeight(Number(item.grossWeight) || 0));
    const stoneWeight = Math.max(0, Math.min(grossWeight, roundWeight(Number(item.stoneWeight) || 0)));
    const netMetalWeight = roundWeight(Math.max(0, grossWeight - stoneWeight));
    const ratePerGram = Math.max(0, roundMoney(Number(item.ratePerGram) || 0));

    const metalValue = roundMoney(netMetalWeight * ratePerGram);

    const makingInput = Math.max(0, Number(item.makingChargeInput) || 0);
    let makingCharge = 0;
    if (item.makingChargeType === 'per_gram') {
      makingCharge = roundMoney(netMetalWeight * makingInput);
    } else if (item.makingChargeType === 'percentage') {
      makingCharge = roundMoney((metalValue * makingInput) / 100);
    } else {
      makingCharge = roundMoney(makingInput);
    }

    const wastageInput = Math.max(0, Number(item.wastageInput) || 0);
    let wastageCharge = 0;
    if (item.wastageType === 'percentage') {
      wastageCharge = roundMoney((metalValue * wastageInput) / 100);
    } else {
      wastageCharge = roundMoney(roundWeight(wastageInput) * ratePerGram);
    }

    const stoneCharge = Math.max(0, roundMoney(Number(item.stoneCharge) || 0));
    const lineGrossPaise =
      toPaise(metalValue) + toPaise(makingCharge) + toPaise(wastageCharge) + toPaise(stoneCharge);

    const discountRequestedPaise = toPaise(Math.max(0, Number(item.discount) || 0));
    const lineDiscountPaise = Math.min(lineGrossPaise, discountRequestedPaise);
    const lineTaxablePaise = Math.max(0, lineGrossPaise - lineDiscountPaise);

    subtotalPaise += lineGrossPaise;
    itemDiscountPaise += lineDiscountPaise;

    return {
      productId: item.productId || null,
      isCustom: Boolean(item.isCustom),
      deductInventory: Boolean(item.deductInventory),
      quantity,
      itemName: String(item.itemName || '').trim(),
      category: String(item.category || '').trim(),
      metalType: item.metalType,
      purity: String(item.purity || '').trim(),
      grossWeight,
      stoneWeight,
      netMetalWeight,
      ratePerGram,
      metalValue,
      makingChargeType: item.makingChargeType,
      makingChargeInput: roundWeight(makingInput),
      makingCharge,
      wastageType: item.wastageType,
      wastageInput: roundWeight(wastageInput),
      wastageCharge,
      stoneCharge,
      discount: fromPaise(lineDiscountPaise),
      lineTaxablePaise,
      imageUrl: String(item.imageUrl || '').trim(),
      remarks: String(item.remarks || '').trim(),
    };
  });

  const preBillDiscountTaxablePaise = Math.max(0, subtotalPaise - itemDiscountPaise);
  const effectiveBillDiscountPaise = Math.min(preBillDiscountTaxablePaise, toPaise(billDiscountInput));
  const taxableAmountPaise = Math.max(0, preBillDiscountTaxablePaise - effectiveBillDiscountPaise);

  const items: CalculatedBillItem[] = provisionalItems.map((p) => {
    const shareTaxable =
      preBillDiscountTaxablePaise > 0
        ? Math.round((p.lineTaxablePaise * taxableAmountPaise) / preBillDiscountTaxablePaise)
        : 0;
    const itemTaxPaise = Math.round((shareTaxable * gstPercent) / 100);
    const itemTotalPaise = shareTaxable + itemTaxPaise;
    return {
      productId: p.productId,
      isCustom: p.isCustom,
      deductInventory: p.deductInventory,
      quantity: p.quantity,
      itemName: p.itemName,
      category: p.category,
      metalType: p.metalType,
      purity: p.purity,
      grossWeight: p.grossWeight,
      stoneWeight: p.stoneWeight,
      netMetalWeight: p.netMetalWeight,
      ratePerGram: p.ratePerGram,
      metalValue: p.metalValue,
      makingChargeType: p.makingChargeType,
      makingChargeInput: p.makingChargeInput,
      makingCharge: p.makingCharge,
      wastageType: p.wastageType,
      wastageInput: p.wastageInput,
      wastageCharge: p.wastageCharge,
      stoneCharge: p.stoneCharge,
      discount: p.discount,
      taxableValue: fromPaise(p.lineTaxablePaise),
      taxAmount: fromPaise(itemTaxPaise),
      itemTotal: fromPaise(itemTotalPaise),
      imageUrl: p.imageUrl,
      remarks: p.remarks,
    };
  });

  const cgstPaise = Math.round((taxableAmountPaise * (gstPercent / 2)) / 100);
  const sgstPaise = Math.round((taxableAmountPaise * (gstPercent / 2)) / 100);
  const taxAmountPaise = cgstPaise + sgstPaise;
  const rawTotalPaise = taxableAmountPaise + taxAmountPaise;

  let grandTotalPaise = rawTotalPaise;
  if (roundingMode === 'nearest_1') {
    grandTotalPaise = Math.round(rawTotalPaise / 100) * 100;
  } else if (roundingMode === 'down_10') {
    grandTotalPaise = Math.floor(rawTotalPaise / 1000) * 1000;
  } else if (roundingMode === 'down_100') {
    grandTotalPaise = Math.floor(rawTotalPaise / 10000) * 10000;
  } else if (roundingMode === 'down_1000') {
    grandTotalPaise = Math.floor(rawTotalPaise / 100000) * 100000;
  }

  const roundOffPaise = grandTotalPaise - rawTotalPaise;
  const paidInputPaise = toPaise(Math.max(0, Number(params.amountPaid) || 0));
  const amountPaidPaise = Math.min(grandTotalPaise, paidInputPaise);
  const balancePaise = Math.max(0, grandTotalPaise - amountPaidPaise);

  let paymentStatus: 'paid' | 'partially_paid' | 'unpaid' = 'unpaid';
  if (grandTotalPaise === 0 || balancePaise === 0) {
    paymentStatus = 'paid';
  } else if (amountPaidPaise > 0) {
    paymentStatus = 'partially_paid';
  }

  return {
    items,
    subtotal: fromPaise(subtotalPaise),
    itemDiscounts: fromPaise(itemDiscountPaise),
    billDiscount: fromPaise(effectiveBillDiscountPaise),
    discount: fromPaise(itemDiscountPaise + effectiveBillDiscountPaise),
    taxableAmount: fromPaise(taxableAmountPaise),
    gstEnabled,
    gstPercent,
    cgstAmount: fromPaise(cgstPaise),
    sgstAmount: fromPaise(sgstPaise),
    taxAmount: fromPaise(taxAmountPaise),
    rawTotal: fromPaise(rawTotalPaise),
    roundingMode,
    roundOff: fromPaise(roundOffPaise),
    grandTotal: fromPaise(grandTotalPaise),
    amountPaid: fromPaise(amountPaidPaise),
    balanceAmount: fromPaise(balancePaise),
    paymentStatus,
  };
}
