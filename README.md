# 下注五子棋（Point Gomoku）

《魔鬼的計謀3：Dead Again》第 13 集流放區最後對決「포인트 오목」嘅網頁版。
大螢幕（電腦／電視）顯示棋盤，兩位玩家用手機掃 QR code 入座、選位同秘密下注。

非官方 fan 作品，同 Netflix 或製作公司無關。

## 規則（照節目）

- 13×13 棋盤，要**剛好五子**連成一線先算贏（六子或以上唔計）。
- 每輪：選位者喺 90 秒內圈出三個連住（橫／直／斜）嘅空位 → 雙方 90 秒內秘密將點數分落三個位（每位最少 1 點）→ 每個位出價高者落子，**同分歸非選位者**。
- 每輪新收 10 點；冇用嘅點數**一半（向下取整）**帶落下輪。
- 雙方出價同剩餘點數喺對局期間唔公開，終局先喺覆盤表公開。
- 同一輪雙方同時成五：成五條數多者勝；條數相同 → 非選位者勝。
- 選位超時 → 自動揀左上角起第一組可用三連空位；下注超時 → 每位各 1 點。
- 盤上再冇三連空位 → 和局。
- 開局隨機分配黑白，黑方先選位。

## 架構

```
src/shared/rules.ts     規則核心（純 TypeScript，有單元測試）
src/shared/protocol.ts  WebSocket 訊息格式
src/worker/index.ts     Cloudflare Worker：/ws/:roomId 轉去對應房間，其他交俾靜態檔
src/worker/room.ts      Durable Object「荷官」：每間房一個，唯一知道雙方出價嘅地方
src/client/             React 前端：首頁、大螢幕、手機、覆盤
```

- 每條 `/r/房間代碼` 連結 = 一個獨立對局（一個 Durable Object）。
- 防作弊：手機只會收到自己嘅點數同出價，大螢幕只收到公開結果，所有判定喺 server 做。
- 計時用 Durable Object Alarm；WebSocket 用 Hibernation API，等候期間唔計運行時間。
- 完局（或無人使用）24 小時後自動刪除房間資料。

## 本機試玩

* 需要 Node.js 20 或以上。

```bash
npm install
npm run dev          # build 前端 + 開本機 server（http://localhost:8787）
```

`npm run dev` 會監聽 `0.0.0.0`，同一個 Wi-Fi 嘅手機可以用 `http://你部電腦嘅IP:8787` 加入（QR code 會自動用嗰個網址）。

改 UI 時想即時重載：開兩個 terminal，分別行 `npm run dev:server` 同 `npm run dev:ui`，然後開 Vite 顯示嘅網址（佢會將 `/ws` 轉去 8787）。

## 部署到 Cloudflare（免費 plan）

1. 註冊／登入 Cloudflare 帳號（免費 plan 已經夠用）。
2. 喺項目資料夾行：
   ```bash
   npx wrangler login
   npm run deploy
   ```
3. 完成後會顯示網址，例如 `https://gomoku.<你嘅subdomain>.workers.dev`。用電腦或電視開呢個網址，撳「開新局」就得。

想用自己嘅域名：Cloudflare dashboard → Workers & Pages → gomoku → Settings → Domains & Routes。

### 免費 plan 用量

Durable Objects 免費額度：每日 100,000 requests、13,000 GB-s、100,000 行寫入（UTC 零時重設）。
估計一局大約 30 輪、用約 100 個 requests，所以每日大約可以玩幾百局，朋友之間玩綽綽有餘。

## 測試

```bash
npm test                 # 規則單元測試（17 項）
npm run typecheck

# 端對端（先開 server）
npx wrangler dev                                   # terminal 1
npm run test:e2e                                   # terminal 2：機械人打完一局，檢查唔會洩露出價

# 超時測試（用 1.5 秒計時器、獨立儲存）
npx wrangler dev --port 8788 --var TIMER_MS:1500 --persist-to /tmp/pg-timeout
node test/e2e-timeout.mjs http://127.0.0.1:8788
```

`TIMER_MS` 只係測試用；正式部署唔好設定，預設就係節目嘅 90 秒。

