# セットアップガイド

このドキュメントでは、Slack To Google Taskのセットアップ手順、運用方法、トラブルシューティングを説明します。

実行環境として **Google Cloud Run functions（Node.js）** を使用します。

## 前提条件

- Google アカウント（Google Workspace）
- Google Cloud プロジェクト（作成済み）
- Slack ワークスペースでのアプリ作成権限
- gcloud CLI（インストール済み）

**gcloud CLIのインストール:**
```bash
# macOS (Homebrew)
brew install google-cloud-sdk

# インストール後にログイン
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
```

## セットアップ手順

### ステップ1: GCPでOAuth 2.0クライアントIDを作成

1. [GCPコンソール](https://console.cloud.google.com/) を開く
2. 対象のプロジェクトを選択
3. 「APIとサービス」→「認証情報」をクリック
4. 「認証情報を作成」→「OAuth 2.0 クライアント ID」を選択
5. アプリケーションの種類: **ウェブ アプリケーション**
6. 名前: 任意（例: `slack-to-gtask`）
7. 「承認済みのリダイレクト URI」に以下を追加:
   ```
   https://developers.google.com/oauthplayground
   ```
8. 「作成」をクリック
9. **クライアントID** と **クライアントシークレット** をコピーして `.env` に保存

また、Google Tasks APIを有効化する:
1. 「APIとサービス」→「ライブラリ」
2. 「Google Tasks API」を検索して有効化

### ステップ2: リフレッシュトークンを取得

1. [Google OAuth Playground](https://developers.google.com/oauthplayground/) を開く
2. 右上の歯車アイコン（Settings）をクリック
3. 「Use your own OAuth credentials」をONにし、ステップ1で取得した **クライアントID** と **クライアントシークレット** を入力
4. 左側のスコープ一覧から `https://www.googleapis.com/auth/tasks` を選択し「Authorize APIs」をクリック
5. **会社のGoogleアカウント**（hacomono.co.jp）でログインして許可する
6. 「Exchange authorization code for tokens」をクリック
7. 表示された **Refresh token** をコピーして `.env` の `GOOGLE_REFRESH_TOKEN` に保存

### ステップ3: 環境変数を設定

`.env` ファイルに以下を設定する:

| 環境変数 | 値 | 説明 |
|:---|:---|:---|
| `SLACK_VERIFICATION_TOKEN` | Slack Appから取得 | リクエスト検証用トークン |
| `ALLOWED_SLACK_USER_IDS` | SlackのメンバーID | 利用を許可するユーザーID（カンマ区切りで複数指定可能） |
| `TASK_LIST_ID` | `@default` | 登録先タスクリストID |
| `GOOGLE_CLIENT_ID` | ステップ1で取得 | OAuth 2.0クライアントID |
| `GOOGLE_CLIENT_SECRET` | ステップ1で取得 | OAuth 2.0クライアントシークレット |
| `GOOGLE_REFRESH_TOKEN` | ステップ2で取得 | OAuth 2.0リフレッシュトークン |

**メンバーIDの確認方法:**
1. Slackで自分のプロフィールを開く
2. 「︙」（その他）→「メンバーIDをコピー」をクリック

**タスクリストIDの確認方法（特定のリストを使う場合）:**
1. Google Tasks（https://tasks.google.com/）を開く
2. ブラウザの開発者ツール（F12）を開く
3. ネットワークタブで `lists` を検索
4. レスポンスからタスクリストの `id` をコピー

### ステップ4: Cloud Run functionsにデプロイ

```bash
cd functions
gcloud functions deploy slackToGtask \
  --gen2 \
  --runtime=nodejs20 \
  --region=asia-northeast1 \
  --source=. \
  --entry-point=slackToGtask \
  --trigger-http \
  --allow-unauthenticated \
  --set-env-vars SLACK_VERIFICATION_TOKEN=YOUR_TOKEN,ALLOWED_SLACK_USER_IDS=YOUR_USER_ID,TASK_LIST_ID=@default,GOOGLE_CLIENT_ID=YOUR_CLIENT_ID,GOOGLE_CLIENT_SECRET=YOUR_CLIENT_SECRET,GOOGLE_REFRESH_TOKEN=YOUR_REFRESH_TOKEN
```

デプロイ完了後、表示された **URL** をコピーして `.env` の `CLOUD_RUN_FUNCTION_URL` に保存する。

### ステップ5: Slack Appの作成と設定

1. https://api.slack.com/apps にアクセス
2. 既存のアプリを選択、または「Create New App」で新規作成
   - 新規作成の場合: 「From scratch」を選択
   - App Name: `GTasks Helper`
   - Workspace: 対象のワークスペースを選択

3. **Basic Information** タブ:
   - 「App Credentials」セクションから **Verification Token** をコピー
   - `.env` の `SLACK_VERIFICATION_TOKEN` に保存（ステップ3で使用）

4. **Interactivity & Shortcuts** タブ:
   - 「Interactivity」をONに設定
   - 「Request URL」にステップ4でコピーした **Cloud Run functions URL** を貼り付け
   - 「Save Changes」をクリック（URLが検証されます）

5. **Message Shortcuts** を作成:
   - 「Interactivity & Shortcuts」タブの「Shortcuts」セクション
   - 「Create New Shortcut」をクリック
   - 「On messages」を選択
   - 以下を入力：
     - **Name**: `Google Tasksへ追加`
     - **Short Description**: メッセージをGoogle Tasksに登録
     - **Callback ID**: `send_to_tasks`
   - 「Create」をクリック

6. **Install App** タブ:
   - 「Install to Workspace」をクリック
   - 権限を確認して「許可する」をクリック

### ステップ6: 動作確認

1. Slackでテストメッセージを送信
2. メッセージにカーソルを合わせる
3. 右上の「︙（その他）」アイコンをクリック
4. 「Google Tasksへ追加」を選択
5. Google Tasks（https://tasks.google.com/）を開いて、タスクが追加されているか確認

## コードの更新

```bash
cd functions
gcloud functions deploy slackToGtask \
  --gen2 \
  --runtime=nodejs20 \
  --region=asia-northeast1 \
  --source=. \
  --entry-point=slackToGtask \
  --trigger-http \
  --allow-unauthenticated
```

**注意:** 再デプロイしてもURLは変わりません。Slack Appの設定変更は不要です。

## トラブルシューティング

### Slackでアクションが表示されない

**原因:**
- Message Shortcutが正しく設定されていない
- アプリがワークスペースにインストールされていない

**解決方法:**
1. Slack App管理画面で「Interactivity & Shortcuts」を確認
2. 「Shortcuts」セクションにMessage Shortcutが作成されているか確認
3. 「Install App」タブで「Reinstall to Workspace」を試す
4. Slackアプリを再起動（デスクトップアプリの場合）

### "Unauthorized" エラーが表示される

**原因:**
- Verification Tokenが一致していない
- 環境変数が正しく設定されていない

**解決方法:**
1. Slack App管理画面の「Basic Information」→「App Credentials」→「Verification Token」を確認
2. Cloud Run functionsの環境変数 `SLACK_VERIFICATION_TOKEN` を確認
3. 値が完全一致しているか確認（前後にスペースが入っていないか注意）

### Google Tasksにタスクが追加されない

**原因:**
- `TASK_LIST_ID` が不正または存在しない
- OAuth認証情報が正しくない（リフレッシュトークンの期限切れ等）

**解決方法:**
1. Cloud Run functionsの環境変数 `TASK_LIST_ID` を確認
2. デフォルトタスクリストの場合は `@default` を設定
3. GCPコンソールの「Cloud Run functions」→「ログ」でエラーを確認
4. リフレッシュトークンをOAuth Playgroundで再取得して更新

### エラーログの確認方法

1. [GCPコンソール](https://console.cloud.google.com/) を開く
2. 「Cloud Run functions」→ `slackToGtask` を選択
3. 「ログ」タブを開く
4. エラーログを確認

## よくある質問 (FAQ)

### Q1. 無料で使えますか？

A. はい、Cloud Run functionsは月200万リクエストまで無料です。個人利用であれば無料枠を超えることはありません。

### Q2. 複数のタスクリストに登録できますか？

A. 現在は1つのタスクリストのみ対応しています。複数タスクリスト対応は[BACKLOG.md](BACKLOG.md)で検討中です。

### Q3. タスクに期限を設定できますか？

A. 登録日（今日）が期日として自動設定されます。API経由での時刻指定はGoogle Tasks APIの制限により未対応です。

### Q4. Slackの添付ファイルも登録できますか？

A. 現在はテキストのみ対応しています。添付ファイル対応は将来の機能として検討中です。

### Q5. Verification Tokenは安全ですか？

A. Verification Tokenは基本的な検証用ですが、より安全なSigning Secret方式への移行を[BACKLOG.md](BACKLOG.md)で検討しています。

### Q6. コードを編集したらSlackの設定も変更が必要ですか？

A. いいえ、再デプロイしてもURLは変わらないため、Slack Appの設定変更は不要です。

### Q7. デフォルトタスクリスト以外を使いたい

A. タスクリストIDを確認して `TASK_LIST_ID` 環境変数に設定してください。タスクリストIDの確認方法はステップ3を参照してください。

## 参考資料

- [Cloud Run functions ドキュメント](https://cloud.google.com/functions/docs)
- [Google Tasks API](https://developers.google.com/tasks)
- [Slack API Documentation - Message Shortcuts](https://api.slack.com/interactivity/shortcuts/using#message_shortcuts)
- [Google OAuth Playground](https://developers.google.com/oauthplayground/)
