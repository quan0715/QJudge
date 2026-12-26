# Edu Phase 6 清理紀錄

## 第六批整合結果

已納入題庫 #682 與文件閱讀器 #685（`194d34258`）。本批涵蓋下方原清單的六項與部分 React 警告，保留舊網址、資料庫結構、歷史監考與自架部署方式。

- 密碼找回與重設共用表單呈現。寄信、權杖檢查與清除登入狀態仍由各自的畫面負責。
- 發布、巡場、出席投影及學生工作區共用顯示時鐘。維持各自更新頻率與伺服器時差。
- 翻譯和紙筆試卷改用共用輪詢。翻譯維持教師手動啟動，切換考試會中止舊讀取，背景更新不覆蓋學生草稿。
- 考試清單和詳情共用名單計數。邀請檢視與兌換共用查找順序，兌換端保留登入、權限、有效期和交易鎖。
- 已檢查專案內的匯出器與模板，移除 `ContestProblemDTO.score` 舊別名。自行擴充 Python 匯出器的部署若曾取用此屬性，請改讀 `max_score`。試題、個別作答及統計資料的 `score` 不變。
- 頁首動作與翻譯的 Context、Hook 和 Provider 分檔。整合後 ESLint 為 0 個錯誤、106 則警告，含 43 則 Fast Refresh、10 則明確 any 和 53 則 React Hooks。Carbon 直接引用降至 17 個檔案，詳見[最新盤點](edu-carbon-inventory.md)。題庫的變化來自 #682。

後續可單獨評估大型模組拆分、監考生命週期的回歸測試與按語系載入。以下保留第五批當時的測量結果及原始判斷依據，供比較。

## 第五批盤點快照

本次盤點以第二至五批的本機分支為準，基準提交為 `fd585a4f8`。另比對 `dev` 的 `8cc872649`（題庫 #682），沒有把這三個提交納入測試版本。下列數字不能直接套用到整合後的分支。

## 下一批建議

先共用密碼表單、顯示用計時器和輪詢的生命週期。這三項能用前端互動測試直接驗證。後端的人數計算、連結查找可平行準備，待資料庫測試通過再整合。舊計分別名只列為待確認，沒有足夠證據就保留。

## 候選項與驗收條件

| 順序 | 範圍與證據 | 建議與驗收 |
| --- | --- | --- |
| 1 | `backend/apps/contests/exporters/dto.py` 的 `ContestProblemDTO.score` 只是 `max_score` 的舊別名。PDF 和學生成績報告已讀取 `max_score`。 | 確認模板、外部擴充與自架使用方式後才移除。比對一般題、排除題、送分題的輸出。保留資料庫、試題和統計物件的同名欄位。 |
| 2 | `backend/apps/contests/serializers.py` 的清單和詳情各有一份 `get_participant_count`，都呼叫 `roster_user_ids`。兩者取得課堂及出席狀態的方式不同。 | 共用計數規則，先用 CI 對清單頁量測查詢次數，驗證學生、已退選但有作答的學生及教師身分。避免把詳情查詢搬入清單迴圈。 |
| 3 | `frontend/src/features/auth/screens/ForgotPasswordScreen.tsx` 和 `ResetPasswordScreen.tsx` 有相同的送出按鈕、錯誤訊息和載入狀態。 | 共用表單呈現，分開保留重設權杖、寄信和成功後導覽。驗證無效連結、重送、鍵盤操作與錯誤提示。 |
| 4 | `frontend/src/features/contest/components/translations/ContestTranslations.tsx` 的輪詢回呼讀取舊的 `state`，且略過依賴檢查。`screens/paperExam/hooks/usePaperExamQuestions.ts` 另有可見時每 30 秒更新和回到分頁立即更新的邏輯。 | 分開測試初次失敗、更新失敗與切換考試後的舊回應，再套用共用輪詢。保留翻譯中的快慢兩種間隔、教師手動啟動翻譯，以及學生未儲存的答案。 |
| 5 | `frontend/src/features/contest/screens/exam/steps/PublishStep.tsx`、`ProctorStep.tsx`、`screens/admin/attendance/AttendanceProjectionScreen.tsx` 都有本機時間更新。 | 共用純顯示用的計時器，在背景分頁恢復時校正。考試截止時間、伺服器時差與交卷仍由既有邏輯處理。 |
| 6 | `backend/apps/users/views/action_link.py` 的檢視和兌換都會整理 token、檢查空值、查找教師邀請及班級連結。 | 共用唯讀查找流程，保留兌換端的登入、權限、有效期限及防重複兌換檢查。需資料庫測試。 |

## 另開工作處理

