/**
 * Low-level email transports. Picks one from the environment:
 *   smtp    nodemailer over SMTP (defaults to Gmail: smtp.gmail.com:465, TLS)
 *   brevo   Brevo's HTTPS API (free, no domain needed; works on hosts that block SMTP ports, such as Render's free plan)
 *   resend  Resend's HTTPS API (needs a verified domain to send to other people)
 *   console prints messages to the terminal (local development)
 *   memory  keeps messages in the exported sentMail array (tests)
 * MAIL_TRANSPORT chooses explicitly; otherwise SMTP_USER + SMTP_PASS selects smtp, BREVO_API_KEY
 * selects brevo and RESEND_API_KEY selects resend. With none of these, email is disabled.
 */
const env = require('../config/env');

/** Messages "sent" by the memory transport. Tests read and clear this array. */
const sentMail = [];
/** Tests can set this to make the next N memory sends fail. */
const memoryControl = { failNext: 0 };

function transportName() {
  if (env.mailTransport) return env.mailTransport;
  if (env.smtpUser && env.smtpPass) return 'smtp';
  if (env.brevoApiKey) return 'brevo';
  if (env.resendApiKey) return 'resend';
  return 'none';
}

function fromAddress(name) {
  if (env.mailFrom) return env.mailFrom;
  if (name === 'smtp' && env.smtpUser) return `${env.appName} <${env.smtpUser}>`;
  return `${env.appName} <no-reply@courselens.app>`;
}

let smtp = null;
function smtpTransport() {
  if (!smtp) {
    if (!env.smtpUser || !env.smtpPass) throw new Error('SMTP_USER and SMTP_PASS must be set for MAIL_TRANSPORT=smtp');
    const nodemailer = require('nodemailer');
    smtp = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: { user: env.smtpUser, pass: env.smtpPass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return smtp;
}

let resend = null;
function resendClient() {
  if (!resend) {
    if (!env.resendApiKey) throw new Error('RESEND_API_KEY must be set for MAIL_TRANSPORT=resend');
    const { Resend } = require('resend');
    resend = new Resend(env.resendApiKey);
  }
  return resend;
}

/** "CourseLens <me@gmail.com>" -> { name: 'CourseLens', email: 'me@gmail.com' } */
function parseAddress(value) {
  const m = String(value).match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].replace(/^"|"$/g, '') || env.appName, email: m[2].trim() } : { name: env.appName, email: String(value).trim() };
}

/** Brevo transactional email API: https://developers.brevo.com/reference/sendtransacemail */
async function sendWithBrevo({ from, to, subject, text, html }) {
  if (!env.brevoApiKey) throw new Error('BREVO_API_KEY must be set for MAIL_TRANSPORT=brevo');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: parseAddress(from),
      to: [{ email: to }],
      subject,
      textContent: text,
      ...(html ? { htmlContent: html } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Brevo ${res.status}: ${body.slice(0, 300)}`);
  }
}

/** Sends one message now. Throws on failure so the outbox can retry. */
async function deliver({ to, subject, text, html }) {
  const name = transportName();
  const from = fromAddress(name);
  switch (name) {
    case 'smtp':
      await smtpTransport().sendMail({ from, to, subject, text, ...(html ? { html } : {}) });
      return;
    case 'brevo':
      await sendWithBrevo({ from, to, subject, text, html });
      return;
    case 'resend': {
      const { error } = await resendClient().emails.send({ from, to, subject, text, ...(html ? { html } : {}) });
      if (error) throw new Error(`Resend: ${error.message}`);
      return;
    }
    case 'memory':
      if (memoryControl.failNext > 0) {
        memoryControl.failNext -= 1;
        throw new Error('Simulated send failure');
      }
      sentMail.push({ from, to, subject, text, html, at: new Date() });
      return;
    case 'console':
      console.log(`\n[email] to=${to}\n[email] subject=${subject}\n[email] ${text}\n`);
      return;
    default:
      throw new Error('Email is not configured');
  }
}

/** True when the chosen transport has what it needs to send email. */
function isEnabled() {
  const name = transportName();
  if (name === 'smtp') return !!(env.smtpUser && env.smtpPass);
  if (name === 'resend') return !!env.resendApiKey;
  // Brevo only sends from a sender address verified in the Brevo account, so MAIL_FROM is required.
  if (name === 'brevo') return !!(env.brevoApiKey && env.mailFrom);
  return name === 'memory' || name === 'console';
}
/** Codes may be shown in the API response only for local development with the console transport. */
const exposesCodes = () => !env.isProd && transportName() === 'console';

module.exports = { deliver, isEnabled, exposesCodes, transportName, parseAddress, sentMail, memoryControl };
