## 競賽類型與作答入口

下列路徑都從 `frontend/src/features/contest` 起算。

- `modules/types.ts` 定義 `ContestTypeModule`。`modules/registry.ts` 登記每種競賽的作答入口和匯出選項。
- `screens/ContestSolveScreen.tsx` 顯示對應的作答畫面。紙筆考試直接進入作答頁。程式競賽依題目順序選擇第一題。個別計時的考試在開始前可能沒有題目清單，仍須保留作答入口。
- `components/admin/ContestExportDialog.tsx` 依 `exportTargets` 的順序顯示可匯出的格式。後端負責檢查權限。

## 教師工作區

`domain/examLifecycle.ts` 定義階段與路徑。`screens/exam/ExamWorkspaceScreen.tsx` 載入編輯、發布、監考和成績畫面。調整編輯或批改功能時，另看 `screens/settings/ContestWorkbenchScreen.tsx`。

## 新增競賽類型

1. 核對後端支援與 `../../core/entities/contest.entity.ts` 的 `ContestType`，在作答頁登記畫面，並在登錄表提供 `getAnsweringEntryPath` 和 `exportTargets`。
2. 檢查 `domain/contestRoutePolicy.ts`、考前檢查、教師預演和考試工作區。保留既有權限與監考規則。
3. 在 `modules/registry.test.tsx` 驗證入口、作答畫面和匯出順序，並為受影響的教師步驟補上互動測試。
