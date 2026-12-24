# QJudge MCP Routing Notes

## Intent -> Tool
- 瀏覽教室與競賽資料：`qjudge_browse`
- 建立班級草稿考試、編輯設定、競賽詳情、場內題目列表、reorder：`qjudge_contest_manager`
- 管理筆試題：`qjudge_exam`
- 管理程式題：`qjudge_coding_problems`
- 跑 code 驗證：`qjudge_code_runner`
- 查筆試作答與批改：`qjudge_grading`
- 查成績總表、程式考試排名、繳交紀錄與學生程式碼：`qjudge_results`。`next_page` 不是 null 時清單還沒完，讀完再下結論。成績總表的 null 表示沒有應試，不要當成 0 分。
- 查閱筆試成績申訴或回覆留言：`qjudge_appeals`。從清單取得整數 `appeal_id`，以 `get` 讀取對話、以 `send` 新增留言。

## 評量領域
- 紙本與程式考試都用 `qjudge_contest_manager`。先用 `get_domains` 核對名稱與題目配置，寫入時帶入本場 `contest_id` 與讀到的 `revision`。
- 新增分類用 `add_domains`。改名用 `rename_domains`，將原名和新名逐一配對放入 `renames=[{"old_name":"迴圈","new_name":"迴圈與累加運算"}]`，保留題目配置與順序。對應不明時先詢問。
- 刪除用 `delete_domains`，先列出 `deletions` 中的完整名稱供老師確認。說明領域及其分類關聯會移除，題目、分數和其他領域不變。收到 409 時重新讀取並核對差異，勿直接重送。

## 建立與編輯考試
- 建立整場考試用 `qjudge_contest_manager(action="create")`，必填 `classroom_id`、`name`、`contest_type`（`paper_exam` 或 `coding`）。班級不明時先用 `qjudge_browse` 查詢。
- 成功回傳 `contest_id` 與 `contest_status`，新考試為草稿；使用回傳 ID 呼叫 `update` 編輯設定，或用題目工具新增題目。
- `create` 不接受既有考試專用的 `contest_id`、`rules`、`question_ids` 等參數；需要時建立成功後再 `update`／`reorder`。後端會檢查班級管理權限。
- 建立請求逾時或回應不明時，先列出該班級考試核對；不可盲目重試，因為每次 `create` 都可能新增另一場考試。

## Payload rules
- 程式題欄位放在 top-level：`description`、`test_cases`、`language_configs`、`max_score`。
- `qjudge_code_runner` 預設只跑公開範例，其他測資用 `custom_test_cases` 帶入。
- 刪除一次一題。筆試已有人作答或程式題已有繳交時，刪除與 `mode="overwrite"` 會回 409，向老師說明原因，不要換方式重試。
- 學生有進行中的考試時所有工具都回 403，直接說明原因，不要重試。

## One-retry rule
- 第一次明確的參數驗證錯誤：依 tool 錯誤內容補欄位並重送一次。寫入結果不明時先查詢確認，不套用直接重試。
- 第二次仍錯：停止，不要連續嘗試同 action。
