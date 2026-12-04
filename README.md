# my-todo

ビルド不要のシンプルな Todo アプリ(HTML/CSS/JS)。サインアップ/ログイン機能付きで、アカウントと Todo はブラウザの localStorage にのみ保存されます(パスワードは PBKDF2 でハッシュ化。サーバー認証ではないため学習・個人利用向け)。

## 起動

```powershell
python -m http.server 8000
```

http://localhost:8000 を開く。
