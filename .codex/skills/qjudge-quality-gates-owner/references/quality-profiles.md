# Quality Profiles

## audit
- 目標：完整清冊與債務分類，不把需要 context 的候選誤當 hard failure。
- 命令：`node .codex/skills/qjudge-quality-gates-owner/scripts/audit-carbon-practices.js --root frontend/src`。
- 狀態：`clean`、`findings`、`exception-review`、`not-applicable`。
- disposition：`blocker`、`review`、`exception-review`。

## staged (local fast path)
- 目標：快速檢查已暫存檔案是否新增 blocker。
- 適用：本機迭代；不可取代合併前的全量檢查。
- Carbon 命令：`bash .codex/skills/qjudge-quality-gates-owner/scripts/check-carbon-style.sh --staged`。

## strict (CI hard gate)
- 目標：合併前 frontend 靜態 gate 全部通過。
- 適用：CI（`.github/workflows/ci.yml` 的 Static Analysis job）與合併前驗證。
- 命令（與 CI 同順序）：

```bash
node --test .codex/skills/qjudge-quality-gates-owner/scripts/*.test.js
node .codex/skills/qjudge-quality-gates-owner/scripts/lint-architecture.js --root frontend/src
node .codex/skills/qjudge-quality-gates-owner/scripts/lint-repository-exports.js
node .codex/skills/qjudge-quality-gates-owner/scripts/lint-ui-primitives.js --root frontend/src
bash .codex/skills/qjudge-quality-gates-owner/scripts/check-carbon-style.sh --all
```

- Carbon blocker：internal selector、`!important`、Carbon React 不輸出的 `--cds-*` 變數、帶 fallback 的 `var(--cds-*)`。
- UI primitives：在 allowlist 以外另做狀態色或題型標籤。allowlist 只收既有檔案，不要為新程式碼加列。

## Current workflow
1. 需要檢查 Carbon 用法時以 `audit` 取得清冊。Review 候選供人工判斷，不以數量或是否預先登記作為 CI 門檻。
2. 開發中可跑 `staged` 縮短回饋時間。
3. 合併前與 CI 必跑 `strict`；任何一項失敗都會阻擋。
