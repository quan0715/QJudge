---
name: qjudge-ui-taste-review
description: Use when reviewing or designing how a QJudge@Edu screen looks — colour, type hierarchy, corners, spacing, grids, toolbars, status and emphasis — and when asked for a UI taste review or visual report of a page, component, PR or Figma frame.
---

# QJudge UI 品味 Review

只管「看起來對不對」。流程、資訊架構與文案是否必要，交給 `qjudge-ux-core-review`。兩份各自出 report，不要合併。

## 怎麼做

1. 實際看畫面：Storybook 或 `http://localhost:15273`（不要用 127.0.0.1，CSRF 會擋），淺色與深色都看，窄（≤1056px）、中、寬三種寬度。不能只看程式碼或 lint 結果下結論。
2. 逐條對照下面的規則。每條都要有證據：截圖位置、元素、量到的數值或 token。
3. 照文末格式出 report。沒有違規的規則不用列。

## 規則

### T1 色彩：品牌藍為主，語意色要節制
- 品牌藍 `--qj-brand`（深色模式 `#4589FF`）只用在品牌識別、主要操作和儀表板圖表主色；第二色 `--qj-teal`。
- 紅、綠、黃只代表語意（錯誤／0 分、正確／通過、需要注意）。不要拿來當重點色或數量色階。不要自創品牌紅。
- 例外：成績數字用 `--qj-ink` 紅筆色（`Numeral ink`），是刻意設計，學生「我的考試」和成績概覽要保留。
- 中性灰只給「沒有資料」：軌道、未開始、未作答。
- 寫顏色一律寫 token 名稱，不寫 hex。

### T2 色塊要少
- 每個階段儀表板最多一塊主視覺色。其餘重點靠位置和字級，不加底色（例如單一學生總分只用大數字）。

### T3 不用左側色條強調
- 不用 `border-left`、`box-shadow: inset Npx 0 0` 這類色條標示狀態、選取或區塊。狀態用 icon＋文字，區塊用淺底色，選取列用底色＋字重。1px 結構分隔線不算。

### T4 層級靠字級與留白，不靠卡片
- 不堆卡片、不做統計卡主導的版面、不用漸層光暈或毛玻璃。
- 大號細字表達數字與位置（如 `07 / 18`）；粗體只給小標籤與關鍵數字（`500`），內文 `400`。
- 選中狀態輕巧：淺底色＋字重或字色。

### T5 圓角與表面
- Edu 用 `--qj-radius-sm`（6px：按鈕、標籤）與 `--qj-radius-md`（10px：面板）。底色 `--qj-canvas`，內容在 `--qj-surface` 白色區塊，區段用分隔線。
- 監考視訊窗等視窗型內容另有設計，以該畫面規格為準。

### T6 貼邊工具列（flush toolbar）
- 頂列與面板清單：action 是和列等高（`--qj-bar`，40px）的方塊，間距 0、貼齊邊緣，組間用 1px 細線，選中用 `--qj-surface-selected` 底色，不用藍色。只有標題保留內距。用 kit `FlushToolbar`／`ToolbarSegment`／`ToolbarDivider`，面板、抽屜與對話框的頂列用 `PanelBar`，不另寫一次性樣式。
- 頁首主要動作仍用一般按鈕。

### T7 格狀間距一致
- 格子的水平與垂直 gap 相同；欄寬固定等寬，不隨螢幕撐開。多餘寬度交給一個空白填充欄。三種寬度都要量左右與上下 gap。

### T8 狀態與題型只有一套
- 狀態用 kit `StatusIndicator` 與 `data-status-tone`，題型用 `shared/ui/questionType`。細節與五種 tone 的語意見 `qjudge-ui-owner/references/ui-visual-restraint.md` §7；`lint-ui-primitives.js` 會在 CI 擋重做。Review 時檢查語意有沒有選對 tone。

## Report 格式

```
# UI 品味 Review：<畫面或 PR>
看過：<Storybook story／URL、淺色/深色、寬度>

| # | 規則 | 位置 | 現況（證據） | 建議 |
|---|------|------|--------------|------|

結論：<可以上／修完再上>，最該先修的一條：<#>
```
