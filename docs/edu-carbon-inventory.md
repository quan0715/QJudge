# EDU 前端 Carbon 使用清單

2026-12-14 · 已移除未使用的編輯器設定視窗、舊題目標頭和兩個附屬標籤。分頁與骨架已由 EDU Kit 接手，登入頁的語言與主題切換共用 WordChoices。

從 `frontend/src/main.tsx` 追蹤靜態匯入、轉匯出及字串常值動態匯入。按直接匯入的檔案去重計數，排除純型別。這是原始碼依賴清單，實際打包大小與畫面出現次數需另行量測。

## 正式程式的依賴

| 直接依賴 | package.json | 檔案數 | 使用內容 |
| --- | --- | ---: | --- |
| `@carbon/charts` | `^1.27.27` | 1 | `ScaleTypes` |
| `@carbon/charts-react` | `^1.27.27` | 1 | `LollipopChart` |
| `@carbon/icons-react` | `^11.92.0` | 181 | 155 個圖示 |
| `@carbon/react` | `^1.96.0` | 107 | 76 個元件與 `usePrefix` |

兩個圖表套件都用於 [ScorePolicyImpactDialog.tsx](../frontend/src/features/contest/screens/settings/grading/components/ScorePolicyImpactDialog.tsx)，並在同檔載入圖表 CSS。

EDU Kit 本身沒有直接匯入 Carbon React 元件。10 個 Kit 檔案仍用到 14 個圖示，另有 `CarbonIconProps`、`CarbonIconType` 型別及 `qj-carbon-remap` 樣式對應。

## Carbon React 匯入排名

| 檔案數 | 名稱 |
| ---: | --- |
| 48 | `Button` |
| 31 | `InlineNotification` |
| 18 | `InlineLoading`、`Tag` |
| 14 | `Modal` |
| 13 | `TextInput` |
| 12 | `IconButton` |
| 9 | `Dropdown` |
| 6 | `Loading`、`Select`、`SelectItem`、`Tile` |
| 5 | `Form`、`OverflowMenu`、`OverflowMenuItem`、`Stack`、`Table`、`TableBody`、`TableCell`、`TableHead`、`TableHeader`、`TableRow`、`TextArea` |
| 4 | `Accordion`、`AccordionItem`、`Checkbox`、`RadioButton`、`RadioButtonGroup`、`TableContainer`、`Theme` |
| 3 | `ButtonSet`、`CodeSnippet`、`DataTable`、`Layer`、`PasswordInput`、`StructuredListBody`、`StructuredListCell`、`StructuredListRow`、`StructuredListWrapper` |
| 2 | `Breadcrumb`、`BreadcrumbItem`、`ClickableTile`、`ComposedModal`、`DismissibleTag`、`ExpandableSearch`、`ModalBody`、`ModalFooter`、`ModalHeader`、`NumberInput`、`Popover`、`PopoverContent`、`StructuredListHead` |
| 1 | `ActionableNotification`、`Callout`、`Content`、`ContentSwitcher`、`FilterableMultiSelect`、`FluidDropdown`、`Header`、`HeaderGlobalAction`、`HeaderGlobalBar`、`HeaderPanel`、`ListItem`、`Pagination`、`ProgressIndicator`、`ProgressStep`、`Search`、`SideNav`、`SideNavItems`、`SideNavLink`、`Switch`、`TableToolbar`、`TableToolbarContent`、`ToastNotification`、`Toggle`、`UnorderedList`、`usePrefix` |

## 依功能查找 Carbon React

### features/contest（26）

