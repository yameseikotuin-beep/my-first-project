# 本番公開の手順書

AI肌分析・美容管理アプリを、お客様やスタッフが実際に使える状態で公開するための手順です。
開発用の手順（手元での起動・テスト）は [setup.md](setup.md) を見てください。

全体の流れは次のとおりです。上から順に進めてください。

| # | やること | 目安の時間 |
| --- | --- | --- |
| 0 | 公開前に決めること・用意するもの | — |
| 1 | Supabase（データベース）の本番用プロジェクトを作る | 10分 |
| 2 | データベースの表を作る（SQL の実行） | 10分 |
| 3 | 同意文・利用規約・プライバシーポリシーを確定させる | 専門家の確認しだい |
| 4 | メールの送信元（SMTP）を設定する | 20分 |
| 5 | Claude API のキーを用意する | 10分 |
| 6 | Vercel にアプリを公開する | 15分 |
| 7 | 公開した URL を Supabase に登録する | 10分 |
| 8 | 最初の管理者を作る | 5分 |
| 9 | 公開後の動作確認 | 30分 |

---

## 0. 公開前に決めること・用意するもの

### アカウント
- **GitHub**：このリポジトリ（`yameseikotuin-beep/my-first-project`）にアクセスできるアカウント
- **Supabase**（https://supabase.com）：データベースと写真の保存先
- **Vercel**（https://vercel.com）：アプリの公開先。GitHub のアカウントでログインできます
- **Anthropic Console**（https://console.anthropic.com）：AI の説明文に使う Claude API の契約先。AI を使わない場合は不要です

### 決めておくこと
- 運営者名・所在地・問い合わせ窓口（利用規約・プライバシーポリシーに記載します）
- 写真の保存期間（サロンの顧客の写真を何年残すか）
- 公開する URL。独自ドメイン（例：`skin.example.com`）を使うか、Vercel の URL（`○○.vercel.app`）のままにするか

> **費用について**：Supabase と Vercel は無料プランから始められます。ただし Supabase の無料プランは、しばらく使われないとプロジェクトが一時停止され、自動バックアップもありません。お客様の写真を預かる本番運用では、Supabase の有料プラン（Pro）をおすすめします。Claude API は使った分だけ課金されます（§5）。

---

## 1. Supabase の本番用プロジェクトを作る

開発・テストで使ったプロジェクトとは**別に**、本番用のプロジェクトを新しく作ります。テストのデータが本番に混ざらないようにするためです。

1. Supabase にログインし、「New project」を押す
2. 次のように入力して「Create new project」を押す

| 項目 | 入力 |
| --- | --- |
| Name | 分かりやすい名前（例：`skin-app-production`） |
| Database Password | 「Generate a password」で作った長いパスワード。**パスワード管理アプリなどに必ず保存** |
| Region | **Northeast Asia (Tokyo)** |

3. 数分で作成が終わります。

### 接続に使う値を控える
左下の歯車（Project Settings）から、次の3つを確認します。画面の名前は Supabase の更新で変わることがあります。

| 控える値 | 場所 | 使い道 |
| --- | --- | --- |
| Project URL（`https://xxxx.supabase.co`） | Project Settings → Data API（または API） | `SUPABASE_URL` |
| 公開用キー（`anon` / `publishable`） | Project Settings → API Keys | `SUPABASE_ANON_KEY` |
| 秘密のキー（`service_role` / `secret`） | Project Settings → API Keys | `SUPABASE_SERVICE_ROLE_KEY` |

> **秘密のキーの扱い**：`service_role` のキーは、データベースの全データを読み書きできる強い鍵です。Vercel の環境変数以外の場所（メール、チャット、ソースコード）には絶対に書かないでください。漏れた場合は、すぐに Supabase で新しいキーを作り直してください。

---

## 2. データベースの表を作る

