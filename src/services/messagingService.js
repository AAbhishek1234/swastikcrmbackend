import nodemailer from 'nodemailer';
import logger from '../config/logger.js';

let transporter = null;

export const emailEnabled = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
export const whatsappApiEnabled = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

export const sendEmail = async ({ to, subject, text, replyTo }) => {
  if (!emailEnabled()) return { sent: false };
  const info = await getTransporter().sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
    ...(replyTo && { replyTo }),
  });
  logger.info(`messagingService: email sent to ${to} (${info.messageId})`);
  return { sent: true, id: info.messageId };
};

/** Converts a phone to the international format WhatsApp expects (defaults to India +91). */
export const toWhatsAppNumber = (phone) => {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `${process.env.DEFAULT_COUNTRY_CODE || '91'}${digits}`;
  return digits;
};

export const waLink = (phone, text) => `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(text || '')}`;

/** Sends a free-form text via WhatsApp Cloud API (works inside the 24h customer service window). */
export const sendWhatsAppText = async ({ to, text }) => {
  if (!whatsappApiEnabled()) return { sent: false };
  const res = await fetch(`https://graph.facebook.com/v23.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: toWhatsAppNumber(to), type: 'text', text: { body: text } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    logger.error(`messagingService: WhatsApp API error: ${JSON.stringify(data)}`);
    throw new Error(data?.error?.message || 'WhatsApp send failed');
  }
  return { sent: true, id: data?.messages?.[0]?.id || '' };
};
