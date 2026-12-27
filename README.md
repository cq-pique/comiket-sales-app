# 即売会レジ＆販売ペース管理 PWA（Cloudflare Workers 通知プロキシ同梱）

コミックマーケット等の同人誌即売会向けに、**iPad（横向き・机置きレジ運用）**での快適な1タップ会計・在庫管理・販売ペース可視化を行う完全オフライン対応 PWA と、Discord Webhook へ販売グラフ画像（PNG）付きで安全に通知を中継する Cloudflare Workers プロキシのモノレポです。

## 主な特徴

- **完全オフライン動作（PWA / Workbox Precache）**: HTML / JS / CSS / アイコンをすべてローカルバンドルし、外部 CDN に一切依存しません。機内モードや圏外でも起動・再読み込み・販売記録・Undo・グラフ描画・JSON エクスポートがすべて動作します。
- **端末内 IndexedDB 完結（Dexie.js）**: 商品・売上・プロキシ接続情報はアプリ本体にハードコードせず、すべて端末内の IndexedDB のみに保存します。
- **在庫整合性保証**: 残在庫は常に「初期在庫 − 累計販売数（単品販売＋セット割構成数合算）」で算出し、Undo や履歴の個別削除でも在庫ズレが起きません。
- **端点正規化ロジスティック曲線による予測ペース比較**: 開始時 `0円`・終了時 `M円` に厳密一致する S 字予測曲線と実績売上・損益分岐点ラインを Chart.js で比較表示します。
- **安全な Discord 定期通知（オフライン集約・リトライ対応）**:
  - オフスクリーン Canvas でライトテーマ（白背景）固定の高解像度 PNG グラフを生成して添付します。
  - 電波不良で複数時間未送信になっても、復帰時に最新状態の 1 回分のみを送信してスロットを消化します。
  - プロキシ側は定数時間トークン比較（`PROXY_AUTH_TOKEN`）＋固定 Webhook URL（`DISCORD_WEBHOOK_URL`）＋オリジン制限（`ALLOWED_ORIGIN`）で SSRF と不正利用を防止します。

## ディレクトリ構成

```text
.
├── package.json            # npm workspaces ルート
├── app/                    # フロントエンド PWA (Vite + React + TypeScript + Tailwind CSS)
│   ├── public/             # ローカル PWA アイコン (apple-touch-icon / 192 / 512 / svg)
│   └── src/
│       ├── db/             # Dexie.js IndexedDB スキーマ
│       ├── domain/         # 予測カーブ・在庫計算・通知スロット判定・バックアップ検証
│       ├── services/       # Chart.js PNG生成・Discord通知クライアント・Wake Lock
│       ├── hooks/          # リアクティブDB購読・通知スケジューラ・Wake Lockフック
│       ├── components/     # レジ・ダッシュボード・販売履歴・商品管理・設定画面
│       └── __tests__/      # Vitest 単体テスト
└── worker/                 # Cloudflare Workers 中継プロキシ (TypeScript)
    ├── wrangler.toml
    ├── .dev.vars.example
    └── src/
        ├── index.ts        # CORS・定数時間認証・multipart/form-data中継
        └── __tests__/      # Worker 単体テスト
```

---

## 1. ローカル開発・テスト手順

### 前提環境

- Node.js 20 以上（推奨: Node.js 22 / 24）
- npm 10 以上

### 依存パッケージのインストール

リポジトリ直下で一度だけ実行します。

```bash
npm install
```

### フロントエンド（PWA）のローカル起動

```bash
npm run dev:app
```

起動後、ブラウザで `http://localhost:5173` を開きます（同一 LAN 内の iPad からアクセスする場合はコンソールに表示される Network URL を開きます）。

### 中継プロキシ（Cloudflare Workers）のローカル起動

1. シークレット用サンプルファイルをコピーして `.dev.vars` を作成します（`.dev.vars` は `.gitignore` 対象です）。

```bash
cp worker/.dev.vars.example worker/.dev.vars
```

2. `worker/.dev.vars` を開き、実際の Discord Webhook URL と任意の認証トークンを記入します。

```dotenv
DISCORD_WEBHOOK_URL="https://discord.com/api/webhooks/xxxxxxxxxxxxxxxxxx/yyyyyyyyyyyyyyyyyyyy"
PROXY_AUTH_TOKEN="local-dev-secret-token"
```

3. ローカル Worker を起動します（既定ポート: `http://localhost:8787`）。

```bash
npm run dev:worker
```

4. PWA の「設定・データ」画面で中継プロキシ URL に `http://localhost:8787`、認証トークンに `.dev.vars` の `PROXY_AUTH_TOKEN` を入力し、「今すぐ手動で通知する」で動作確認できます。

### テスト・型チェック・ビルドの実行

リポジトリ直下からフロントエンドと Worker 双方を一括検証できます。

```bash
# TypeScript 型チェック（app + worker）
npm run typecheck

# Vitest 単体テスト（app + worker）
npm run test

# プロダクションビルド（app PWA + worker dry-run 検証）
npm run build
```