| 檔案 | 匯入 |
| --- | --- |
| [ContestExportDialog.tsx](../frontend/src/features/contest/components/admin/ContestExportDialog.tsx) | `Button`、`Checkbox`、`ComposedModal`、`Dropdown`、`InlineLoading`、`ModalBody`、`ModalFooter`、`ModalHeader`、`RadioButton`、`RadioButtonGroup` |
| [QuestionBankImportModal.tsx](../frontend/src/features/contest/components/admin/examEditor/QuestionBankImportModal.tsx) | `Checkbox`、`ExpandableSearch`、`InlineLoading`、`Modal`、`Select`、`SelectItem` |
| [ExamOverlays.tsx](../frontend/src/features/contest/components/exam/ExamOverlays.tsx) | `Button` |
| [ExamQuestionCard.tsx](../frontend/src/features/contest/components/exam/ExamQuestionCard.tsx) | `IconButton` |
| [PaperQuestionReportCard.tsx](../frontend/src/features/contest/components/exam/PaperQuestionReportCard.tsx) | `Tag` |
| [ContestWorkspaceLayout.tsx](../frontend/src/features/contest/components/layout/ContestWorkspaceLayout.tsx) | `InlineLoading` |
| [ParticipantQrScanButton.tsx](../frontend/src/features/contest/components/participants/ParticipantQrScanButton.tsx) | `Button`、`Modal` |
| [IntegrityUploadProvider.tsx](../frontend/src/features/contest/contexts/IntegrityUploadProvider.tsx) | `InlineNotification` |
| [useExamPublishWarning.tsx](../frontend/src/features/contest/hooks/useExamPublishWarning.tsx) | `InlineNotification` |
| [ContestSubmissionListScreen.tsx](../frontend/src/features/contest/screens/ContestSubmissionListScreen.tsx) | `Button`、`DataTable`、`Dropdown`、`InlineLoading`、`Pagination`、`Table`、`TableBody`、`TableCell`、`TableContainer`、`TableHead`、`TableHeader`、`TableRow` |
| [StudentAttendanceScanScreen.tsx](../frontend/src/features/contest/screens/attendance/StudentAttendanceScanScreen.tsx) | `Button`、`InlineLoading` |
| [AttendanceShell.tsx](../frontend/src/features/contest/screens/attendance/components/AttendanceShell.tsx) | `Button` |
| [ConfirmContent.tsx](../frontend/src/features/contest/screens/attendance/components/ConfirmContent.tsx) | `InlineNotification` |
| [ManualCodeContent.tsx](../frontend/src/features/contest/screens/attendance/components/ManualCodeContent.tsx) | `InlineNotification` |
| [PhotoContent.tsx](../frontend/src/features/contest/screens/attendance/components/PhotoContent.tsx) | `InlineNotification` |
| [ScanContent.tsx](../frontend/src/features/contest/screens/attendance/components/ScanContent.tsx) | `InlineNotification` |
| [ExamEntryPresentation.tsx](../frontend/src/features/contest/screens/precheck/ExamEntryPresentation.tsx) | `Button`、`ContentSwitcher`、`Dropdown`、`Stack`、`Switch` |
| [ExamPrecheckScreen.tsx](../frontend/src/features/contest/screens/precheck/ExamPrecheckScreen.tsx) | `Button`、`InlineNotification` |
| [ExamReceiptScreen.tsx](../frontend/src/features/contest/screens/precheck/ExamReceiptScreen.tsx) | `Button` |
| [ExamWelcomeScreen.tsx](../frontend/src/features/contest/screens/precheck/ExamWelcomeScreen.tsx) | `Button`、`InlineNotification` |
| [ContestGradingWorkbenchScreen.tsx](../frontend/src/features/contest/screens/settings/ContestGradingWorkbenchScreen.tsx) | `Button`、`InlineLoading`、`InlineNotification`、`Modal`、`OverflowMenu`、`OverflowMenuItem`、`Search`、`Select`、`SelectItem` |
| [BatchGradingFilesModal.tsx](../frontend/src/features/contest/screens/settings/grading/batchGrading/BatchGradingFilesModal.tsx) | `CodeSnippet`、`InlineLoading`、`InlineNotification` |
| [BatchGradingQuestionNotice.tsx](../frontend/src/features/contest/screens/settings/grading/batchGrading/BatchGradingQuestionNotice.tsx) | `InlineNotification` |
| [RedistributeTargetModal.tsx](../frontend/src/features/contest/screens/settings/grading/components/RedistributeTargetModal.tsx) | `Checkbox`、`InlineNotification`、`Tag` |
| [ScorePolicyMenu.tsx](../frontend/src/features/contest/screens/settings/grading/components/ScorePolicyMenu.tsx) | `OverflowMenu`、`OverflowMenuItem` |
| [WorkbenchAiModal.tsx](../frontend/src/features/contest/screens/settings/grading/workbench/WorkbenchAiModal.tsx) | `Dropdown`、`InlineNotification`、`RadioButton`、`RadioButtonGroup` |

