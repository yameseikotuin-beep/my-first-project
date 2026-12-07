import { expect, test } from '@playwright/test';
import { createUser, login, logout, uniq, type TestUser } from './helpers';

// 管理者がスタッフのアカウントを作り、スタッフが最初のパスワードでログインして自分のパスワードに変える

let admin: TestUser;

test.beforeAll(async () => {
  admin = await createUser('admin', 'members-admin');
});

test('管理者がスタッフのアカウントを作り、スタッフがパスワードを変えられる', async ({ page }) => {
  const email = `${uniq('new-staff-')}@example.test`;
  await login(page, admin);
  await page.goto('/admin/staff');
  await page.getByLabel('メールアドレス').fill(email);
  await page.getByLabel('表示名').fill('新人 スタッフ');
  await page.getByRole('button', { name: 'アカウントを作る' }).click();
  await expect(page.getByText('アカウントを作りました')).toBeVisible();
  const password = (await page.locator('dd.font-mono').textContent())?.trim() ?? '';
  expect(password).toMatch(/^[A-Za-z0-9]{12}$/);

  // 同じメールアドレスでは作れない
  await page.getByLabel('メールアドレス').fill(email);
  await page.getByLabel('表示名').fill('重複');
  await page.getByRole('button', { name: 'アカウントを作る' }).click();
  await expect(page.getByText('このメールアドレスはすでに登録されています')).toBeVisible();

  // スタッフは最初のパスワードでログインでき、スタッフの画面に入れる
  await logout(page);
  await login(page, { id: '', email, name: '' }, password);
  await expect(page).toHaveURL(/\/staff/);

  // 右上の「パスワード変更」から自分のパスワードに変える
  await page.getByRole('link', { name: 'パスワード変更' }).click();
  await page.getByLabel('新しいパスワード', { exact: false }).first().fill('my-own-password-1');
  await page.getByLabel('新しいパスワード（確認）').fill('my-own-password-1');
  await page.getByRole('button', { name: 'パスワードを設定する' }).click();
  await expect(page).toHaveURL(/\/staff/);

  await logout(page);
  await login(page, { id: '', email, name: '' }, 'my-own-password-1');
  await expect(page).toHaveURL(/\/staff/);
});
