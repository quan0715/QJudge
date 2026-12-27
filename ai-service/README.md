# 小米工作台上線與回復

先用可管理測試考卷的老師帳號驗證。主對話能在背景出題期間繼續回覆、題目等老師審核才寫入、未開放帳號無法進入，三項都通過後再擴大名單。

## 上線前

1. 保留目前版本、環境變數、模型目錄及資料庫備份。透過既有 release 流程執行 AI 服務的 Alembic 遷移和 LangGraph checkpoint 初始化。確認資料庫已包含 `0008_agent_tasks` 和 `0009_agent_preferences`，且 `python -m alembic current --check-heads` 成功。
2. 把模型與別名放在 `deploy/ai/models.yml`，API 金鑰留在 `deploy/ai/keys.env`。用 AI 服務環境執行 `python -m infrastructure.agent.model_config` 檢查目錄格式。保留至少一個一般聊天可用的公開模型與原本的 `default`。
3. 讓 `ai-service`、`ai-worker` 使用同版程式、相同模型目錄與下表設定。修改環境變數後要讓容器重新載入設定。沿用 Compose 的單一 `ai-worker` 和內建 Celery beat，併行度至少為 2。
4. 確認 `GET /health/ready` 成功，再用測試老師驗證模型和權限。健康檢查不代表上游模型已能完成任務。

| 環境變數 | 預設 | 用法 |
| --- | --- | --- |
| `AI_AGENT_TEACHERS` | 空白，關閉 | 填入逗號分隔的老師使用者 ID，對應驗證後的 OAuth subject。試行期間請逐一列出帳號。`*` 會放行所有通過驗證的帳號。 |
| `AI_AGENT_MODELS` | `{}` | JSON 物件，每個鍵是下表角色，值是模型目錄中的 ID。可只指定部分角色。 |
| `AI_AGENT_DAILY_TOKENS` | `0` | 留空或設為 0 時不限制每日用量，工作台隱藏用量欄位。設為正整數時，每位老師的主對話與背景工作共用這個每日輸入與輸出 token 上限。 |
| `AI_AGENT_ACTIVE_TASKS` | `5` | 每位老師可保留的未結束回合數，背景任務與主對話各自計數。須為正整數。 |

## 依工作選模型

| 用途 | 角色 | 預設優先推理強度 |
| --- | --- | --- |
| 主對話、出題、驗題、批改建議 | `orchestrator`、`generate`、`verify`、`grade` | `high` |
| 改題、分析 | `revise`、`analyze` | `medium` |
| 翻譯、對話摘要 | `translate`、`summarize` | `low` |

未指定的角色優先從可用的 OpenAI 項目挑選符合推理強度的模型，同等條件下優先使用目錄預設。若沒有符合強度的項目，就使用可用的 OpenAI 預設或首個 OpenAI 項目。完全沒有 OpenAI 時才用目錄預設。若限定只能用 OpenAI，請為所有角色指定 OpenAI 模型 ID。指定的 ID 無法使用時該操作會報錯，請檢查拼字、模型目錄與供應商設定。

例如，目錄已有 `gpt-6-luna` 的 `medium` 項目，可複製兩個項目，將 ID 分別改為 `xiaomi-high`、`xiaomi-low`，兩者都明確填入 `model: gpt-6-luna`、`provider: openai` 與 `agent_only: true`，保留已核對的輸入上限，把 `reasoning_effort` 分別設為 `high` 與 `low`。以下設定使用同一基礎模型的三種強度，也可以把各角色換成目錄內其他適合的模型。

```dotenv
AI_AGENT_MODELS='{"orchestrator":"xiaomi-high","generate":"xiaomi-high","verify":"xiaomi-high","grade":"xiaomi-high","revise":"gpt-6-luna","analyze":"gpt-6-luna","translate":"xiaomi-low","summarize":"xiaomi-low"}'
```

模型的 `agent_only` 預設為 `false`。設為 `true` 後，`GET /v1/models` 會隱藏這個項目。一般聊天直接指定該 ID 會收到 `422 MODEL_NOT_AVAILABLE`，小米仍可透過伺服器路由使用。請確認一般聊天的預設模型保持不變。

## 試行驗收

1. 分別用名單內外帳號檢查 `GET /v1/agent-session/access` 的 `allowed`。名單外帳號嘗試開啟工作台或向已知的小米對話新增訊息時，應收到 `403 AGENT_ACCESS_DENIED`。
2. 在測試卷請小米「幫我新增兩題遞迴單選題，每題 5 分」。從 `GET /v1/agent-session/tasks` 確認有獨立的 `generate` 工作、不同的 `session_id` 與預期的 `model_id`。立刻在主對話提問，確認能收到回覆。背景任務同時只執行一個，待審或等老師回答時會讓出執行位置。
3. 在工作區逐題檢查草稿，拒絕其中一題並附上意見。確認原卷未套用被拒絕的內容。再指定修改既有題目，確認 `revise` 先讀取最新題目，送審時包含 `expected_revision`。若原題已變更，重新讀取後再提案，避免覆寫老師剛完成的編輯。
4. 在主對話說「把第一題翻成英文，只回譯文」。確認工作結果保留原文，未修改考卷。只有小米可從主對話交辦，直接向工作清單 POST 應收到 405。
5. 在有模擬作答的試卷上分別要求批改及考後分析，核對作答編號、建議分數、樣本數與題目統計。確認工作沒有改寫分數或評語。
6. 用另一個測試帳號確認不能讀取、重試或審核前一位老師的工作。確認老師偏好只影響自己的新訊息。

## 排查與回復

- 工作留在 `queued` 時，先查是否已有其他背景工作在跑。空出位置後，背景服務預設每 10 秒補送最早可執行的工作。若持續沒有進展，檢查 worker、beat、Redis 和憑證狀態。查看 `GET /v1/runs/{run_id}/events` 可區分等待審核、等待回答與執行失敗。
- 收到 `429 AGENT_LIMIT_EXCEEDED` 時，先檢查排隊、執行、待審與待回答的回合，完成或取消後再試。
- `GET /v1/agent-session/preferences` 的 `tokens_today` 仍會記錄用量，按回合開始時間以台北時間午夜為日界，包含已封存的對話。只有 `token_limit` 大於 0 且已達上限時，才會因每日用量拒絕新回合。已接受的回合仍可完成、審核或取消。
- 取消用 `POST /v1/runs/{run_id}/cancel`。失敗或取消的工作可用 `POST /v1/agent-session/tasks/{session_id}/retry` 並提供新的 `request_id`。若只是同次請求連線中斷，沿用原本的 `request_id` 防止重複建立。
- 停止試行前先記下進行中的工作，讓老師完成審核或取消。清空 `AI_AGENT_TEACHERS`，讓 API 與 worker 重新載入，確認 `allowed` 為 `false`。關閉入口不會撤銷已套用的變更，也不保證中止執行中的模型呼叫。
- 路由有問題時還原前一版模型設定，保留尚有工作引用的模型 ID。若需回復程式版本，先確認舊版能讀取 `task` 類型的資料，再依既有 release 流程回復相容版本。保留工作、偏好、checkpoint 和備份，避免直接降版刪表。
