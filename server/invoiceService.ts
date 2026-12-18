import * as nodemailerNamespace from 'nodemailer';
import * as pdfkitNamespace from 'pdfkit';

export interface InvoiceAddonLine {
  id: number;
  name: string;
  nameBn?: string;
  priceBdt: number;
}

export interface InvoiceRenderPayload {
  invoiceNumber: string;
  bookingCode: string;
  issuedAt: string;
  clientName: string;
  phone: string;
  email: string;
  venue: string;
  eventDate: string;
  shootTypes: string[];
  packageTitle: string;
  packagePriceBdt: number;
  addons: InvoiceAddonLine[];
  subtotalBdt: number;
  discountBdt: number;
  totalBdt: number;
  advanceBdt: number;
  dueBdt: number;
  paymentStatus: string;
  termsVersion: string;
}

export interface ContractTermPair {
  en: string;
  bn: string;
}

export const BILINGUAL_CONTRACT_TERMS: ContractTermPair[] = [
  {
    en: 'Booking Confirmation & Advance: A minimum 30% booking advance confirms your event date exclusively with PK Photography. Booking advances are non-refundable in case of client cancellation.',
    bn: 'বুকিং নিশ্চিতকরণ ও অগ্রিম: কমপক্ষে ৩০% অগ্রিম পরিশোধের মাধ্যমে আপনার ইভেন্টের তারিখ পিকে ফটোগ্রাফির সাথে চূড়ান্তভাবে সংরক্ষিত হবে। ক্লায়েন্টের কারণে বাতিল হলে অগ্রিম ফেরতযোগ্য নয়।',
  },
  {
    en: 'Final Payment & Delivery: Remaining balance must be settled on or before the final event day. Full-resolution digital delivery, private proofing ZIP downloads, and printed albums unlock upon full settlement.',
    bn: 'চূড়ান্ত পেমেন্ট ও ডেলিভারি: বকেয়া অর্থ ইভেন্টের শেষ দিন বা তার পূর্বে পরিশোধ করতে হবে। সম্পূর্ণ পেমেন্ট পরিশোধের পর ফুল-রেজোলিউশন ডেলিভারি ও অ্যালবাম প্রিন্ট প্রক্রিয়া শুরু হবে।',
  },
  {
    en: 'Delivery Timeline: Curated preview highlights are delivered within 7–10 days. Complete edited photos and 4K wedding films are delivered within 35–45 working days after photo selection.',
    bn: 'ডেলিভারি সময়সীমা: প্রিভিউ হাইলাইট ছবি ৭–১০ দিনের মধ্যে প্রদান করা হবে। ছবি বাছাইয়ের ৩৫–৪৫ কর্মদিবসের মধ্যে সম্পূর্ণ এডিটেড ছবি ও ৪কে ওয়েডিং ফিল্ম ডেলিভারি করা হবে।',
  },
  {
    en: 'Outstation Logistics & Drone Policy: For venues outside Sreemangal, client arranges team travel and accommodation unless included in quotation. Drone coverage is subject to weather and venue permission.',
    bn: 'শ্রীমঙ্গলের বাইরে যাতায়াত ও ড্রোন নীতিমালা: শ্রীমঙ্গলের বাইরের ভেন্যুর জন্য টিমের যাতায়াত ও থাকা-খাওয়ার ব্যবস্থা ক্লায়েন্ট বহন করবেন (কোটেশনে অন্তর্ভুক্ত না থাকলে)। ড্রোন কভারেজ আবহাওয়া ও ভেন্যু অনুমোদন সাপেক্ষে।',
  },
  {
    en: 'Creative Rights & Archive: PK Photography maintains backup archives for 90 days post-delivery and reserves the right to showcase selected frames in our studio portfolio unless a private NDA is agreed.',
    bn: 'ক্রিয়েটিভ স্বত্ব ও আর্কাইভ: ডেলিভারির পর ৯০ দিন পর্যন্ত ছবি সংরক্ষিত থাকবে। আলাদা গোপনীয়তা চুক্তি না থাকলে পিকে ফটোগ্রাফি নির্বাচিত ফ্রেম পোর্টফোলিওতে প্রদর্শনের অধিকার সংরক্ষণ করে।',
  },
];

export function formatBdtAscii(amount: number): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  return `BDT ${safe.toLocaleString('en-IN')}`;
}