### features/auth（14）

| 檔案 | 匯入 |
| --- | --- |
| [AuthOptionsError.tsx](../frontend/src/features/auth/components/AuthOptionsError.tsx) | `Button` |
| [ProfilePanel.tsx](../frontend/src/features/auth/components/ProfilePanel.tsx) | `Button`、`Tag`、`TextInput` |
| [SettingsDialogHost.tsx](../frontend/src/features/auth/components/SettingsDialogHost.tsx) | `Loading` |
| [MCPSetupPanel.tsx](../frontend/src/features/auth/components/settings/MCPSetupPanel.tsx) | `CodeSnippet`、`InlineNotification` |
| [PendingActionBanner.tsx](../frontend/src/features/auth/pending-actions/PendingActionBanner.tsx) | `InlineNotification` |
| [CampusSsoScreen.tsx](../frontend/src/features/auth/screens/CampusSsoScreen.tsx) | `Button`、`InlineLoading` |
| [ForgotPasswordScreen.tsx](../frontend/src/features/auth/screens/ForgotPasswordScreen.tsx) | `Button`、`Form`、`InlineLoading`、`InlineNotification`、`TextInput` |
| [InviteLinkScreen.tsx](../frontend/src/features/auth/screens/InviteLinkScreen.tsx) | `Button`、`InlineLoading`、`InlineNotification` |
| [LoginScreen.tsx](../frontend/src/features/auth/screens/LoginScreen.tsx) | `Button`、`Form`、`InlineLoading`、`PasswordInput`、`TextInput` |
| [OAuthAuthorizeScreen.tsx](../frontend/src/features/auth/screens/OAuthAuthorizeScreen.tsx) | `Button`、`InlineNotification` |
| [OAuthCallbackScreen.tsx](../frontend/src/features/auth/screens/OAuthCallbackScreen.tsx) | `Button` |
| [OnboardingScreen.tsx](../frontend/src/features/auth/screens/OnboardingScreen.tsx) | `Button`、`Form`、`InlineLoading`、`InlineNotification`、`TextInput` |
| [RegisterScreen.tsx](../frontend/src/features/auth/screens/RegisterScreen.tsx) | `Button`、`Form`、`InlineLoading`、`PasswordInput`、`TextInput` |
| [ResetPasswordScreen.tsx](../frontend/src/features/auth/screens/ResetPasswordScreen.tsx) | `Button`、`Form`、`InlineNotification`、`PasswordInput` |

### shared/ui（14）

