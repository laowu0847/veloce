# Instagram 首次收訊測試

這一版接收 Meta 的 Instagram Webhook。首次收到符合設定的真實私訊後，Veloce 會新增該 Instagram 帳戶與對話，由主帳戶承接。主帳戶可再分配給子帳戶。Veloce 內回覆、舊訊息匯入和 OAuth 尚未接通，可從「開啟官方收件匣」回覆。

## Render 準備

在 Render 的 veloce-inbox 服務 → Environment 新增以下變數。只在 Render 與 Meta 的設定介面輸入秘密。

| 名稱 | 值 |
| --- | --- |
| IG_WEBHOOK_ACCOUNT_ID | Meta 的「產生存取權杖」區顯示的 Instagram 帳號數字 ID |
| IG_WEBHOOK_USERNAME | 被授權的 Instagram 使用者名稱，可省略 @ |
| IG_WEBHOOK_APP_SECRET | Veloce 的 Meta App Secret，用於驗證 Meta 簽名 |
| IG_WEBHOOK_VERIFY_TOKEN | 自訂至少 24 字元的隨機字串，稍後在 Meta Webhook 驗證欄填相同值 |

可在本機執行 `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"` 產生驗證字串。這一階段的 Veloce 端點不需要 Instagram Access Token，請保留供後續平台授權或回覆測試。

推送更新後，在 Render 手動部署最新提交。

## Meta 設定

1. 在 Veloce App → Instagram 使用案例 → Unified login → 設定 Webhooks，回呼網址填 `https://veloce-inbox.onrender.com/webhooks/instagram`。
2. 驗證權杖填和 Render 的 IG_WEBHOOK_VERIFY_TOKEN 相同的值。點「驗證並儲存」。
3. 訂閱 Instagram 的 `messages` 欄位。若新增的 Instagram 帳號旁有帳號層級的 Webhook 訂閱開關，一併開啟。
4. 用另一個 Instagram 帳號向測試用專業帳號發一則文字私訊，再到 Veloce 的收件匣確認是否出現。Meta 的範例事件可能不會使用你設定的數字 ID，Veloce 只保留目標帳號實際收到的訊息。

[Meta Webhook 驗證與簽章](https://developers.facebook.com/docs/graph-api/webhooks/getting-started) · [Instagram Webhook 欄位](https://developers.facebook.com/docs/graph-api/webhooks/reference/instagram/)
