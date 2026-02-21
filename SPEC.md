# Slack To Google Task 仕様書

## 1. 機能概要

Slackで「後で対応する」メッセージを、Google Tasksのタスクとしてワンクリックで登録するアプリケーション。

**目的:**
- タスクの収集と実行の分離によるタスク管理の効率化
- SlackメッセージをGoogle Tasksに即座に登録
- シンプルで柔軟なタスク管理を実現

## 2. 要件定義

### 2.1 基本要件

- Slackのメッセージアクション（Message Shortcut）から起動可能
- 選択したメッセージのテキストとパーマリンクを取得
- Google Tasksのタスクリストにタスクを自動登録
- 外部iPaaS（Zapier等）を使わないセキュアな通信
- Slack Verification Tokenによる認証
- 許可されたSlackユーザーIDのみ処理（ユーザー認証）
- 3秒以内のレスポンス返却（Slack要件）

### 2.2 ユーザーストーリー

**As a** Slackユーザー  
**I want to** メッセージを素早くGoogle Tasksに登録したい  
**So that** 後で時間を確保してタスクを実行できる

### 2.3 非機能要件

- **セキュリティ**: トークン認証・ユーザーID検証によるリクエスト検証必須
- **可用性**: Cloud Run functionsの無料枠内での動作保証
- **パフォーマンス**: 3秒以内のレスポンス
- **保守性**: ログ出力とエラーハンドリング

## 3. システムアーキテクチャ

### 3.1 全体構成

```
┌─────────────┐      ┌──────────────────┐      ┌──────────────────┐
│             │ POST │                  │ API  │                  │
│  Slack App  ├─────→│  Cloud Run       ├─────→│  Google Tasks    │
│             │      │  function        │      │                  │
└─────────────┘      └──────────────────┘      └──────────────────┘
    ユーザー操作          トークン検証              タスク作成
                        ユーザー検証
                        ペイロード解析
```

### 3.2 処理フロー

1. **ユーザー操作**: Slackメッセージの「その他」メニューからショートカットを選択
2. **Webhook送信**: Slack AppがCloud Run functionのエンドポイントにPOSTリクエスト
3. **トークン認証**: Verification Tokenを検証
4. **ユーザー認証**: `ALLOWED_SLACK_USER_IDS` に含まれるIDか検証
5. **データ抽出**: ペイロードからメッセージ情報を抽出
6. **タスク登録**: Tasks APIでタスクを作成
7. **レスポンス**: Slackに200 OKを返却

### 3.3 データフロー

```
Slackメッセージ
  ↓
メッセージショートカット実行
  ↓
Payload（form-encoded）生成
  ├─ message.text: メッセージ本文
  ├─ message.ts: メッセージタイムスタンプ
  ├─ channel.id: チャンネルID
  ├─ team.id: ワークスペースID
  └─ user.id: ユーザーID
  ↓
Cloud Run function
  ↓
タスクとして登録
  ├─ title: メッセージテキスト（先頭100文字）
  ├─ notes: テキスト全文 + パーマリンク
  ├─ due: 今日の日付（RFC 3339形式）
  └─ taskListId: TASK_LIST_ID
```

## 4. API仕様

### 4.1 Slack Webhook エンドポイント

**エンドポイント:** Cloud Run functionのURL  
**メソッド:** POST  
**Content-Type:** application/x-www-form-urlencoded

**リクエストボディ例:**

```
payload=<URL encoded JSON>
```

**ペイロードJSON例:**

```json
{
  "type": "message_action",
  "token": "verification_token_here",
  "action_ts": "1234567890.123456",
  "team": {
    "id": "T12345678",
    "domain": "example"
  },
  "user": {
    "id": "U12345678",
    "name": "username"
  },
  "channel": {
    "id": "C12345678",
    "name": "general"
  },
  "message": {
    "type": "message",
    "user": "U12345678",
    "text": "タスクとして記録したいメッセージ",
    "ts": "1234567890.123456"
  },
  "response_url": "https://hooks.slack.com/..."
}
```

**レスポンス:**

```json
{
  "response_type": "ephemeral",
  "text": "Google Tasksに追加しました ✅"
}
```

### 4.2 Google Tasks API

