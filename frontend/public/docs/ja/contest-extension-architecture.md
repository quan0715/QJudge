## コンテストの種類と解答画面

以下のパスは `frontend/src/features/contest` を基準とします。

- `modules/types.ts` で `ContestTypeModule` を定義し、`modules/registry.ts` に種類ごとの開始時の遷移先、出力形式を登録します。
- `screens/ContestSolveScreen.tsx` が解答画面を表示します。筆記試験では解答用紙を開き、プログラミング試験では表示順の最初の問題を開きます。個別に時間を計る試験では、開始前に問題一覧がなくても解答画面に移動できるようにします。
- `components/admin/ContestExportDialog.tsx` は `exportTargets` の順に出力形式を表示します。権限はバックエンドで確認します。

## 教員用ワークスペース

`domain/examLifecycle.ts` が段階とパスを定義し、`screens/exam/ExamWorkspaceScreen.tsx` が作成、公開、監督、成績の各画面を読み込みます。編集と採点については `screens/settings/ContestWorkbenchScreen.tsx` も確認してください。

## 種類の追加

1. バックエンドの対応状況と `../../core/entities/contest.entity.ts` の `ContestType` を確認し、解答ページに画面を追加し、`getAnsweringEntryPath`、`exportTargets` を登録します。
2. `domain/contestRoutePolicy.ts`、事前確認、教員のリハーサル、試験画面を確認し、権限と監督のルールを維持します。
3. `modules/registry.test.tsx` で遷移先、画面、出力順を検証し、影響を受ける教員の操作もテストします。
