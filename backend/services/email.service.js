'use strict';

const net = require('net');
const tls = require('tls');
const AppError = require('../utils/AppError');

let testTransportOverride = null;

/**
 * Allows isolated unit/integration tests (NODE_ENV=test only) to intercept outbound email
 * without modifying source configuration or calling external mail servers.
 */
function setEmailTransportForTests(fn) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Test email transport override is allowed only when NODE_ENV=test');
  }
  testTransportOverride = typeof fn === 'function' ? fn : null;
}

function getEmailProvider() {
  if (testTransportOverride) return 'test_mock';
  const explicit = String(process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (explicit) return explicit;
  if (String(process.env.RESEND_API_KEY || '').trim()) return 'resend';
  if (String(process.env.SMTP_HOST || '').trim()) return 'smtp';
  return 'unconfigured';
}

function isEmailConfigured() {
  const provider = getEmailProvider();
  if (provider === 'test_mock') return true;
  if (provider === 'resend') {
    const key = String(process.env.RESEND_API_KEY || '').trim();
    return Boolean(key && !key.includes('placeholder') && !key.includes('xxxx'));
  }
  if (provider === 'smtp') {
    return Boolean(String(process.env.SMTP_HOST || '').trim());
  }
  return false;
}

function getEmailConfigSummary() {
  const provider = getEmailProvider();
  return {
    provider,
    configured: isEmailConfigured(),
    app_base_url_set: Boolean(String(process.env.APP_BASE_URL || process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN || '').trim()),
    from_address_set: Boolean(String(process.env.SMTP_FROM || process.env.EMAIL_FROM || process.env.MAIL_FROM || '').trim()),
    timeout_ms: getEmailTimeoutMs(),
  };
}

function getEmailTimeoutMs() {
  const parsed = parseInt(process.env.EMAIL_TIMEOUT_MS || '10000', 10);
  if (!Number.isFinite(parsed)) return 10000;
  return Math.min(30000, Math.max(3000, parsed));
}

function resolveAppBaseUrl() {
  const explicitAppUrl = String(process.env.APP_BASE_URL || '').trim();
  const raw = explicitAppUrl
    || String(process.env.FRONTEND_URL || '').trim()
    || String(process.env.FRONTEND_ORIGIN || '').split(',')[0].trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (!raw) {
    if (isProd) {
      throw new AppError(500, 'SERVER_MISCONFIGURED', 'APP_BASE_URL must be configured in production');
    }
    return 'http://localhost:5174';
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AppError(500, 'SERVER_MISCONFIGURED', 'APP_BASE_URL is invalid');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AppError(500, 'SERVER_MISCONFIGURED', 'APP_BASE_URL must use http or https');
  }
  const isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (isProd && parsed.protocol !== 'https:' && !isLoopback) {
    throw new AppError(500, 'SERVER_MISCONFIGURED', 'APP_BASE_URL must use https in production');
  }
  return raw.replace(/\/+$/, '');
}

function buildPasswordResetUrl(rawToken) {
  const baseUrl = resolveAppBaseUrl();
  return `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

function buildEmailVerificationUrl(rawToken) {
  const baseUrl = resolveAppBaseUrl();
  return `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
}

async function sendViaResend({ from, to, subject, text, html }) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Unable to send the reset email right now. Please try again later.');
  }
  const timeoutMs = getEmailTimeoutMs();
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeoutMs)
        : undefined,
    });
  } catch (err) {
    console.error('[EmailService] Resend network/timeout failure:', {
      name: err?.name || 'Error',
      message: String(err?.message || 'Request failed').slice(0, 160),
      timeoutMs,
    });
    throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Unable to send the reset email right now. Please try again later.');
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    console.error('[EmailService] Resend rejected email request:', {
      status: response.status,
      detail: bodyText.slice(0, 200),
    });
    throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Unable to send the reset email right now. Please try again later.');
  }
  return response.json().catch(() => ({ ok: true }));
}

/**
 * Minimal pure-Node RFC 5321 SMTP/STARTTLS transport fallback when nodemailer is not installed.
 * Supports implicit TLS (port 465 / SMTP_SECURE=true) and STARTTLS (port 587) with AUTH LOGIN.
 */
