# 実績コレクション

Google Driveのアプリ専用領域（appDataFolder）へ実績を同期するVanilla JavaScript製PWAです。ログインしなくても端末内（LocalStorage）でそのまま使え、同期したいときだけGoogleアカウントの認可を行います。

## ローカル開発

Node.js 20.19以上（または22.12以上）を用意し、次を実行します。

```bash
npm install
copy .env.example .env
npm run dev
npm test
```

`.env` の仮値を、Google Cloudで作成したOAuthクライアントIDに置き換えます。クライアントシークレットは使いません（ブラウザ完結のトークンモデル）。

```env
VITE_GOOGLE_CLIENT_ID=000000000000-example.apps.googleusercontent.com
```

未設定の場合もアプリは端末内保存のみで動作します。

## Google Cloudの準備

poke-logとOAuthクライアントを共用する場合は、新規作成は不要です。既存クライアントの「承認済みJavaScript生成元」に、このアプリのオリジンを追加してください。

1. Google Cloud Consoleで、poke-logで使っているプロジェクトを開きます。
2. 「APIとサービス」→「認証情報」→ 該当するOAuth 2.0クライアントID（ウェブアプリケーション）を開きます。
3. 「承認済みJavaScript生成元」に `https://advancement-app.vercel.app` を追加して保存します。
4. そのクライアントIDを、Vercelの環境変数 `VITE_GOOGLE_CLIENT_ID` に設定します（poke-logの `NEXT_PUBLIC_GOOGLE_CLIENT_ID` と同じ値）。

新規に作る場合は、Drive APIの有効化、OAuth同意画面の設定、ウェブアプリ用OAuthクライアントの作成も必要です。要求するスコープは `https://www.googleapis.com/auth/drive.appdata` のみで、マイドライブの通常ファイルにはアクセスしません。

注意: appDataFolderはOAuthクライアント単位で分離されます。poke-logと共用すると両アプリが同じ領域を見ますが、ファイル名が異なる（poke-logは `battle-log.json`、本アプリは `achievements.json`）ため共存できます。

## Vercelへのデプロイ

1. GitHubリポジトリをVercelへImportします。
2. Framework PresetはVite、Build Commandは`npm run build`、Output Directoryは`dist`です。
3. Project Settings → Environment Variablesへ`VITE_GOOGLE_CLIENT_ID`を設定します。
4. 旧版の `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` は不要になったので削除して構いません。

環境変数を変更した場合は再デプロイしてください。

## 同期の仕組み

- 正本は端末のLocalStorage（`local-achievements-v1`）です。削除記録（トゥームストーン）は `local-achievements-tombstones-v1` に保存します。
- Drive上のファイルは appDataFolder の `achievements.json` で、形式は次の通りです。

```json
{
  "version": 1,
  "updatedAt": "2026-01-01T00:00:00.000Z",
  "records": [ { "id": "...", "name": "...", "updatedAt": "..." } ],
  "tombstones": [ { "id": "...", "deletedAt": "..." } ]
}
```

- 同期タイミングは、起動時、5分間隔、タブ復帰時、変更後10秒、手動ボタン（「Google Driveと同期」）です。自動同期は非対話認可を試み、認可が必要な場合はその旨を表示します。手動ボタンでは対話認可を行います。
- 競合解決はレコード単位マージです。実績は `id` ごとに `updatedAt` が新しい方を採用します。削除はトゥームストーンで伝播し、`deletedAt` 以前の古いレコードが他端末から復活することはありません。削除より新しいレコード（再インポート等）は残ります。
- アクセストークンはメモリ保持のみで、LocalStorageには保存しません。期限切れ後は再認可します。
- オフライン中の変更は端末に保存され、オンライン復帰時や次回同期でマージされます。

## Supabase版からの移行

**デプロイを差し替える前に、必ず既存データのエクスポートを取ってください。** Supabaseにだけあるデータ（別端末で編集してこの端末に未取得の分）は、新版からは取得できません。

1. 旧版（Supabase版）が動いているうちに、旧版へログインします。
2. 画面右上のエクスポートアイコンからJSONを保存します。複数端末で使っていた場合は、データが最新のはずの端末で取るか、各端末で取っておくと安全です。
3. 新版をデプロイし、上記「Google Cloudの準備」とVercel環境変数の設定を済ませます。
4. 新版を開き、インポートアイコンから手順2のJSONを取り込みます（既存のインポート機能がそのまま使えます。旧形式のJSONも読み込めます）。
5. 「Google Driveと同期」を押して認可し、Driveへ上がったことを確認します。他の端末でも新版を開いて同期すれば、同じデータが見えます。
6. 移行が確認できたら、Supabaseプロジェクトは削除またはpauseして構いません（プロジェクト枠が空きます）。

同じ端末で旧版を使っていた場合、LocalStorageのデータは新版でもそのまま読み込まれます。ただしSupabase側にしかない分は上記エクスポートが必要です。

## JSONバックアップと復旧

画面右上のエクスポートアイコンから、全実績と削除記録をJSONで保存できます。インポートではJSON構造、文字数、画像Data URL、全体サイズを検証し、確認後に置換します。置換で消える実績には削除記録が付き、他端末へも伝播します。ただし、インポート時点でこの端末が知らないDrive側だけの実績は、次回同期のマージで戻ってくることがあります。

同期障害時は、まずエクスポートでバックアップし、通信状態、Google Cloudの承認済みJavaScript生成元に本番オリジンが登録されているか、Vercelの `VITE_GOOGLE_CLIENT_ID` が正しいかを確認してください。

## PWA

対応ブラウザで本番URLを開き、ブラウザメニューの「ホーム画面に追加」または「アプリをインストール」を選びます。基本画面はService Workerでキャッシュされ、オフラインでも端末内データで利用できます。Google認証とDrive同期にはインターネット接続が必要です。

## ビルド

```bash
npm run build
npm run preview
```

実際のクライアントIDやユーザーデータをGitへコミットしないでください（`.env` はgitignore済みです）。
