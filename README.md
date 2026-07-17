# 実績コレクション

GoogleログインとSupabaseを使い、PC・スマートフォン間で実績を同期するVanilla JavaScript製PWAです。データはユーザーごとに1行のJSON配列として保存され、RLSにより本人だけがアクセスできます。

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
3. Authentication → URL ConfigurationでSite URLを設定します。ローカル例は `http://localhost:5173`、本番例は `https://YOUR_VERCEL_DOMAIN.example` です。
4. Redirect URLsへ `http://localhost:5173/**` と `https://YOUR_VERCEL_DOMAIN.example/**` を登録します。Preview Deploymentも認証に使う場合は、そのURLも明示的に追加します。
5. Authentication → Providers → Googleを有効化し、GoogleのClient IDとClient Secretを設定します。

SQLは`user_achievement_data`テーブル、外部キー、RLS、本人の行だけを対象にするSELECT/INSERT/UPDATE/DELETEポリシー、`updated_at`更新トリガー、authenticatedロールの権限を作成します。匿名ロールへのテーブル権限はありません。

## Google Cloud Consoleの設定

1. Google Cloud Consoleでプロジェクトを作成または選択します。
2. OAuth同意画面を構成します。テスト中は利用するGoogleアカウントをテストユーザーへ追加します。
3. OAuth 2.0 Client IDを「ウェブ アプリケーション」で作成します。
4. 承認済みJavaScript生成元にはSupabaseダッシュボードに表示される案内に従い、必要な生成元を登録します。
5. 承認済みリダイレクトURIにはSupabaseのGoogle Provider画面に表示されるCallback URLをそのまま登録します。例は `https://YOUR_PROJECT_ID.supabase.co/auth/v1/callback` です。
6. 発行されたClient IDとClient SecretをSupabaseのGoogle Providerへ入力します。これらをリポジトリへ保存しないでください。

アプリからOAuthを開始すると、現在の`window.location.origin`へ戻ります。そのためlocalhostとVercelの双方で同じコードが動きます。

## Vercelへのデプロイ

1. Private GitHubリポジトリをVercelへImportします。
2. Framework PresetはVite、Build Commandは`npm run build`、Output Directoryは`dist`です。
3. Project Settings → Environment Variablesへ`VITE_SUPABASE_URL`と`VITE_SUPABASE_PUBLISHABLE_KEY`を設定します。
4. Deploy後のドメインをSupabaseのSite URLとRedirect URLsへ追加します。

SPAルーターを使用していないため、`vercel.json`は不要です。秘密値を変更した場合は再デプロイしてください。

## データ移行と同期

従来のLocalStorageキー`local-achievements-v1`を引き続き使います。初回ログイン時にクラウド行がなく端末データがある場合だけ、端末データを移行するか、空で開始するかを選択できます。移行後もLocalStorageはバックアップ兼オフラインキャッシュとして残ります。クラウドに行がある場合はクラウド側を正として読み込みます。

作成、編集、解除、削除、JSONインポート後は端末へ即時保存し、短いデバウンス後にSupabaseへupsertします。保存失敗時は画面内容を残し、「再試行」を表示します。「クラウドから再読込」で手動取得でき、未同期変更がある場合は確認が出ます。同時編集はLast Write Winsです。リアルタイム同期は行いません。

オフライン中の変更はLocalStorageへ一時保存され、成功したようには表示されません。オンライン復帰後に「再試行」で同期してください。Googleログイン自体にはインターネット接続が必要です。

## JSONバックアップと復旧

画面右上のエクスポートアイコンから、現在の全実績をJSONで保存できます。インポートではJSON構造、文字数、画像Data URL、全体サイズを検証し、確認後に置換してクラウドへ保存します。不正または保存不能な場合は既存データを維持します。

同期障害時は、まずエクスポートでバックアップし、通信とSupabaseの稼働状況、環境変数、RLS SQLが適用済みかを確認します。その後「再試行」または「クラウドから再読込」を使います。クラウド側を誤って上書きした場合は、保存済みJSONを再インポートしてください。

## PWA

対応ブラウザで本番URLを開き、ブラウザメニューの「ホーム画面に追加」または「アプリをインストール」を選びます。基本画面はService Workerでキャッシュされます。OAuthやクラウド同期はオフラインでは利用できません。

## ビルド

```bash
npm run build
npm run preview
```

実際のSupabase URL、キー、Google OAuth Secret、ユーザーデータをGitへコミットしないでください。