async function sendViaNativeSmtp({ host, port, secure, user, pass, timeoutMs, from, to, subject, text, html }) {
  const boundary = `wube_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const bareFrom = String(from).match(/<([^>]+)>/)?.[1] || String(from).trim();
  const bareTo = String(to).match(/<([^>]+)>/)?.[1] || String(to).trim();
  const safeSubject = String(subject || '').replace(/[\r\n]+/g, ' ').trim();
  const bodyLines = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    String(text || ''),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    '',
    String(html || text || ''),
    '',
    `--${boundary}--`,
  ].join('\r\n');
  const dotStuffed = bodyLines.replace(/^\./gm, '..');

  return new Promise((resolve, reject) => {
    let socket = secure
      ? tls.connect({ host, port, servername: host, timeout: timeoutMs })
      : net.connect({ host, port, timeout: timeoutMs });
    let buffer = '';
    let settled = false;
    let resolver = null;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      reject(err);
    };

    const attachSocket = (sock) => {
      sock.setEncoding('utf8');
      sock.setTimeout(timeoutMs, () => fail(new Error('SMTP socket timeout')));
      sock.on('error', fail);
      sock.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line) continue;
          if (/^\d{3}\s/.test(line)) {
            const cb = resolver;
            resolver = null;
            if (cb) cb({ code: parseInt(line.slice(0, 3), 10), line });
          }
        }
      });
    };

    const nextReply = () =>
      new Promise((res, rej) => {
        if (settled) return rej(new Error('SMTP connection closed'));
        resolver = res;
      });

    const cmd = async (line, expectedPrefix) => {
      const wait = nextReply();
      socket.write(`${line}\r\n`);
      const reply = await wait;
      if (Math.floor(reply.code / 100) !== expectedPrefix && reply.code !== expectedPrefix) {
        const err = new Error(`SMTP error (${reply.code})`);
        err.responseCode = reply.code;
        throw err;
      }
      return reply;
    };

    attachSocket(socket);
    (async () => {
      const greet = await nextReply();
      if (greet.code !== 220) throw new Error(`SMTP greeting rejected (${greet.code})`);
      await cmd(`EHLO localhost`, 2);
      if (!secure && port !== 25) {
        const stls = await cmd('STARTTLS', 2);
        if (stls.code === 220) {
          socket.removeAllListeners('data');
          socket.removeAllListeners('error');
          socket.removeAllListeners('timeout');
          socket = tls.connect({ socket, servername: host, timeout: timeoutMs });
          buffer = '';
          attachSocket(socket);
          await cmd(`EHLO localhost`, 2);
        }
      }
      if (user) {
        await cmd('AUTH LOGIN', 334);
        await cmd(Buffer.from(user, 'utf8').toString('base64'), 334);
        await cmd(Buffer.from(pass, 'utf8').toString('base64'), 235);
      }
      await cmd(`MAIL FROM:<${bareFrom}>`, 2);
      await cmd(`RCPT TO:<${bareTo}>`, 2);
      await cmd('DATA', 354);
      const doneWait = nextReply();
      socket.write(`${dotStuffed}\r\n.\r\n`);
      const done = await doneWait;
      if (Math.floor(done.code / 100) !== 2) {
        const err = new Error(`SMTP DATA failed (${done.code})`);
        err.responseCode = done.code;
        throw err;
      }
      socket.write('QUIT\r\n');
      settled = true;
      socket.end();
      resolve({ ok: true });
    })().catch(fail);
  });
}

async function sendViaSmtp({ from, to, subject, text, html }) {
  const host = String(process.env.SMTP_HOST || '').trim();
  if (!host) {
    throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Unable to send the reset email right now. Please try again later.');
  }

  const port = parseInt(process.env.SMTP_PORT || '587', 10) || 587;
  const secure = String(process.env.SMTP_SECURE || 'false').trim().toLowerCase() === 'true';
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  const timeoutMs = getEmailTimeoutMs();

  let nodemailer = null;
  try {
    nodemailer = require('nodemailer');
  } catch {
    nodemailer = null;
  }

  if (nodemailer) {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
      ...(user ? { auth: { user, pass } } : {}),
    });
    try {
      await transporter.sendMail({ from, to, subject, text, html });
      return { ok: true };
    } catch (err) {
      console.error('[EmailService] SMTP delivery failure:', {
        host,
        port,
        code: err?.code || null,
        responseCode: err?.responseCode || null,
        message: String(err?.message || 'SMTP send failed').slice(0, 160),
      });
      throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Unable to send the reset email right now. Please try again later.');
    }
  }

  try {
    return await sendViaNativeSmtp({ host, port, secure, user, pass, timeoutMs, from, to, subject, text, html });
  } catch (err) {
    console.error('[EmailService] Native SMTP delivery failure:', {
      host,
      port,
      code: err?.code || null,
      responseCode: err?.responseCode || null,
      message: String(err?.message || 'SMTP send failed').slice(0, 160),
    });
    throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Unable to send the reset email right now. Please try again later.');
  }
}

async function sendEmail({ to, subject, text, html }) {
  if (!isEmailConfigured()) {
    throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Unable to send the reset email right now. Please try again later.');
  }

  const from = String(process.env.SMTP_FROM || process.env.EMAIL_FROM || process.env.MAIL_FROM || 'no-reply@wubebeverage.com').trim();

  if (testTransportOverride) {
    return testTransportOverride({ from, to, subject, text, html });
  }

  const provider = getEmailProvider();
  try {
    if (provider === 'resend') {
      return await sendViaResend({ from, to, subject, text, html });
    }
    if (provider === 'smtp') {
      return await sendViaSmtp({ from, to, subject, text, html });
    }
    throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Unable to send the reset email right now. Please try again later.');
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Unable to send the reset email right now. Please try again later.');
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isPublicEmailRecoveryEnabled() {
  return String(process.env.ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY || '').trim().toLowerCase() === 'true';
}

async function sendPasswordResetEmail({ to, fullName, resetUrl, expiresInMinutes = 20 } = {}) {
  if (!isPublicEmailRecoveryEnabled()) {
    throw new AppError(
      410,
      'SELF_SERVICE_RESET_DISABLED',
      'Password reset email delivery is disabled. Ask an administrator to generate a reset code.'
    );
  }
  const safeName = fullName ? String(fullName).trim() : 'BeveraFlow User';
  const ttlMin = Number(expiresInMinutes || 20);
  const subject = 'BeveraFlow — Reset Your Password';
  const text = [
    `Hello ${safeName},`,
    '',
    `Open the link below within ${ttlMin} minutes to reset your password:`,
    '',
    resetUrl,
    '',
    'This link is single-use. If you did not request a password reset, ignore this email.',
  ].join('\n');
  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #dc2626; margin-bottom: 12px;">BeveraFlow — Password Reset</h2>
      <p>Hello ${escapeHtml(safeName)},</p>
      <p>Use the button below within <strong>${escapeHtml(String(ttlMin))} minutes</strong> to choose a new password.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(resetUrl)}" style="background: #dc2626; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Reset Password</a>
      </p>
      <p style="font-size: 13px; color: #475569;">If the button does not work, copy and paste this URL into your browser:</p>
      <p style="font-size: 12px; color: #334155; word-break: break-all;">${escapeHtml(resetUrl)}</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
      <p style="font-size: 12px; color: #64748b;">This link is single-use. If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `.trim();
  return sendEmail({ to, subject, text, html });
}

