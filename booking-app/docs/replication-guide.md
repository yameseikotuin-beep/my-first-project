# 予約システム 複製のための開発書

この WEB 予約システム（`booking-app/`）を、**別の整骨院・整体院（または別の店舗）用にもう1つ作る**ための開発書です。
システムの構成、複製の手順、院ごとに変える箇所、仕組みの要点、つまずきやすい点をまとめています。

- 対象読者：複製作業をする人（店舗の担当者、または依頼を受けた開発者）
- 前提：元のシステムは `yameseikotuin-beep/my-first-project` リポジトリの `booking-app/` フォルダ
- 関連文書：[初期セットアップ・公開手順](setup.md)、[運用マニュアル](operations.md)、[テスト結果](test-report.md)

> ✋ の付いた作業は、アカウントの作成・ログイン・秘密情報の入力を伴うため、**店舗側（アカウントの持ち主）が行う**必要があります。

---

## 1. システムの全体像

### 1.1 できること

| 利用者 | 機能 |
| --- | --- |
| お客様（ログイン不要） | メニュー選択 → 日時の選択（1週間分の日付×時間の表） → お客様情報の入力（氏名・電話番号・メールアドレス・備考） → 確認 → 確定 → 予約番号の表示、予約完了メールの受信 |
| 院（管理者） | ダッシュボード、予約一覧・検索、予約カレンダー（日別・週別）、電話予約の登録、予約の変更・キャンセル、メニュー・施術スペース・施術者・営業時間・休業日・受付条件の設定、新しい予約の通知メールの受信 |

### 1.2 構成

```
[お客様・院のスマホ／パソコン]
    │  https
    ▼
[Vercel（東京 hnd1）] … Next.js アプリ（予約画面 /、管理画面 /admin）
    │        └──→ [Gmail（SMTP）] … 予約完了メール・通知メールの送信
    │  Supabase の API（公開用キー＋ログイン中の管理者の権限）
    ▼
[Supabase（東京）] … PostgreSQL（表・RLS・予約処理の関数）／Auth（管理者のログイン）
```

| 部品 | 使っているもの | 料金 |
| --- | --- | --- |
| 画面・サーバー処理 | Next.js 16（App Router）、TypeScript、Tailwind CSS 4 | — |
| 公開（ホスティング） | Vercel | Hobby（無料）から開始可。※店舗業務での利用は規約上 Pro が必要な場合あり |
| データベース・ログイン | Supabase（PostgreSQL・Auth） | Free から開始可 |
| メール送信 | Gmail（アプリパスワードで SMTP 送信） | 無料（1日あたり約500通まで） |
| ソースコード管理 | GitHub | 無料 |

### 1.3 1院につき必要なもの

複製するたびに、次の3つを**院ごとに別々に**用意します。共有はしません。

| もの | 理由 |
| --- | --- |
| Supabase プロジェクト（1院に1つ） | 予約・お客様情報は院ごとに完全に分ける。別アプリ（skin-app など）とも同じ関数名があるため相乗りできない |
| Vercel プロジェクト（1院に1つ） | 院ごとに公開 URL・環境変数（接続先・メール）が異なる |
| 送信用の Gmail アカウント（1院に1つ推奨） | お客様に届くメールの差出人になる |

> ⚠️ **Supabase の無料プランで動かせるプロジェクトは、1つのアカウントにつき2つまで**です（組織を分けても増えません。2026年時点。最新は <https://supabase.com/pricing> で確認）。
> 3院目以降は、**その院の持ち主の Supabase アカウント**で作ってもらうか（院のデータを院自身が持てるので、こちらがおすすめ）、有料プランにしてください。
> 院ごとに別のアカウントで作る場合も、手順は同じです。

---

## 2. 複製の方法を選ぶ

