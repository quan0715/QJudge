---
name: qjudge-ui-owner
description: Use when implementing or reviewing QJudge frontend UI — the Edu kit (`shared/ui/kit`, `--qj-*` / `--ex-*` tokens), remaining Carbon React screens, styling, layout, overflow, mobile actions, Storybook, or accessibility.
---

# QJudge UI Owner

## Repository scope

官網 UI、主題、影片與 landing 翻譯在 PopcornT/qjudge-website 維護。此 repo 保留登入／主系統 UI 與其共用資產；官網副本不與此處 shared 元件自動同步。See `docs/website-migration.md` at the repository root.

## 兩套元件層並存

| 畫面 | 元件層 | Tokens |
| --- | --- | --- |
| Edu 老師端：教室、考試工作區（`features/classroom`、`features/contest/screens/exam`）與遷移後的畫面 | `@/shared/ui/kit`（自建元件，需要時以 Radix 打底） | `--qj-*`（`shared/ui/kit/tokens.scss`） |
| 學生作答端（`ExamShell`） | 作答殼層與 kit | `--ex-*`（`shared/layout/ExamShell.module.scss`） |
| 其他尚未遷移的畫面（auth、admin、chatbot、problems、多數 `shared/`） | Carbon React | Carbon tokens（`--cds-*`、`@carbon/layout`、`@carbon/type`） |

- Carbon 正在逐步移除。新的 Edu 畫面先用 kit；kit 沒有的元件才用 Carbon，並放在已套用 `qj-carbon-remap` 的範圍內（例如 `AppShell`），讓它吃 QJ 色票。
- kit 缺少重複需要的元件時，補進 kit，不要在 feature 裡另做一份。
- 修改尚未遷移的 Carbon 畫面時，沿用 Carbon 規則；不要為了小修改順手混入 kit。
- Carbon icons（`@carbon/icons-react`）兩邊都可使用。

## Quick start
- 先判斷畫面屬於哪一層，再讀對應規則：kit 讀 `references/kit-policy.md`，Carbon 讀 `references/carbon-policy.md`。
- 所有畫面都讀 `references/ui-visual-restraint.md`；狀態與題型一律依該檔 §7。
- 捲動、裁切、split pane、viewport 跳動：`references/overflow-layout-playbook.md`。
- 手機版主要動作（底部按鈕列、浮動按鈕）：`references/mobile-actions.md`。
- Carbon component、icon、Charts 或 Labs API 不確定時，套用 `carbon-builder` 的 MCP 流程；QJudge 規則仍以本 skill 為準。
- 共用元件變更若適合獨立展示，更新 colocated stories：`references/storybook.md`。
- API 有疑問時，先查已安裝版本的型別與原始碼。MCP 不可用時，有本地依據就不應卡住工作。

## 責任邊界（Owner Scope）
- ✅ kit 與 Carbon 的使用規範、tokens、版面、overflow、手機版動作、Storybook、accessibility。
- ❌ 不定義 git/PR 流程（交給 `qjudge-github-workflow-owner`）。
- ❌ 不定義 layer/import rule（交給 `qjudge-architecture-owner`）。
- ❌ 不定義 compose 執行命令（交給 `qjudge-env-compose-owner`）。

## 核心規則（兩層共通）
- 禁止 `!important`；禁止新增或依賴 `.cds--*` / `.bx--*` internal selector。
- 顏色、間距、圓角都用所屬層級的 token；kit 畫面不寫 hex，也不用 `layout.$spacing-*`。
- 狀態一律用 kit `StatusIndicator` 與 `data-status-tone`，題型一律用 `shared/ui/questionType`（`ui-visual-restraint.md` §7，`lint-ui-primitives.js` 在 CI 把關）。不要自製狀態圓點、pill 或彩色題型標籤。
- 避免同一內容出現多餘的父子捲軸；split pane、編輯器與長列表可以各自捲動，重點是內容到得了、焦點不被裁切。
- 操作成功或失敗的回饋用 `useToast`；不要在內容區堆疊通知。
- 不用原生 `<button>` / `<input>` / `<select>` / `<textarea>` 另做控制項：kit 畫面用 kit 元件，Carbon 畫面用 Carbon。例外（`shared/copilot` package boundary、file input、editor/canvas）仍須有完整 HTML semantics 與 accessible name。
- 文案與視覺克制依 `references/ui-visual-restraint.md`：不重複標題、不用左側色條強調、重複性工具操作用低調 icon-only、數值為 0 的例外統計與只有一個選項的篩選列不顯示。

## Toolbar / 頂列
- 一次只有一條頂列；進入考試工作區時，由工作區頂列取代全域導覽。
- 頂列動作用 kit `FlushToolbar`：與列等高的方塊按鈕、間距 0，組間用細線分隔，選中用 selected 底色。頁首主要動作仍用一般按鈕。
- 面板、抽屜與對話框的頂列用 kit `PanelBar`，與頁面頂列同高。

## 檢查命令
- 狀態與題型：`node .codex/skills/qjudge-quality-gates-owner/scripts/lint-ui-primitives.js --root frontend/src`
- Carbon 全量稽核：`node .codex/skills/qjudge-quality-gates-owner/scripts/audit-carbon-practices.js --root frontend/src`
- Carbon staged／strict gate：`bash .codex/skills/qjudge-quality-gates-owner/scripts/check-carbon-style.sh --staged`（CI 跑 `--all`）
- Carbon spacing token 修復（先 dry-run，再加 `--write`）：`node .codex/skills/qjudge-quality-gates-owner/scripts/fix-carbon-spacing-tokens.js --root frontend/src`

lint 只能抓寫法。版面修改要看受影響頁面在相關尺寸下的實際畫面。

## 參考文件
- kit 規範：`references/kit-policy.md`
- Carbon 規範：`references/carbon-policy.md`
- 視覺克制、文案精簡、共用顯示元件：`references/ui-visual-restraint.md`
- Overflow 與捲動：`references/overflow-layout-playbook.md`
- 手機版動作：`references/mobile-actions.md`
- Storybook：`references/storybook.md`

## Cross-skill handoff
- UI 任務牽涉路徑歸屬或層級邊界時，先走 `qjudge-architecture-owner`。
- 需要 PR／release 決策時，轉交 `qjudge-github-workflow-owner`。
