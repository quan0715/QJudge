## Contest types and answering screens

Paths below are relative to `frontend/src/features/contest`.

- `modules/types.ts` defines `ContestTypeModule`. Each entry in `modules/registry.ts` selects an entry path and the available export formats.
- `screens/ContestSolveScreen.tsx` renders the selected screen. Paper exams open the answer sheet. Coding contests start at the first problem in display order. Individually timed contests can omit problems before the start and still need an entry path.
- `components/admin/ContestExportDialog.tsx` lists formats in `exportTargets` order. The backend checks permissions.

## Teacher workspace

`domain/examLifecycle.ts` defines the phases and paths. `screens/exam/ExamWorkspaceScreen.tsx` loads the compose, publish, proctor and results steps. For editing and grading, also check `screens/settings/ContestWorkbenchScreen.tsx`.

## Adding a contest type

1. Check backend support and `ContestType` in `../../core/entities/contest.entity.ts`. Map the screen in `ContestSolveScreen.tsx` and register `getAnsweringEntryPath` and `exportTargets`.
2. Review `domain/contestRoutePolicy.ts`, prechecks, teacher rehearsal and the exam workspace. Preserve access and proctoring rules.
3. Test entry paths, screen selection and export order in `modules/registry.test.tsx`. Cover affected teacher steps with interaction tests.
