import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Mail, Phone, Printer } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SafeImage } from '../components/SafeImage';
import {
  formatDateTime,
  formatGrams,
  formatInr,
  formatPaymentMethod,
  formatPaymentStatus,
} from '../utils/format';

interface PublicInvoiceData {
  invoiceNumber: string;
  billDate: string;
  status: 'finalized' | 'cancelled';
  cancelReason?: string;
  customerName: string;
  customerPhoneMasked: string;
  shop: {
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
  subtotal: number;
  discount: number;
  taxableAmount: number;
  gstEnabled?: boolean;
  gstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  taxAmount: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balanceAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  upiPaymentLink?: string;
  upiQrDataUrl?: string;
  remarks: string;
  items: {
    id: string;
    itemName: string;
    category: string;
    metalType: 'gold' | 'silver';
    purity: string;
    grossWeight: number;
    stoneWeight: number;
    netMetalWeight: number;
    ratePerGram: number;
    metalValue: number;
    makingCharge: number;
    wastageCharge: number;
    stoneCharge: number;
    discount: number;
    taxableValue: number;
    taxAmount: number;
    itemTotal: number;
    imageUrl: string;
    remarks: string;
  }[];
}

export function PublicInvoicePage() {
  const { token } = useParams<{ token: string }>();
  const [invoice, setInvoice] = useState<PublicInvoiceData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!token) {
        setError('Invalid invoice link.');
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/v1/public/invoices/${encodeURIComponent(token)}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error || 'Digital invoice not found.');
        } else {
          setInvoice(data.invoice);
        }
      } catch {
        setError('Unable to load digital invoice at the moment.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-6">
        <div className="w-full max-w-2xl h-96 bg-white border border-[#E5DEC9] animate-pulse" />
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5DEC9] p-8 text-center space-y-4">
          <BrandLogo size="md" tone="dark" />
          <h1 className="font-display text-3xl font-semibold text-[#111110]">
            Invoice Unavailable
          </h1>
          <p className="text-sm text-[#57534E]">{error || 'This link may be invalid or expired.'}</p>
        </div>
      </div>
    );
  }

  const st = formatPaymentStatus(invoice.paymentStatus);
  const cleanPhoneHref = invoice.shop.phone
    ? `tel:${invoice.shop.phone.replace(/[^\d+]/g, '')}`
    : '';

  return (
    <div className="min-h-screen bg-[#FAF8F3] py-6 px-4 sm:py-10">
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#57534E]">
            Verified Digital Invoice · <span className="num font-medium">{invoice.invoiceNumber}</span>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#F3EFE5]"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <a
              href={`/api/v1/public/invoices/${encodeURIComponent(token || '')}/pdf`}
              download={`${invoice.invoiceNumber}.pdf`}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823]"
            >
              <Download className="w-3.5 h-3.5 text-[#D4AF5A]" />
              <span>Download PDF</span>
            </a>
          </div>
        </div>

        {/* Invoice Card */}
        <article className="bg-white border border-[#E5DEC9] overflow-hidden">
          {/* Header Band */}
          <header className="bg-[#111110] text-[#FAF8F3] p-6 sm:p-8 border-b-[3px] border-[#D4AF5A] flex flex-col sm:flex-row sm:items-start justify-between gap-6">
            <div>
                <div className="flex items-center gap-3 mb-2">
                  {invoice.shop.logoUrl ? (
                    <SafeImage
                      src={invoice.shop.logoUrl}
                      alt={invoice.shop.shopName || 'Shri Sidhi Vinayaka'}
                      className="w-10 h-10 object-contain"
                    />
                  ) : null}
                  <span className="font-display text-3xl font-semibold text-[#FAF8F3]">
                    {invoice.shop.shopName || 'Shri Sidhi Vinayaka'}
                  </span>
                </div>
              <p className="text-xs text-[#D4AF5A]">{invoice.shop.tagline}</p>
              <p className="text-xs text-[#C8C3B8] mt-2 max-w-sm leading-relaxed">
                {invoice.shop.address}
              </p>
              {invoice.shop.gstin && (
                <p className="num text-[11px] text-[#A8A298] mt-1">GSTIN: {invoice.shop.gstin}</p>
              )}
            </div>

            <div className="sm:text-right">
              <p className="text-xs font-medium text-[#D4AF5A]">
                {invoice.status === 'cancelled'
                  ? 'Cancelled Invoice'
                  : invoice.gstEnabled === false
                    ? 'Retail Invoice'
                    : 'Tax Invoice'}
              </p>
              <p className="num text-xl font-semibold text-white mt-1">{invoice.invoiceNumber}</p>
              <p className="text-xs text-[#C8C3B8] mt-1">{formatDateTime(invoice.billDate)}</p>
            </div>
          </header>

          {invoice.status === 'cancelled' && (
            <div className="px-6 py-3 bg-[#FEF2F2] border-b border-[#FECACA] text-xs text-[#991B1B]">
              <strong>This invoice has been cancelled.</strong>{' '}
              {invoice.cancelReason ? `Reason: ${invoice.cancelReason}` : ''}
            </div>
          )}

          {/* Customer & Status */}
          <div className="p-6 sm:px-8 bg-[#FAF8F3] border-b border-[#E5DEC9] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#78716C]">Billed To</p>
              <p className="text-base font-semibold text-[#111110] mt-0.5">
                {invoice.customerName}
              </p>
              {invoice.customerPhoneMasked && (
                <p className="num text-xs text-[#57534E]">{invoice.customerPhoneMasked}</p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-[#78716C]">Payment Status</p>
              <p className={`text-sm mt-0.5 ${st.className}`}>{st.label}</p>
              <p className="text-xs text-[#57534E]">
                Method: {formatPaymentMethod(invoice.paymentMethod)}
              </p>
            </div>
          </div>

          {/* Items List (Mobile-friendly responsive cards/table) */}
          <div className="p-6 sm:p-8 divide-y divide-[#E5DEC9]">
            {invoice.items.map((it, idx) => (
              <div key={it.id || idx} className="py-5 first:pt-0 last:pb-0 flex flex-col sm:flex-row gap-4">
                {it.imageUrl && (
                  <div className="w-full sm:w-28 h-28 shrink-0 border border-[#E5DEC9] overflow-hidden bg-[#F3EFE5]">
                    <SafeImage
                      src={it.imageUrl}
                      alt={it.itemName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#78716C] capitalize">
                        {it.metalType} · {it.purity} · {it.category}
                      </p>
                      <h2 className="font-display text-2xl font-semibold text-[#111110] leading-snug">
                        {it.itemName}
                      </h2>
                    </div>
                    <p className="num text-base font-semibold text-[#111110] whitespace-nowrap">
                      {formatInr(it.taxableValue)}
                    </p>
                  </div>

                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs">
                    <div>
                      <span className="text-[#78716C] block">Gross / Stone</span>
                      <span className="num text-[#1C1917]">
                        {formatGrams(it.grossWeight, 3)} / {formatGrams(it.stoneWeight, 3)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#78716C] block">Net Weight</span>
                      <span className="num font-medium text-[#111110]">
                        {formatGrams(it.netMetalWeight, 3)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#78716C] block">Metal Rate / g</span>
                      <span className="num text-[#1C1917]">{formatInr(it.ratePerGram)}</span>
                    </div>
                    <div>
                      <span className="text-[#78716C] block">Metal Value</span>
                      <span className="num text-[#1C1917]">{formatInr(it.metalValue)}</span>
                    </div>
                    <div>
                      <span className="text-[#78716C] block">Making Charges</span>
                      <span className="num text-[#1C1917]">{formatInr(it.makingCharge)}</span>
                    </div>
                    {it.wastageCharge > 0 && (
                      <div>
                        <span className="text-[#78716C] block">Wastage</span>
                        <span className="num text-[#1C1917]">{formatInr(it.wastageCharge)}</span>
                      </div>
                    )}
                    {it.stoneCharge > 0 && (
                      <div>
                        <span className="text-[#78716C] block">Stone Charges</span>
                        <span className="num text-[#1C1917]">{formatInr(it.stoneCharge)}</span>
                      </div>
                    )}
                    {it.discount > 0 && (
                      <div>
                        <span className="text-[#78716C] block">Discount</span>
                        <span className="num text-[#15803D]">- {formatInr(it.discount)}</span>
                      </div>
                    )}
                  </div>

                  {it.remarks && (
                    <p className="mt-2 text-xs text-[#57534E]">Remarks: {it.remarks}</p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="p-6 sm:p-8 bg-[#FAF8F3] border-t border-[#E5DEC9] flex flex-col sm:flex-row justify-between gap-6">
            <div className="max-w-sm text-xs text-[#57534E] space-y-2">
              {invoice.remarks && (
                <p>
                  <strong className="text-[#111110]">Notes:</strong> {invoice.remarks}
                </p>
              )}
              <p className="font-display italic text-base text-[#111110]">
                {invoice.shop.thankYouMessage ||
                  'Thank you for choosing Shri Sidhi Vinayaka. We wish you happiness and lasting prosperity.'}
              </p>
              {invoice.shop.openingHours && (
                <p className="text-[11px] text-[#78716C]">Hours: {invoice.shop.openingHours}</p>
              )}

              {invoice.balanceAmount > 0 && invoice.upiQrDataUrl && invoice.status !== 'cancelled' && (
                <div className="mt-3 p-3 bg-white border border-[#E5DEC9] flex items-center gap-3">
                  <img
                    src={invoice.upiQrDataUrl}
                    alt="UPI Payment QR"
                    className="w-24 h-24 border border-[#E5DEC9] shrink-0"
                  />
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[#111110]">Pay Balance via UPI</p>
                    <p className="text-[11px] text-[#78716C]">
                      Shop staff will confirm receipt once paid.
                    </p>
                    {invoice.upiPaymentLink && (
                      <a
                        href={invoice.upiPaymentLink}
                        className="inline-block px-3 py-1 bg-[#111110] text-white text-[11px] font-medium"
                      >
                        Open UPI App
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            <dl className="w-full sm:w-72 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-[#57534E]">Gross Subtotal</dt>
                <dd className="num">{formatInr(invoice.subtotal)}</dd>
              </div>
              {invoice.discount > 0 && (
                <div className="flex justify-between">
                  <dt className="text-[#57534E]">Discount</dt>
                  <dd className="num text-[#15803D]">- {formatInr(invoice.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-[#57534E]">Amount Before GST</dt>
                <dd className="num">{formatInr(invoice.taxableAmount)}</dd>
              </div>
              {invoice.gstEnabled === false ? (
                <div className="flex justify-between">
                  <dt className="text-[#78716C]">GST</dt>
                  <dd className="text-[#78716C]">Not Applied</dd>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <dt className="text-[#78716C]">
                      CGST ({((invoice.gstPercent || 3) / 2).toFixed(2)}%)
                    </dt>
                    <dd className="num">{formatInr(invoice.cgstAmount)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#78716C]">
                      SGST ({((invoice.gstPercent || 3) / 2).toFixed(2)}%)
                    </dt>
                    <dd className="num">{formatInr(invoice.sgstAmount)}</dd>
                  </div>
                </>
              )}
              {invoice.roundOff !== 0 && (
                <div className="flex justify-between">
                  <dt className="text-[#78716C]">Rounding Adjustment</dt>
                  <dd className="num">
                    {invoice.roundOff > 0 ? '+' : ''}
                    {formatInr(invoice.roundOff)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2.5 border-t border-[#111110] text-sm font-semibold text-[#111110]">
                <dt>Grand Total</dt>
                <dd className="num text-lg">{formatInr(invoice.grandTotal)}</dd>
              </div>
              <div className="flex justify-between text-[#15803D] font-medium">
                <dt>Amount Paid</dt>
                <dd className="num">{formatInr(invoice.amountPaid)}</dd>
              </div>
              <div className="flex justify-between font-semibold text-[#111110]">
                <dt>Balance Amount</dt>
                <dd
                  className={`num ${
                    invoice.balanceAmount > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {formatInr(invoice.balanceAmount)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Contact Shop Footer */}
          <footer className="no-print px-6 sm:px-8 py-4 border-t border-[#E5DEC9] flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#78716C]">Questions about your purchase?</span>
            <div className="flex flex-wrap items-center gap-4">
              {cleanPhoneHref && (
                <a
                  href={cleanPhoneHref}
                  className="inline-flex items-center gap-1.5 font-medium text-[#111110] hover:text-[#A67C2E]"
                >
                  <Phone className="w-3.5 h-3.5 text-[#A67C2E]" />
                  <span>{invoice.shop.phone}</span>
                </a>
              )}
              {invoice.shop.email && (
                <a
                  href={`mailto:${invoice.shop.email}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[#111110] hover:text-[#A67C2E]"
                >
                  <Mail className="w-3.5 h-3.5 text-[#A67C2E]" />
                  <span>{invoice.shop.email}</span>
                </a>
              )}
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
}
