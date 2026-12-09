export function formatInr(amount: number | string | undefined | null, decimals = 2): string {
  const num = Number(amount) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatInrCompact(amount: number | undefined | null): string {
  const num = Number(amount) || 0;
  if (Math.abs(num) >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`;
  if (Math.abs(num) >= 100000) return `₹${(num / 100000).toFixed(2)} L`;
  return formatInr(num, 0);
}

export function formatGrams(weight: number | string | undefined | null, decimals = 3): string {
  const num = Number(weight) || 0;
  return `${num.toFixed(decimals)} g`;
}

export function formatDate(iso: string | Date | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | Date | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPaymentMethod(method: string | undefined): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'upi':
      return 'UPI';
    case 'qr_code':
      return 'QR Code (UPI)';
    case 'card':
      return 'Card';
    case 'bank_transfer':
      return 'Bank Transfer';
    default:
      return method || 'Cash';
  }
}

export function formatPaymentStatus(status: string | undefined): { label: string; className: string } {
  switch (status) {
    case 'paid':
    case 'confirmed':
      return { label: 'Paid', className: 'text-[#15803D] font-medium' };
    case 'partially_paid':
      return { label: 'Partially Paid', className: 'text-[#B45309] font-medium' };
    case 'pending':
      return { label: 'Pending Verification', className: 'text-[#B45309] font-medium' };
    case 'failed':
      return { label: 'Failed', className: 'text-[#B91C1C] font-medium' };
    case 'unpaid':
      return { label: 'Unpaid', className: 'text-[#B91C1C] font-medium' };
    default:
      return { label: status || '—', className: 'text-[#57534E]' };
  }
}

export function formatStockStatus(status: string | undefined): { label: string; className: string } {
  switch (status) {
    case 'available':
      return { label: 'In Stock', className: 'text-[#15803D] font-medium' };
    case 'low_stock':
      return { label: 'Low Stock', className: 'text-[#B45309] font-medium' };
    case 'sold_out':
      return { label: 'Sold Out', className: 'text-[#B91C1C] font-medium' };
    default:
      return { label: status || '—', className: 'text-[#57534E]' };
  }
}

export function formatRoundingMode(mode: string | undefined): string {
  switch (mode) {
    case 'down_10':
      return 'Round down to ₹10';
    case 'down_100':
      return 'Round down to ₹100';
    case 'down_1000':
      return 'Round down to ₹1000';
    case 'nearest_1':
      return 'Nearest ₹1';
    case 'none':
    default:
      return 'Exact (No rounding)';
  }
}
