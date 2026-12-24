import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Checkmark, Copy } from "@carbon/icons-react";
import { SUBMISSION_POLL_INTERVAL_MS } from "@/core/config/status.config";
import type { SubmissionDetail, TestResult } from "@/core/entities/submission.entity";
import { useSubmissionApi } from "@/features/submissions/useSubmissionApi";
import { useCopyText } from "@/shared/hooks/useCopyText";
import { QJudgeEditor } from "@/shared/ui/editor/QJudgeEditor";
import {
  Button, Dialog, DialogBar, DialogBody, DialogClose, DialogMeta, DialogTitle,
  SkeletonBlock, SkeletonLine, Tabs, Tooltip,
} from "@/shared/ui/kit";
import { TestResultDetail } from "@/shared/ui/submission";
import { formatDate, getLanguageLabel } from "@/shared/utils/format";
import { SubmissionStatus } from "@/shared/ui/submission/SubmissionStatus";
import styles from "./SubmissionDetailModal.module.scss";

interface SubmissionDetailModalProps {
  submissionId: string | null;
  isOpen: boolean;
  onClose: () => void;
  renderProblemTitle?: (submission: SubmissionDetail) => ReactNode;
}

const waiting = (status?: string) => status === "pending" || status === "judging";
const useLabels = () => useTranslation("contest", { keyPrefix: "studentWorkspace.coding.history" });

export function SubmissionDetailModal({ submissionId, isOpen, onClose, renderProblemTitle }: SubmissionDetailModalProps) {
  const { t } = useLabels();
  return (
    <Dialog open={isOpen} onClose={onClose} size="lg" className={styles.dialog}>
      <DialogBar>
        <DialogTitle className={styles.dialogTitle}>{t("detail", "繳交詳情")}</DialogTitle>
        <DialogMeta>#{submissionId}</DialogMeta>
        <DialogClose label={t("close", "關閉")} />
      </DialogBar>
      <DialogBody className={styles.body}>
        {isOpen && submissionId && <Detail key={submissionId} id={submissionId} renderProblemTitle={renderProblemTitle} />}
      </DialogBody>
    </Dialog>
  );
}

type TitleProps = Pick<SubmissionDetailModalProps, "renderProblemTitle">;

function Detail({ id, renderProblemTitle }: { id: string } & TitleProps) {
  const { t } = useLabels();
  const { scope, api } = useSubmissionApi();
  const { data, error, isLoading } = useQuery({
    queryKey: ["submissionDetail", id, scope],
    queryFn: () => api.getSubmission(id),
    retry: false,
    gcTime: 0,
    refetchInterval: query => waiting(query.state.data?.status) ? SUBMISSION_POLL_INTERVAL_MS : false,
  });
  if (isLoading) return <div className={styles.loading}><SkeletonLine width="45%" /><SkeletonBlock height={320} /></div>;
  if (error || !data) return (
    <p role="alert" className={styles.message}>
      {error?.message === "Permission denied" ? t("denied", "您沒有權限查看此提交的詳細內容。") : t("failed", "提交不存在或無法載入")}
    </p>
  );
  return <Content submission={data} renderProblemTitle={renderProblemTitle} />;
}

function Content({ submission, renderProblemTitle }: { submission: SubmissionDetail } & TitleProps) {
  const { t } = useLabels();
  const { t: problemText } = useTranslation("problem");
  const [tab, setTab] = useState<"code" | "results">("code");
  const { isCopied, copy } = useCopyText();
  const copyLabel = isCopied ? t("copied", "已複製") : t("copy", "複製程式碼");
  const pending = waiting(submission.status);
  const metrics = [
    [t("score"), submission.score ?? "—"],
    [t("runtime"), pending || submission.execTime == null ? "—" : submission.execTime + " ms"],
    [t("memory", "記憶體使用"), pending || submission.memoryUsage == null ? "—" : submission.memoryUsage + " MB"],
  ] as const;
  return (
    <>
      <div className={styles.summary}>
        <div className={styles.title}>
          <h3>{renderProblemTitle?.(submission) ?? (submission.problem?.title || submission.problemTitle || submission.problemId)}</h3>
          <SubmissionStatus status={submission.status} />
        </div>
        <div className={styles.meta}>
          {submission.problem && <span>{problemText("difficulty." + submission.problem.difficulty)}</span>}
          <span>{getLanguageLabel(submission.language)}</span>
          <span>{submission.user?.username || submission.username || submission.userId}</span>
          <time dateTime={submission.createdAt}>{formatDate(submission.createdAt)}</time>
        </div>
        <dl className={styles.metrics}>
          {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {submission.errorMessage && <pre className={styles.error}>{submission.errorMessage}</pre>}
      </div>
      <div className={styles.tabs}>
        <Tabs<"code" | "results"> label={t("detail")} size="sm" current={tab} onSelect={setTab}
          tabs={[{ key: "code", label: t("code", "程式碼") }, { key: "results", label: t("results", "測試結果") }]}>
          {tab === "code" ? (
            <div className={styles.code}>
              <QJudgeEditor language={submission.language} value={submission.code}
                options={{ readOnly: true, domReadOnly: true, fontSize: 14, renderLineHighlight: "none" }} />
              <Tooltip label={copyLabel}>
                <Button className={styles.copy} kind="ghost" size="sm" aria-label={copyLabel} onClick={() => copy(submission.code)}>
                  {isCopied ? <Checkmark size={16} /> : <Copy size={16} />}
                </Button>
              </Tooltip>
            </div>
          ) : submission.results?.length ? (
            <Results results={submission.results} />
          ) : <p className={styles.message}>{pending ? t("judging", "評測中") : t("noResults", "尚無測試結果")}</p>}
        </Tabs>
      </div>
    </>
  );
}

function Results({ results }: { results: TestResult[] }) {
  const { t } = useLabels();
  const [failedOnly, setFailedOnly] = useState(false);
  const [picked, setPicked] = useState<TestResult["id"]>();
  const failed = (row: TestResult) => !["AC", "passed", "info"].includes(row.status);
  const firstFailure = results.find(failed);
  const visible = (row: TestResult) => !failedOnly || !firstFailure || failed(row);
  const selected = results.find(row => row.id === picked && visible(row)) ?? firstFailure ?? results[0];
  return (
    <div className={styles.results}>
      <div className={styles.cases}>
        {firstFailure && (
          <Button size="sm" kind="ghost" aria-pressed={failedOnly} onClick={() => setFailedOnly(!failedOnly)}>
            {failedOnly ? t("all", "顯示全部") : t("failedOnly", "只看未通過")}
          </Button>
        )}
        {results.map((row, index) => !visible(row) ? null : (
          <button type="button" key={row.id} className={styles.case} aria-pressed={row.id === selected.id}
            onClick={() => setPicked(row.id)}>
            #{index + 1} <SubmissionStatus status={row.status} />
          </button>
        ))}
      </div>
      <div className={styles.detail} key={selected.id}>
        <TestResultDetail variant="inline" index={results.indexOf(selected) + 1} result={selected} />
      </div>
    </div>
  );
}