- 題庫相關的明確 `any` 集中在三個 Modal、`question-bank.dto.ts`、`questionBank.repository.ts` 和 `contestProblems.repository.ts` 的題庫匯入。等 #682 整合後重跑盤點，依實際回應補型別。
- JavaScript 首次載入仍包含多語系資源和共用 UI。未來可量測按語言及功能載入，但需先確認切換語言、離線 PWA、首次登入和考前頁面正常。不要只調高建置警告上限。
- 大檔案先拆可單獨測試的部分。例如 `ExamPrecheckScreen.tsx`（979 行）的設備檢查狀態、`ContestGradingWorkbenchScreen.tsx`（950 行）的篩選，以及 `contests/views/exam_answer.py`（806 行）的統計查詢。需保留成績寫入、申訴及自動儲存邊界。
- 班級與考試的建立輸入都會呼叫 `reject_password_access`。這是阻止舊密碼欄位重新生效的檢查，不能當作無用欄位刪除。
- 舊網址與深層連結、歷史事件文字、監考資料及證據、Django 遷移、自架升級相容性均保留。AI 助教與 Docs 作業分開整合。

## 仍在生效的相容邏輯

- `contests/models/contest.py` 的實體欄位 `legacy_manual_results` 對應 `manual_results`。排程與序列化仍會判斷這個值，移除可能改變舊考試的成績處理方式。
- `PrepareBlocks.tsx` 仍會顯示舊的監考人員簽到模式，`contests/services/attendance.py` 也依 `attendance_proctor_only` 限制學生自行簽到。若未來要退役，須先盤點資料和權限，不可一律改成學生簽到。
- `core/exceptions.py` 仍需處理兩種 API 錯誤格式。`ExamAnswerViewSet` 只將 `all_answers` 和 `results` 指定為新格式，前端 `examAnswers.repository.ts` 已對應讀取。使用者與申訴 API 的選擇方式也不同。可以先補齊各端點成功、驗證失敗和權限不足的契約測試，分批整理讀取端，保留對外格式。

## 仍有的前端警告

ESLint 由第四批 126 則降至 112 則，分布於 85 個檔案，沒有錯誤。警告不是可直接刪除的清單。

| 類別 | 數量 | 處理方式 |
| --- | ---: | --- |
| Fast Refresh 的元件與其他匯出混用 | 46 | 先整理 `PageHeaderActionsContext` 等不涉及考試資料的模組。測試入口和正式元件分開看。 |
| Effect 內更新狀態 | 26 | 先找可直接由輸入算出的狀態。`useExamRuntimeState` 的初始 refresh 在等待 API 後才寫入狀態，不應為消除警告延後啟動。 |
| React 不可變性 | 14 | 逐項檢查資料來源及物件生命週期。 |
| 明確 any | 13 | 全在題庫或其匯入流程，待整合。 |
| Hook 依賴 | 10 | 先補考試切換、重連和卸載測試。`ExamModeWrapper`、`IntegrityUploadProvider`、`useAnticheatScreenCapture` 不可盲目重建上傳與擷取程序。 |
| 保留手動記憶化 | 3 | 核對回呼與相依項的穩定性後再改。 |

## 盤點方法

檢查 `frontend/src` 的 878 個 TS／TSX 檔與 `backend/apps` 的 272 個 Python 檔，排除測試、型別宣告檔、Storybook 範例、遷移與管理命令。比對重複程式段、Python 函式結構、引用與相容註解，再對候選項人工核對。靜態掃描無法證明外部擴充沒有使用某個欄位。

從 main.tsx 可到達 830 個檔案，其中 27 個直接使用 Carbon。聊天介面 15 個、題庫 10 個，另有 AI 預覽與主題各 1 個。先等正在開發的區域整合，再依產品安裝的 UI 版本逐項確認替代元件。Carbon 直接引用另見 [使用清單](edu-carbon-inventory.md)。檔案數與建置大小只用於評估清理順序。執行資料庫整合測試和 E2E 時須使用 CI 環境。

## 建置與整合注意事項

| 靜態入口 | 第四批 | 第五批 |
| --- | ---: | ---: |
| 入口腳本與預載 JS 檔案數 | 74 | 50 |
| 原始位元組 | 3,714,044 | 2,449,945 |
| 各檔分別 gzip 後加總的位元組 | 1,149,326 | 760,050 |

比較兩次 Vite 產出的 `dist/index.html` 中直接引用的 JS，以相同的 Python gzip 設定估算，壓縮後減少 33.9%。未計入 HTML、CSS、圖片及進入特定頁面後動態載入的檔案。主程式、多語系與編輯器仍有超過 500 kB 的區塊。後續應分別量測登入、教室、考試預覽與作答頁，包含第一次開啟、快取命中及版本更新後的行為。

第二至五批與 Docs 分支都修改 `frontend/package.json` 與 `frontend/vite.config.ts`。AI 作業也有改動 `frontend/src/App.tsx`，本批在該檔只改設定視窗 Provider 的匯入位置。整合時重新比對實際差異，核對依賴、建置與路由載入，並在合併版本跑 CI。
