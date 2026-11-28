import nodemailer from 'nodemailer';

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export async function sendQuotationEmail(params: {
  to: string;
  subject: string;
  text: string;
  attachments: EmailAttachment[];
}): Promise<{ delivered: boolean; mode: 'SMTP' | 'UNCONFIGURED'; message: string }> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || 'quotations@servegas.com';

  if (!host || !user || !pass) {
    return {
      delivered: false,
      mode: 'UNCONFIGURED',
      message:
        'SMTP server credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured in environment secrets. The email dispatch attempt was recorded in the audit log; please configure SMTP secrets to send directly or download the PDF/ZIP manually.',
    };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to: params.to,
    subject: params.subject,
    text: params.text,
    attachments: params.attachments,
  });

  return {
    delivered: true,
    mode: 'SMTP',
    message: `Quotation package dispatched via SMTP to ${params.to}.`,
  };
}
