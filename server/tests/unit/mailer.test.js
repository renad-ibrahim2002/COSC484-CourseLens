const env = require('../../src/config/env');
const mailer = require('../../src/services/mailer');

describe('Brevo transport', () => {
  const saved = {};
  beforeEach(() => {
    Object.assign(saved, { mailTransport: env.mailTransport, brevoApiKey: env.brevoApiKey, mailFrom: env.mailFrom });
    Object.assign(env, { mailTransport: 'brevo', brevoApiKey: 'xkeysib-test', mailFrom: 'CourseLens <courselens.app@gmail.com>' });
  });
  afterEach(() => {
    Object.assign(env, saved);
    jest.restoreAllMocks();
  });

  test('sends a plain-text email through the Brevo API', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ messageId: '1' }) });
    await mailer.deliver({ to: 'sara@aubh.edu.bh', subject: 'Your CourseLens verification code: 123456', text: 'Your code is 123456' });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('xkeysib-test');
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'CourseLens', email: 'courselens.app@gmail.com' },
      to: [{ email: 'sara@aubh.edu.bh' }],
      subject: 'Your CourseLens verification code: 123456',
      textContent: 'Your code is 123456',
    });
  });

  test('a rejected request throws, so the outbox records the error and retries', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 401, text: async () => '{"message":"Key not found"}' });
    await expect(mailer.deliver({ to: 'a@aubh.edu.bh', subject: 's', text: 't' })).rejects.toThrow('Brevo 401: {"message":"Key not found"}');
  });

  test('is only enabled with both an API key and a sender address', () => {
    expect(mailer.isEnabled()).toBe(true);
    env.mailFrom = '';
    expect(mailer.isEnabled()).toBe(false);
  });

  test('chosen automatically when only BREVO_API_KEY is set', () => {
    env.mailTransport = '';
    expect(mailer.transportName()).toBe('brevo');
  });

  test('parses sender addresses', () => {
    expect(mailer.parseAddress('CourseLens <a@b.com>')).toEqual({ name: 'CourseLens', email: 'a@b.com' });
    expect(mailer.parseAddress('a@b.com')).toEqual({ name: 'CourseLens', email: 'a@b.com' });
  });
});
