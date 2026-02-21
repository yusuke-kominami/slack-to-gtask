# Slack To Google Task

Slackで「後で対応する」メッセージを、Google Tasksのタスクとしてワンクリックで登録するアプリケーションです。Cloud Run functions と Slack App (Message Shortcuts) を使用して稼働します。

## ドキュメント

- [SPEC.md](SPEC.md) - 詳細な技術仕様書
- [SETUP.md](SETUP.md) - セットアップガイド
- [BACKLOG.md](BACKLOG.md) - 今後の機能追加・改善リスト

## 思想と目的

- **タスクの収集と実行の分離:** Slackのメッセージは即時性・緊急性が高いため、まずはGoogle Tasksのタスクリスト（インボックス）にプールします。
- **シンプルなタスク管理:** Google Tasksに登録したタスクは、後から手動で期限を設定したり、サブタスクを追加したりして、柔軟に管理できます。

## 機能

- Slackのメッセージメニュー（その他 > メッセージショートカット）から起動。
- 選択したメッセージのテキストと、元のSlackメッセージへのリンク（パーマリンク）を取得。
- 指定したGoogle Tasksのタスクリストに自動登録。
- 登録日（今日）を期日として自動設定。
- 外部iPaaS（Zapier等）を経由せずセキュアに通信。

## 前提条件

- Google アカウント（Google Workspace）
- Google Cloud プロジェクト
- Slack ワークスペースでのアプリ作成権限
- gcloud CLI

## ファイル構成

```
slack-to-gtask/
├── README.md              # このファイル（プロジェクト概要）
├── SPEC.md                # 詳細な技術仕様書
├── SETUP.md               # セットアップガイド
├── BACKLOG.md             # 機能追加・改善バックログ
├── functions/
│   ├── index.js           # Cloud Run functionメインコード
│   └── package.json       # Node.js依存パッケージ
├── assets/
│   └── app-icon.png       # Slackアプリアイコン
└── .gitignore             # Git除外設定
```

## システム構成

1. **Slack App (Interactivity):** ユーザーがメッセージショートカットを実行すると、Cloud Run functionのエンドポイントへペイロードをPOST送信します。
2. **Cloud Run function:** Slackからのリクエストを受信し、トークン認証・ユーザー認証を行います。
3. **Google Tasks API:** OAuth2リフレッシュトークンを使用して、指定したGoogleアカウントのタスクリストにタスクを作成します。

## 必要な環境変数

| 環境変数 | 説明 |
|:---|:---|
| `SLACK_VERIFICATION_TOKEN` | リクエスト検証用トークン |
| `ALLOWED_SLACK_USER_IDS` | 利用を許可するSlackメンバーID |
| `TASK_LIST_ID` | 登録先タスクリストID（デフォルト: `@default`） |
| `GOOGLE_CLIENT_ID` | OAuth 2.0クライアントID |
| `GOOGLE_CLIENT_SECRET` | OAuth 2.0クライアントシークレット |
| `GOOGLE_REFRESH_TOKEN` | OAuth 2.0リフレッシュトークン |

## クイックスタート

1. **GCPでOAuth認証情報を作成** - OAuth 2.0クライアントIDとリフレッシュトークンを取得
2. **環境変数を設定** - 各種トークン・IDを準備
3. **Cloud Run functionをデプロイ** - `gcloud functions deploy` でデプロイ
4. **Slack Appを設定** - Request URLにCloud Run functionのURLを設定
5. **動作確認** - Slackでメッセージショートカットを実行してGoogle Tasksに登録

詳しいセットアップ手順は **[SETUP.md](SETUP.md)** を参照してください。

## 使用方法

1. Slackでタスク化したいメッセージにカーソルを合わせる。
2. 右上の「︙（その他）」アイコンをクリック。
3. 「Google Tasksへ追加」を選択。
4. Google Tasksを開いて、タスクが追加されたことを確認する。

## トラブルシューティング

問題が発生した場合は **[SETUP.md](SETUP.md)** のトラブルシューティングセクションを参照してください。

## デバッグ

- GCPコンソール「Cloud Run functions」→「ログ」タブでログを確認
- `console.log()` / `console.error()` でログ出力

## ライセンス

このプロジェクトはオープンソースです。自由に使用・改変してください。