async function sendVerificationEmail({ to, fullName, verifyUrl, expiresInMinutes }) {
  const safeName = fullName ? String(fullName).trim() : 'Wube Beverage User';
  const subject = 'Wube Beverage — Verify Your Email Address';
  const expiryHours = Math.max(1, Math.round(Number(expiresInMinutes || 1440) / 60));
  const expiryLabel = Number(expiresInMinutes) < 120
    ? `${Number(expiresInMinutes)} minutes`
    : `${expiryHours} hour${expiryHours === 1 ? '' : 's'}`;

  const text = [
    `Hello ${safeName},`,
    '',
    'Please verify your email address for your BeveraFlow account.',
    `Open the verification link below within ${expiryLabel}:`,
    '',
    verifyUrl,
    '',
    'This verification link can only be used once. If you did not create or update a Wube Beverage account, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #dc2626; margin-bottom: 12px;">BeveraFlow — Email Verification</h2>
      <p>Hello ${escapeHtml(safeName)},</p>
      <p>Confirm your email address for your BeveraFlow account. This link is single-use and expires in <strong>${escapeHtml(expiryLabel)}</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(verifyUrl)}" style="background: #dc2626; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Verify Email Address</a>
      </p>
      <p style="font-size: 13px; color: #475569;">If the button does not work, copy and paste this URL into your browser:</p>
      <p style="font-size: 12px; color: #334155; word-break: break-all;">${escapeHtml(verifyUrl)}</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
      <p style="font-size: 12px; color: #64748b;">If you did not request this verification, you can safely ignore this email.</p>
    </div>
  `.trim();

  return sendEmail({ to, subject, text, html });
}

module.exports = {
  isPublicEmailRecoveryEnabled,
  getEmailProvider,
  getEmailTimeoutMs,
  isEmailConfigured,
  getEmailConfigSummary,
  resolveAppBaseUrl,
  buildPasswordResetUrl,
  buildEmailVerificationUrl,
  sendEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
  setEmailTransportForTests,
};
