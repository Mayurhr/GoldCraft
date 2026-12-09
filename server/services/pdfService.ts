import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';

function formatInr(val: number): string {
  const num = Number(val) || 0;
  return `Rs. ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso: string | Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveLocalImagePath(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const cwd = process.cwd();
  if (url.startsWith('/uploads/')) {
    const base = path.resolve(cwd, 'uploads');
    const resolved = path.resolve(cwd, url.slice(1));
    if (resolved.startsWith(base + path.sep) && fs.existsSync(resolved)) {
      return resolved;
    }
  }
  if (url.startsWith('/src/assets/images/')) {
    const base = path.resolve(cwd, 'src', 'assets', 'images');
    const resolved = path.resolve(cwd, url.slice(1));
    if (resolved.startsWith(base + path.sep) && fs.existsSync(resolved)) {
      return resolved;
    }
  }
  return null;
}

export function generateInvoicePdfBuffer(bill: any, items: any[], payments: any[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 38 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const obsidian = '#111110';
    const gold = '#A67C2E';
    const goldLight = '#D4AF5A';
    const ivory = '#FAF8F3';
    const border = '#E2DAC8';
    const muted = '#57534E';
    const pageW = doc.page.width - 76;
    const left = 38;

    const shop = bill.shopDetailsSnapshot || {};
    const cust = bill.customerSnapshot || {};

    // Top Luxury Header Band
    doc.rect(left, 34, pageW, 88).fill(obsidian);
    doc.rect(left, 122, pageW, 3).fill(goldLight);

    // Geometric Diamond Emblem (vector)
    const cx = left + 30;
    const cy = 78;
    doc
      .save()
      .moveTo(cx, cy - 16)
      .lineTo(cx + 15, cy - 3)
      .lineTo(cx, cy + 16)
      .lineTo(cx - 15, cy - 3)
      .closePath()
      .lineWidth(1.5)
      .strokeColor(goldLight)
      .stroke();
    doc
      .moveTo(cx - 15, cy - 3)
      .lineTo(cx + 15, cy - 3)
      .moveTo(cx - 8, cy - 3)
      .lineTo(cx, cy - 16)
      .lineTo(cx + 8, cy - 3)
      .lineTo(cx, cy + 16)
      .lineTo(cx - 8, cy - 3)
      .lineWidth(0.7)
      .strokeColor(goldLight)
      .stroke()
      .restore();

    doc
      .fillColor('#FFFFFF')
      .font('Times-Bold')
      .fontSize(22)
      .text(shop.shopName || 'Shri Sidhi Vinayaka', left + 56, 49, { width: 290 });
    doc
      .fillColor(goldLight)
      .font('Helvetica')
      .fontSize(8.5)
      .text(shop.tagline || 'BIS Hallmarked Gold & Fine Silver Jewellery', left + 56, 75, { width: 290 });
    doc
      .fillColor('#D6D3CD')
      .fontSize(7.8)
      .text(shop.address || '', left + 56, 89, { width: 290 });
    doc.text(
      `Tel: ${shop.phone || ''}${shop.email ? `  |  ${shop.email}` : ''}`,
      left + 56,
      102,
      { width: 290 }
    );

    // Right side Invoice Label
    const invoiceHeading =
      bill.status === 'cancelled'
        ? 'CANCELLED INVOICE'
        : bill.gstEnabled === false
          ? 'RETAIL INVOICE'
          : 'TAX INVOICE';
    doc
      .fillColor(goldLight)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(invoiceHeading, left + pageW - 180, 49, {
        width: 164,
        align: 'right',
      });
    doc
      .fillColor('#FFFFFF')
      .font('Courier-Bold')
      .fontSize(13)
      .text(bill.invoiceNumber || '', left + pageW - 180, 64, { width: 164, align: 'right' });
    doc
      .fillColor('#D6D3CD')
      .font('Helvetica')
      .fontSize(8)
      .text(`Date: ${formatDate(bill.billDate)}`, left + pageW - 180, 84, {
        width: 164,
        align: 'right',
      });
    if (shop.gstin) {
      doc.text(`GSTIN: ${shop.gstin}`, left + pageW - 180, 97, { width: 164, align: 'right' });
    }

    // Cancelled Stamp if applicable
    if (bill.status === 'cancelled') {
      doc
        .rect(left, 134, pageW, 24)
        .fill('#FEE2E2')
        .fillColor('#991B1B')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(
          `CANCELLED — Reason: ${bill.cancelReason || 'Cancelled by administrator'}`,
          left + 10,
          142,
          { width: pageW - 20 }
        );
    }

    let y = bill.status === 'cancelled' ? 168 : 140;

    // Customer & Billing Details Strip
    doc.rect(left, y, pageW, 64).fill(ivory).strokeColor(border).lineWidth(0.7).stroke();
    doc
      .fillColor(gold)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('BILLED TO', left + 12, y + 10);
    doc
      .fillColor(obsidian)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(cust.name || 'Customer', left + 12, y + 22, { width: 260 });
    doc
      .fillColor(muted)
      .font('Helvetica')
      .fontSize(8.5)
      .text(`Mobile: ${cust.phone || ''}${cust.email ? `  |  ${cust.email}` : ''}`, left + 12, y + 37, {
        width: 280,
      });
    if (cust.address) {
      doc.text(cust.address, left + 12, y + 49, { width: 290, ellipsis: true });
    }

    // Payment Status Summary on Right
    const statusLabel =
      bill.paymentStatus === 'paid'
        ? 'PAID IN FULL'
        : bill.paymentStatus === 'partially_paid'
          ? 'PARTIALLY PAID'
          : bill.paymentStatus === 'pending'
            ? 'PENDING CONFIRMATION'
            : bill.paymentStatus === 'failed'
              ? 'PAYMENT FAILED'
              : 'UNPAID';
    const statusColor =
      bill.paymentStatus === 'paid'
        ? '#15803D'
        : bill.paymentStatus === 'partially_paid' || bill.paymentStatus === 'pending'
          ? '#B45309'
          : '#B91C1C';

    doc
      .fillColor(gold)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('PAYMENT STATUS', left + pageW - 190, y + 10, { width: 178, align: 'right' });
    doc
      .fillColor(statusColor)
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(statusLabel, left + pageW - 190, y + 22, { width: 178, align: 'right' });
    doc
      .fillColor(muted)
      .font('Helvetica')
      .fontSize(8.3)
      .text(
        `Method: ${String(bill.paymentMethod || 'cash').replace('_', ' ').toUpperCase()}`,
        left + pageW - 190,
        y + 37,
        { width: 178, align: 'right' }
      );
    doc.text(`Prepared by: ${bill.createdByName || 'Shri Sidhi Vinayaka Staff'}`, left + pageW - 190, y + 49, {
      width: 178,
      align: 'right',
    });

    y += 78;

    // Items Table Header
    const cols = [
      { label: '#', x: left + 6, w: 18, align: 'left' as const },
      { label: 'Jewellery Description', x: left + 24, w: 148, align: 'left' as const },
      { label: 'Gross / Stone / Net', x: left + 174, w: 78, align: 'right' as const },
      { label: 'Rate/g', x: left + 254, w: 50, align: 'right' as const },
      { label: 'Metal Val', x: left + 306, w: 56, align: 'right' as const },
      { label: 'Making', x: left + 364, w: 46, align: 'right' as const },
      { label: 'Wast/Stn', x: left + 412, w: 48, align: 'right' as const },
      { label: 'Taxable', x: left + 462, w: 52, align: 'right' as const },
    ];

    doc.rect(left, y, pageW, 24).fill('#1F1D1A');
    doc.fillColor('#F5EFE2').font('Helvetica-Bold').fontSize(7.4);
    for (const c of cols) {
      doc.text(c.label, c.x, y + 8, { width: c.w, align: c.align });
    }
    y += 24;

    items.forEach((item, idx) => {
      if (y > 660) {
        doc.addPage();
        y = 42;
      }
      const imgPath = resolveLocalImagePath(item.imageUrl);
      const rowH = imgPath ? 46 : item.remarks ? 38 : 30;
      if (idx % 2 === 1) {
        doc.rect(left, y, pageW, rowH).fill('#FCFBF8');
      }
      doc
        .moveTo(left, y + rowH)
        .lineTo(left + pageW, y + rowH)
        .strokeColor(border)
        .lineWidth(0.5)
        .stroke();

      doc.fillColor(obsidian).font('Helvetica').fontSize(7.8);
      doc.text(String(idx + 1), cols[0].x, y + 8, { width: cols[0].w });

      let descX = cols[1].x;
      let descW = cols[1].w;
      if (imgPath) {
        try {
          doc.image(imgPath, descX, y + 5, { width: 34, height: 34, cover: [34, 34] });
          descX += 40;
          descW -= 40;
        } catch {
          // Ignore unreadable image format cleanly
        }
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(obsidian)
        .text(item.itemName || 'Jewellery Item', descX, y + 6, { width: descW, ellipsis: true });
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor(muted)
        .text(
          `${String(item.metalType || '').toUpperCase()} · ${item.purity} · ${item.category}`,
          descX,
          y + 17,
          { width: descW, ellipsis: true }
        );
      if (item.remarks) {
        doc.fontSize(6.6).text(`Note: ${item.remarks}`, descX, y + 27, { width: descW, ellipsis: true });
      }

      doc.font('Courier').fontSize(7.2).fillColor(obsidian);
      doc.text(
        `${Number(item.grossWeight).toFixed(3)}g`,
        cols[2].x,
        y + 6,
        { width: cols[2].w, align: 'right' }
      );
      doc
        .fillColor(muted)
        .fontSize(6.6)
        .text(
          `-${Number(item.stoneWeight || 0).toFixed(3)}g / Net ${Number(item.netMetalWeight).toFixed(3)}g`,
          cols[2].x,
          y + 16,
          { width: cols[2].w, align: 'right' }
        );

      doc.fillColor(obsidian).fontSize(7.3);
      doc.text(Number(item.ratePerGram).toLocaleString('en-IN', { maximumFractionDigits: 2 }), cols[3].x, y + 8, {
        width: cols[3].w,
        align: 'right',
      });
      doc.text(Number(item.metalValue).toLocaleString('en-IN', { maximumFractionDigits: 2 }), cols[4].x, y + 8, {
        width: cols[4].w,
        align: 'right',
      });
      doc.text(Number(item.makingCharge || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }), cols[5].x, y + 8, {
        width: cols[5].w,
        align: 'right',
      });
      const wastStn = Number(item.wastageCharge || 0) + Number(item.stoneCharge || 0);
      doc.text(wastStn.toLocaleString('en-IN', { maximumFractionDigits: 2 }), cols[6].x, y + 8, {
        width: cols[6].w,
        align: 'right',
      });
      doc.font('Courier-Bold').text(
        Number(item.taxableValue).toLocaleString('en-IN', { maximumFractionDigits: 2 }),
        cols[7].x,
        y + 8,
        { width: cols[7].w, align: 'right' }
      );
      if (Number(item.discount || 0) > 0) {
        doc
          .font('Helvetica')
          .fontSize(6.3)
          .fillColor('#15803D')
          .text(`Disc -${Number(item.discount).toLocaleString('en-IN')}`, cols[7].x, y + 18, {
            width: cols[7].w,
            align: 'right',
          });
      }

      y += rowH;
    });

    y += 16;
    if (y > 600) {
      doc.addPage();
      y = 42;
    }

    // Left: Remarks & Payment History | Right: Totals Box
    const rightBoxW = 224;
    const rightBoxX = left + pageW - rightBoxW;
    const leftBoxW = pageW - rightBoxW - 18;

    doc.fillColor(gold).font('Helvetica-Bold').fontSize(8).text('NOTES & PAYMENT HISTORY', left, y);
    let ly = y + 14;
    if (bill.remarks) {
      doc.fillColor(obsidian).font('Helvetica').fontSize(8).text(bill.remarks, left, ly, { width: leftBoxW });
      ly += doc.heightOfString(bill.remarks, { width: leftBoxW }) + 10;
    }

    if (payments.length > 0) {
      doc.fillColor(muted).font('Helvetica-Bold').fontSize(7.5).text('Recorded Payments:', left, ly);
      ly += 11;
      for (const p of payments.slice(0, 6)) {
        doc
          .font('Helvetica')
          .fontSize(7.4)
          .fillColor(obsidian)
          .text(
            `${formatDate(p.paymentDate)}  ·  ${String(p.paymentMethod).replace('_', ' ').toUpperCase()}  ·  ${formatInr(p.amount)}${p.transactionReference ? ` (${p.transactionReference})` : ''}`,
            left,
            ly,
            { width: leftBoxW }
          );
        ly += 11;
      }
    } else {
      doc.fillColor(muted).font('Helvetica').fontSize(7.8).text('No payments recorded yet.', left, ly);
    }

    // Totals Table
    const rows: [string, string, boolean?][] = [
      ['Gross Subtotal', formatInr(bill.subtotal)],
      ['Discount', `- ${formatInr(bill.discount || 0)}`],
      ['Amount Before GST', formatInr(bill.taxableAmount)],
    ];
    if (bill.gstEnabled === false) {
      rows.push(['GST (Not Applied)', formatInr(0)]);
    } else {
      rows.push([`CGST (${((bill.gstPercent || 3) / 2).toFixed(2)}%)`, formatInr(bill.cgstAmount || 0)]);
      rows.push([`SGST (${((bill.gstPercent || 3) / 2).toFixed(2)}%)`, formatInr(bill.sgstAmount || 0)]);
    }
    if (Number(bill.roundOff || 0) !== 0) {
      rows.push(['Rounding Adjustment', `${bill.roundOff > 0 ? '+' : ''}${formatInr(bill.roundOff)}`]);
    }

    const totalsH = rows.length * 16 + 76;
    doc.rect(rightBoxX, y, rightBoxW, totalsH).fill(ivory).strokeColor(border).lineWidth(0.7).stroke();

    let ry = y + 10;
    for (const [label, value] of rows) {
      doc.font('Helvetica').fontSize(8.2).fillColor(muted).text(label, rightBoxX + 12, ry, { width: 112 });
      doc
        .font('Courier')
        .fontSize(8.2)
        .fillColor(obsidian)
        .text(value, rightBoxX + 120, ry, { width: rightBoxW - 132, align: 'right' });
      ry += 16;
    }

    doc.rect(rightBoxX, ry + 2, rightBoxW, 24).fill(obsidian);
    doc
      .fillColor(goldLight)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('GRAND TOTAL', rightBoxX + 12, ry + 10, { width: 95 });
    doc
      .fillColor('#FFFFFF')
      .font('Courier-Bold')
      .fontSize(10.5)
      .text(formatInr(bill.grandTotal), rightBoxX + 102, ry + 9, {
        width: rightBoxW - 114,
        align: 'right',
      });

    ry += 32;
    doc.font('Helvetica').fontSize(8.2).fillColor('#15803D').text('Amount Paid', rightBoxX + 12, ry);
    doc
      .font('Courier-Bold')
      .text(formatInr(bill.amountPaid || 0), rightBoxX + 110, ry, {
        width: rightBoxW - 122,
        align: 'right',
      });
    ry += 15;
    doc
      .font('Helvetica-Bold')
      .fontSize(8.4)
      .fillColor(Number(bill.balanceAmount) > 0 ? '#B91C1C' : obsidian)
      .text('Remaining Balance', rightBoxX + 12, ry);
    doc
      .font('Courier-Bold')
      .text(formatInr(bill.balanceAmount || 0), rightBoxX + 110, ry, {
        width: rightBoxW - 122,
        align: 'right',
      });

    // Footer Signature & Thank You
    const footerY = Math.max(y + totalsH + 34, 710);
    doc
      .moveTo(left, footerY)
      .lineTo(left + pageW, footerY)
      .strokeColor(border)
      .lineWidth(0.7)
      .stroke();

    doc
      .fillColor(obsidian)
      .font('Times-Italic')
      .fontSize(10)
      .text(
        shop.thankYouMessage || 'Thank you for choosing Shri Sidhi Vinayaka. We wish you happiness and prosperity.',
        left,
        footerY + 12,
        { width: 320 }
      );
    doc
      .fillColor(muted)
      .font('Helvetica')
      .fontSize(7)
      .text(
        'Metal rates and calculations are preserved as finalized on the invoice date. Subject to local jurisdiction.',
        left,
        footerY + 38,
        { width: 320 }
      );

    // Authorized signature line
    doc
      .moveTo(left + pageW - 155, footerY + 38)
      .lineTo(left + pageW, footerY + 38)
      .strokeColor(obsidian)
      .lineWidth(0.7)
      .stroke();
    doc
      .fillColor(obsidian)
      .font('Helvetica-Bold')
      .fontSize(7.8)
      .text(`For ${shop.shopName || 'Shri Sidhi Vinayaka'}`, left + pageW - 155, footerY + 42, {
        width: 155,
        align: 'center',
      });
    doc
      .fillColor(muted)
      .font('Helvetica')
      .fontSize(6.8)
      .text('Authorized Signatory', left + pageW - 155, footerY + 52, {
        width: 155,
        align: 'center',
      });

    doc.end();
  });
}

export function generateSalesReportPdfBuffer(params: {
  title: string;
  shopName: string;
  periodLabel: string;
  summary: {
    totalBills: number;
    totalSales: number;
    goldSales: number;
    silverSales: number;
    totalCollected: number;
    pendingBalance: number;
    totalExpenses?: number;
  };
  bills: any[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 38 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 38;
    const pageW = doc.page.width - 76;

    doc.rect(left, 34, pageW, 64).fill('#111110');
    doc
      .fillColor('#D4AF5A')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(params.shopName.toUpperCase(), left + 16, 48);
    doc.fillColor('#FFFFFF').font('Times-Bold').fontSize(19).text(params.title, left + 16, 60);
    doc
      .fillColor('#D6D3CD')
      .font('Helvetica')
      .fontSize(8)
      .text(params.periodLabel, left + pageW - 210, 62, { width: 194, align: 'right' });

    let y = 114;
    const kpis = [
      ['Total Bills', String(params.summary.totalBills)],
      ['Total Sales', formatInr(params.summary.totalSales)],
      ['Gold Sales', formatInr(params.summary.goldSales)],
      ['Silver Sales', formatInr(params.summary.silverSales)],
      ['Collected', formatInr(params.summary.totalCollected)],
      ['Pending Balance', formatInr(params.summary.pendingBalance)],
    ];

    const cardW = (pageW - 20) / 3;
    kpis.forEach(([k, v], i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = left + col * (cardW + 10);
      const cy = y + row * 48;
      doc.rect(x, cy, cardW, 40).fill('#FAF8F3').strokeColor('#E2DAC8').lineWidth(0.7).stroke();
      doc.fillColor('#57534E').font('Helvetica').fontSize(7.5).text(k, x + 10, cy + 8);
      doc.fillColor('#111110').font('Courier-Bold').fontSize(10).text(v, x + 10, cy + 21);
    });

    y += 112;
    doc.rect(left, y, pageW, 22).fill('#1F1D1A');
    doc.fillColor('#FAF8F3').font('Helvetica-Bold').fontSize(7.5);
    doc.text('Invoice #', left + 8, y + 7, { width: 92 });
    doc.text('Date', left + 102, y + 7, { width: 78 });
    doc.text('Customer', left + 182, y + 7, { width: 120 });
    doc.text('Total', left + 304, y + 7, { width: 70, align: 'right' });
    doc.text('Paid', left + 376, y + 7, { width: 68, align: 'right' });
    doc.text('Status', left + 448, y + 7, { width: 64, align: 'right' });
    y += 22;

    for (const b of params.bills) {
      if (y > 750) {
        doc.addPage();
        y = 42;
      }
      doc.fillColor('#111110').font('Courier').fontSize(7.4).text(b.invoiceNumber, left + 8, y + 6, { width: 92 });
      doc.font('Helvetica').text(new Date(b.billDate).toLocaleDateString('en-IN'), left + 102, y + 6, { width: 78 });
      doc.text(b.customerSnapshot?.name || '', left + 182, y + 6, { width: 120, ellipsis: true });
      doc.font('Courier').text(formatInr(b.grandTotal), left + 304, y + 6, { width: 70, align: 'right' });
      doc.text(formatInr(b.amountPaid), left + 376, y + 6, { width: 68, align: 'right' });
      doc.font('Helvetica').text(String(b.paymentStatus).replace('_', ' '), left + 448, y + 6, { width: 64, align: 'right' });
      doc.moveTo(left, y + 20).lineTo(left + pageW, y + 20).strokeColor('#E2DAC8').lineWidth(0.5).stroke();
      y += 20;
    }

    doc.end();
  });
}