1. Supabase の左メニューから **SQL Editor** を開く
2. 「New query」を押し、次のファイルの中身を**1つずつ、この順番で**貼り付けて「Run」を押す。GitHub でファイルを開き、右上の「Copy raw file」ボタンでコピーできます

| 順番 | ファイル |
| --- | --- |
| 1 | `skin-app/supabase/migrations/20261003000000_stage2_core.sql` |
| 2 | `skin-app/supabase/migrations/20261003000100_consent_documents_v1.sql` |
| 3 | `skin-app/supabase/migrations/20261005000000_stage3_analysis.sql` |
| 4 | `skin-app/supabase/migrations/20261006000000_stage4a_self_care.sql` |
| 5 | `skin-app/supabase/migrations/20261007000000_stage4b_salon.sql` |

3. どれも「Success. No rows returned」などと表示されれば成功です。赤いエラーが出たら、そこで止めて、エラーの文面を開発担当に伝えてください。

> `supabase/tests/` の中のファイルはテスト専用です。本番では実行しないでください。

---

## 3. 同意文・利用規約・プライバシーポリシーを確定させる

アプリに入っている同意文・利用規約・プライバシーポリシーは**雛形**です。顔写真という個人情報を扱うため、公開前に専門家（弁護士など）の確認を受けてください。

### 確認してもらうもの
| 文書 | 場所 |
| --- | --- |
| 同意文（撮影・保存・AI への送信の3種類） | `skin-app/supabase/migrations/20261003000100_consent_documents_v1.sql` |
| 利用規約 | アプリの `/legal/terms`（ファイルは `skin-app/src/app/(public)/legal/terms/page.tsx`） |
| プライバシーポリシー | アプリの `/legal/privacy`（ファイルは `skin-app/src/app/(public)/legal/privacy/page.tsx`） |

利用規約とプライバシーポリシーには【運営者名・所在地・連絡先を記入】のような空欄があります。確定した文面は、開発担当にファイルの修正を依頼してください（修正はアプリの再公開で反映されます）。

### 確定した同意文の登録
同意文は、公開後に書き換えることはできず、**新しい版を追加**する仕組みです（誰がどの版に同意したかを記録するため）。アプリは種類ごとに一番新しい版を表示します。

確定した文面は、SQL Editor で次のように登録します（3種類それぞれ）。

```sql
insert into public.consent_documents (kind, version, title, body) values
('photo_capture', '1.0', '顔写真の撮影について', $$ここに確定した本文$$);
-- kind は photo_capture（撮影）／ photo_storage（保存）／ ai_processing（AIへの送信）
```

---

## 4. メールの送信元（SMTP）を設定する

新規登録の確認メール、スタッフの招待メール、パスワード再設定のメールを送るための設定です。

Supabase に最初から入っているメール送信は**テスト用**です。送れる数がとても少なく、プロジェクトのメンバー以外のアドレスには届かないことがあります。本番では、メール配信サービスを使ってください。

1. メール配信サービス（例：Resend、SendGrid、Amazon SES など）に登録し、送信元のドメインを認証する
2. そのサービスの「SMTP の設定値」（ホスト名・ポート・ユーザー名・パスワード）を控える
3. Supabase の **Authentication → Emails → SMTP Settings** で「Enable Custom SMTP」をオンにし、控えた値と送信元のアドレス・名前（例：`no-reply@example.com`、サロン名）を入力して保存する

### メールの文面
同じ **Authentication → Emails** の「Templates」で、3つのテンプレートのリンクを次のように変えます。本文も日本語に書き換えてください。

