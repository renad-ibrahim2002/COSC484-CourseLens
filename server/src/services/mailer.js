/**
 * Low-level email transports. Picks one from the environment:
 *   smtp    nodemailer over SMTP (defaults to Gmail: smtp.gmail.com:465, TLS)
 *   resend  Resend's HTTPS API (works on hosts that block SMTP ports, such as Render's free plan)
 *   console prints messages to the terminal (local development)
 *   memory  keeps messages in the exported sentMail array (tests)
 * MAIL_TRANSPORT chooses explicitly; otherwise SMTP_USER + SMTP_PASS selects smtp and
 * RESEND_API_KEY selects resend. With none of these, email is disabled.
 */
const env = require('../config/env');

/** Messages "sent" by the memory transport. Tests read and clear this array. */
const sentMail = [];
/** Tests can set this to make the next N memory sends fail. */
const memoryControl = { failNext: 0 };

function transportName() {
  if (env.mailTransport) return env.mailTransport;
  if (env.smtpUser && env.smtpPass) return 'smtp';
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

/** Sends one message now. Throws on failure so the outbox can retry. */
async function deliver({ to, subject, text, html }) {
  const name = transportName();
  const from = fromAddress(name);
  switch (name) {
    case 'smtp':
      await smtpTransport().sendMail({ from, to, subject, text, ...(html ? { html } : {}) });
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
  return name === 'memory' || name === 'console';
}
/** Codes may be shown in the API response only for local development with the console transport. */
const exposesCodes = () => !env.isProd && transportName() === 'console';

module.exports = { deliver, isEnabled, exposesCodes, transportName, sentMail, memoryControl };
