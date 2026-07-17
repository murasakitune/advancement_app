# 実績コレクション

Supabaseのメールアドレス・パスワード認証を使い、PC・スマートフォン間で実績を同期するVanilla JavaScript製PWAです。データはユーザーごとに1行のJSON配列として保存され、RLSにより本人だけがアクセスできます。

## ローカル開発

Node.js 20.19以上（または22.12以上）を用意し、次を実行します。

```bash
npm install
copy .env.example .env
npm run dev
```

`.env` の仮値を自分のSupabaseプロジェクトの値に置き換えます。フロントエンドにはPublishable Keyだけを設定してください。Secret Keyや`service_role`キーは使用しません。

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

古いプロジェクトでPublishable Keyがない場合のみ、`VITE_SUPABASE_ANON_KEY`を使用できます。

## Supabaseの準備

1. Supabaseでプロジェクトを作成します。
2. SQL Editorを開き、`supabase/schema.sql`を貼り付けて実行します。
3. Authentication → Providers → Emailを有効にします。
4. 初回アカウント作成時は「Allow new users to sign up」を有効にします。
5. 必要に応じて「Confirm email」を無効にします。
6. アプリの新規登録画面から、自分のアカウントを一度作成します。
7. アカウント作成後は「Allow new users to sign up」を無効にし、既存ユーザーのみログイン可能にします。
8. 「Confirm email」を有効にする場合は、届いた確認メールのリンクを開いて確認を完了するまでログインできません。

SQLは`user_achievement_data`テーブル、外部キー、RLS、本人の行だけを対象にするSELECT/INSERT/UPDATE/DELETEポリシー、`updated_at`更新トリガー、authenticatedロールの権限を作成します。匿名ロールへのテーブル権限はありません。

## Vercelへのデプロイ

1. Private GitHubリポジトリをVercelへImportします。
2. Framework PresetはVite、Build Commandは`npm run build`、Output Directoryは`dist`です。
3. Project Settings → Environment Variablesへ`VITE_SUPABASE_URL`と`VITE_SUPABASE_PUBLISHABLE_KEY`を設定します。

SPAルーターを使用していないため、`vercel.json`は不要です。秘密値を変更した場合は再デプロイしてください。

## データ移行と同期

従来のLocalStorageキー`local-achievements-v1`を引き続き使います。初回ログイン時にクラウド行がなく端末データがある場合だけ、端末データを移行するか、空で開始するかを選択できます。移行後もLocalStorageはバックアップ兼オフラインキャッシュとして残ります。クラウドに行がある場合はクラウド側を正として読み込みます。

作成、編集、解除、削除、JSONインポート後は端末へ即時保存し、短いデバウンス後にSupabaseへupsertします。保存失敗時は画面内容を残し、「再試行」を表示します。「クラウドから再読込」で手動取得でき、未同期変更がある場合は確認が出ます。同時編集はLast Write Winsです。リアルタイム同期は行いません。

オフライン中の変更はLocalStorageへ一時保存され、成功したようには表示されません。オンライン復帰後に「再試行」で同期してください。ログインと新規登録にはインターネット接続が必要です。パスワードはLocalStorage、環境変数、ソースコードへ保存しません。

## JSONバックアップと復旧

画面右上のエクスポートアイコンから、現在の全実績をJSONで保存できます。インポートではJSON構造、文字数、画像Data URL、全体サイズを検証し、確認後に置換してクラウドへ保存します。不正または保存不能な場合は既存データを維持します。

同期障害時は、まずエクスポートでバックアップし、通信とSupabaseの稼働状況、環境変数、RLS SQLが適用済みかを確認します。その後「再試行」または「クラウドから再読込」を使います。クラウド側を誤って上書きした場合は、保存済みJSONを再インポートしてください。

## PWA

対応ブラウザで本番URLを開き、ブラウザメニューの「ホーム画面に追加」または「アプリをインストール」を選びます。基本画面はService Workerでキャッシュされます。認証やクラウド同期はオフラインでは利用できません。

## ビルド

```bash
npm run build
npm run preview
```

実際のSupabase URL、キー、ユーザーデータをGitへコミットしないでください。