| テンプレート | リンクの部分 |
| --- | --- |
| Confirm signup | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` |
| Invite user | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` |
| Reset Password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` |

本文の例（Confirm signup）：

```html
<p>ご登録ありがとうございます。</p>
<p>下のリンクを開いて、メールアドレスの確認を完了してください。</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">メールアドレスを確認する</a></p>
<p>このメールに心当たりがない場合は、破棄してください。</p>
```

---

## 5. Claude API のキーを用意する

分析レポートの説明文を AI（Claude）に作らせるためのキーです。**設定しない場合も、AI を使わない仮の説明文でアプリは動きます。**

1. Anthropic Console にログインし、**Billing** で支払い方法を登録する
2. **Limits**（利用上限）で、1か月に使ってよい金額の上限を設定する（思わぬ請求を防ぐため）
3. **API Keys** で「Create Key」を押し、名前（例：`skin-app-production`）を付けてキーを作る
4. 表示されたキー（`sk-ant-…`）を控える。画面を閉じると二度と表示されません

アプリ側にも、1日あたりの AI の利用回数の上限があります（既定：一般ユーザー10回、スタッフ100回）。変えたい場合は §6 の環境変数で設定します。

> 同意文（AIへの送信）にあるとおり、写真は Anthropic 社に送られます。送信先でのデータの取り扱いは、Anthropic の最新の規約を確認し、プライバシーポリシーに反映してください。

---

## 6. Vercel にアプリを公開する

1. Vercel にログインし、「Add New…」→「Project」を押す
2. GitHub の `my-first-project` を選んで「Import」を押す
3. 次のように設定する

| 項目 | 設定 |
| --- | --- |
| Project Name | 分かりやすい名前（例：`skin-app`）。公開 URL の一部になります |
| Framework Preset | Next.js |
| **Root Directory** | 「Edit」を押して **`skin-app`** を選ぶ（**重要**。同じリポジトリに他のアプリもあるため） |

4. 「Environment Variables」を開き、次の値を1つずつ登録する

| 名前（Key） | 値（Value） | 必須 |
| --- | --- | --- |
| `SUPABASE_URL` | §1 の Project URL | ○ |
| `SUPABASE_ANON_KEY` | §1 の公開用キー | ○ |
| `SUPABASE_SERVICE_ROLE_KEY` | §1 の秘密のキー | ○（スタッフの招待に使う） |
| `ANTHROPIC_API_KEY` | §5 のキー | AI を使う場合 |
| `SITE_URL` | 独自ドメインの URL（例：`https://skin.example.com`） | 独自ドメインの場合だけ |
| `AI_DAILY_LIMIT_USER` / `AI_DAILY_LIMIT_STAFF` | 1日の AI の利用回数の上限（数字） | 任意 |

> 名前の先頭に `NEXT_PUBLIC_` は**付けないでください**。付けるとブラウザにも値が渡り、秘密のキーが漏れる原因になります。

5. 「Deploy」を押す。数分で公開され、`https://○○.vercel.app` の URL が表示されます。この URL を控えます。

### 公開後に設定すること（Vercel）
- **リージョン**：Project → Settings → Functions → Function Region で **Tokyo (hnd1)** を選ぶと、東京の Supabase との通信が速くなります。変更後は「Deployments」から最新のものを「Redeploy」します
- **独自ドメイン**：Project → Settings → Domains で追加し、表示される DNS の設定をドメインの管理画面で行います

---

## 7. 公開した URL を Supabase に登録する

ログインや確認メールのリンク先として、公開した URL を Supabase に教えます。

Supabase の **Authentication → URL Configuration** で設定します。

| 項目 | 入力 |
| --- | --- |
| Site URL | 公開した URL（例：`https://skin-app.vercel.app`。独自ドメインならそちら） |
| Redirect URLs | 「Add URL」で `https://skin-app.vercel.app/**` を追加（独自ドメインがあればそれも） |

あわせて **Authentication → Sign In / Providers → Email** を次のようにします。

| 項目 | 設定 |
| --- | --- |
| Enable Email provider | オン |
| Confirm email | オン |
| Minimum password length | 10 以上 |
| Prevent use of leaked passwords | 使えるプランならオン |

