# EDU 前端 Carbon 使用清單

Phase 8 第一、二批以 `0b44e2859` 為開發基準。從 [main.tsx](../frontend/src/main.tsx) 沿 TypeScript 解析的靜態匯入、轉匯出及字串常值動態匯入追蹤，排除純型別，共可達 868 個 TS / TSX 檔案。下表按直接引用套件的檔案去重，不含套件內部依賴、測試或 Storybook 專用入口。

| 直接匯入 | 宣告版本 | 檔案數 |
| --- | --- | ---: |
| `@carbon/react` | `^1.96.0` | 14 |
| `@carbon/icons-react` | `^11.92.0` | 14 |
| `@carbon/charts`、`@carbon/charts-react` | 已移除 | 0 |
| `@popcornt/ui` | `0.1.0-beta.16` | 197 |

兩種 Carbon 匯入有 11 個檔案重疊，合計 17 個。這批可達的 `shared/ui/kit` 模組中，19 個直接引用共用 UI，沒有直接引用 Carbon React 或圖示。仍需保留現有樣式對應。

樣式另計。從 `frontend` 執行 `git grep -l '@carbon/' -- 'src/*.scss'` 和 `git grep -l -e '--cds-' -- 'src/*.scss'`，各有 16 個檔案。兩份清單可能重疊，也包含未從主入口載入的樣式。

## 全域樣式

在 frontend 執行 `npm run build`，主樣式表為 1,206,957 bytes，kit 為 356,495 bytes，與本批修改前相同。這是整份壓縮排版後的 CSS 大小，包含其他應用程式樣式，無法用來推算移除 Carbon 可節省的流量。

[globals.scss](../frontend/src/styles/globals.scss) 仍載入完整的 Carbon React 樣式。下列 17 個檔案有 15 個位於聊天介面，另有預覽和主題提供者。調整全域載入前，先逐項核對這三處的樣式依賴，再用明暗兩個主題檢查對話框、浮層和鍵盤焦點。

## 重新盤點

在 `frontend` 執行 `npm run --silent audit:ui`。輸出的 JSON 包含引用檔案、套件名稱及共用 UI 版本。宣告、鎖定、安裝三者不一致，或本地模組無法解析時，指令會以非零狀態結束。這項檢查不會更新套件或改寫清單。

範圍限於主入口可達的 TypeScript 模組。動態組合路徑、非程式資源與套件內部相依性需另外確認。調整盤點邏輯後可執行 `node --test scripts/audit-ui.test.mjs`。

## 正式入口可達的 Carbon 直接引用

| 檔案 | 匯入來源 |
| --- | --- |
| [src/features/chatbot/components/artifact/ArtifactPanel.tsx](../frontend/src/features/chatbot/components/artifact/ArtifactPanel.tsx) | `@carbon/react`、`@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/ChainOfThought.tsx](../frontend/src/features/chatbot/components/chat-ui/ChainOfThought.tsx) | `@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/ChainOfThoughtStep.tsx](../frontend/src/features/chatbot/components/chat-ui/ChainOfThoughtStep.tsx) | `@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/ChatDockHeader.tsx](../frontend/src/features/chatbot/components/chat-ui/ChatDockHeader.tsx) | `@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/ChatHistoryPanel.tsx](../frontend/src/features/chatbot/components/chat-ui/ChatHistoryPanel.tsx) | `@carbon/react`、`@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/ChatTopBar.tsx](../frontend/src/features/chatbot/components/chat-ui/ChatTopBar.tsx) | `@carbon/react`、`@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/ComposerBar.tsx](../frontend/src/features/chatbot/components/chat-ui/ComposerBar.tsx) | `@carbon/icons-react`、`@carbon/react` |
| [src/features/chatbot/components/chat-ui/HITLCard.tsx](../frontend/src/features/chatbot/components/chat-ui/HITLCard.tsx) | `@carbon/react`、`@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/MessageBubble.tsx](../frontend/src/features/chatbot/components/chat-ui/MessageBubble.tsx) | `@carbon/icons-react`、`@carbon/react` |
| [src/features/chatbot/components/chat-ui/MessageList.tsx](../frontend/src/features/chatbot/components/chat-ui/MessageList.tsx) | `@carbon/icons-react`、`@carbon/react` |
| [src/features/chatbot/components/chat-ui/NextTurnChips.tsx](../frontend/src/features/chatbot/components/chat-ui/NextTurnChips.tsx) | `@carbon/react` |
| [src/features/chatbot/components/chat-ui/QuestionCard.tsx](../frontend/src/features/chatbot/components/chat-ui/QuestionCard.tsx) | `@carbon/react`、`@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/SessionBadges.tsx](../frontend/src/features/chatbot/components/chat-ui/SessionBadges.tsx) | `@carbon/icons-react`、`@carbon/react` |
| [src/features/chatbot/components/chat-ui/StepShell.tsx](../frontend/src/features/chatbot/components/chat-ui/StepShell.tsx) | `@carbon/react`、`@carbon/icons-react` |
| [src/features/chatbot/components/chat-ui/SubagentStep.tsx](../frontend/src/features/chatbot/components/chat-ui/SubagentStep.tsx) | `@carbon/react`、`@carbon/icons-react` |
| [src/shared/ai/ArtifactPreview.tsx](../frontend/src/shared/ai/ArtifactPreview.tsx) | `@carbon/react` |
| [src/shared/ui/theme/ThemeProvider.tsx](../frontend/src/shared/ui/theme/ThemeProvider.tsx) | `@carbon/react` |
