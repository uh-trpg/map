# 權限保護（Discord 身分驗證）

架好之後，用你這個 Firebase 的房間會變成：

- 拿到邀請連結、沒認領的人：只能看。
- 認領（或被 GM 分配）棋子的玩家：只能動自己的棋子；戰鬥時可以對別人造成傷害、施放效果，也能放範圍、箭頭。
  - 用 Discord 登入的人：換裝置用同一個 Discord 登入，自動認得角色；角色庫跨 GM 共用。
  - 沒有 Discord（或 Discord 沒驗證 email／手機）的人：自動用「這台裝置」當身分，一樣能認領、操作；換裝置要請 GM 轉交，角色庫只存在這台裝置。
- GM：輸入 GM 密碼進入。用 Discord 登入的 GM 換裝置會自動認成 GM。
- GM 密碼的雜湊值玩家讀不到。地圖設定、樓層、規則版本、存檔、音樂、刪除房間，只有 GM 能改。

舊房間在 GM 第一次用密碼登入時會自動升級，升級前維持原本的開放狀態。

## 一、Firebase

0. 左側「建構」→「Authentication」→「開始使用」→「登入方式」分頁 →「新增供應商」→ 選「匿名」→ 啟用 → 儲存。
1. Firebase 後台 → 齒輪「專案設定」→「服務帳戶」→「產生新的私密金鑰」，下載一個 JSON 檔。
2. 這個檔案等於資料庫的萬用鑰匙：不要上傳到 GitHub，也不要傳給別人。等一下貼進 Cloudflare 之後就可以刪掉。
3. 同一頁的「一般」分頁：如果還沒有網頁應用程式，就按「</>」新增一個，名稱隨意。複製 `apiKey`（AIza 開頭），等一下要用。

## 二、Cloudflare：建立 Worker

1. 到 Cloudflare 註冊免費帳號 → 左側「Workers 和 Pages」→「建立」→「建立 Worker」，取個名字，例如 `trpg-auth` → 部署。
2. 按「編輯程式碼」，把 `worker.js` 的內容整個貼上，取代原本的程式 → 部署。
3. 回到這個 Worker →「設定」→「變數和機密」，新增以下四個：

| 名稱 | 類型 | 值 |
|---|---|---|
| `FIREBASE_CLIENT_EMAIL` | 機密 | JSON 裡的 `client_email` |
| `FIREBASE_PRIVATE_KEY` | 機密 | JSON 裡的 `private_key`，整段貼上（含 BEGIN/END） |
| `DISCORD_CLIENT_ID` | 文字 | `1582648638696456244`（網站的 Discord 應用程式，公開的） |
| `ALLOWED_ORIGINS` | 文字 | `https://uh-trpg.github.io` |

4. 記下 Worker 網址，例如 `https://trpg-auth.xxx.workers.dev`。

## 三、把設定交給網站

有兩種做法，擇一即可：

- **寫進網站（主站）：** 在 `index.html` 的 `SECURE_SITE` 填入資料庫網址、apiKey 和 Worker 網址。這個資料庫同時是所有人的角色庫。
- **不改網站（適合其他 GM）：** 首頁「我是 GM，要連接自己的 Firebase 資料庫」→ 展開「進階：權限保護」，填 API 金鑰和 Worker 網址。邀請連結會自動帶給玩家。

## 四、換上資料庫規則（最後才做）

先確認 GM 能用 Discord 登入、輸入密碼進房，再到 Realtime Database →「規則」，貼上 `database.rules.json` 的內容並發布。

注意：換上這份規則後，角色庫只有用 Discord 登入的人才能讀寫。

## 給其他 GM

其他 GM 照上面一到四步，架自己的 Worker、用自己的 Firebase 即可；不架也能用，只是房間沒有權限保護。玩家的角色庫一律存在主站的資料庫，不佔你的額度。`DISCORD_CLIENT_ID` 填一樣的值，玩家在你們之間的身分就是同一個 Discord 帳號。
