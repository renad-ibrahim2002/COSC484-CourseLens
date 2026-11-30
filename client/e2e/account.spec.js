import { test, expect } from '@playwright/test';
import { login } from './helpers';

async function registerNew(page, name) {
  const email = `e2e${Date.now()}${Math.floor(Math.random() * 1000)}@aubh.edu.bh`;
  await page.goto('/register');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('University email').fill(email);
  await expect(page.getByText('American University of Bahrain detected')).toBeVisible();
  await page.getByLabel('Major').selectOption({ label: 'Computer Science' });
  await page.getByLabel('Password').fill('Password123');
  await page.getByLabel(/I agree to the posting guidelines/).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  return email;
}

test('register, enter the emailed code and land signed in (UC-01)', async ({ page }) => {
  await registerNew(page, 'Playwright Student');
  await expect(page.getByRole('button', { name: /Resend code in 0:/ })).toBeDisabled();
  // CI runs the API with MAIL_TRANSPORT=console, which shows the code on screen instead of emailing it.
  const code = (await page.getByTestId('dev-code').textContent()).trim();
  const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0');
  await page.getByLabel('Verification code').fill(wrong);
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByText(/That code is not correct\. 4 attempts left/)).toBeVisible();
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByRole('button', { name: /account menu for Playwright Student/i })).toBeVisible();
});

test('unverified students can log in and browse but are asked to verify before posting', async ({ page }) => {
  const email = await registerNew(page, 'Unverified Student');
  await page.getByRole('button', { name: 'Wrong email? Go back' }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.goto('/login');
  await page.getByLabel('University email').fill(email);
  await page.getByLabel('Password').fill('Password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.getByRole('link', { name: 'Do this later' }).click();
  await expect(page.getByText('Verify your email to post reviews, ratings and resources.')).toBeVisible();
  await page.goto('/resources/upload');
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
});

test('wrong password shows remaining attempts (FR-02)', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('University email').fill('s070@aubh.edu.bh');
  await page.getByLabel('Password').fill('wrong-password1');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(/attempts? left before a short lockout/);
  await login(page, 's070@aubh.edu.bh');
});

test('students cannot open the moderation queue', async ({ page }) => {
  await login(page, 'student2@aubh.edu.bh');
  await page.goto('/moderation');
  await expect(page.getByRole('heading', { name: 'You do not have access to this page' })).toBeVisible();
});
