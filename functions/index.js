const { google } = require('googleapis');

/**
 * Cloud Run function エントリーポイント
 * SlackのメッセージショートカットからPOSTされるリクエストを処理し、
 * Google Tasksにタスクを登録する
 */
exports.slackToGtask = async (req, res) => {
  console.log('[slackToGtask] リクエスト受信');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    // Slackはform-encodedで送信するためreq.body.payloadを使用
    const rawPayload = req.body?.payload;
    if (!rawPayload) {
      console.error('[slackToGtask] ペイロードが存在しません');
      return res.status(400).json({ error: 'Bad Request' });
    }

    const payload = JSON.parse(rawPayload);
    console.log('[slackToGtask] ペイロード:', JSON.stringify(payload, null, 2));

    // トークン検証
    if (!verifyToken(payload.token)) {
      console.error('[slackToGtask] トークン検証失敗');
      return res.status(401).json({ error: 'Unauthorized' });
    }
    console.log('[slackToGtask] トークン検証: OK');

    // ユーザー検証
    const userId = payload.user?.id || '';
    if (!verifyUser(userId)) {
      console.error('[slackToGtask] ユーザー検証失敗:', userId);
      return res.status(403).json({ error: 'Forbidden' });
    }
    console.log('[slackToGtask] ユーザー検証: OK');

    // メッセージ情報を抽出
    const messageText = payload.message?.text || '';
    const messageTs = payload.message?.ts || '';
    const channelId = payload.channel?.id || '';
    const teamId = payload.team?.id || '';
    console.log('[slackToGtask] メッセージテキスト:', messageText.substring(0, 50) + '...');

    // パーマリンクを生成
    const permalink = buildPermalink(teamId, channelId, messageTs);
    console.log('[slackToGtask] パーマリンク:', permalink);

    // Google Tasksにタスクを作成
    const title = buildTaskTitle(messageText);
    const notes = buildTaskNotes(messageText, permalink);
    const taskListId = process.env.TASK_LIST_ID || '@default';

    const task = await createTask(title, notes, taskListId);
    console.log('[slackToGtask] タスク作成完了:', task.id);

    return res.status(200).json({
      response_type: 'ephemeral',
      text: 'Google Tasksに追加しました ✅'
    });

  } catch (error) {
    console.error('[slackToGtask] エラー:', error.message);
    console.error('[slackToGtask] スタックトレース:', error.stack);

    return res.status(500).json({
      response_type: 'ephemeral',
      text: 'エラーが発生しました。管理者に連絡してください。'
    });
  }
};

/**
 * Slack Verification Tokenを検証
 */
function verifyToken(token) {
  const expectedToken = process.env.SLACK_VERIFICATION_TOKEN;
  if (!expectedToken) {
    console.error('[verifyToken] SLACK_VERIFICATION_TOKEN が設定されていません');
    return false;
  }
  return token === expectedToken;
}

/**
 * 許可されたSlackユーザーかを検証
 */
function verifyUser(userId) {
  const raw = process.env.ALLOWED_SLACK_USER_IDS || '';
  if (!raw) {
    console.error('[verifyUser] ALLOWED_SLACK_USER_IDS が設定されていません');
    return false;
  }
  const allowedUserIds = raw.split(',').map(id => id.trim());
  return allowedUserIds.includes(userId);
}

/**
 * Google Tasks API クライアントを生成（OAuth2リフレッシュトークンを使用）
 */
function getTasksClient() {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
  oauth2Client.setCredentials({
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN
  });
  return google.tasks({ version: 'v1', auth: oauth2Client });
}

/**
 * Google Tasksにタスクを作成
 */
async function createTask(title, notes, taskListId) {
  // 今日の日付を期日に設定（Google Tasks APIは日付のみ対応）
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const due = `${yyyy}-${mm}-${dd}T00:00:00.000Z`;

  const tasksClient = getTasksClient();
  const response = await tasksClient.tasks.insert({
    tasklist: taskListId,
    requestBody: {
      title,
      notes,
      status: 'needsAction',
      due
    }
  });

  console.log('[createTask] タスク作成:', response.data.title);
  return response.data;
}

/**
 * Slackメッセージのパーマリンクを生成
 */
function buildPermalink(teamId, channelId, messageTs) {
  const ts = messageTs.replace('.', '');
  return `https://slack.com/archives/${channelId}/p${ts}`;
}

/**
 * タスクタイトルを生成（メッセージテキストの先頭部分）
 */
function buildTaskTitle(text) {
  const maxLength = 100;
  let title = text.replace(/\n/g, ' ').trim();
  if (title.length > maxLength) {
    title = title.substring(0, maxLength) + '...';
  }
  if (!title) {
    title = 'Slackからのタスク';
  }
  return title;
}

/**
 * タスクのメモを生成（全文 + パーマリンク）
 */
function buildTaskNotes(text, permalink) {
  return [text, '', '🔗 ' + permalink].join('\n');
}
