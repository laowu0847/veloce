# Instagram 私訊廣告

1. 先在 Veloce 確認目標 Instagram 帳號可以收發私訊。在 Meta 確認廣告帳號使用 USD、具備投放資格，並確認 Facebook 粉絲專頁已連結至同一個 IG 專業帳號。
2. 從 Meta 取得有目標廣告帳號寫入權限的 Marketing API 權杖，包含 ads_management，且可讀取粉絲專頁連結的 Instagram 資產。把權杖貼到 Render Environment 的 META_ADS_ACCESS_TOKEN 並部署。請保留現有的 Instagram 私訊設定。
3. 用 Veloce 主帳戶開啟「Instagram 私訊廣告」，輸入廣告帳號與粉絲專頁的數字 ID，選 IG 帳號和投放國家，上傳 JPG 或 PNG，輸入文案、總預算及結束時間。這個表單適用一般類別廣告。
4. 點「送到 Meta 並保持暫停」。先在 Meta 廣告管理員核對素材、預算、目的地與識別編號，確認預覽能開啟 IG Direct。需要投放時，在 Veloce 確認啟用。平台的審核及投放資格仍由 Meta 決定。
5. 用另一個帳號從廣告進入 Instagram Direct 並送訊，在 Veloce 收件匣確認收到，再由承接人回覆。若送出結果待核對，先到 Meta 廣告管理員確認，避免重建同一支廣告。

[Meta Marketing API](https://developers.facebook.com/documentation/ads-commerce/marketing-api) · [Instagram Direct 廣告目的地](https://developers.facebook.com/docs/marketing-api/adset/destination_type)