**使用ライブラリ:** `googleapis` npm パッケージ

**メソッド:**
```javascript
tasks.tasks.insert({ tasklist: taskListId, requestBody: task })
```

**パラメータ:**
- `task` (object): タスクオブジェクト
  - `title` (string): タスクタイトル
  - `notes` (string): タスクのメモ
  - `due` (string): 期日（RFC 3339形式、今日の日付）
  - `status` (string): タスクのステータス（`needsAction`）
- `taskListId` (string): タスクリストID（`@default` でデフォルトリスト）

**戻り値:**
- Task リソースオブジェクト

## 5. 実装詳細

### 5.1 主要な関数

#### `slackToGtask(req, res)`

Cloud Run functionのエントリーポイント。

**引数:**
- `req` (object): リクエストオブジェクト
  - `req.body.payload` (string): form-encodedで送られるSlackペイロード（JSON文字列）
- `res` (object): レスポンスオブジェクト

**処理:**
1. ペイロードをパース
2. トークン検証
3. ユーザーID検証
4. メッセージ情報抽出
5. タスク作成
6. レスポンス返却

#### `verifyToken(token)`

Slack Verification Tokenを検証。

**引数:**
- `token` (string): リクエストに含まれるトークン

**戻り値:**
- `boolean`: 検証結果

#### `verifyUser(userId)`

許可されたSlackユーザーIDか検証。

**引数:**
- `userId` (string): リクエストのユーザーID

**処理:**
1. 環境変数 `ALLOWED_SLACK_USER_IDS` をカンマ区切りで分割
2. 含まれるか検証

**戻り値:**
- `boolean`: 検証結果

#### `getTasksClient()`

OAuth2認証済みのGoogle Tasks APIクライアントを返す。

**処理:**
1. `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REFRESH_TOKEN` を環境変数から取得
2. OAuth2クライアントを生成してトークンをセット

**戻り値:**
- `google.tasks` クライアント

#### `createTask(title, notes, taskListId)`

Google Tasksにタスクを作成。

**引数:**
- `title` (string): タスクタイトル
- `notes` (string): タスクのメモ
- `taskListId` (string): タスクリストID

**戻り値:**
- Task オブジェクト

#### `buildPermalink(teamId, channelId, messageTs)`

Slackメッセージのパーマリンクを生成。

**戻り値:**
- `string`: パーマリンクURL

#### `buildTaskTitle(text)`

タスクタイトルを生成（先頭100文字）。

**戻り値:**
- `string`: タスクタイトル

#### `buildTaskNotes(text, permalink)`

タスクのメモを生成。

**フォーマット:**
```
【メッセージ】
<テキスト全文>

【元のメッセージ】
<permalink>
```

**戻り値:**
- `string`: タスクのメモ

### 5.2 設定項目（環境変数）

Cloud Run functionの環境変数として設定。

| 環境変数 | 説明 | 必須 | 例 |
|:---|:---|:---:|:---|
| `SLACK_VERIFICATION_TOKEN` | Slack AppのVerification Token | ○ | `DIQsBOCss7...` |
| `ALLOWED_SLACK_USER_IDS` | 利用を許可するSlackメンバーID（カンマ区切り） | ○ | `U0A9H986ZKM` |
| `TASK_LIST_ID` | 登録先のGoogle TasksのタスクリストID | ○ | `@default` |
| `GOOGLE_CLIENT_ID` | GCP OAuth 2.0クライアントID | ○ | `123456.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | GCP OAuth 2.0クライアントシークレット | ○ | `GOCSPX-...` |
| `GOOGLE_REFRESH_TOKEN` | OAuth 2.0リフレッシュトークン | ○ | `1//0g...` |

### 5.3 Slack App 設定

#### 必要なスコープ

基本的にスコープは不要です（メッセージショートカットのペイロードに情報が含まれるため）。

#### Interactivity設定

1. Slack Appの管理画面で「Interactivity & Shortcuts」を選択
2. 「Interactivity」をONに設定
3. 「Request URL」にCloud Run functionのURLを入力
4. 「Message Shortcuts」セクションで新しいショートカットを作成
   - **Name**: Google Tasksへ追加
   - **Short Description**: SlackメッセージをGoogle Tasksにワンクリックで登録（作成: こなん）
   - **Callback ID**: `send_to_tasks`