| 檔案 | 匯入 |
| --- | --- |
| [MobileButtonSet.tsx](../frontend/src/shared/ui/MobileButtonSet.tsx) | `ButtonSet` |
| [PageLoading.tsx](../frontend/src/shared/ui/PageLoading.tsx) | `Loading` |
| [FieldSaveIndicator.tsx](../frontend/src/shared/ui/autoSave/FieldSaveIndicator.tsx) | `Button`、`InlineLoading` |
| [GlobalSaveStatus.tsx](../frontend/src/shared/ui/autoSave/GlobalSaveStatus.tsx) | `InlineLoading` |
| [LanguageSwitch.tsx](../frontend/src/shared/ui/config/LanguageSwitch.tsx) | `Dropdown` |
| [ThemeSwitch.tsx](../frontend/src/shared/ui/config/ThemeSwitch.tsx) | `Dropdown` |
| [FilterPopover.tsx](../frontend/src/shared/ui/filter/FilterPopover.tsx) | `Button`、`ButtonSet`、`Layer`、`Popover`、`PopoverContent` |
| [ImageEditDialog.tsx](../frontend/src/shared/ui/image/ImageEditDialog.tsx) | `Button`、`Modal`、`TextInput` |
| [MarkdownRenderer.tsx](../frontend/src/shared/ui/markdown/MarkdownRenderer.tsx) | `CodeSnippet`、`Table`、`TableBody`、`TableCell`、`TableHead`、`TableHeader`、`TableRow` |
| [SettingsModal.tsx](../frontend/src/shared/ui/modal/SettingsModal.tsx) | `Button`、`Modal` |
| [ProblemPreview.tsx](../frontend/src/shared/ui/problem/ProblemPreview.tsx) | `IconButton`、`Tag`、`Tile` |
| [AcrBadge.tsx](../frontend/src/shared/ui/tag/AcrBadge.tsx) | `Tag` |
| [SubmissionStatusBadge.tsx](../frontend/src/shared/ui/tag/SubmissionStatusBadge.tsx) | `Tag` |
| [ThemeContext.tsx](../frontend/src/shared/ui/theme/ThemeContext.tsx) | `Theme`、`usePrefix` |

### features/chatbot（13）

| 檔案 | 匯入 |
| --- | --- |
| [ArtifactPanel.tsx](../frontend/src/features/chatbot/components/artifact/ArtifactPanel.tsx) | `IconButton`、`InlineLoading` |
| [ChatHistoryPanel.tsx](../frontend/src/features/chatbot/components/chat-ui/ChatHistoryPanel.tsx) | `OverflowMenu`、`OverflowMenuItem` |
| [ChatTopBar.tsx](../frontend/src/features/chatbot/components/chat-ui/ChatTopBar.tsx) | `Dropdown`、`IconButton`、`OverflowMenu`、`OverflowMenuItem`、`TextInput` |
| [ComposerBar.tsx](../frontend/src/features/chatbot/components/chat-ui/ComposerBar.tsx) | `Button`、`Callout`、`DismissibleTag`、`TextArea` |
| [HITLCard.tsx](../frontend/src/features/chatbot/components/chat-ui/HITLCard.tsx) | `Accordion`、`AccordionItem`、`Button`、`InlineNotification`、`Tag` |
| [MessageBubble.tsx](../frontend/src/features/chatbot/components/chat-ui/MessageBubble.tsx) | `IconButton` |
| [MessageList.tsx](../frontend/src/features/chatbot/components/chat-ui/MessageList.tsx) | `Button` |
| [NextTurnChips.tsx](../frontend/src/features/chatbot/components/chat-ui/NextTurnChips.tsx) | `Button` |
| [QJudgeCopilotSlotComponents.tsx](../frontend/src/features/chatbot/components/chat-ui/QJudgeCopilotSlotComponents.tsx) | `InlineNotification` |
| [QuestionCard.tsx](../frontend/src/features/chatbot/components/chat-ui/QuestionCard.tsx) | `Button`、`InlineNotification`、`TextArea` |
| [SessionBadges.tsx](../frontend/src/features/chatbot/components/chat-ui/SessionBadges.tsx) | `Button`、`StructuredListBody`、`StructuredListCell`、`StructuredListRow`、`StructuredListWrapper`、`Tag` |
| [StepShell.tsx](../frontend/src/features/chatbot/components/chat-ui/StepShell.tsx) | `Accordion`、`AccordionItem` |
| [SubagentStep.tsx](../frontend/src/features/chatbot/components/chat-ui/SubagentStep.tsx) | `ListItem`、`UnorderedList` |

### features/app（11）

