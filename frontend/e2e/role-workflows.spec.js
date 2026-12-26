import { test, expect } from '@playwright/test';

const credentials = {
  user: { path: '/login/user', email: process.env.E2E_USER_EMAIL, password: process.env.E2E_USER_PASSWORD, dashboard: '/patient' },
  driver: { path: '/login/driver', email: process.env.E2E_DRIVER_EMAIL, password: process.env.E2E_DRIVER_PASSWORD, dashboard: '/driver' },
  admin: { path: '/login/admin', email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, dashboard: '/admin' },
  hospital: { path: '/login/user', email: process.env.E2E_HOSPITAL_EMAIL, password: process.env.E2E_HOSPITAL_PASSWORD, dashboard: '/hospital' }
};

const login = async (page, account) => {
  await page.goto(account.path);
  await page.getByLabel(/email or mobile/i).fill(account.email);
  await page.getByLabel(/password/i).fill(account.password);
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await expect(page).toHaveURL(new RegExp(`${account.dashboard.replace('/', '\\/')}(\/|$)`));
};

test('public discovery is usable at desktop and mobile widths', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/MyAmbulance/i);
  await expect(page.getByText(/ambulance/i).first()).toBeVisible();
  await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll');
});

for (const [role, account] of Object.entries(credentials)) {
  test(`${role} workflow opens its protected dashboard in an isolated context`, async ({ browser }) => {
    test.skip(!account.email || !account.password, `Set E2E_${role.toUpperCase()}_EMAIL and E2E_${role.toUpperCase()}_PASSWORD to run this workflow.`);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await login(page, account);
      await expect(page.locator('main')).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

test('protected direct URLs redirect unauthenticated visitors', async ({ page }) => {
  for (const path of ['/patient', '/driver', '/hospital', '/admin']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login(\/user)?$/);
  }
});
