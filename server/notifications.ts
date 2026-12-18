import nodemailer from 'nodemailer';
import type { DbClient } from './db.ts';

export type NotificationEventType =
  | 'new_booking'
  | 'proofing_submitted'
  | 'new_order'
  | 'new_career';

export interface NotificationPayload {
  eventType: NotificationEventType;
  title: string;
  message: string;
  recipientEmail?: string;
}

export async function createStudioNotification(
  db: DbClient,
  payload: NotificationPayload
): Promise<{ status: 'sent' | 'logged_preview' }> {
  let emailEnabled = true;
  let studioEmail = process.env.ADMIN_EMAIL?.trim() || 'hello@pkphotography.com';

  try {
    const rows = await db.query<{ setting_key: string; setting_value: string }>(
      "SELECT setting_key, setting_value FROM site_settings WHERE setting_key IN ('email_notifications_enabled', 'email')"
    );
    for (const row of rows) {
      if (row.setting_key === 'email_notifications_enabled') {
        emailEnabled = row.setting_value !== 'false';
      }
      if (row.setting_key === 'email' && row.setting_value.trim()) {
        studioEmail = row.setting_value.trim();
      }
    }
  } catch {
    // non-fatal if settings table not yet queried
  }

  let status: 'sent' | 'logged_preview' = 'logged_preview';

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 465);
  const smtpFrom = process.env.SMTP_FROM?.trim() || `PK Photography <${studioEmail}>`;

  if (emailEnabled && smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      const targetTo = payload.recipientEmail?.trim() || studioEmail;
      await transporter.sendMail({
        from: smtpFrom,
        to: targetTo,
        subject: `[PK Photography] ${payload.title}`,
        text: `${payload.title}\n\n${payload.message}\n\n— PK Photography Studio Notification`,
      });
      status = 'sent';
    } catch (err) {
      console.warn('[Notifications] SMTP dispatch failed, logged as preview:', err);
      status = 'logged_preview';
    }
  }

  try {
    await db.execute(
      `INSERT INTO notifications_log (event_type, title, message, channel, status, is_read)
       VALUES (?, ?, ?, 'email', ?, 0)`,
      [
        payload.eventType,
        payload.title.slice(0, 200),
        payload.message.slice(0, 1200),
        status,
      ]
    );
  } catch (err) {
    console.error('[Notifications] Failed to record notifications_log:', err);
  }

  return { status };
}
