const env = require('./config/env');
const { connect } = require('./db');
const { createApp } = require('./app');

async function main() {
  await connect();
  if (env.seedIfEmpty) {
    const { University } = require('./models');
    if ((await University.estimatedDocumentCount()) === 0) {
      console.log('Empty database: loading the demo catalog (SEED_IF_EMPTY=true)');
      await require('./seed/seed').seed({ keepConnection: true });
    }
  }
  // Retries queued emails that failed to send (1, 2, 4, 8, 16 minutes apart).
  require('./services/email').startOutboxWorker();
  const mailer = require('./services/mailer');
  console.log(`Email transport: ${mailer.transportName()}`);
  if (!mailer.isEnabled() && !env.skipEmailVerification) {
    console.warn(
      'Email is not configured: sign-up returns 503 EMAIL_DISABLED. Set SMTP_USER/SMTP_PASS, RESEND_API_KEY or MAIL_TRANSPORT=console.',
    );
  }
  const app = createApp();
  const server = app.listen(env.port, () => console.log(`CourseLens API listening on :${env.port}`));
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