| 檔案 | 匯入 |
| --- | --- |
| [AppSidebar.tsx](../frontend/src/features/app/components/AppSidebar.tsx) | `IconButton` |
| [ErrorBoundary.tsx](../frontend/src/features/app/components/ErrorBoundary.tsx) | `Button`、`InlineNotification`、`Theme` |
| [ErrorPage.tsx](../frontend/src/features/app/components/ErrorPage.tsx) | `Theme` |
| [MainLayout.tsx](../frontend/src/features/app/components/MainLayout.tsx) | `Content` |
| [NotFound.tsx](../frontend/src/features/app/components/NotFound.tsx) | `Button` |
| [ServerError.tsx](../frontend/src/features/app/components/ServerError.tsx) | `Button` |
| [UserMenu.tsx](../frontend/src/features/app/components/UserMenu.tsx) | `HeaderGlobalAction`、`HeaderPanel`、`Modal` |
| [WorkspaceToolBar.tsx](../frontend/src/features/app/components/WorkspaceToolBar.tsx) | `IconButton` |
| [AiAssistantNavButton.tsx](../frontend/src/features/app/components/workspace/AiAssistantNavButton.tsx) | `IconButton` |
| [ClassroomSwitcher.tsx](../frontend/src/features/app/components/workspace/ClassroomSwitcher.tsx) | `Popover`、`PopoverContent`、`Tag` |
| [WorkspaceTopNav.tsx](../frontend/src/features/app/components/workspace/WorkspaceTopNav.tsx) | `IconButton` |

### features/question-banks（11）

| 檔案 | 匯入 |
| --- | --- |
| [CodingQuestionEditPanel.tsx](../frontend/src/features/question-banks/components/CodingQuestionEditPanel.tsx) | `Button` |
| [CreateBankModal.tsx](../frontend/src/features/question-banks/components/CreateBankModal.tsx) | `Modal`、`Select`、`SelectItem`、`Stack`、`TextInput` |
| [ExamQuestionEditPanel.tsx](../frontend/src/features/question-banks/components/ExamQuestionEditPanel.tsx) | `Checkbox`、`Dropdown`、`IconButton`、`RadioButton`、`RadioButtonGroup`、`TextArea`、`TextInput` |
| [GlobalSaveIndicator.tsx](../frontend/src/features/question-banks/components/GlobalSaveIndicator.tsx) | `InlineLoading` |
| [ImportInboxModal.tsx](../frontend/src/features/question-banks/components/ImportInboxModal.tsx) | `Button`、`Loading`、`Modal`、`Tag` |
| [QuestionBankPreviewCard.tsx](../frontend/src/features/question-banks/components/QuestionBankPreviewCard.tsx) | `ClickableTile`、`Tag` |
| [QuestionBankProblemManagementPanel.tsx](../frontend/src/features/question-banks/components/QuestionBankProblemManagementPanel.tsx) | `Loading`、`Modal`、`Tile` |
| [QuestionBankSettingsGeneralPanel.tsx](../frontend/src/features/question-banks/components/QuestionBankSettingsGeneralPanel.tsx) | `TextArea`、`TextInput` |
| [QuestionEditModal.tsx](../frontend/src/features/question-banks/components/QuestionEditModal.tsx) | `Accordion`、`AccordionItem`、`Button`、`Modal`、`Tag` |
| [SaveToBankModal.tsx](../frontend/src/features/question-banks/components/SaveToBankModal.tsx) | `Loading`、`Modal`、`Select`、`SelectItem`、`Stack` |
| [QuestionBankDetailScreen.tsx](../frontend/src/features/question-banks/screens/QuestionBankDetailScreen.tsx) | `Breadcrumb`、`BreadcrumbItem`、`Button`、`ExpandableSearch`、`FluidDropdown`、`Loading`、`Stack`、`Tile` |

### features/admin（8）