個別に実行する場合：

```bash
npm --workspace=app run test
npm --workspace=worker run test
```

---

## 2. Cloudflare Workers 中継プロキシのデプロイ＆認証設定手順

### 2.1 Discord Webhook URL の取得

1. Discord の通知先チャンネル設定 → **連携サービス** → **ウェブフック** → **新しいウェブフック** を作成。
2. **ウェブフック URL をコピー** します（`https://discord.com/api/webhooks/...`）。

### 2.2 認証用ランダムトークンの生成

プロキシの不正利用を防ぐ共有シークレット（`PROXY_AUTH_TOKEN`）を生成します。

```bash
# macOS / Linux（64文字の暗号学的ランダム文字列を生成）
openssl rand -hex 32
```

生成された文字列は後ほど `wrangler secret put` と iPad 側の PWA 設定画面の両方に入力するため、安全な場所に一時メモしてください。

### 2.3 `ALLOWED_ORIGIN` の設定

`worker/wrangler.toml` を開き、`ALLOWED_ORIGIN` を PWA の公開先オリジン（末尾スラッシュなし）に書き換えます。

```toml
[vars]
# Cloudflare Pages の例
ALLOWED_ORIGIN = "https://your-project.pages.dev"

# GitHub Pages の例（パス部分 "/repo-name" は含めずオリジンのみ指定します）
# ALLOWED_ORIGIN = "https://your-username.github.io"

# 複数オリジンを許可したい場合はカンマ区切り
# ALLOWED_ORIGIN = "https://your-project.pages.dev,http://localhost:5173"
```

### 2.4 Wrangler ログインとデプロイ

```bash
cd worker

# Cloudflare アカウントへログイン（ブラウザが開きます）
npx wrangler login

# Worker をデプロイ
npx wrangler deploy
```

デプロイ完了時に表示されるエンドポイント URL（例: `https://comiket-sales-discord-proxy.<your-subdomain>.workers.dev`）を控えます。

### 2.5 シークレット環境変数の登録

`wrangler.toml` には秘密情報を書かず、必ず `wrangler secret put` で Cloudflare 側の暗号化シークレットとして登録します。

```bash
# Discord Webhook URL を登録（プロンプトに URL を貼り付けて Enter）
npx wrangler secret put DISCORD_WEBHOOK_URL

# 2.2 で生成した認証トークンを登録（プロンプトにトークンを貼り付けて Enter）
npx wrangler secret put PROXY_AUTH_TOKEN
```

### 2.6 `curl` による動作確認

#### 1) 認証なしリクエストが `401 Unauthorized` で拒否されることを確認

```bash
curl -i -X POST "https://comiket-sales-discord-proxy.<your-subdomain>.workers.dev" \
  -F 'payload_json={"content":"unauthorized test"}'
```

`HTTP/2 401` が返れば認証ガードが正常に機能しています。

#### 2) 正しい認証トークンで Discord へテスト通知が届くことを確認

```bash
# テスト用に小さなダミーPNG画像を作成（1x1透明PNG）
printf '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82' > /tmp/test.png

# 認証ヘッダ付きで multipart/form-data を送信
curl -i -X POST "https://comiket-sales-discord-proxy.<your-subdomain>.workers.dev" \
  -H "X-Proxy-Auth: <あなたのPROXY_AUTH_TOKEN>" \
  -H "Origin: https://your-project.pages.dev" \
  -F 'payload_json={"content":"プロキシ疎通テスト成功！"}' \
  -F 'files[0]=@/tmp/test.png;type=image/png;filename=sales-pace.png'

rm -f /tmp/test.png
```

`HTTP/2 200`（または `204`）が返り、Discord チャンネルにメッセージと画像が届けばプロキシ設定は完了です。

---

## 3. フロントエンド（PWA）の静的ホスティング手順

PWA の Service Worker や Screen Wake Lock API は **HTTPS 環境**が必須です。

### 3.1 Cloudflare Pages へのデプロイ（推奨）

Cloudflare Pages はルートパス `/` で配信でき、カスタム設定が少なく最もおすすめです。

#### 方法 A: Git 連携（自動デプロイ）

1. 本リポジトリを GitHub 等へプッシュします。
2. Cloudflare ダッシュボード → **Workers & Pages** → **作成** → **Pages** → **Git に接続**。
3. リポジトリを選択し、ビルド設定を以下のように入力します：
   - **ルートディレクトリ**: （空欄のまま、またはリポジトリルート）
   - **ビルドコマンド**: `npm ci && npm run build:app`
   - **ビルド出力ディレクトリ**: `app/dist`
   - **環境変数**: `NODE_VERSION` = `22`（任意）
4. **保存してデプロイ** を実行します。
5. 発行された `https://<project>.pages.dev` を `worker/wrangler.toml` の `ALLOWED_ORIGIN` に設定し、Worker を再デプロイ（`cd worker && npx wrangler deploy`）します。

#### 方法 B: Wrangler CLI から直接アップロード

