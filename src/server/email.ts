import nodemailer from 'nodemailer';

export interface SmtpStatus {
  configured: boolean;
  host: string | null;
  port: number;
  from: string | null;
}

export function getSmtpStatus(): SmtpStatus {
  const host = process.env.SMTP_HOST?.trim() || '';
  const user = process.env.SMTP_USER?.trim() || '';
  const pass = process.env.SMTP_PASS?.trim() || '';
  const port = Number(process.env.SMTP_PORT || 587);
  const from = process.env.SMTP_FROM?.trim() || user || null;

  const isPlaceholder =
    !host ||
    host === 'smtp.example.com' ||
    !user ||
    !pass ||
    pass === 'REPLACE_WITH_SMTP_PASSWORD';

  return {
    configured: !isPlaceholder,
    host: isPlaceholder ? null : host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    from: isPlaceholder ? null : from,
  };
}

export function isEmailConfigured(): boolean {
  return getSmtpStatus().configured;
}

function createSmtpTransport(status: SmtpStatus) {
  const secure = process.env.SMTP_SECURE === 'true' || status.port === 465;
  return nodemailer.createTransport({
    host: status.host!,
    port: status.port,
    secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
  });
}

export async function verifySmtpConnection(testRecipient?: string): Promise<
  SmtpStatus & {
    connected: boolean;
    testEmailSent?: boolean;
    message: string;
  }
> {
  const status = getSmtpStatus();
  if (!status.configured || !status.host || !status.from) {
    return {
      ...status,
      connected: false,
      message:
        'SMTP credentials are not configured on this server. Set real SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM values.',
    };
  }

  const transporter = createSmtpTransport(status);
  try {
    await transporter.verify();
    if (testRecipient && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testRecipient.trim())) {
      await transporter.sendMail({
        from: status.from,
        to: testRecipient.trim(),
        subject: 'EduTrust Ghana — SMTP Delivery Verification',
        text: `This is an automated verification email confirming that SMTP delivery on ${status.host}:${status.port} is operational.`,
      });
      return {
        ...status,
        connected: true,
        testEmailSent: true,
        message: `SMTP connection verified and test email delivered to ${testRecipient.trim()}.`,
      };
    }
    return {
      ...status,
      connected: true,
      message: `SMTP connection verified (${status.host}:${status.port}).`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'SMTP verification failed';
    console.error('[EduTrust Ghana SMTP Verify Error]', reason);
    return {
      ...status,
      connected: false,
      testEmailSent: false,
      message: `SMTP connection failed: ${reason}`,
    };
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetCode: string;
  expiresMinutes: number;
}): Promise<{sent: boolean; reason?: string}> {
  const status = getSmtpStatus();
  if (!status.configured || !status.host || !status.from) {
    return {sent: false, reason: 'SMTP email credentials are not configured on this server.'};
  }

  const appUrl =
    process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : 'your EduTrust Ghana portal';

  const transporter = createSmtpTransport(status);

  const subject = 'EduTrust Ghana — Password Reset Code';
  const textBody = [
    `Hello ${params.fullName || 'EduTrust Ghana Member'},`,
    '',
    'A password reset was requested for your EduTrust Ghana account.',
    `Single-use reset code: ${params.resetCode}`,
    `This code expires in ${params.expiresMinutes} minutes and can only be used once.`,
    '',
    `Open the EduTrust Ghana app or visit ${appUrl}, choose Sign In -> "Have a reset code?", and enter your email, reset code, and a new password (minimum 10 characters).`,
    '',
    'If you did not request a password reset, you can safely ignore this message. Your current password will remain unchanged.',
    '',
    'EduTrust Ghana Support',
    'Tel/WhatsApp: +233544660316 | Email: megaprophetgyan@gmail.com',
  ].join('\n');

  const htmlBody = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;border:1px solid #E0E0E1;border-radius:12px;overflow:hidden;background:#ffffff;color:#151515;">
      <div style="background:#0B0B60;padding:20px 24px;color:#ffffff;">
        <h2 style="margin:0;font-size:18px;">EduTrust Ghana</h2>
        <p style="margin:4px 0 0;font-size:12px;color:#E0E0E1;">Password Recovery Verification</p>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;">
        <p style="margin-top:0;">Hello ${escapeHtml(params.fullName || 'EduTrust Ghana Member')},</p>
        <p>A password reset was requested for your EduTrust Ghana account. Use the single-use verification code below within <strong>${params.expiresMinutes} minutes</strong>:</p>
        <div style="margin:18px 0;padding:14px 18px;background:#F2F2F2;border:1px solid #E0E0E1;border-radius:8px;text-align:center;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:3px;color:#2B40B6;">
          ${escapeHtml(params.resetCode)}
        </div>
        <p style="font-size:12px;color:#424248;">If you did not request this change, ignore this email. Your existing password remains unchanged.</p>
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: status.from,
      to: params.to,
      subject,
      text: textBody,
      html: htmlBody,
    });
    return {sent: true};
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP delivery failed';
    console.error('[EduTrust Ghana Email Error]', message);
    return {sent: false, reason: `SMTP delivery failed: ${message}`};
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
