## 대회 유형과 답안 작성 화면

아래 경로는 `frontend/src/features/contest`를 기준으로 합니다.

- `modules/types.ts`에서 `ContestTypeModule`을 정의하고 `modules/registry.ts`에 유형별 진입 경로, 내보내기 형식을 등록합니다.
- `screens/ContestSolveScreen.tsx`가 답안 작성 화면을 표시합니다. 필기시험은 답안지를 열고 코딩 시험은 표시 순서상 첫 문제를 엽니다. 개인별로 시간을 재는 시험은 시작 전에 문제 목록이 없어도 진입 경로를 유지해야 합니다.
- `components/admin/ContestExportDialog.tsx`는 `exportTargets` 순서대로 형식을 표시합니다. 권한은 백엔드에서 확인합니다.

## 교사용 작업 공간

`domain/examLifecycle.ts`에서 단계와 경로를 정의합니다. `screens/exam/ExamWorkspaceScreen.tsx`는 출제, 공개, 감독, 성적 화면을 불러옵니다. 편집과 채점은 `screens/settings/ContestWorkbenchScreen.tsx`도 확인하세요.

## 대회 유형 추가

1. 백엔드 지원 여부와 `../../core/entities/contest.entity.ts`의 `ContestType`을 확인하고 답안 화면을 연결한 뒤 `getAnsweringEntryPath`, `exportTargets`를 등록합니다.
2. `domain/contestRoutePolicy.ts`, 사전 점검, 교사 리허설, 시험 작업 공간을 검토하고 권한과 감독 규칙을 유지합니다.
3. `modules/registry.test.tsx`에서 진입 경로, 화면 선택, 내보내기 순서를 검증하고 영향을 받는 교사 동작도 테스트합니다.
