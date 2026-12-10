# Veloce 在 Render 與 Neon 設定試用環境

Render 執行網站和 Node 服務。Neon PostgreSQL 保存成員、邀請、社群帳號、承接人以及對話。目前以單一工作區、單一 Render 執行個體運行。重新部署或休眠喚醒後，資料從 Neon 載入，使用者會重新登入。

## 準備部署

1. 在 [Neon Console](https://console.neon.tech/) 建立 Free 專案。使用 Connect 面板複製含 SSL 的 PostgreSQL 連線字串。將字串只貼進 Render 的 `DATABASE_URL` 秘密設定，或保留在本機的私有環境檔供匯入使用。
2. 把此專案的原始碼放進你能授權 Render 讀取的程式碼倉庫。保持 `render.yaml` 在倉庫根目錄。不要上傳 `.env`、`.local`、備份或其他秘密。
3. 從 [Render Dashboard](https://dashboard.render.com/) 建立 Blueprint，連到該倉庫，確認 `veloce-inbox` 的方案是 Free，並填入 `DATABASE_URL`。配置會產生首次註冊用的 `SITE_SETUP_KEY`，部署後可在服務的 Environment 頁查看。
4. 從 Render 開啟分配到的 `https://…onrender.com` 網址。全新工作區在「註冊主帳戶」貼上啟用碼，註冊後可建立子帳戶的邀請。沿用既有本機帳戶時，先依下方步驟把本機工作區匯入全新資料庫。
5. 如需桌面下載，在 Windows 執行 `./windows/build-launcher.ps1 -WebsiteUrl 'https://你的服務.onrender.com/login'`，將 `public/downloads` 裡新建的 EXE 和 `desktop.origin` 一起提交，再於 Render 手動部署。網站會檢查下載版的網址是否與網站相同。

[Render Blueprint 設定](https://render.com/docs/blueprint-spec) · [Render 免費方案](https://render.com/docs/free) · [Neon 驅動程式](https://neon.com/docs/serverless/serverless-driver)

## 搬移本機工作區

此步驟選用。先停止使用本機工作區的寫入，再備份 `.local/workspace.json`。請使用專門為 Veloce 建立的 Neon 專案。登入密碼的雜湊也會一起移轉。

```powershell
npm install --omit=dev
node --env-file=.env.neon ops/neon-workspace.mjs import .local/workspace.json
```

在本機的 `.env.neon` 設定 `DATABASE_URL`。匯入只會寫入全新且沒有成員、帳號、對話的工作區。匯出可用 `node --env-file=.env.neon ops/neon-workspace.mjs export <新檔案路徑>`，腳本會拒絕覆寫既有檔案。

## 試用驗收

- 確認 Render 服務回傳 `/healthz`，首頁與登入頁可開啟。
- 分別登入主帳戶與子帳戶，確認子帳戶只能看到分配給自己的社群帳號。
- 手動重新部署後重新登入，檢查成員及對話仍存在。測試期間使用展示帳號。
- 免費 Render 在閒置後會休眠，第一次連線可能較慢。Neon 也有免費用量限制。API 或背景工作無法在主機休眠期間持續運行。

## 啟用 Instagram 私訊翻譯

1. 在 Google Cloud 專案啟用 Cloud Translation API，建立服務帳戶並授予 Cloud Translation API User 角色。下載該服務帳戶的 JSON 金鑰。[Google Cloud 翻譯權限](https://docs.cloud.google.com/translate/docs/access-control)
2. 到 Render 的 `veloce-inbox → Environment`，新增 `GOOGLE_CLOUD_PROJECT`（Google Cloud 專案 ID）及 `GOOGLE_TRANSLATION_SERVICE_ACCOUNT_JSON`（完整 JSON 內容）。將 `TRANSLATION_APPROVED` 設為 `1` 後儲存並部署。JSON 只需儲存在 Render 的環境變數中。
3. 在 Veloce 的「設定 → 訊息翻譯」選擇目標語言。新收到的 Instagram 文字私訊及已送出的文字回覆會自動翻譯。已存在的訊息可點訊息下方的「翻譯」。啟用後，待翻譯的訊息文字會送交 Google Cloud。

## 免綁卡的瀏覽器翻譯

用支援內建翻譯的電腦版 Chrome 開啟收件匣，在 Instagram 對話上方按「啟用自動翻譯」。語言包下載完成後，開啟對話會自動翻譯新舊私訊及已送出的回覆。遇到新的來源語言時，依提示下載對應語言包。目標語言可在「設定 → 訊息翻譯」調整。

這個模式在使用者的瀏覽器產生譯文，無須在 Render 設定 Google Cloud 憑證。若已啟用 Cloud Translation，Veloce 會繼續使用原本的雲端服務。

Windows 使用者可從 Veloce 首頁下載桌面啟動器。它會優先以 Chrome 開啟 Veloce 獨立視窗，其次使用 Edge。桌面啟動器和網站使用同一個線上工作區。

