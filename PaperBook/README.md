# 紙書 PaperBook（Android）

將 PDF 變成有紙質感嘅書頁，有揭頁效果、揀字翻譯／解釋，主畫面係木書櫃。

## 點樣 build
1. 安裝 Android Studio（Ladybug 2024.2 或之後嘅版本）
2. File → Open → 揀 `PaperBook` 呢個資料夾
3. 等 Gradle sync 完（第一次會下載依賴，要幾分鐘）
4. 插手機（開咗 USB 偵錯）或者開模擬器 → 撳 ▶ Run
   - 要 Android 10（API 29）或以上

## 功能
| 功能 | 做法 |
|---|---|
| 書櫃 | 木紋背板＋層板，封面係 PDF 第一頁，底部金色條係閱讀進度；長按本書可以移除 |
| 加書 | 右下角「加書」→ 揀 PDF（會複製一份入 app） |
| 紙質書頁 | 程式生成紙紋理、纖維、黃斑、邊緣暗角、書脊陰影；PDF 內容用「相乘」混合印落紙度，黑字變深啡墨色 |
| 揭頁 | 手指由右向左拖 = 下一頁，由左向右拖 = 上一頁；摺起嘅紙背會隱約透出反轉嘅字；撳左右兩邊亦可以揭 |
| 揀字 | 長按一個字（英文會揀成個字），唔好放手繼續拖可以揀長啲 |
| 翻譯／解釋 | 放手後彈出底部面板，可以切換「翻譯」同「解釋」，可以複製 |
| 工具列 | 撳中間顯示：返回、書名、頁數拉桿 |
| 閱讀模式 | 紙質（仿紙、揭頁動畫）／護眼（LCD 用：暖灰紙色、深灰字、冇動畫）／E Ink（墨水屏用：純黑白、每 8 頁全刷）；Boox 等墨水屏機自動揀 E Ink |
| 暖色／調暗 | 閱讀時撳中間，用拉桿加暖色減藍光，或者暗過系統最低亮度 |

## 翻譯／解釋嘅來源
- **冇設定 API key**：用 Google ML Kit 離線翻譯（中↔英）。第一次要上網下載約 30MB 語言包，中文輸出係**簡體**。冇「解釋」功能。
- **喺書櫃右上角 ⚙ 填 Claude API key**：翻譯會用繁體中文（香港用字），「解釋」會結合上下文講意思、詞性、音標同例句。
  - API key 喺 https://console.anthropic.com 申請，按用量收費
  - 預設模型 `claude-haiku-5-5`，可以喺設定改

## 程式結構
```
app/src/main/java/com/example/paperbook/
├── MainActivity.kt          書櫃 ↔ 閱讀器切換
├── PaperBookApp.kt          初始化 PdfBox
├── data/Library.kt          書櫃資料（library.json）、匯入、封面
├── pdf/PdfSession.kt        PdfRenderer 畫頁面；PdfBox 抽字同位置
├── pdf/PageText.kt          點擊位置 → 字、揀詞、砌返句子
├── lookup/LookupService.kt  ML Kit 翻譯 / Claude API
└── ui/
    ├── shelf/ShelfScreen.kt  書櫃
    ├── reader/ReaderScreen.kt 閱讀器、手勢
    ├── reader/PageFlip.kt    揭頁幾何（摺痕、鏡射、陰影）
    ├── reader/Paper.kt       紙張紋理同墨色
    └── reader/LookupSheet.kt 翻譯／解釋面板
```

## 已知限制
- 掃描版 PDF（成頁係相）冇文字層，揀唔到字；要加 OCR（例如 ML Kit Text Recognition）先得
- 有密碼嘅 PDF 未支援
- 單頁模式；直向手機最好睇
- API key 用普通 SharedPreferences 儲存
