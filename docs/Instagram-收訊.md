# Instagram 首次收訊測試

首次收到符合設定的真實私訊後，Veloce 會新增該 Instagram 帳戶與對話，由主帳戶承接。主帳戶可再分配給子帳戶。手動文字回覆可以額外啟用，舊訊息匯入與 OAuth 尚未接通。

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

## 啟用手動回覆

1. 在 Render 同一個服務的 Environment 新增 `IG_SEND_ACCESS_TOKEN`，值為 Meta 的 Unified Login「產生存取權杖」中為同一個 Instagram 帳號產生、具訊息權限的權杖。
2. 推送新版後在 Render 選擇重新建置並部署，等新提交變成 Live。
3. 確認測試者從另一個 IG 帳號送來的新私訊位於最近 24 小時內。在 Veloce 以帳號的承接人登入，輸入回覆並送出，再到對方的 Instagram 確認有收到。

本版本採 24 小時一般回覆視窗，單則最多 1,000 個字元。發送逾時或結果不明時，請從官方收件匣確認後再手動解除鎖定。Veloce 不會自動重送。撤下 `IG_SEND_ACCESS_TOKEN` 並重新部署，可以回到僅收訊模式。

[Meta Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login) · [Meta 回覆視窗](https://developers.facebook.com/docs/messenger-platform/send-messages/)
