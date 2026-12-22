import { expect, test, type Page } from '@playwright/test';
import { addDaysStr, capturedMails, clearMails, dayLabel, dayLinks, expectNoHorizontalOverflow, fault, resetData, serviceId, slotLink, sql, sqlAsAnon, testMonday } from './helpers';

// お客様向け予約画面（スマートフォンの画面サイズで操作する）

test.beforeEach(async () => {
  await resetData();
});


/** 予約画面の日付×時間の表を、指定した日が先頭の列になるように開く */
async function openSlots(page: Page, service: string, date: string) {
  await page.goto(`/book/${await serviceId(service)}?type=new&week=${date}`);
  await expect(page.getByRole('heading', { name: '日時を選んでください' })).toBeVisible();
}

async function fillCustomer(page: Page, name = '山田 太郎', phone = '090-1234-5678', email = 'customer@example.com') {
  await page.getByLabel('お名前').fill(name);
  await page.getByLabel('電話番号').fill(phone);
  await page.getByLabel('メールアドレス').fill(email);
}

test('入り口（はじめての方／通院中の方）からメニューを選んで日時の選択へ進める', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: /はじめての方/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /通院中の方/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.getByRole('link', { name: /はじめての方/ }).click();
  await expect(page.getByRole('heading', { name: 'メニューを選んでください' })).toBeVisible();
  await expect(page.getByText(/円|施術時間/)).toHaveCount(0); // メニューに料金・施術時間を表示しない
  for (const name of ['慢性痛改善整体', '肩こり整体', '腰痛整体', '肩甲骨はがし', '骨盤起こし整体', '姿勢改善整体']) {
    await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  }
  await expect(page.getByText('テスト整骨院')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.getByRole('link', { name: /肩こり整体/ }).click();
  await expect(page.getByRole('heading', { name: '日時を選んでください' })).toBeVisible();
  await expect(page.getByText('肩こり整体', { exact: true })).toBeVisible();
  // お客様の画面には施術時間・料金を表示しない
  await expect(page.getByText(/4,400円|40分|施術時間/)).toHaveCount(0);
  await expect(page.getByText('はじめての方', { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('受付停止したメニューは表示されない', async ({ page }) => {
  await sql(`update public.services set is_active = false where name = '姿勢改善整体'`);
  await page.goto('/menu/new');
  await expect(page.getByRole('link', { name: /肩こり整体/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /姿勢改善整体/ })).toHaveCount(0);
});

test('日時の表：定休日（日曜）と臨時休業日は「－」で選べない', async ({ page }) => {
  const monday = await testMonday();
  const tuesday = addDaysStr(monday, 1);
  const sunday = addDaysStr(monday, -1);
  await sql(`insert into public.business_date_overrides (business_date, is_closed) values ($1, true)`, [tuesday]);
  await openSlots(page, '肩こり整体', sunday);
  await expect(slotLink(page, monday, '10:00')).toBeVisible();
  await expect(dayLinks(page, sunday)).toHaveCount(0);
  await expect(dayLinks(page, tuesday)).toHaveCount(0);
  await expect(page.getByRole('cell', { name: `${dayLabel(sunday)} 10:00 休業日または受付期間外` })).toHaveText('－');
  await expect(page.getByRole('cell', { name: `${dayLabel(tuesday)} 10:00 休業日または受付期間外` })).toHaveText('－');
  await expectNoHorizontalOverflow(page);
});

test('日時の表：1週間分を表示し、前の週・次の週で移動できる', async ({ page }) => {
  const monday = await testMonday();
  const next = addDaysStr(monday, 7);
  await openSlots(page, '肩こり整体', monday);
  // 7日分の列
  for (let i = 0; i < 7; i++) {
    const d = addDaysStr(monday, i);
    const [, mm, dd] = d.split('-').map(Number);
    await expect(page.getByRole('columnheader', { name: new RegExp(`^${mm}/${dd}`) })).toBeVisible();
  }
  await expect(page.getByRole('columnheader', { name: new RegExp(`^${Number(next.slice(5, 7))}/${Number(next.slice(8))}`) })).toHaveCount(0);
  await page.getByRole('link', { name: '次の週 ›' }).first().click();
  await expect(page).toHaveURL(new RegExp(`week=${next}$`));
  await expect(slotLink(page, next, '10:00')).toBeVisible();
  await expect(slotLink(page, monday, '10:00')).toHaveCount(0);
  await page.getByRole('link', { name: '‹ 前の週' }).first().click();
  await expect(page).toHaveURL(new RegExp(`week=${monday}$`));
  await expect(slotLink(page, monday, '10:00')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('日時の表：今日より前の週には戻れない', async ({ page }) => {
  await page.goto(`/book/${await serviceId('肩こり整体')}?type=new`);
  await expect(page.getByRole('heading', { name: '日時を選んでください' })).toBeVisible();
  await expect(page.getByRole('link', { name: '‹ 前の週' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '次の週 ›' }).first()).toBeVisible();
});

test('空き時間：営業時間・昼休み・最終受付・施術時間が反映される', async ({ page }) => {
  const monday = await testMonday();
  await openSlots(page, '肩こり整体', monday);
  await expect(slotLink(page, monday, '09:00')).toBeVisible(); // 開店時刻
  await expect(slotLink(page, monday, '19:00')).toBeVisible(); // 最終受付
  await expect(page.getByRole('rowheader', { name: '19:15' })).toHaveCount(0);
  await expect(page.getByRole('rowheader', { name: '08:45' })).toHaveCount(0);
  await expect(slotLink(page, monday, '11:15')).toBeVisible(); // 11:15〜11:55
  await expect(slotLink(page, monday, '11:30')).toHaveCount(0); // 昼休みにかかる
  await expect(slotLink(page, monday, '12:30')).toHaveCount(0); // 昼休み中
  await expect(slotLink(page, monday, '13:00')).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // 60分のメニューは 11:15 開始（〜12:15）が選べない
  await openSlots(page, '慢性痛改善整体', monday);
  await expect(slotLink(page, monday, '11:00')).toBeVisible();
  await expect(slotLink(page, monday, '11:15')).toHaveCount(0);
});

test('予約の流れ：入力の検証 → 確認 → 確定 → 予約番号の表示', async ({ page }) => {
  const monday = await testMonday();
  await openSlots(page, '肩こり整体', monday);
  await slotLink(page, monday, '10:00').click();
  await expect(page.getByRole('heading', { name: 'お客様情報を入力してください' })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // 未入力・不正な入力は先へ進めない
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await expect(page.getByText('お名前を入力してください')).toBeVisible();
  await expect(page.getByText('電話番号を入力してください')).toBeVisible();
  await expect(page.getByText('メールアドレスを入力してください')).toHaveCount(0); // メールアドレスは任意
  await fillCustomer(page, '山田 太郎', '1234');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await expect(page.getByText('電話番号は0から始まる10桁または11桁で入力してください')).toBeVisible();

  await fillCustomer(page);
  await page.getByLabel('メールアドレス').fill('yamada@example');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await expect(page.getByText('メールアドレスの形式が正しくありません')).toBeVisible();

  await page.getByLabel('メールアドレス').fill(' Yamada@Example.com ');
  await page.getByLabel('備考').fill('右肩が痛みます');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();

  // 確認画面
  await expect(page.getByRole('heading', { name: '予約内容の確認' })).toBeVisible();
  await expect(page.getByText('肩こり整体', { exact: true })).toBeVisible();
  await expect(page.getByText('10:00〜', { exact: true })).toBeVisible();
  await expect(page.getByText(/10:40/)).toHaveCount(0); // 終了時刻は表示しない
  await expect(page.getByText(/4,400円|料金|施術時間/)).toHaveCount(0);
  await expect(page.getByText('山田 太郎')).toBeVisible();
  await expect(page.getByText('右肩が痛みます')).toBeVisible();
  await expect(page.getByText('Yamada@Example.com')).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // 修正して戻っても入力内容が残る
  await page.getByRole('button', { name: '入力内容を修正する' }).click();
  await expect(page.getByLabel('お名前')).toHaveValue('山田 太郎');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();

  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page).toHaveURL(/\/book\/complete$/);
  await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  const number = (await page.getByTestId('booking-number').textContent())?.trim();
  expect(number).toMatch(/^\d{6}-[A-Z2-9]{4}$/);
  await expectNoHorizontalOverflow(page);

  const rows = await sql<{ customer_phone: string; customer_email: string; status: string; source: string; notes: string }>(
    'select customer_phone, customer_email, status, source, notes from public.bookings where booking_number = $1', [number]);
  expect(rows).toEqual([
    { customer_phone: '09012345678', customer_email: 'yamada@example.com', status: 'confirmed', source: 'web', notes: '右肩が痛みます' },
  ]);

  // 予約した時間は、スペースが残っていれば引き続き表示される（3つのスペース）
  await openSlots(page, '肩こり整体', monday);
  await expect(slotLink(page, monday, '10:00')).toBeVisible();
});

test('すべてのスペースが埋まった時間は表示されず、選んだ後に埋まった場合は確定できない', async ({ page }) => {
  const monday = await testMonday();
  await openSlots(page, '肩こり整体', monday);
  await slotLink(page, monday, '14:00').click();
  await fillCustomer(page, '後から来た人', '09088887777');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();

  // 確認中に、ほかのお客様が3つのスペースをすべて予約した
  const svc = await serviceId('肩こり整体');
  for (const [i, phone] of ['09011110001', '09011110002', '09011110003'].entries()) {
    await sqlAsAnon(`select * from public.create_booking($1, ($2::date + time '14:00') at time zone 'Asia/Tokyo', $3, $4)`, [svc, monday, `先客${i}`, phone]);
  }
  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page.getByText(/この時間は予約できません/)).toBeVisible();
  await expect(page).not.toHaveURL(/complete/);
  expect(await sql(`select 1 from public.bookings where customer_name = '後から来た人'`)).toHaveLength(0);

  await page.getByRole('link', { name: '空き時間を選び直す' }).click();
  await expect(slotLink(page, monday, '14:00')).toHaveCount(0);
  await expect(slotLink(page, monday, '14:45')).toBeVisible();
});

for (const mode of ['rpc-error', 'rpc-reset'] as const) {
  test(`データベース障害時（${mode === 'rpc-error' ? 'エラー応答' : '通信切断'}）に予約完了と表示しない`, async ({ page }) => {
    const monday = await testMonday();
    await openSlots(page, '肩甲骨はがし', monday);
    await slotLink(page, monday, '15:00').click();
    await fillCustomer(page, '障害 テスト', '09055556666');
    await page.getByRole('button', { name: '入力内容を確認する' }).click();
    await fault(mode);
    await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
    await expect(page.getByText('予約は確定していません')).toBeVisible();
    await expect(page).not.toHaveURL(/complete/);
    await expect(page.getByText('ご予約が確定しました')).toHaveCount(0);
    await fault('none');
    expect(await sql(`select 1 from public.bookings where customer_name = '障害 テスト'`)).toHaveLength(0);

    // 復旧後はそのまま確定できる
    await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
    await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  });
}

test('予約完了画面は、予約を確定していなければ内容を表示しない', async ({ page }) => {
  await page.goto('/book/complete');
  await expect(page.getByText('予約内容を表示できません')).toBeVisible();
  await expect(page.getByTestId('booking-number')).toHaveCount(0);
});

test('存在しない・受付停止のメニューの URL はページが見つからない', async ({ page }) => {
  await page.goto('/book/00000000-0000-0000-0000-000000000000');
  await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
  await page.goto('/book/not-a-uuid');
  await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
});

test('過去・受付締切後の時間を URL で直接指定しても予約へ進めない', async ({ page }) => {
  const svc = await serviceId('肩こり整体');
  await page.goto(`/book/${svc}/confirm?type=new&start=${encodeURIComponent('2020-01-06T10:00:00+09:00')}`);
  await expect(page.getByText('この時間は予約できなくなりました')).toBeVisible();
});

test('予約完了メール（お客様あて）と新しい予約の通知（院あて）を送る', async ({ page }) => {
  await sql(`update public.app_settings set notify_emails = array['clinic@example.test', 'staff@example.test']`);
  const monday = await testMonday();
  await openSlots(page, '肩こり整体', monday);
  await slotLink(page, monday, '10:30').click();
  await fillCustomer(page, 'メール 太郎', '090-2222-3333', 'Mail.Taro@Example.com');
  await page.getByLabel('備考').fill('腰も少し痛い');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  await expect(page.getByText('確認メールをお送りしました')).toBeVisible();
  const number = (await page.getByTestId('booking-number').textContent())!.trim();

  await expect.poll(() => capturedMails().length).toBe(2);
  const mails = capturedMails();
  const customer = mails.find((m) => m.to.includes('mail.taro@example.com'))!;
  expect(customer.subject).toBe(`【テスト整骨院】ご予約を承りました（予約番号 ${number}）`);
  expect(customer.text).toContain('メール 太郎 様');
  expect(customer.text).toContain('10:30〜');
  expect(customer.text).not.toContain('11:10');
  expect(customer.text).toContain('03-0000-0000');
  expect(customer.text).not.toContain('腰も少し痛い');
  expect(customer.headers).toMatch(/^From: .*sender@example\.test/m);

  const clinic = mails.find((m) => m.to.includes('clinic@example.test'))!;
  expect(clinic.to).toEqual(['clinic@example.test', 'staff@example.test']);
  expect(clinic.subject).toContain('【WEB予約・新規】');
  expect(clinic.subject).toContain('メール 太郎様');
  expect(clinic.text).toContain('090-2222-3333');
  expect(clinic.text).toContain('腰も少し痛い');
  expect(clinic.text).toContain(`/admin/bookings?from=${monday}`);
  expect(clinic.headers).toMatch(/^Reply-To: mail\.taro@example\.com/m);
});

test('通知の送り先が未設定なら院あてのメールは送らず、お客様にだけ送る', async ({ page }) => {
  const monday = await testMonday();
  await openSlots(page, '肩こり整体', monday);
  await slotLink(page, monday, '11:00').click();
  await fillCustomer(page, '一通 だけ', '090-4444-5555', 'only@example.com');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  await expect.poll(() => capturedMails().length).toBe(1);
  expect(capturedMails()[0].to).toEqual(['only@example.com']);
});

test('メールを送れなくても予約は確定し、完了画面を表示する', async ({ page }) => {
  clearMails(true); // テスト用 SMTP サーバーがすべての送信を拒否する
  const monday = await testMonday();
  await openSlots(page, '肩こり整体', monday);
  await slotLink(page, monday, '13:00').click();
  await fillCustomer(page, '送信 失敗', '090-6666-7777', 'fail@example.com');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  await expect(page.getByText('確認メールをお送りしました')).toHaveCount(0);
  expect(await sql(`select 1 from public.bookings where customer_name = '送信 失敗' and status = 'confirmed'`)).toHaveLength(1);
});

test('受付開始日より前の日付は WEB 予約で選べず、予約画面に案内が出る', async ({ page }) => {
  const monday = await testMonday();
  const start = addDaysStr(monday, 7);
  await sql('update public.app_settings set booking_start_date = $1', [start]);
  await page.goto('/');
  const [sy] = start.split('-');
  await expect(page.getByText(`${sy}年${dayLabel(start)}以降のご予約を受け付けています`)).toBeVisible();
  await page.getByRole('link', { name: /はじめての方/ }).click();
  await page.getByRole('link', { name: /肩こり整体/ }).click();
  // 表は受付開始日の週から表示され、それより前の週には戻れない
  await expect(slotLink(page, start, '10:00')).toBeVisible();
  await expect(page.getByRole('link', { name: '‹ 前の週' })).toHaveCount(0);
  // 受付開始日より前の日は、URL で直接指定しても表示されない（受付開始日の週になる）
  await page.goto(`/book/${await serviceId('肩こり整体')}?type=new&week=${monday}`);
  await expect(dayLinks(page, monday)).toHaveCount(0);
  await page.goto(`/book/${await serviceId('肩こり整体')}?type=new&week=${start}`);
  await expect(slotLink(page, start, '10:00')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('はじめての方／通院中の方で表示するメニューが分かれ、予約に区分が付く', async ({ page }) => {
  await sql(`update public.services set audience = 'new' where name = '慢性痛改善整体'`);
  await sql(`update public.services set audience = 'returning' where name = '肩甲骨はがし'`);
  await page.goto('/menu/new');
  await expect(page.getByRole('link', { name: /慢性痛改善整体/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /肩甲骨はがし/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /肩こり整体/ })).toBeVisible(); // 両方向け
  await page.goto('/menu/returning');
  await expect(page.getByRole('link', { name: /肩甲骨はがし/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /慢性痛改善整体/ })).toHaveCount(0);

  // 通院中の方として予約する
  const monday = await testMonday();
  await page.getByRole('link', { name: /肩甲骨はがし/ }).click();
  await expect(page).toHaveURL(/type=returning/);
  await page.goto(`/book/${await serviceId('肩甲骨はがし')}?type=returning&week=${monday}`);
  await slotLink(page, monday, '10:00').click();
  await fillCustomer(page, '通院 次郎', '090-7777-8888', 'tsuin@example.com');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await expect(page.getByText('通院中の方', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  const [row] = await sql<{ customer_type: string }>(`select customer_type from public.bookings where customer_name = '通院 次郎'`);
  expect(row.customer_type).toBe('returning');

  // 入り口と合わないメニューの URL を直接開くと、その入り口のメニュー一覧に戻る
  await page.goto(`/book/${await serviceId('慢性痛改善整体')}?type=returning`);
  await expect(page).toHaveURL(/\/menu\/returning$/);
  // 区分なしで予約画面を開くと、入り口に戻る
  await page.goto(`/book/${await serviceId('肩こり整体')}`);
  await expect(page.getByRole('link', { name: /はじめての方/ })).toBeVisible();
});

test('メールアドレスなしでも予約でき、院あての通知だけが届く', async ({ page }) => {
  await sql(`update public.app_settings set notify_emails = array['clinic@example.test']`);
  const monday = await testMonday();
  await openSlots(page, '肩こり整体', monday);
  await slotLink(page, monday, '15:00').click();
  await fillCustomer(page, 'メール なし', '090-3333-4444', '');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await expect(page.getByRole('heading', { name: '予約内容の確認' })).toBeVisible();
  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  await expect(page.getByText('確認メールをお送りしました')).toHaveCount(0);
  const [row] = await sql<{ customer_email: string }>(`select customer_email from public.bookings where customer_name = 'メール なし'`);
  expect(row.customer_email).toBe('');
  await expect.poll(() => capturedMails().length).toBe(1);
  expect(capturedMails()[0].to).toEqual(['clinic@example.test']);
  expect(capturedMails()[0].text).toContain('メール　：なし');
});

test('通院中の方は担当者を指名でき、担当者名はお客様の完了画面・メールに出ない', async ({ page }) => {
  await sql(`update public.app_settings set use_practitioners = true, notify_emails = array['clinic@example.test']`);
  await sql(`insert into public.practitioners (name, sort_order) values ('施術者A', 1), ('施術者B', 2)`);
  const monday = await testMonday();
  const svc = await serviceId('肩こり整体');

  // はじめての方は担当者を選ばずに日時の選択へ進む
  await page.goto(`/book/${svc}?type=new&week=${monday}`);
  await expect(page.getByRole('heading', { name: '日時を選んでください' })).toBeVisible();

  // 通院中の方は、先に担当者を選ぶ
  await page.goto(`/book/${svc}?type=returning&week=${monday}`);
  await expect(page.getByRole('heading', { name: '担当者を選んでください' })).toBeVisible();
  await expect(page.getByRole('link', { name: /指名なし/ })).toBeVisible();
  await page.getByRole('link', { name: '施術者A' }).click();
  await expect(page.getByRole('heading', { name: '日時を選んでください' })).toBeVisible();
  await page.goto(`${page.url()}&week=${monday}`);
  await slotLink(page, monday, '10:00').click();
  await fillCustomer(page, '指名 花子', '090-4444-5555', 'shimei@example.com');
  await page.getByRole('button', { name: '入力内容を確認する' }).click();
  await expect(page.getByText('施術者A')).toBeVisible();
  await page.getByRole('button', { name: 'この内容で予約を確定する' }).click();
  await expect(page.getByText('ご予約が確定しました')).toBeVisible();
  await expect(page.getByText('施術者A')).toHaveCount(0);

  const [row] = await sql<{ nominated: boolean; name: string }>(
    `select b.nominated, p.name from public.bookings b join public.practitioners p on p.id = b.practitioner_id where customer_name = '指名 花子'`,
  );
  expect(row).toEqual({ nominated: true, name: '施術者A' });
  await expect.poll(() => capturedMails().length).toBe(2);
  const customer = capturedMails().find((m) => m.to.includes('shimei@example.com'))!;
  expect(customer.text).not.toContain('施術者A');
  const clinic = capturedMails().find((m) => m.to.includes('clinic@example.test'))!;
  expect(clinic.subject).toContain('【WEB予約・通院中・指名】');
  expect(clinic.text).toContain('担当　　：施術者A（指名）');

  // 施術者A の 10:00 は埋まったが、指名なしなら施術者B で予約できる
  const [a] = await sql<{ id: string }>(`select id from public.practitioners where name = '施術者A'`);
  await page.goto(`/book/${svc}?type=returning&p=${a.id}&week=${monday}`);
  await expect(slotLink(page, monday, '10:00')).toHaveCount(0);
  await page.goto(`/book/${svc}?type=returning&p=any&week=${monday}`);
  await expect(slotLink(page, monday, '10:00')).toBeVisible();

  // 施術者の管理を使わなくなったら、担当者の選択は出ない
  await sql(`update public.app_settings set use_practitioners = false`);
  await page.goto(`/book/${svc}?type=returning&week=${monday}`);
  await expect(page.getByRole('heading', { name: '日時を選んでください' })).toBeVisible();
});