## 6. セキュリティ考慮事項

### 6.1 認証・認可

- **Verification Token検証**: 全リクエストでトークンを検証し、不正なリクエストを拒否
- **ユーザーID検証**: `ALLOWED_SLACK_USER_IDS` に含まれないユーザーのリクエストを拒否
- **OAuth2認証**: リフレッシュトークンで特定のGoogleアカウントのタスクリストのみ操作

### 6.2 データ保護

- **機密情報の管理**: トークン・シークレットは環境変数に保存（コードに直接記述しない）
- **ログ出力**: 個人情報（メッセージ内容、ユーザー名等）は最小限に留める
- **通信経路**: HTTPS通信により暗号化

### 6.3 エラーハンドリング

- 認証失敗時: 401 Unauthorized を返却
- ユーザー認証失敗時: 403 Forbidden を返却
- パース失敗時: 400 Bad Request を返却
- Tasks API失敗時: エラーログ出力 + 500 Internal Server Error

## 7. エラーハンドリング

### 7.1 エラーパターンと対応

| エラー | 原因 | HTTPステータス | 対応 |
|:---|:---|:---:|:---|
| トークン不一致 | 不正なリクエスト | 401 | "Unauthorized" を返却 |
| ユーザーID不一致 | 許可外ユーザー | 403 | "Forbidden" を返却 |
| JSONパースエラー | 不正なペイロード | 400 | "Bad Request" を返却 |
| タスクリストID不正 | 設定ミス | 500 | ログ出力 + "Internal Server Error" |
| Tasks API失敗 | API制限・権限不足 | 500 | ログ出力 + エラー詳細 |

### 7.2 ログ出力

```javascript
console.log('[slackToGtask] リクエスト受信');
console.log('[slackToGtask] トークン検証: OK');
console.log('[slackToGtask] タスク作成完了:', task.id);
console.error('[slackToGtask] エラー:', error.message);
```

## 8. デバッグ方法

### 8.1 Cloud Run functionsのログ確認

1. GCPコンソールを開く
2. 「Cloud Run functions」を選択
3. 対象のfunctionを選択
4. 「ログ」タブでログを確認

### 8.2 ローカルでの確認

```bash
cd functions
node -e "
const {slackToGtask} = require('./index');
// ローカルテスト用のモックリクエストを送る
"
```

### 8.3 Slackアプリからのテスト

1. Cloud Run functionをデプロイ
2. デプロイURLをコピー
3. Slack AppのRequest URLに設定
4. Slackで実際にメッセージショートカットを実行
5. GCPコンソールのログタブで確認

## 9. 制約事項

### 9.1 現在の制約

- 単一メッセージのみ対応（複数選択不可）
- Slackメッセージの添付ファイルは未対応
- 特定ユーザーのみ利用可能（`ALLOWED_SLACK_USER_IDS` で制御）

### 9.2 Cloud Run functionsの実行制限

| 項目 | 制限値 |
|:---|:---|
| リクエストタイムアウト | 最大60分（デフォルト60秒） |
| 無料枠（リクエスト数） | 200万回/月 |
| 無料枠（GB秒） | 400,000 GB秒/月 |
| 無料枠（GHz秒） | 200,000 GHz秒/月 |

参考: [Cloud Run pricing](https://cloud.google.com/run/pricing)

### 9.3 前提条件

- Google Workspaceアカウント（またはGoogleアカウント）
- Google Cloudプロジェクト
- Slackワークスペースでのアプリ作成権限
- gcloud CLIのインストール

---

## セットアップとトラブルシューティング

セットアップ手順とトラブルシューティングについては、[SETUP.md](SETUP.md) を参照してください。

---

## 10. 参考資料

- [Cloud Run functions Documentation](https://cloud.google.com/functions/docs)
- [Slack API Documentation - Message Shortcuts](https://api.slack.com/interactivity/shortcuts/using#message_shortcuts)
- [Google Tasks API](https://developers.google.com/tasks)
- [googleapis npm package](https://www.npmjs.com/package/googleapis)
