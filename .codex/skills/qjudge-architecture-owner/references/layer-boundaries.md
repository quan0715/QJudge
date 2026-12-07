# Layer Boundaries (QJudge current state)

`lint-architecture.js` enforces these rules; when this file and the script disagree, the script is the contract and this file is out of date.

## Canonical directories (frontend/src)
- `features/`: feature domain presentation and flow assembly
- `shared/`: cross-feature UI and utilities, no direct API repository calls
  - `shared/ui/kit/`: the Edu component layer and `--qj-*` tokens; it must not import feature code
  - `shared/layout/`: app shells (`AdminShellLayout`, `ExamShell` and its `--ex-*` tokens)
- `core/`: `entities`, `ports`, `types`, `config`, `usecases` (business rules)
- `infrastructure/`: HTTP client, repositories, mappers
- `styles/`: global styles
- `assets/`, `i18n/`, `test/`: support layers
- `types/`: ambient declarations (`*.d.ts`) only
- `App.tsx`, `main.tsx`: composition root

## Import direction
- `features -> features/shared/core/infrastructure/styles/assets/i18n`
- `shared -> shared/core/styles/assets/i18n`
- `infrastructure -> infrastructure/core` (its `__tests__` may also import `test`)
- `core -> core`, narrowed per sublayer: `usecases` may use `ports/entities/types/config`; `ports` may use `entities/types`; `config` may use `entities/types`; `entities` may use `types`; `types` imports nothing else

## Boundary exceptions
- Exception must include: reason, scope, rollback plan.
- Keep exception local and temporary; avoid making it a new default.

## Naming baseline
- `.tsx` components: PascalCase
- hooks: `use*.ts`
- entities/ports/usecases/mappers/repositories: dot-notation suffix