> 一般の人の新規登録を止めたい（サロン専用にしたい）場合は、**Authentication → Sign In / Providers** の「Allow new users to sign up」をオフにします。スタッフの招待はオフのままでも使えます。

---

## 8. 最初の管理者を作る

1. 公開した URL を開き、「新規登録」から管理者になる人のアカウントを作る
2. 届いた確認メールのリンクを開く
3. Supabase の SQL Editor で次を実行する（メールアドレスを置き換える）

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'admin@example.com');
```

4. アプリでログインし直すと、管理メニューが表示されます
5. 2人目以降のスタッフ・管理者は、アプリの「管理メニュー → スタッフ・権限」から招待します

> 管理者・スタッフのアカウントでは、一般ユーザー向けのセルフ撮影は使えません。個人として使う場合は、別のメールアドレスでアカウントを作ってください。

---

## 9. 公開後の動作確認

公開したら、本番の URL で次を一通り確認します。端末ごとの細かい確認は [device-check.md](device-check.md) にまとめています。

- [ ] トップページ・利用規約・プライバシーポリシーが表示される
- [ ] 新規登録 → 確認メールが届く → リンクを開くとログインできる
- [ ] パスワードを忘れた場合のメールが届き、新しいパスワードでログインできる
- [ ] スタッフを招待 → 招待メールが届く → パスワードを設定してログインできる
- [ ] スマホで、同意 → 撮影 → 分析レポートまで進める
- [ ] AI のキーを設定した場合、レポートに「AI（モデル名）が作成」と表示される
- [ ] 一般ユーザーのアカウントで、管理画面（`/admin`）を開けない
- [ ] テスト用のアカウントで退会でき、退会後はログインできない

確認に使ったテスト用のアカウントとデータは、確認が終わったら削除してください。

---

## 運用のポイント

### バックアップ
- Supabase の有料プランでは、データベースが毎日自動でバックアップされます（Database → Backups で確認）
- 写真（Storage）はデータベースのバックアップに含まれません。必要に応じて定期的に保存してください

### アプリの更新
- `main` ブランチに変更が入ると、Vercel が自動で公開し直します
- データベースの変更（`supabase/migrations/` に新しいファイルが増えた場合）は、**アプリを公開し直す前に** SQL Editor で実行してください。開発担当からの報告書に「SQL の実行が必要」と書かれているかを確認します

### キーの管理
- スタッフが退職したら、アプリの「スタッフ・権限」から権限を外します
- キーが漏れた・漏れたかもしれない場合は、Supabase・Anthropic でキーを作り直し、Vercel の環境変数を新しい値にして「Redeploy」します

### 費用の確認
- Anthropic Console の **Usage** で、AI の利用額を月に一度は確認します
- アプリの管理メニューの「利用状況」でも、AI の利用回数を確認できます

---

## うまくいかないとき

| 症状 | 確認すること |
| --- | --- |
| 画面に「初期設定が必要です」と出る | Vercel の `SUPABASE_URL` と `SUPABASE_ANON_KEY` が正しいか。変更後に「Redeploy」したか |
| 確認メールが届かない | §4 の SMTP 設定。迷惑メールフォルダ。Supabase の Authentication → Logs にエラーが出ていないか |
| メールのリンクを開くとエラーになる | §7 の Site URL と Redirect URLs が、実際に開いている URL と一致しているか |
| スタッフを招待できない | Vercel の `SUPABASE_SERVICE_ROLE_KEY` が設定されているか |
| レポートが「AI を使わない仮の文章」になる | Vercel の `ANTHROPIC_API_KEY`。Anthropic Console の支払い設定と利用上限。1日の利用回数の上限に達していないか |
| カメラが起動しない | `https://` の URL で開いているか。ブラウザのカメラの許可 |
| Vercel のビルドがフォント（`next/font`）のエラーで止まる | Project → Settings → Build and Deployment の Build Command を `next build --webpack` に変えて「Redeploy」する |