export function buildContractText(payload: InvoiceRenderPayload): string {
  const lines = [
    `PK PHOTOGRAPHY — DIGITAL SERVICE AGREEMENT (${payload.termsVersion})`,
    `Invoice: ${payload.invoiceNumber} | Booking Ref: ${payload.bookingCode}`,
    `Client: ${payload.clientName} (${payload.phone}) | Event Date: ${payload.eventDate}`,
    `Venue: ${payload.venue}`,
    '',
    'TERMS & CONDITIONS:',
    ...BILINGUAL_CONTRACT_TERMS.map((t, i) => `${i + 1}. ${t.en}\n   ${t.bn}`),
  ];
  return lines.join('\n');
}

// Keep PDFKit safe text ASCII-clean for built-in Helvetica/Times fonts (Bengali renders in printable HTML contract)
function pdfSafeText(input: string, fallback = 'Custom Wedding Package'): string {
  const cleaned = String(input || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

type PdfDocCtor = new (opts?: Record<string, unknown>) => {
  on: (event: string, cb: (...args: unknown[]) => void) => void;
  rect: (x: number, y: number, w: number, h: number) => { fill: (color: string) => void; stroke: (color: string) => void };
  moveTo: (x: number, y: number) => { lineTo: (x2: number, y2: number) => { lineWidth: (w: number) => { stroke: (color: string) => void } } };
  fillColor: (color: string) => {
    font: (font: string) => {
      fontSize: (size: number) => {
        text: (text: string, x?: number, y?: number, opts?: Record<string, unknown>) => unknown;
      };
    };
  };
  font: (font: string) => {
    fontSize: (size: number) => {
      fillColor: (color: string) => {
        text: (text: string, x?: number, y?: number, opts?: Record<string, unknown>) => unknown;
      };
      text: (text: string, x?: number, y?: number, opts?: Record<string, unknown>) => unknown;
    };
  };
  y: number;
  end: () => void;
};

function getPdfDocumentCtor(): PdfDocCtor {
  const ns = pdfkitNamespace as unknown as { default?: PdfDocCtor };
  return (ns.default || (pdfkitNamespace as unknown)) as PdfDocCtor;
}

export async function generateInvoicePdfBuffer(payload: InvoiceRenderPayload): Promise<Buffer> {
  const PDFDocument = getPdfDocumentCtor();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title: `PK Photography Invoice ${payload.invoiceNumber}`,
        Author: 'PK Photography — Sreemangal, Bangladesh',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: unknown) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    });
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: unknown) => reject(err));

    const pageWidth = 595.28;
    const margin = 48;
    const contentWidth = pageWidth - margin * 2;

    // 1. Luxury Black & Gold Header Banner
    doc.rect(0, 0, pageWidth, 112).fill('#000000');
    doc.rect(0, 108, pageWidth, 4).fill('#E9B949');

    doc
      .fillColor('#E9B949')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('LUXURY WEDDING PHOTOGRAPHY & CINEMATOGRAPHY', margin, 26, { characterSpacing: 1.8 });

    doc
      .fillColor('#FFFFFF')
      .font('Times-Bold')
      .fontSize(24)
      .text('PK PHOTOGRAPHY', margin, 42);

    doc
      .fillColor('#CCCCCC')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        'Moulvibazar Road, Near Sreemangal Railway Station, Sreemangal  |  +880 1617-666229  |  pkphotography078@gmail.com',
        margin,
        76
      );

    // Invoice Badge (Right aligned inside header)
    doc
      .fillColor('#E9B949')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('OFFICIAL INVOICE & CONTRACT', pageWidth - margin - 210, 34, {
        width: 210,
        align: 'right',
      });
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(payload.invoiceNumber, pageWidth - margin - 210, 50, {
        width: 210,
        align: 'right',
      });
    doc
      .fillColor('#BBBBBB')
      .font('Helvetica')
      .fontSize(8.5)
      .text(`Issued: ${payload.issuedAt.slice(0, 10)}`, pageWidth - margin - 210, 68, {
        width: 210,
        align: 'right',
      });

    // 2. Client & Booking Details Box
    let cursorY = 132;
    doc.rect(margin, cursorY, contentWidth, 92).fill('#F6F6F3');
    doc.rect(margin, cursorY, contentWidth, 92).stroke('#E3E3DD');

    // Left column: Billed To
    doc
      .fillColor('#A97A1D')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('BILLED TO / CLIENT DETAILS', margin + 16, cursorY + 12);
    doc
      .fillColor('#141414')
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text(pdfSafeText(payload.clientName, 'Valued Client'), margin + 16, cursorY + 28);
    doc
      .fillColor('#5F5F5A')
      .font('Helvetica')
      .fontSize(9)
      .text(`Phone: ${pdfSafeText(payload.phone, 'N/A')}`, margin + 16, cursorY + 46);
    doc
      .fillColor('#5F5F5A')
      .font('Helvetica')
      .fontSize(9)
      .text(`Email: ${pdfSafeText(payload.email, 'Not provided')}`, margin + 16, cursorY + 60);
    doc
      .fillColor('#5F5F5A')
      .font('Helvetica')
      .fontSize(9)
      .text(`Venue: ${pdfSafeText(payload.venue, 'To be confirmed')}`, margin + 16, cursorY + 74, {
        width: 250,
      });

    // Right column: Booking Metadata
    const rightColX = margin + 275;
    doc
      .fillColor('#A97A1D')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('EVENT & BOOKING SUMMARY', rightColX, cursorY + 12);
    doc
      .fillColor('#141414')
      .font('Helvetica')
      .fontSize(9)
      .text(`Booking Code: ${payload.bookingCode}`, rightColX, cursorY + 28);
    doc
      .fillColor('#141414')
      .font('Helvetica')
      .fontSize(9)
      .text(`Event Date: ${pdfSafeText(payload.eventDate, 'TBD')}`, rightColX, cursorY + 44);
    doc
      .fillColor('#141414')
      .font('Helvetica')
      .fontSize(9)
      .text(
        `Coverage: ${pdfSafeText(payload.shootTypes.join(', '), 'Wedding Photography')}`,
        rightColX,
        cursorY + 60,
        { width: 210 }
      );
    doc
      .fillColor('#A97A1D')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(`Payment Status: ${payload.paymentStatus.toUpperCase()}`, rightColX, cursorY + 74);

    // 3. Itemized Quotation / Invoice Table
    cursorY += 112;
    doc.rect(margin, cursorY, contentWidth, 24).fill('#101010');
    doc
      .fillColor('#E9B949')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('DESCRIPTION / DELIVERABLE', margin + 14, cursorY + 8);
    doc
      .fillColor('#E9B949')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('AMOUNT (BDT)', pageWidth - margin - 134, cursorY + 8, { width: 120, align: 'right' });

    cursorY += 24;

    const lineItems: Array<{ label: string; sub: string; amount: number }> = [
      {
        label: pdfSafeText(payload.packageTitle, 'Wedding Photography & Cinematography Package'),
        sub: 'Primary Coverage Plan',
        amount: payload.packagePriceBdt,
      },
      ...payload.addons.map((a) => ({
        label: pdfSafeText(a.name, 'Studio Add-On'),
        sub: 'Selected Optional Add-On',
        amount: a.priceBdt,
      })),
    ];

    for (const item of lineItems) {
      doc.rect(margin, cursorY, contentWidth, 34).stroke('#E3E3DD');
      doc
        .fillColor('#141414')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(item.label, margin + 14, cursorY + 7, { width: 340 });
      doc
        .fillColor('#5F5F5A')
        .font('Helvetica')
        .fontSize(8)
        .text(item.sub, margin + 14, cursorY + 20, { width: 340 });
      doc
        .fillColor('#141414')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(formatBdtAscii(item.amount), pageWidth - margin - 134, cursorY + 12, {
          width: 120,
          align: 'right',
        });
      cursorY += 34;
    }

    // 4. Financial Totals Box
    cursorY += 12;
    const totalsX = pageWidth - margin - 230;
    const drawTotalRow = (label: string, val: string, bold = false, highlight = false) => {
      if (highlight) {
        doc.rect(totalsX - 10, cursorY - 4, 240, 24).fill('#101010');
      }
      doc
        .fillColor(highlight ? '#E9B949' : '#5F5F5A')
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(9.5)
        .text(label, totalsX, cursorY + 2);
      doc
        .fillColor(highlight ? '#FFFFFF' : '#141414')
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(9.5)
        .text(val, totalsX + 100, cursorY + 2, { width: 120, align: 'right' });
      cursorY += highlight ? 26 : 18;
    };

    drawTotalRow('Subtotal', formatBdtAscii(payload.subtotalBdt));
    if (payload.discountBdt > 0) {
      drawTotalRow('Discount', `- ${formatBdtAscii(payload.discountBdt)}`);
    }
    drawTotalRow('Net Payable Total', formatBdtAscii(payload.totalBdt), true);
    drawTotalRow('Advance Received', formatBdtAscii(payload.advanceBdt));
    drawTotalRow('Balance Due', formatBdtAscii(payload.dueBdt), true, true);

    // 5. Digital Contract Terms
    cursorY += 18;
    doc
      .moveTo(margin, cursorY)
      .lineTo(pageWidth - margin, cursorY)
      .lineWidth(1)
      .stroke('#E9B949');
    cursorY += 10;

    doc
      .fillColor('#141414')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(`TERMS & DIGITAL SERVICE AGREEMENT (${payload.termsVersion})`, margin, cursorY);
    cursorY += 16;

    BILINGUAL_CONTRACT_TERMS.forEach((term, idx) => {
      doc
        .fillColor('#333333')
        .font('Helvetica')
        .fontSize(8)
        .text(`${idx + 1}. ${term.en}`, margin, cursorY, { width: contentWidth, lineGap: 2 });
      cursorY += 26;
    });

    // 6. Signature Footer
    cursorY = Math.max(cursorY + 20, 725);
    doc
      .moveTo(margin, cursorY)
      .lineTo(margin + 170, cursorY)
      .lineWidth(0.75)
      .stroke('#141414');
    doc
      .fillColor('#5F5F5A')
      .font('Helvetica')
      .fontSize(8)
      .text('Client Signature & Date', margin, cursorY + 6);

    doc
      .moveTo(pageWidth - margin - 170, cursorY)
      .lineTo(pageWidth - margin, cursorY)
      .lineWidth(0.75)
      .stroke('#141414');
    doc
      .fillColor('#5F5F5A')
      .font('Helvetica')
      .fontSize(8)
      .text('Authorized — PK Photography Studio', pageWidth - margin - 170, cursorY + 6, {
        width: 170,
        align: 'right',
      });

    doc
      .fillColor('#A97A1D')
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        'Others Capture Images, We Capture Emotions  |  PK Photography, Sreemangal, Bangladesh',
        margin,
        785,
        { width: contentWidth, align: 'center' }
      );

    doc.end();
  });
}

