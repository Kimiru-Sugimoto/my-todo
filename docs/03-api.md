# 03. API 仕様

- ベース: `/api`(web コンテナの nginx から api コンテナへ転送)
- 形式: リクエスト・レスポンスとも JSON(204 は本文なし)
- 認証: ログイン成功時にセットされる httpOnly Cookie `token`。認証が必要な API で無効なら 401
- エラー形式: `{ "error": "<日本語のメッセージ>" }`

## 共通ステータス

| コード | 意味 |
|---|---|
| 400 | 入力が不正 |
| 401 | 未ログイン、またはログインが無効 |
| 404 | 対象がない、または他ユーザーのデータ |
| 409 | 競合(ユーザー名の重複) |
| 429 | ログイン試行が多すぎる(`Retry-After` ヘッダに待ち秒数) |
| 500 | サーバーエラー |

## 認証

### POST `/api/signup` ✅
登録してそのままログインする。

- 入力: `{ "username": string, "password": string }`
- 成功: 201 `{ "user": { "name": string } }`(Cookie をセット)
- 失敗: 400(入力ルール違反)、409(ユーザー名が重複。大文字小文字は区別しない)

### POST `/api/login` ✅(ロックは 🔲)
- 入力: `{ "username": string, "password": string }`
- 成功: 200 `{ "user": { "name": string } }`
- 失敗: 401(ユーザー名またはパスワードの誤り。どちらが誤りかは区別しない)
- ロック中: 429。**正しいパスワードでもロック中は 429**。存在しないユーザー名では 429 にならず、通常どおり 401

### POST `/api/logout` ✅
- 成功: 204(Cookie を削除)。未ログインでも 204

### GET `/api/me` ✅
- 成功: 200 `{ "user": { "name": string } }`
- 失敗: 401

### POST `/api/me/password` 🔲
- 入力: `{ "currentPassword": string, "newPassword": string }`
- 成功: 204。他の端末のログインを無効化し、この端末には新しい Cookie を発行する
- 失敗: 400(新パスワードがルール違反)、401(未ログイン、または現在のパスワードが誤り)

### DELETE `/api/me` 🔲
- 入力: `{ "password": string }`
- 成功: 204。ユーザーと全ての Todo を削除し、Cookie を削除する
- 失敗: 401(未ログイン、またはパスワードが誤り)

## Todo

Todo オブジェクト:

```json
{
  "id": 1,
  "title": "牛乳を買う",
  "status": "todo",
  "dueDate": "2026-12-10"
}
```

| フィールド | 型 | 説明 |
|---|---|---|
| `id` | number | Todo の ID |
| `title` | string | 必須。前後の空白を除いて1〜200文字 |
| `status` | `"todo"` \| `"doing"` \| `"done"` | 未着手 / 進行中 / 完了。新規は `todo` |
| `dueDate` | string \| null | 任意。`YYYY-MM-DD`(実在する日付)。なしは null |

優先度とタグは今後追加する 🔲。

### GET `/api/todos` ✅
**自分の Todo だけ**を返す。**登録が新しい順**(`id` の降順)。状態ごとのグループ分けはクライアントが行い、各グループ内でもこの順を保つ。

- 成功: 200 Todo の配列
- クエリパラメーターは持たない

### POST `/api/todos` ✅
- 入力: `{ "title": string, "dueDate"?: string | null }`
- `status` は指定できない。必ず `todo` で作成される
- 成功: 201 作成した Todo
- 失敗: 400(タイトルが空・長すぎる、期限の形式が不正)

### PATCH `/api/todos/:id` ✅
指定したフィールドだけを更新する(部分更新)。

- 入力: `title` / `status` / `dueDate` のうち1つ以上。`dueDate` に `null` を渡すと期限を消す
- 成功: 200 更新後の Todo
- 失敗: 400(不正な値、または更新項目なし)、404(存在しない、または他ユーザーの Todo)

### DELETE `/api/todos/:id` ✅
- 成功: 204
- 失敗: 404(他ユーザーの Todo も 404)

## その他

### GET `/api/health` ✅
- 成功: 200 `{ "ok": true }`
