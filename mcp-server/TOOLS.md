# QJudge MCP Tools

參數、動作與限制寫在各工具的 docstring（`server.py`、`appeals.py`、`results.py`）。MCP client 直接讀取這份內容，
`qjudge_browse(action="get_help", tool_name="<tool_name>")` 也回傳同一份。修改工具時只改 docstring，不要在這裡重複。

| Tool | 用途 | 不負責 |
|---|---|---|
| `qjudge_browse` | 查詢教室與考試，取得 ID | 修改考試 |
| `qjudge_contest_manager` | 建立草稿考試，讀取與編輯設定、題目順序、評量領域 | 單題內容 |
| `qjudge_exam` | 筆試題建立、修改、刪除、批次建立、從題庫匯入 | 程式考試 |
| `qjudge_coding_problems` | 程式題建立、修改、刪除 | 執行程式碼 |
| `qjudge_code_runner` | 用公開範例與自訂測資執行程式碼 | 題目內容 |
| `qjudge_grading` | 讀取作答、評分、清除評分 | 申訴留言 |
| `qjudge_appeals` | 讀取與送出筆試成績申訴留言 | 改分、結案、重開 |
| `qjudge_results` | 查詢成績總表、程式考試排名、繳交紀錄與程式碼 | 評分、筆試作答內容 |

學生有進行中的考試時，後端以 403 拒絕所有 MCP 請求。

## Response format

列表包成 `{"count": N, "items": [...]}`，其他成功回應沿用 Django API 的內容。失敗時一律有 `"error": true`，
原因放在 `detail` 或 `errors[]`，來自後端的錯誤另附 HTTP `status`。

## Tool annotations

Annotations describe every action exposed by a tool. `destructiveHint: false`
means updates are only additive; retaining a record does not make overwriting
its existing values non-destructive.

| Tool | Annotation | Value | Portal justification |
|---|---|---|---|
| `qjudge_contest_manager` | `destructiveHint` | `true` | True: update overwrites contest settings, clear_fields removes saved start/end times, and reorder replaces existing question order. These changes can affect participants and are not purely additive. |
| `qjudge_contest_manager` | `openWorldHint` | `true` | True: the tool interacts with the connected QJudge service, which is administered independently of ChatGPT. It changes shared exam schedules, participation rules, and visibility affecting other users. OAuth and contest permissions constrain access but do not make those external effects local to the conversation. |
| `qjudge_grading` | `destructiveHint` | `true` | True: grade and batch_grade overwrite scores and feedback. ungrade clears the score, feedback, grader, grading timestamp, and correctness result. Existing grading information can be lost even though the original answer is retained. |
| `qjudge_browse` | `openWorldHint` | `true` | True: classroom and contest lookups read from the connected, independently administered QJudge API. Only get_help is local; the annotation covers the whole tool, including external reads. |
| `qjudge_exam` | `openWorldHint` | `true` | True: the tool reads, creates, updates, imports, and deletes shared paper-exam questions through the independently administered QJudge API. Authentication restricts access but does not make the service local to ChatGPT. |
| `qjudge_grading` | `openWorldHint` | `true` | True: the tool retrieves student answers and reads or changes grading records through the independently administered QJudge API. Grades and feedback are shared service data outside ChatGPT. |
| `qjudge_coding_problems` | `openWorldHint` | `true` | True: the tool reads and changes contest coding problems, test cases, and language settings through the independently administered QJudge API. These records exist outside ChatGPT. |
| `qjudge_code_runner` | `openWorldHint` | `true` | True: the tool sends source code to the independently administered QJudge API for execution by its judge infrastructure and returns execution results. Public-sample-only execution still interacts with an external service. |
| `qjudge_appeals` | `destructiveHint` | `false` | False: send appends one comment. It does not overwrite scores, feedback, earlier comments, or the ticket status. |
| `qjudge_appeals` | `openWorldHint` | `true` | True: list, get, and send read or post appeal comments through the independently administered QJudge API. Comments are shared with the other party on that service. |
| `qjudge_results` | `readOnlyHint` | `true` | True: every action only reads. The tool never changes scores, submissions, or exam settings. |
| `qjudge_results` | `openWorldHint` | `true` | True: grades, standings, and submissions are read from the independently administered QJudge API. |

All eight tools expose actions that interact with the external QJudge service, so
all eight declare `openWorldHint: true`. This annotation is independent of
`readOnlyHint`: external reads are still open-world interactions. It does not
grant additional permissions or change the API routes.

Reference: [MCP ToolAnnotations](https://modelcontextprotocol.io/specification/2025-06-18/schema#toolannotations).