| 檔案 | 匯入 |
| --- | --- |
| [SystemLayout.tsx](../frontend/src/features/admin/components/SystemLayout.tsx) | `Breadcrumb`、`BreadcrumbItem` |
| [UpgradeConfirmModal.tsx](../frontend/src/features/admin/components/UpgradeConfirmModal.tsx) | `InlineNotification`、`Modal` |
| [UpgradeProgress.tsx](../frontend/src/features/admin/components/UpgradeProgress.tsx) | `Button`、`InlineNotification`、`ProgressIndicator`、`ProgressStep` |
| [IngressScreen.tsx](../frontend/src/features/admin/screens/IngressScreen.tsx) | `Button`、`InlineNotification`、`StructuredListBody`、`StructuredListCell`、`StructuredListHead`、`StructuredListRow`、`StructuredListWrapper`、`Tag` |
| [ServiceStatusScreen.tsx](../frontend/src/features/admin/screens/ServiceStatusScreen.tsx) | `Button`、`InlineNotification`、`StructuredListBody`、`StructuredListCell`、`StructuredListHead`、`StructuredListRow`、`StructuredListWrapper`、`Tag`、`Tile` |
| [SystemOverviewScreen.tsx](../frontend/src/features/admin/screens/SystemOverviewScreen.tsx) | `ClickableTile`、`Tag` |
| [SystemVersionScreen.tsx](../frontend/src/features/admin/screens/SystemVersionScreen.tsx) | `Button`、`InlineNotification`、`Tile` |
| [UserManagementScreen.tsx](../frontend/src/features/admin/screens/UserManagementScreen.tsx) | `Button`、`ButtonSet`、`InlineNotification`、`Modal`、`Select`、`SelectItem`、`Table`、`TableBody`、`TableCell`、`TableContainer`、`TableHead`、`TableHeader`、`TableRow`、`Tag`、`TextInput`、`Tile` |

### shared/layout（4）

| 檔案 | 匯入 |
| --- | --- |
| [AdminShellLayout.tsx](../frontend/src/shared/layout/AdminShellLayout.tsx) | `Header`、`HeaderGlobalBar`、`SideNav`、`SideNavItems`、`SideNavLink` |
| [ContainerCard.tsx](../frontend/src/shared/layout/ContainerCard.tsx) | `Layer` |
| [QJudgeHeroWidget.tsx](../frontend/src/shared/layout/QJudgeHeroWidget.tsx) | `Theme` |
| [SolverLayout.tsx](../frontend/src/shared/layout/SolverLayout.tsx) | `Button`、`IconButton` |

### features/problems（3）

| 檔案 | 匯入 |
| --- | --- |
| [BasicInfoSection.tsx](../frontend/src/features/problems/components/edit/problemForm/sections/BasicInfoSection.tsx) | `Button`、`ComposedModal`、`DismissibleTag`、`FilterableMultiSelect`、`InlineNotification`、`ModalBody`、`ModalFooter`、`ModalHeader`、`NumberInput`、`OverflowMenu`、`OverflowMenuItem`、`Select`、`SelectItem`、`Stack`、`TextInput` |
| [LanguageConfigSection.tsx](../frontend/src/features/problems/components/edit/problemForm/sections/LanguageConfigSection.tsx) | `Accordion`、`AccordionItem`、`Button`、`Layer`、`Tag`、`TextInput`、`Toggle` |
| [TestCasesSection.tsx](../frontend/src/features/problems/components/edit/problemForm/sections/TestCasesSection.tsx) | `Button`、`DataTable`、`IconButton`、`Modal`、`NumberInput`、`RadioButton`、`RadioButtonGroup`、`Table`、`TableBody`、`TableCell`、`TableContainer`、`TableHead`、`TableHeader`、`TableRow`、`TableToolbar`、`TableToolbarContent`、`Tag`、`TextArea` |

### shared/ai（2）

| 檔案 | 匯入 |
| --- | --- |
| [ArtifactPreview.tsx](../frontend/src/shared/ai/ArtifactPreview.tsx) | `DataTable`、`InlineLoading`、`Table`、`TableBody`、`TableCell`、`TableContainer`、`TableHead`、`TableHeader`、`TableRow` |
| [ModelSelect.tsx](../frontend/src/shared/ai/ModelSelect.tsx) | `Dropdown` |