```bash
npm run build:app
npx wrangler pages deploy app/dist --project-name=comiket-sales-pwa
```

### 3.2 GitHub Pages へのデプロイ（`base` パス設定の注意点）

GitHub Pages で `https://<username>.github.io/<repo-name>/` のように**サブパス配信**する場合は、ビルド時に必ず `VITE_BASE_PATH` を指定してください。

```bash
# 例: リポジトリ名が comiket-sales-app の場合（前後のスラッシュを含める）
VITE_BASE_PATH=/comiket-sales-app/ npm run build:app
```

> **注意点**:
> - `VITE_BASE_PATH` を指定せずにサブパスへ配置すると、JS/CSS や Service Worker・PWA マニフェストのパスが `/assets/...` を参照して 404 になり、オフライン起動できなくなります。
> - `worker/wrangler.toml` の `ALLOWED_ORIGIN` にはパスを含めず、オリジン部分のみ（`https://<username>.github.io`）を指定してください。
> - GitHub Actions で自動デプロイする場合は、`VITE_BASE_PATH: /${{ github.event.repository.name }}/` を環境変数に渡して `npm run build:app` を実行し、`app/dist` を `actions/upload-pages-artifact` + `actions/deploy-pages` で公開します。

---

## 4. iPadOS Safari での「ホーム画面に追加」と当日運用ガイド

### 4.1 ホーム画面に追加する手順

1. iPad の **Safari**（Chrome 等ではなく必ず標準の Safari を使用）で、公開した PWA の URL を開きます。
2. 画面右上の **共有ボタン**（四角から上向き矢印が出たアイコン）をタップします。
3. メニューを下にスクロールし、**「ホーム画面に追加」** をタップします。
4. 名前（例：`即売会レジ`）を確認し、右上の **「追加」** をタップします。
5. ホーム画面に追加されたアイコンをタップしてアプリを起動します（アドレスバーのないフルスクリーン PWA として起動します）。

### 4.2 重要注意事項（データ消失防止・iPadOS 仕様）

> **⚠️ 必ずお読みください（ITP 7日間データ消去対策）**
>
> - iPadOS の **通常の Safari タブ** のまま使用すると、7日間操作しなかった場合に Safari の ITP（Intelligent Tracking Prevention）仕様により IndexedDB データが自動消去される対象となります。
> - また、**通常の Safari タブ** と **「ホーム画面に追加」した PWA アイコン** では、**保存される IndexedDB のデータ領域が完全に別々**になります（Safari タブで登録した商品は、ホーム画面の PWA アイコンから起動しても引き継がれません）。
> - そのため、**事前の商品登録・設定作業の段階から必ず「ホーム画面に追加したアイコン」からアプリを起動**して作業を行ってください。

### 4.3 イベント当日までの運用チェックリスト

#### 事前準備（前日まで）
- [ ] **ホーム画面の PWA アイコン**から起動していることを確認する
- [ ] 「設定・データ」画面でイベント名・開始/終了日時・損益分岐点・予測最大値 `M`・グラフ Y 軸上限・カーブ調整（`t0`, `k`）を設定・保存する
- [ ] 「商品・セット」画面で全単品商品（価格・初期在庫・識別カラー）とセット割を登録し、レジ画面でボタン配置と表示崩れがないか確認する
- [ ] 「設定・データ」画面で中継プロキシ URL・認証トークン・通知間隔（初期 60 分）を保存し、**「今すぐ手動で通知する」** で Discord に在庫・回収率・白背景グラフ PNG が届くことを確認する
- [ ] **オフライン起動テスト**: iPad を **機内モード** にし、PWA を一度アプリスイッチャーから完全終了 → 再起動しても白画面にならず立ち上がり、テスト販売・Undo・グラフ表示が動作することを確認する（テスト販売分は履歴から削除または Undo しておく）
- [ ] 念のため事前設定完了時点で **JSON エクスポート** を行い、iCloud Drive / ファイルアプリ等にバックアップを保存しておく

#### イベント当日（開場前〜閉会後）
- [ ] 開場前にヘッダー右上の **「画面常時オン」トグルを ON** にする（緑色に点灯し、レジ待機中の画面消灯を防止します。他アプリへ切り替えて戻った際も自動で再取得されます）
- [ ] モバイルバッテリー・給電ケーブルを接続し、横向きスタンド等で机置きレジ環境を整える
- [ ] 会場で電波が悪くてもそのまま 1 タップ会計を継続する（通知は非同期で保留され、電波復帰時に最新 1 回分のみ自動送信されます）
- [ ] 閉会後、「設定・データ」画面から **JSON エクスポート** で当日の全販売記録を保存する（プロキシ URL・認証トークンは自動的に除外されます）
- [ ] 次回イベント用にデータを初期化したい場合は、バックアップ保存を確認したうえで「データを初期化する」から 2 段階ロック（`RESET` 入力）で初期化する（プロキシ設定を引き継ぐ場合はチェックボックスを OFF のまま実行）
