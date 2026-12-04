# my-todo

サインアップ/ログイン付きの Todo アプリ。Docker Compose で 3 つのコンテナを起動します。

| サービス | 内容 |
|---|---|
| `web` | nginx。フロントエンド(`web/`)を配信し、`/api` を `api` へプロキシ |
| `api` | Node.js + Express。認証(bcrypt + JWT の httpOnly Cookie)と Todo API |
| `db` | PostgreSQL 17(データは `db-data` ボリュームに永続化) |

## 起動

```powershell
Copy-Item .env.example .env   # 値(POSTGRES_PASSWORD, JWT_SECRET)を書き換える
docker compose up -d --build
```

http://localhost:8080 を開く。

停止は `docker compose down`(データは残る)。データごと消す場合は `docker compose down -v`。

## API

| メソッド | パス | 説明 |
|---|---|---|
| POST | `/api/signup` | 登録してログイン |
| POST | `/api/login` | ログイン |
| POST | `/api/logout` | ログアウト |
| GET | `/api/me` | ログイン中のユーザー |
| GET / POST | `/api/todos` | 一覧 / 追加 |
| PATCH / DELETE | `/api/todos/:id` | 完了切替 / 削除 |

## 本番利用時の注意

HTTPS で公開する場合は `.env` の `COOKIE_SECURE=true` にしてください。

## 仕様書

[docs/README.md](docs/README.md) を参照してください。
