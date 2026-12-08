# PR Policy (QJudge)

## Branch policy
- Feature work: `<prefix>/<topic>` -> `dev`. The prefix names the tool (`codex/`, `claude/`) or the change type (`feat/`, `fix/`, `docs/`, `chore/`); any agent or person may open one.
- Release: `dev` -> `main`
- Reject: any PR from `main`, and feature branches that target `main` directly

## Labels
- Domain label: `frontend`, `backend`, `infra`, `documentation`
- Risk label: `risk-low`, `risk-medium`, `risk-high`

## PR description checklist
- 問題與變更後行為
- 實際驗證結果
- 有實質風險時說明影響與復原方式；簡單修改不必填寫制式章節

## Merge gate
- 必須通過 required CI jobs；release PR（`dev` -> `main`）還要通過 `e2e.yml`。
- 必須附上本地或容器內驗證結果。
- Architecture/UI/Env 規範由對應 owner skill 定義，不在本檔重複。
