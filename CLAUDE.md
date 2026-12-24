# QJudge 專案代理指引

本文件只提供穩定的入口與責任分工。分支、PR、部署與服務狀態會變動，執行前必須讀取目前 Git／Compose 狀態，不以本文件保存歷史快照。

## Repository ownership

- 主系統與自架文件來源留在本 repo，help.q-judge.com 由官網 Worker 發布；官網 www.q-judge.com 已移至私有 [PopcornT/qjudge-website](https://github.com/PopcornT/qjudge-website)，以 Cloudflare Workers 部署。
- 官網 UI、landing 翻譯、影片、SEO、建置與部署請在官網 repo 修改；不要重新加入主系統 bundle 或 Pages workflow。
- 本機／自架首頁進入 `/login`；公開 q-judge.com 首頁保留官網導向及 query/hash，Markdown 與 MCP discovery 仍由主系統處理。
- 詳細邊界見 [docs/website-migration.md](docs/website-migration.md)。部署狀態須即時查證。

## Canonical skills

QJudge 維護中的技能位於 `.codex/skills/`；`.claude/skills` 是指向它的連結，所有 agent 讀同一份：

- 架構、分層、import 與檔案歸屬：`qjudge-architecture-owner`
- dev Compose、CI 測試環境、`deploy/qjudge`、migrate 與服務診斷：`qjudge-env-compose-owner`
- branch、commit、PR 與 dev-to-main release：`qjudge-github-workflow-owner`
- architecture、exports、UI primitives 與 Carbon gates：`qjudge-quality-gates-owner`
- UI 元件（Edu 用 `shared/ui/kit` 與 `--qj-*` tokens，尚未遷移的畫面用 Carbon）、版面與 overflow、手機版動作、視覺克制與文案精簡規範（`references/ui-visual-restraint.md`）、Storybook 與 accessibility：`qjudge-ui-owner`
- 尚未遷移畫面的 Carbon API、icons 與 Charts 查詢：`carbon-builder`
- UI 品味 review（色彩、字級層級、圓角、貼邊工具列、格狀間距），各自出 report：`qjudge-ui-taste-review`
- UX 設計核心概念 review（單一頂列、考試生命週期、不放提醒文字、頁首），各自出 report：`qjudge-ux-core-review`
- AI model catalog：`qjudge-ai-model-registry`


## 執行環境

先讀 `qjudge-env-compose-owner/references/environment-matrix.md`，本機 Compose 一律經由 repository wrapper：

```bash
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev <compose arguments>
```

- `dev`：互動式開發、Storybook、實際畫面檢查與不需資料庫的測試；資料要保留，`down` 不加 `-v`。
- 需要資料庫的測試與 E2E 在 CI 執行（`ci/e2e-stack.sh`）。
- production 形狀的操作使用 `deploy/qjudge`，只有任務明確要求時使用。

依賴資料庫、worker 或服務設定的命令在所屬容器執行。純文件、靜態檢查與不需服務的測試可使用已安裝且版本相符的 host 工具，不必為此另行請求許可。

## 依變更選擇驗證

```bash
node .codex/skills/qjudge-quality-gates-owner/scripts/lint-architecture.js --root frontend/src
node .codex/skills/qjudge-quality-gates-owner/scripts/lint-repository-exports.js
node .codex/skills/qjudge-quality-gates-owner/scripts/lint-ui-primitives.js --root frontend/src
bash .codex/skills/qjudge-quality-gates-owner/scripts/check-carbon-style.sh --all
```

以上是可用檢查，不是每次文件修改都要全跑的清單。`--staged` 是本機快速檢查；CI hard gate 是 `--all`。UI 行為用互動測試驗證；版面修改查看受影響頁面與尺寸，不能只以 lint 或 SCSS 字串斷言判定畫面正確。不要用測試鎖死文件措辭、查證日期、CSS 寫法或人工審查項目數量。

## AI 助教

`ai-service/.deepagents/AGENTS.md` 定義老師端助教的角色與回覆範圍；評分、MCP 操作、CSV 與 scratch/artifact 規則由同目錄下的對應 skills 負責。

## 協作原則

- 保留使用者與其他工作中的未提交變更，不替未完成的重構更新 policy baseline。
- 先確認當前 source、runtime 與 Git 狀態，再宣稱功能、部署或 release 已完成。
- 只讀取任務需要的 skill。技能是工作指引；使用者已授權的範圍內直接完成，不因一般例外、固定步驟或重複確認而停下。
