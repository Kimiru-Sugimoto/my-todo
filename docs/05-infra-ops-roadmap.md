# 05. インフラ・運用・今後の課題

## 1. 構成(Docker Compose)✅

| サービス | イメージ | 役割 | 公開 |
|---|---|---|---|
| `web` | nginx(`web/Dockerfile`) | 静的ファイルを配信し、`/api/` を `api:3000` へ転送 | ホストの `WEB_PORT`(既定 8080)→ コンテナ 80 |
| `api` | Node.js 22(`api/Dockerfile`) | Express による API。非 root(`node`)で実行 | 外部公開しない(web 経由のみ) |
| `db` | PostgreSQL 17 | データ保存。ボリューム `db-data` に永続化 | 外部公開しない |

- 起動順: `db`(healthcheck が通る)→ `api` → `web`
- `api` は起動時にテーブルを作成し、DB に接続できるまで最大30秒リトライする

## 2. 環境変数(`.env`)

| 変数 | 必須 | 既定 | 説明 |
|---|---|---|---|
| `POSTGRES_PASSWORD` | 必須 | なし | DB のパスワード |
| `JWT_SECRET` | 必須 | なし | JWT の署名鍵。長いランダム文字列にする |
| `COOKIE_SECURE` | 任意 | `false` | HTTPS で公開する場合のみ `true` |
| `WEB_PORT` | 任意 | `8080` | ホスト側の公開ポート |

`.env` は Git に含めない。雛形は `.env.example`。必須の変数が未設定なら `docker compose` がエラーで止まる。

## 3. 起動・停止・データ

| 操作 | コマンド |
|---|---|
| 起動(再ビルド込み) | `docker compose up -d --build` |
| 停止(データは残る) | `docker compose down` |
| データごと削除 | `docker compose down -v` |
| ログ確認 | `docker compose logs -f api` |

## 4. バックアップ・復元(運用方針)

個人用のため自動バックアップは持たない。必要なときに手動で取る。

```powershell
docker compose exec -T db pg_dump -U todo todo > backup.sql
Get-Content backup.sql | docker compose exec -T db psql -U todo -d todo
```

## 5. 非機能要件(目安)

| 項目 | 目標 |
|---|---|
| 同時利用 | 数名程度 |
| データ量 | 1ユーザーあたり数千件まで一覧を全件取得しても支障がない |
| 応答 | ローカルで一覧取得 200ms 以内 |
| 可用性 | 求めない(`restart: unless-stopped` による自動再起動のみ) |

## 6. 開発・品質

- 現状、自動テストと CI はない 🔲
- 変更は feature ブランチで行い、PR を経て `main` に取り込む

## 7. 実装ロードマップ(この仕様への追従順)

優先度の高い順。各項目は独立した PR にする。

1. DB 列の追加(`due_date`、`priority`、`tags`)と Todo API の拡張、本文の編集
2. UI の拡張(期限日・優先度・タグの入力と表示、行内編集、絞り込み)
3. ログイン試行制限(`failed_logins`、`locked_until`、429)
4. `token_version` の導入、パスワード変更、アカウント削除、アカウント設定画面
5. 自動テスト(API の結合テスト)と CI(GitHub Actions)の導入

## 8. 未決事項

- 並び順・絞り込みの仕様は仮置き(`docs/README.md` を参照)
- 自動テストの方針(どの範囲までテストするか)
- 将来公開する場合の HTTPS 終端(リバースプロキシ)と IP 単位のレート制限
