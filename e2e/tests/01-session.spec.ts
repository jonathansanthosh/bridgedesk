import { expect, test } from '@playwright/test';
import { ACCOUNTS } from '../fixtures/accounts';
import { expectSignedOut, signIn, signOut } from '../fixtures/ui';

test('1.1 registration, session, and logout', async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const email = `e2e.customer.${stamp}@demo.io`;

  await page.goto('/register');
  await page.getByLabel('Full name').fill('E2E Customer');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Password123!');
  await page.getByRole('button', { name: /^Customer/ }).click();
  await expect(page.getByLabel('Company name')).toBeVisible();
  await page.getByLabel('Company name').fill('E2E Goods');
  await page.getByLabel('Role at the company').fill('Buyer');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/crm$/);
  await expect(page.getByRole('heading', { name: 'My requests' })).toBeVisible();

  await signOut(page);
  await expectSignedOut(page, '/board');

  await signIn(page, email);
  await page.reload();
  await expect(page).toHaveURL(/\/crm$/);
  await signOut(page);

  for (const path of ['/board', '/crm', '/settings', '/dashboard']) {
    await expectSignedOut(page, path);
  }

  await page.getByLabel('Email').fill(ACCOUNTS.alex.email);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid email or password');
});