| 方法 | 内容 | 向いている場合 |
| --- | --- | --- |
| **A. 同じリポジトリから公開（おすすめ）** | GitHub のリポジトリはそのまま使い、Supabase と Vercel のプロジェクトだけを院ごとに新しく作る | 同じ人（または同じグループ）が複数の院を管理する。プログラムの改良が全院に自動で反映される |
| **B. リポジトリごとコピー** | `booking-app/` フォルダを新しい GitHub リポジトリにコピーし、そこから公開する | 他の院・他社に渡して、以後は別々に管理する。院ごとに画面やメール文面を大きく変える |

- 方法 A では、`main` ブランチに変更を取り込むと、その `booking-app` を使っている**すべての院の画面が同時に更新**されます。データベースの変更（SQL）は院ごとに実行する必要があります（[7.2](#72-更新プログラムの改良を反映する)）。
- 方法 B は院ごとに完全に独立しますが、元のシステムの改良を取り込むには手作業でコピーが必要です。

---

## 3. 複製の手順

所要時間の目安：60〜90分（アカウントがそろっていれば）。

### 3.1 ソースコードを用意する

**方法 A の場合**：何もしなくてよい（今のリポジトリをそのまま使う）。

**方法 B の場合** ✋（開発者が行ってもよい）：

1. GitHub で新しいリポジトリを作る（例：`clinic-booking-〇〇`、Private 推奨）
2. 元のリポジトリの `booking-app/` フォルダの中身を、新しいリポジトリの一番上（ルート）にコピーしてプッシュする
   ```bash
   git clone https://github.com/yameseikotuin-beep/my-first-project.git
   mkdir clinic-booking-xx && cp -r my-first-project/booking-app/. clinic-booking-xx/
   cd clinic-booking-xx
   rm -rf node_modules .next test-results   # あれば消す
   git init && git add -A && git commit -m "Copy booking system"
   git remote add origin https://github.com/<アカウント>/clinic-booking-xx.git
   git push -u origin main
   ```
3. 以後の手順で「Root Directory」は空欄（ルート）になる。`booking-app` と書いてある箇所は読み替える

### 3.2 Supabase を用意する ✋

1. <https://supabase.com/> で「New project」
   - **Organization**：院名などで作る（初めての場合は Personal・Free で作成）。無料のプロジェクト数の上限は組織ではなくアカウント単位なので、組織を分けても上限は増えない（[1.3](#13-1院につき必要なもの)）
   - **Project name**：例 `clinic-booking-〇〇`
   - **Database Password**：「Generate a password」で作成して保管
   - **Region**：**Northeast Asia (Tokyo)**
   - **Security**：「Data API を有効にする」と「新しいテーブルを自動的に公開する」は**オンのまま**、「自動 RLS」は**オフのまま**（SQL 側で権限と RLS を設定するため）
2. **SQL Editor** で、次の6ファイルを**この順に1回ずつ**実行する（GitHub でファイルを開き、右上のコピーボタンで**中身**をコピーして貼り付け → Run）

   | 順 | ファイル | 内容 | 実行時の注意 |
   | --- | --- | --- | --- |
   | 1 | `supabase/migrations/20261027000000_booking_core.sql` | 表・制約・RLS・予約処理の関数 | 「RLS がない」という注意が出たら **「RLSなしで実行（Run without RLS）」**。RLS は SQL の後半でまとめて有効にしているので問題ない |
   | 2 | `supabase/migrations/20261027000100_initial_data.sql` | 初期メニュー6件・施術スペース3件 | 2回実行すると二重登録になる。院の実際のメニューに合わせて事前に書き換えてもよい（[4.3](#43-初期データを院に合わせる任意)） |
   | 3 | `supabase/migrations/20261028000000_customer_email.sql` | 予約時のメールアドレス | 「destructive operations」の注意が出たら **Run query**（古い関数を作り直すだけで、データは消えない） |
   | 4 | `supabase/migrations/20261028000100_booking_notifications.sql` | 通知メールの送り先の設定 | 同上 |
   | 5 | `supabase/migrations/20261216000000_booking_start_date.sql` | WEB予約を受け付ける最初の日 | 同上 |
   | 6 | `supabase/migrations/20261218000000_customer_type.sql` | 「はじめての方」「通院中の方」の入り口 | 同上 |
   | 7 | `supabase/migrations/20261222000000_room_dates.sql` | 施術スペースを決まった日だけ使う設定 | 同上 |
   | 8 | `supabase/migrations/20261223000000_nomination.sql` | 通院中の方の担当者の指名 | 同上 |

3. 確認：SQL Editor で次を実行し、すべての表の `rls` が `true` であること（15行）
   ```sql
   select relname as table_name, relrowsecurity as rls
   from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1;
   ```
4. **Authentication → Sign In / Providers**
   - 「**Allow new users to sign up**」を**オフ**にして Save（他人が勝手にアカウントを作れないように）
5. **Authentication → Users → Add user → Create new user**
   - 管理者のメールアドレスとパスワード（12文字以上推奨）を入力し、「**Auto Confirm User**」に**チェック**を入れて作成
6. SQL Editor で、作ったアカウントを管理者として登録する（メールアドレスを置き換える）
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'owner@example.com';
   ```
   確認：
   ```sql
   select u.email from public.admins a join auth.users u on u.id = a.user_id;
   ```
7. **Project Settings → Data API / API Keys**（またはプロジェクトのトップの「Copy」ボタン）で次の2つを控える
   - **Project URL**（`https://xxxx.supabase.co`）
   - **Publishable key**（`sb_publishable_…`）または Legacy の **anon public** キー
   - ⚠️ **secret / service_role キーは使わない**（このシステムは秘密鍵なしで動く設計）

### 3.3 メール送信用の Gmail を用意する ✋（任意）

予約完了メール・通知メールを送る場合だけ必要です。設定しなくても予約は受け付けます。

1. 送信元にする Google アカウントで <https://myaccount.google.com/security> を開き、「**2段階認証プロセス**」をオンにする
2. <https://myaccount.google.com/apppasswords> で、アプリ名に `予約システム` と入れて「作成」
3. 表示された **16文字のアプリパスワード**を控える（閉じると二度と表示されない。チャット等に貼らない）

### 3.4 Vercel で公開する ✋

1. <https://vercel.com/> で「**Add New → Project**」→ リポジトリの「**Import**」
   - 同じリポジトリから複数のプロジェクトを作ってよい（方法 A）
   - リポジトリ内に複数のアプリがあると一覧が出るので、**booking-app** の「**Import single project**」を選ぶ
2. 設定画面
   | 項目 | 値 |
   | --- | --- |
   | Project Name | 院ごとに分かる名前（例：`clinic-booking-xx`）。これが公開 URL の一部になる |
   | Root Directory | `booking-app`（方法 B ではルートのまま） |
   | Application Preset | Next.js |
   | Environment Variables | 下表 |

   | Key | Value | 必須 |
   | --- | --- | --- |
   | `SUPABASE_URL` | 3.2 の Project URL | ○ |
   | `SUPABASE_ANON_KEY` | 3.2 の公開用キー | ○ |
   | `GMAIL_ADDRESS` | 3.3 の Gmail アドレス | メールを送る場合 |
   | `GMAIL_APP_PASSWORD` | 3.3 のアプリパスワード（**Sensitive をオン**） | メールを送る場合 |

3. 「Optional Integrations」で Supabase の「Add」が出ても**押さない**（別のデータベースが作られてしまう）
4. 「**Deploy**」。本人確認のコード入力や2段階認証の案内が出たら従う
5. 完了後、プロジェクトの **Domains** に表示された URL が**公開 URL**
   - ⚠️ 希望の名前が他人に使われていると、`clinic-booking-lemon.vercel.app` のように**末尾に文字が付く**。必ず Vercel の画面に表示された URL を使う（付いていない URL は他人のサイトの可能性がある）
6. 実行地域は `booking-app/vercel.json` で東京（`hnd1`）に固定済み。設定不要
7. 「Enable access to System Environment Variables」は**オンのまま**にする（通知メール内の管理画面リンクに使う）

### 3.5 院の情報を設定する

公開 URL の `/admin` に、3.2 の管理者アカウントでログインし、左メニューから順に設定します。

| 順 | 画面 | 設定する内容 |
| --- | --- | --- |
| 1 | 予約受付の設定 | 店舗名・店舗の電話番号、予約枠の間隔（初期15分）、受付期間（初期60日）、受付締切（初期60分前）、WEB予約を受け付ける最初の日（使い始める日が先の場合）、通知メールの送り先 |
| 2 | 営業時間・休業日 | 曜日ごとの営業時間・最終受付・休業日、昼休み、祝日・臨時休業 |
| 3 | メニュー | 名前・説明・**施術時間**・**料金**（初期データは仮の値）、使わないメニューの受付停止 |
| 4 | 施術スペース | 実際のベッド・個室の数と名前 |
| 5 | 施術者（任意） | 施術者の人数でも予約数を制限する場合に有効化し、施術者・出勤時間・休みを登録 |

### 3.6 動作確認チェックリスト

- [ ] スマホで公開 URL を開くと、店舗名とメニューが表示される
- [ ] 定休日・昼休みが空き時間に出ない
- [ ] テスト予約ができ、完了画面に予約番号が出る
- [ ] お客様あての予約完了メールが届く（迷惑メールフォルダも確認）
- [ ] 院あての通知メールが届く
  - 送信元と送り先が同じ Gmail だと「送信済み」にだけ入ることがある。送り先を `アドレス+yoyaku@gmail.com` にするか、別のアドレスにする
- [ ] 管理画面のダッシュボード・カレンダーにテスト予約が出る
- [ ] テスト予約をキャンセルすると、空き時間に戻る
- [ ] Supabase の「Allow new users to sign up」がオフになっている
- [ ] 運用マニュアル（`docs/operations.md`）の公開 URL・院名を書き換えて院に渡す

---

## 4. 院ごとに変える箇所

### 4.1 管理画面で変えられるもの（コードの変更不要）

店舗名、店舗の電話番号、予約枠の間隔、受付期間、受付締切、WEB予約を受け付ける最初の日、電話番号ごとの予約数の上限、通知メールの送り先、営業時間、最終受付、休業日、昼休み、祝日、メニュー（名前・説明・施術時間・料金・表示順・受付の有無・使えるスペース）、施術スペース、施術者（対応メニュー・出勤時間・休み）。

**ほとんどの院は、コードを変えずに複製できます。**

### 4.2 コードを変える場合（方法 B のとき）

方法 A（同じリポジトリ）でコードを変えると全院に反映されるため、院ごとの違いは管理画面の設定で表現してください。

| 変えたいもの | ファイル | 内容 |
| --- | --- | --- |
| 色（ブランドカラー） | `src/app/globals.css` | `:root` の `--color-primary` などの色の値 |
| ブラウザのタブの題名 | `src/app/layout.tsx` | `metadata.title`（初期値「WEB予約」） |
| お客様あてメールの文面 | `src/features/booking/booking-mail.ts` | `customerConfirmationMail` |
| 院あて通知メールの文面 | `src/features/booking/booking-mail.ts` | `clinicNotificationMail` |
| 予約画面の文言 | `src/app/(public)/` 以下、`src/features/booking/` | 見出し・説明文 |
| 入力項目の検証（文字数など） | `src/lib/validation/schemas.ts` と SQL の関数 | 画面とデータベースの両方で確認しているので、**両方**を変える |

### 4.3 初期データを院に合わせる（任意）

`supabase/migrations/20261027000100_initial_data.sql` を実行前に書き換えると、最初から院のメニューとスペースが入ります（後から管理画面でも変更できるので必須ではありません）。

```sql
insert into public.services (name, description, duration_minutes, price, sort_order) values
  ('〇〇整体', '説明', 60, 6600, 10);
insert into public.rooms (name, sort_order) values
  ('ベッド1', 10);
```

初期の営業時間（月〜金 9:00〜20:00、土 9:00〜17:00、日曜休み、昼休み 12:00〜13:00）は `20261027000000_booking_core.sql` の中で設定しています。管理画面で変更してください。

### 4.4 変えないでください

- `supabase/migrations/` の**実行済みのファイル**の内容（既存の院と食い違いが出る）。変更は**新しいファイル**を追加して行う
- 予約の重複防止に関わる SQL（`_find_resources`、`create_booking`、`admin_save_booking`、排他制約 `bookings_no_room_overlap` など）
- 権限の設定（`revoke` / `grant`、RLS の policy）

---

## 5. 仕組みの要点（開発者向け）

### 5.1 フォルダ構成

```
booking-app/
├─ src/
│  ├─ app/(public)/          お客様向け予約画面（/、/book/[メニュー]、/book/[メニュー]/confirm、/book/complete）
│  ├─ app/admin/login/       管理者ログイン
│  ├─ app/admin/(panel)/     管理画面（ダッシュボード・予約・カレンダー・設定など）
│  ├─ features/booking/      予約の入力フォーム、予約確定のサーバー処理、メール文面
│  ├─ features/admin/        管理画面の部品とサーバー処理
│  ├─ lib/                   日本時間の計算、入力検証、Supabase 接続、メール送信、管理者確認
│  └─ proxy.ts               全画面の前処理（CSP、管理画面のログイン確認）
├─ supabase/migrations/      データベース構築用 SQL（Supabase で順に実行）
├─ supabase/tests/           データベースのテスト（手元専用。Supabase では実行しない）
├─ scripts/                  テスト用スクリプト（e2e/ 以下はテスト専用の模擬サーバー）
├─ tests/                    単体テスト（unit/）・画面の自動テスト（e2e/）
├─ docs/                     手順書・マニュアル・テスト結果・この開発書
└─ vercel.json               Vercel の実行地域（東京 hnd1）
```

### 5.2 データベース

| 表 | 内容 |
| --- | --- |
| `app_settings` | 店舗名・電話番号・予約枠の間隔・受付期間・締切・予約数の上限・施術者管理の有無・通知メールの送り先（1行だけ） |
| `services` | メニュー |
| `rooms` / `room_hours` / `service_rooms` | 施術スペース／スペースの利用可能時間／メニューが使えるスペース |
| `practitioners` / `practitioner_services` / `practitioner_shifts` / `practitioner_days_off` | 施術者／対応メニュー／出勤時間／休み |
| `business_hours` / `business_date_overrides` / `breaks` | 曜日ごとの営業時間／特定日の休業・営業時間／昼休みなどの受付停止時間 |
| `bookings` | 予約（予約時点のメニュー名・料金も保存） |
| `admins` | 管理者として登録された利用者 |
| `admin_booking_list`（ビュー） | 管理画面用の予約一覧（スペース名・施術者名付き） |

**時刻**：すべて `timestamptz` で保存し、営業時間などは日本時間（Asia/Tokyo）として扱います。

**公開用の関数**（未ログインのお客様が呼べる。個人情報は返さない）：
`get_public_info`、`get_public_services`、`get_public_open_days`、`get_available_slots`、`create_booking`

**管理者用の関数**（関数の中でも管理者かを確認）：
`is_admin`、`admin_available_slots`、`admin_save_booking`、`admin_cancel_booking`

**内部関数**（API からは呼べない）：`_available_slots`、`_find_resources`、`_time_rule_error`、`_day_hours`、`_lock_booking_day` など

### 5.3 予約の重複を防ぐ仕組み

1. 空き時間の表示と予約の確定は、**同じ関数**（`_available_slots` → `_find_resources` / `_time_rule_error`）で判定する
2. 確定時は、その日の予約処理をロック（`pg_advisory_xact_lock`）してから、最新の状態で空きを再確認し、空いているスペース（と施術者）を割り当てる
3. 最後の守りとして、データベースの**排他制約**で「同じスペース」「同じ施術者」の確定済み予約が時間的に重ならないことを保証する（キャンセル済みは対象外）

電話予約（管理画面）も同じ関数を通るため、WEB 予約と同じルールで重複を防ぎます。

### 5.4 セキュリティの考え方

- 未ログインはテーブルを一切読み書きできない（`revoke` ＋ RLS）。必要な情報だけを関数で返す
- 管理者は `admins` 表で判定し、RLS・関数・各画面・各サーバー処理のすべてで確認する
- 予約の登録・変更は管理者でもテーブルに直接書けず、重複確認を行う関数経由のみ
- 秘密鍵（service_role）を使わない。Gmail のアプリパスワードはサーバー側の環境変数だけに置く
- 入力値は画面・サーバー・データベースの3か所で検証。見えない入力欄と電話番号ごとの予約上限でいたずらを抑止
- CSP（nonce）と各種セキュリティヘッダーを設定。エラー画面に内部情報を出さない

### 5.5 環境変数一覧

| 名前 | 必須 | 内容 |
| --- | --- | --- |
| `SUPABASE_URL` | ○ | Supabase の Project URL（`NEXT_PUBLIC_SUPABASE_URL` でも可） |
| `SUPABASE_ANON_KEY` | ○ | 公開用キー（`SUPABASE_PUBLISHABLE_KEY`、`NEXT_PUBLIC_SUPABASE_ANON_KEY` でも可） |
| `GMAIL_ADDRESS` | メール送信時 | 送信元の Gmail アドレス |
| `GMAIL_APP_PASSWORD` | メール送信時 | Gmail のアプリパスワード（秘密情報） |
| `SITE_URL` | 任意 | 通知メールに載せる管理画面の URL の起点。未設定なら Vercel の本番 URL を自動で使う |
| `SMTP_HOST` / `SMTP_PORT` | テスト専用 | 自動テストで送信先を差し替えるときだけ使う |

---

## 6. 開発・テスト

### 6.1 手元で動かす

```bash
cd booking-app
cp .env.example .env.local   # SUPABASE_URL と SUPABASE_ANON_KEY を記入（テスト用の Supabase プロジェクトを推奨）
npm install
npm run dev                  # http://localhost:3000
```

### 6.2 テスト

| コマンド | 内容 | 必要なもの |
| --- | --- | --- |
| `npm run lint` | 書き方の検査 | — |
| `npm run typecheck` | 型チェック | — |
| `npm test` | 単体テスト（時刻計算・入力検証・メール文面・エラー判定など） | — |
| `npm run test:db` | データベースのテスト（予約ルール・権限・RLS・30件の同時予約） | PostgreSQL 15 以上のコマンド（initdb / pg_ctl / psql） |
| `npm run build && npm run test:e2e` | 画面の自動テスト（スマホ幅・PC 幅） | 上記＋ Playwright の Chromium |

- `test:db` は一時的な PostgreSQL を起動し、Supabase の役割（anon / authenticated）を再現して、本番と同じ SQL を適用してから検査します
- `test:e2e` は、Supabase の API を再現するテスト用サーバー（`scripts/e2e/fake-supabase.mjs`）と、メールを受け取るテスト用 SMTP サーバー（`scripts/e2e/fake-smtp.mjs`）を起動して、本番ビルドのアプリを操作します。**どちらもテスト専用で、本番では使いません**

### 6.3 機能を追加するときの決まり

- データベースの変更は `supabase/migrations/` に**新しいファイル**（日時で始まる名前）を追加する。既存の院に適用するときは、**アプリを公開する前に** SQL を実行する
  - 更新前のアプリでも動くように書く（引数に既定値を付ける、列を足すだけにする、など）
  - 何度実行しても同じ結果になるように書く（`if not exists`、`create or replace`、`drop ... if exists`）
- 新しく作った関数は既定で誰も実行できないので、必要な役割にだけ `grant execute` する
- 画面とデータベースの両方で入力を検証する
- 追加した機能には、単体・DB・E2E のテストを追加する

---

## 7. 運用・保守

### 7.1 バックアップ

Supabase の無料プランには自動バックアップがありません。月1回程度、Table Editor で `bookings` などを開いて「Export → CSV」で保存し、パスワード付きの場所に保管してください。

### 7.2 更新（プログラムの改良を反映する）

1. `supabase/migrations/` に新しいファイルが追加された場合は、**各院の Supabase の SQL Editor で先に実行する**（まだ実行していないファイルだけを、ファイル名の順に）
2. その後、GitHub の `main` に取り込む。Vercel が自動で公開し直す（方法 A では全院同時）
3. 院ごとに、どの SQL ファイルまで実行したかを記録しておく（例：院名・実行日・ファイル名の表）

### 7.3 院の管理者を増やす・外す

管理者を増やす場合は、Supabase の Users で作成し、3.2 の手順6の SQL で `admins` に登録します。外す場合は次を実行します。

```sql
delete from public.admins
where user_id = (select id from auth.users where email = 'staff@example.com');
```

---

## 8. つまずきやすい点

| 症状 | 原因と対処 |
| --- | --- |
| SQL Editor で「`https` 付近に構文エラー」 | ファイルの URL を貼っている。GitHub でファイルを開き、コピーボタンで**中身**を貼る |
| SQL 実行時に「function is_admin already exists」 | 別アプリ（skin-app など）と同じ Supabase プロジェクトを使っている。院専用のプロジェクトを新しく作る |
| Supabase の画面が「ブラウザの拡張機能が原因でエラー」になる | Chrome の自動翻訳が原因。アドレス欄の翻訳マーク →「このサイトは翻訳しない」 |
| 予約画面に「準備中です」 | Vercel の環境変数 `SUPABASE_URL` / `SUPABASE_ANON_KEY` の名前・値の誤り。直して Redeploy |
| 公開 URL を開くと別のサイト（「React App」など）が出る | 希望の名前が他人に使われていて、実際の URL は末尾に文字が付いている。Vercel の Domains の表示を確認 |
| 公開 URL が 404 | Root Directory が `booking-app` になっていない |
| ログインで「権限がありません」 | `admins` に登録されていない（3.2 の手順6） |
| ログインで「パスワードが違います」 | 「Auto Confirm User」のチェック漏れ、またはパスワードの誤り |
| 予約完了メールが届かない | 「予約受付の設定」に「メールの送信は設定済みです」と出ているか。アプリパスワードの誤り（作り直して `GMAIL_APP_PASSWORD` を更新）。迷惑メールフォルダ |
| 院あての通知だけ届かない | 送信元と送り先が同じ Gmail だと「送信済み」に入る。送り先を `+` 付きのアドレスや別アドレスにする |
| しばらく使わないと初回の表示が遅い | 無料プランの休止からの起動。2回目以降は速い |
| 1週間ほど使わないと予約画面がエラー | Supabase 無料プランの一時停止。ダッシュボードから再開（Restore） |
| Vercel の通知メールが英語 | GitHub / Vercel が送る開発用のお知らせで、予約システムのメールではない。不要なら GitHub の Settings → Notifications で止める |

---

## 9. 複製作業の記録用テンプレート

院ごとに1枚、次の表を埋めて保管してください（**パスワード・アプリパスワード・キーは書かない**）。

| 項目 | 記入 |
| --- | --- |
| 院名 | |
| 公開 URL（予約画面） | `https://〇〇.vercel.app/` |
| 管理画面 URL | `https://〇〇.vercel.app/admin` |
| Vercel のプロジェクト名 | |
| Supabase のプロジェクト名 / Project URL | |
| 管理者のメールアドレス | |
| メール送信元の Gmail | |
| 通知メールの送り先 | |
| 実行済みの SQL ファイル（最後のもの） | 例：`20261218000000_customer_type.sql` |
| 公開日 | |