### shared/contexts（1）

| 檔案 | 匯入 |
| --- | --- |
| [ToastContext.tsx](../frontend/src/shared/contexts/ToastContext.tsx) | `ActionableNotification`、`ToastNotification` |

## 圖示

Kit 使用的圖示包含 `Checkmark`、`CheckmarkFilled`、`ChevronDown`、`ChevronLeft`、`ChevronRight`、`CircleDash`、`Close`、`ErrorFilled`、`InProgress`、`Menu`、`Search`、`SidePanelClose`、`SidePanelOpen`、`WarningAltFilled`。

其餘正式程式使用的圖示如下，已排除上列名稱。

- `Add`、`AiLaunch`、`ApplicationWeb`、`ArrowDown`、`ArrowLeft`、`ArrowRight`、`ArrowUp`、`ArrowUpRight`、`Asleep`、`BareMetalServer`、`Book`、`Boolean`
- `Bot`、`Bullhorn`、`Calendar`、`Catalog`、`ChartColumn`、`ChartLine`、`Chat`、`Checkbox`、`CheckmarkOutline`、`Chemistry`、`ChevronUp`、`CloseFilled`
- `CloudUpload`、`Code`、`Connect`、`Copy`、`CopyFile`、`Csv`、`Dashboard`、`DataBase`、`DataTable`、`Document`、`DocumentAdd`、`DocumentBlank`
- `DocumentExport`、`DocumentImport`、`DocumentTasks`、`DocumentView`、`DotMark`、`Download`、`Draggable`、`Edit`、`Education`、`Erase`、`EventSchedule`、`FaceActivated`
- `Filter`、`FitToScreen`、`Flag`、`FlagFilled`、`FunctionMath`、`GroupObjects`、`Heading`、`Help`、`Home`、`Hourglass`、`Identification`、`Image`
- `ImageSearch`、`Information`、`Keyboard`、`Language`、`Laptop`、`Launch`、`Light`、`Link`、`ListBoxes`、`ListBulleted`、`ListChecked`、`ListNumbered`
- `Location`、`Locked`、`Login`、`LogoGithub`、`Logout`、`MachineLearningModel`、`Maximize`、`MisuseOutline`、`Network_3`、`OpenPanelLeft`、`OverflowMenuHorizontal`、`OverflowMenuVertical`
- `PauseFilled`、`Pen`、`Pin`、`Play`、`PlayFilled`、`Policy`、`QrCode`、`Quotes`、`RadioButton`、`RecentlyViewed`、`Redo`、`Renew`
- `Report`、`Reset`、`Rocket`、`Rotate`、`Save`、`Scan`、`Screen`、`ScreenOff`、`SendAlt`、`Settings`、`SettingsAdjust`、`Shuffle`
- `Stop`、`StopFilled`、`Subtract`、`Sun`、`Tablet`、`Tag`、`Task`、`TaskApproved`、`TaskComplete`、`TaskEdit`、`TextAlignLeft`、`TextBold`
- `TextFont`、`TextItalic`、`Time`、`Timer`、`Translate`、`TrashCan`、`Trophy`、`Undo`、`Unlocked`、`Upgrade`、`UserAvatar`、`UserMultiple`
- `Video`、`VideoOff`、`View`、`Warning`、`WarningAlt`、`WarningFilled`、`Wifi`、`WifiOff`、`ZoomIn`

## SCSS

以下統計整個 src 中直接引用 Carbon 的 Sass 檔案，包含全域樣式。