export async function dispatchInvoiceEmail(params: {
  to: string;
  clientName: string;
  bookingCode: string;
  invoiceNumber: string;
  eventDate: string;
  totalBdt: number;
  dueBdt: number;
  pdfBuffer: Buffer;
}): Promise<{ status: 'sent' | 'logged_preview' | 'failed'; previewNote: string }> {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const from = (process.env.SMTP_FROM || user || 'PK Photography <noreply@pkphotography.com>').trim();

  if (!params.to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.to)) {
    return {
      status: 'logged_preview',
      previewNote: 'Invoice generated. No valid client email on file — download PDF or share contract directly.',
    };
  }

  if (!host || !user || !pass) {
    console.log(
      `[PK Photography Mail Preview] SMTP not configured. Would send ${params.invoiceNumber} to ${params.to} (${params.clientName}, ${formatBdtAscii(params.totalBdt)})`
    );
    return {
      status: 'logged_preview',
      previewNote: `Preview mode (SMTP not configured): Invoice ${params.invoiceNumber} prepared for ${params.to}. Set SMTP_HOST/USER/PASS in Hostinger to send live emails.`,
    };
  }

  try {
    const nm = (
      (nodemailerNamespace as unknown as { default?: typeof nodemailerNamespace }).default ||
      nodemailerNamespace
    ) as typeof nodemailerNamespace;

    const transporter = nm.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from,
      to: params.to,
      subject: `PK Photography Invoice ${params.invoiceNumber} — Booking ${params.bookingCode}`,
      text: [
        `Dear ${params.clientName},`,
        '',
        `Thank you for choosing PK Photography (Sreemangal, Bangladesh).`,
        `Your booking (${params.bookingCode}) for ${params.eventDate} is confirmed.`,
        `Invoice Number: ${params.invoiceNumber}`,
        `Total Amount: ${formatBdtAscii(params.totalBdt)}`,
        `Balance Due: ${formatBdtAscii(params.dueBdt)}`,
        '',
        `Please find your luxury PDF Invoice & Digital Service Agreement attached.`,
        '',
        `Warm regards,`,
        `PK Photography Studio | 01617-666229`,
      ].join('\n'),
      attachments: [
        {
          filename: `PK-Photography-${params.invoiceNumber}.pdf`,
          content: params.pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return {
      status: 'sent',
      previewNote: `Invoice ${params.invoiceNumber} emailed successfully to ${params.to}.`,
    };
  } catch (err) {
    console.error('[PK Photography Mail Error]', err);
    return {
      status: 'failed',
      previewNote: 'SMTP delivery failed — PDF invoice was still generated and can be downloaded.',
    };
  }
}
