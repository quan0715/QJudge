---
name: qjudge-github-workflow-owner
description: QJudge 的 GitHub 工作流，適用所有 agent（Codex、Claude Code 等）與人工作業。當任務涉及 branch 命名、commit、PR 建立、review gate、release（dev->main）時使用。只處理 Git/PR 決策，不定義 UI 或架構規範細節。
---

# QJudge GitHub Workflow Owner

## Repository scope

此 repo 的 feature branch → dev → main 流程適用主系統與文件站。官網變更在 `PopcornT/qjudge-website` 提 PR，main 通過 Website CI 後由自己的 Deploy Website workflow 部署 Worker；不要恢復主 repo 的 Deploy Landing。See `docs/website-migration.md` at the repository root.

## Quick start
- 先檢查工作區與分支，再取得 `origin/dev`、`origin/main` 最新 refs；只有需要開新分支時才切換，不在未知工作區直接合併。
- 從 `dev` 開分支：`git switch -c <prefix>/<topic>`（prefix 規則見下）。
- 用 `git add -- <paths>` 選取本次變更，檢查 `git diff --cached` 後提交。
- 推送目前的 feature branch 到同名遠端分支，再建立以 `dev` 為 base 的 PR。

## 責任邊界（Owner Scope）
- ✅ branch 命名、commit 粒度、PR base/head、PR 描述與標籤策略。
- ✅ release 流程（`dev -> main`）。
- ✅ merge 前流程 gate（檢查是否有跑 quality scripts）。
- ❌ 不定義 import boundaries（交給 `qjudge-architecture-owner`）。
- ❌ 不定義 UI 規範（交給 `qjudge-ui-owner`）。
- ❌ 不定義 compose 命令細節（交給 `qjudge-env-compose-owner`）。

## 執行規則
- 只允許兩種 PR：feature branch → `dev`，以及 `dev` → `main`（release）。
- Feature branch 用 `<prefix>/<topic>`，`topic` 用 kebab-case。prefix 可以是做事的工具（`codex/`、`claude/`），也可以是變更類型（`feat/`、`fix/`、`docs/`、`chore/`）；不限定哪個 agent。沿用工作環境已建立的分支，不要為了改名而重開。
- 不在 `main` 或 `dev` 直接 commit。
- Commit subject 用 scoped Conventional Commits，例如 `fix(grading): refresh score policies`。
- PR 以一個可獨立審查的目的為單位，不設定固定檔案數或行數上限。
- 開 PR 前依變更範圍選擇驗證；frontend 靜態 gate 見 `qjudge-quality-gates-owner/references/quality-profiles.md`。
- CI（`ci.yml`）在往 `dev`、`main` 的 PR 上執行；E2E（`e2e.yml`）在每個往 `main` 的 PR 上跑全部 Playwright 群組，release PR 要等它通過。

## 參考文件
- PR policy / labels：`references/pr-policy.md`

## Cross-skill handoff
- 涉及層級責任或路徑歸屬，先切到 `qjudge-architecture-owner`。
- 涉及 UI/Storybook/overflow，切到 `qjudge-ui-owner`。
- 涉及容器指令或 migrate/test 執行，切到 `qjudge-env-compose-owner`。

## Portable notes
- 可移植原則：保留 `feature branch -> integration branch -> release branch` 三段流。
- 若非 QJudge 專案，替換 base 分支名與 lint 指令即可沿用。