- `@carbon/colors`（3 個檔案）
- `@carbon/layout`（73 個檔案）
- `@carbon/react`（1 個檔案）
- `@carbon/react/scss/breakpoint`（1 個檔案）
- `@carbon/react/scss/colors`（6 個檔案）
- `@carbon/react/scss/spacing`（9 個檔案）
- `@carbon/react/scss/theme`（8 個檔案）
- `@carbon/react/scss/type`（9 個檔案）
- `@carbon/styles/scss/breakpoint`（2 個檔案）
- `@carbon/styles/scss/config`（1 個檔案）
- `@carbon/styles/scss/utilities/z-index`（1 個檔案）
- `@carbon/type`（34 個檔案）

## 僅供Storybook的引用檔案

| 檔案 | React | 圖示 |
| --- | --- | --- |
| [ComposerBar.stories.tsx](../frontend/src/features/chatbot/components/chat-ui/__stories__/ComposerBar.stories.tsx) | `Theme` | — |
| [PaperExamWorkbench.stories.tsx](../frontend/src/features/contest/components/exam/PaperExamWorkbench.stories.tsx) | `Button`、`Theme` | — |
| [GradingQuestionRail.stories.tsx](../frontend/src/features/contest/screens/settings/grading/workbench/GradingQuestionRail.stories.tsx) | `Theme` | — |
| [WorkbenchStudentRow.stories.tsx](../frontend/src/features/contest/screens/settings/grading/workbench/WorkbenchStudentRow.stories.tsx) | `Theme` | — |
| [SettingsPanel.stories.tsx](../frontend/src/shared/layout/SettingsPanel.stories.tsx) | `Button`、`NumberInput`、`Select`、`SelectItem`、`TextInput`、`Toggle` | — |
| [EmptyState.stories.tsx](../frontend/src/shared/ui/EmptyState.stories.tsx) | `Button` | `Add`、`Bullhorn`、`Trophy`、`UserMultiple` |
| [ThinkingPen.stories.tsx](../frontend/src/shared/ui/ThinkingPen.stories.tsx) | `IconButton`、`Theme` | — |
| [KpiCard.stories.tsx](../frontend/src/shared/ui/dataCard/KpiCard.stories.tsx) | — | `CheckmarkFilled`、`Trophy` |
| [FilterPopover.stories.tsx](../frontend/src/shared/ui/filter/FilterPopover.stories.tsx) | `Checkbox`、`Dropdown` | — |
| [FormatIcons.stories.tsx](../frontend/src/shared/ui/kit/FormatIcons.stories.tsx) | — | `Calendar` |
| [Tabs.stories.tsx](../frontend/src/shared/ui/kit/Tabs.stories.tsx) | — | `Calendar`、`Settings`、`UserMultiple` |
| [ConfirmModal.stories.tsx](../frontend/src/shared/ui/modal/ConfirmModal.stories.tsx) | `Button` | — |
| [SettingsModal.stories.tsx](../frontend/src/shared/ui/modal/SettingsModal.stories.tsx) | `Button`、`NumberInput`、`TextInput`、`Toggle` | `Security`、`Settings`、`UserMultiple`、`View` |

## 僅供測試的引用檔案

| 檔案 | React | 圖示 |
| --- | --- | --- |
| [ResultsHero.test.tsx](../frontend/src/features/contest/screens/exam/steps/results/ResultsHero.test.tsx) | — | `ChartColumn`、`UserMultiple` |
| [ScorePolicyMenu.test.tsx](../frontend/src/features/contest/screens/settings/grading/components/ScorePolicyMenu.test.tsx) | `OverflowMenuItem` | — |
| [AdminShellLayout.test.tsx](../frontend/src/shared/layout/AdminShellLayout.test.tsx) | — | `Dashboard` |
| [SolverLayout.test.tsx](../frontend/src/shared/layout/SolverLayout.test.tsx) | — | `DocumentBlank` |
| [StatusIndicator.test.tsx](../frontend/src/shared/ui/kit/StatusIndicator.test.tsx) | — | `Locked` |
| [Tabs.test.tsx](../frontend/src/shared/ui/kit/Tabs.test.tsx) | — | `Settings` |
