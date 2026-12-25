import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Locked } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { GradeAppealDetail } from "@/core/entities/gradeAppeal.entity";
import { closeGradeAppeal, createGradeAppeal, getGradeAppeal, reopenGradeAppeal, sendGradeAppealMessage } from "@/infrastructure/api/repositories/gradeAppeals.repository";
import { EnvelopeError } from "@/infrastructure/api/envelope";
import { useToast } from "@/shared/contexts/ToastContext";
import { formatDate } from "@/shared/utils/format";
import { Avatar } from "@/shared/ui/avatar";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { Button, Dialog, DialogBar, DialogBody, DialogClose, DialogTitle, Tag, TextArea } from "@/shared/ui/kit";
import AnswerDisplay from "./exam/AnswerDisplay";
import { formatScore } from "../utils/scoreFormat";
import GradeAppealStatusTag from "./GradeAppealStatusTag";
import styles from "./GradeAppeals.module.scss";

interface Props {
  contestId: string;
  appealId?: number;
  answerId?: number;
  questionPrompt?: string;
  questionLabel?: string;
  managing: boolean;
  gradingHref?: string;
  onClose: () => void;
  onChanged: (ticket: GradeAppealDetail) => void;
  inline?: boolean;
  /** Show the question and the saved answer; off where the page already shows them. */
  showContext?: boolean;
  refreshKey?: number;
}

export default function GradeAppealDialog({ contestId, appealId, answerId, questionPrompt, questionLabel, managing, gradingHref, onClose, onChanged, inline = false, showContext = true, refreshKey = 0 }: Props) {
  const [ticket, setTicket] = useState<GradeAppealDetail | null>(null);
  const [currentId, setCurrentId] = useState(appealId);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(!!appealId);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const pendingRefresh = useRef<number | undefined>(undefined);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const messageInputId = useId();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { t } = useTranslation("contest");
  const loadFailure = t("gradeAppeal.loadFailed", "申訴載入失敗，請重新整理。");
  const onLoaded = inline ? onChanged : undefined;
  const load = useCallback(async (id: number) => {
    if (savingRef.current) {
      pendingRefresh.current = id;
      return;
    }
    const version = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const data = await getGradeAppeal(contestId, id);
      if (version === generation.current) {
        setTicket(data);
        return data;
      }
    } catch (e) {
      if (version === generation.current) {
        setTicket(null);
        setError(e instanceof Error ? e.message : loadFailure);
      }
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [contestId, loadFailure]);
  useEffect(() => {
    if (appealId) void load(appealId).then(data => {
      if (data) onLoaded?.(data);
    });
    return () => { generation.current += 1; pendingRefresh.current = undefined; };
  }, [appealId, load, onLoaded, refreshKey]);

  const reopening = ticket?.status === "closed" && !managing;
  const refreshTicket = async (id: number) => {
    const data = await load(id);
    if (data) onChanged(data);
  };
  const startSaving = () => {
    savingRef.current = true;
    // Reads started before the mutation must not replace its result or error state.
    generation.current += 1;
    setLoading(false);
    setSaving(true);
  };
  const finishSaving = async () => {
    savingRef.current = false;
    setSaving(false);
    const id = pendingRefresh.current;
    pendingRefresh.current = undefined;
    if (id !== undefined) await refreshTicket(id);
  };
  const send = async () => {
    if (savingRef.current || !draft.trim() || Array.from(draft.trim()).length > 5000) return;
    startSaving();
    try {
      const data = currentId
        ? reopening
          ? await reopenGradeAppeal(contestId, currentId, draft.trim())
          : await sendGradeAppealMessage(contestId, currentId, draft.trim())
        : await createGradeAppeal(contestId, answerId!, draft.trim());
      setTicket(data);
      setCurrentId(data.id);
      if (!("created" in data) || data.created) {
        setDraft("");
      } else {
        showToast({ kind: "info", title: t("gradeAppeal.alreadyExists", "此題已有申訴"), subtitle: t("gradeAppeal.draftKept", "已保留草稿，請確認對話後送出留言。") });
      }
      setError("");
      if (reopening) showToast({ kind: "success", title: t("gradeAppeal.reopened", "申訴已重新開啟") });
      onChanged(data);
    } catch (e) {
      showToast({ kind: "error", title: reopening ? t("gradeAppeal.reopenFailed", "重開申訴失敗") : t("gradeAppeal.sendFailed", "留言未送出"), subtitle: e instanceof Error ? e.message : t("gradeAppeal.tryLater", "請稍後再試。") });
      if (e instanceof EnvelopeError && [403, 404].includes(e.status)) {
        setTicket(null);
        setError(e.message);
      } else if (e instanceof EnvelopeError && e.status === 409 && currentId) {
        await refreshTicket(currentId);
      }
    } finally { await finishSaving(); }
  };
  const close = async () => {
    if (!currentId || savingRef.current) return;
    startSaving();
    try {
      const data = await closeGradeAppeal(contestId, currentId);
      setTicket(data);
      setDraft("");
      onChanged(data);
      showToast({ kind: "success", title: t("gradeAppeal.closedToast", "申訴已結案") });
    } catch (e) {
      showToast({ kind: "error", title: t("gradeAppeal.closeFailed", "結案失敗"), subtitle: e instanceof Error ? e.message : t("gradeAppeal.tryLater", "請稍後再試。") });
      if (e instanceof EnvelopeError && [403, 404].includes(e.status)) {
        setTicket(null);
        setError(e.message);
      }
    } finally { await finishSaving(); }
  };
  const displayLabel = ticket?.question_label ?? questionLabel ?? (ticket ? String(ticket.question_order + 1) : undefined);
  const tooLong = Array.from(draft.trim()).length > 5000;
  const closed = ticket?.status === "closed";
  const content = (
      <div className={`${styles.root} ${inline ? styles.inlineContent : styles.dialogContent}`}>
        <div className={styles.toolbar}>
          {ticket && <GradeAppealStatusTag appeal={ticket} />}
          {ticket && <span className={styles.meta}>{ticket.student_username} · {t("gradeAppeal.currentScore", "目前成績")} {formatScore(ticket.current_score)} / {formatScore(ticket.current_max_score)}</span>}
          <span className={styles.toolbarActions}>
            {managing && gradingHref && <a className={styles.gradingLink} href={gradingHref}>{t("gradeAppeal.openGrading", "前往批改")}</a>}
          </span>
        </div>
        <p className={styles.meta}>{managing
          ? t("gradeAppeal.reviewRuleStaff", "請依交卷時的原答案與相同評分規則複核；不得要求補作答或以新增內容給分。")
          : t("gradeAppeal.reviewRuleStudent", "請說明交卷時的原答案，或指出可能漏評、誤判的部分；不得補作答。")}</p>
        {loading ? <div className={styles.loading} aria-busy="true" /> : error ? (
          <p className={styles.error} role="alert">{error}</p>
        ) : <>
          {showContext && <section className={styles.context} aria-label={t("gradeAppeal.contextRegion", "申訴題目與作答")}>
            <h4 className={styles.sectionTitle}>{t("gradeAppeal.question", "題目")}</h4>
            <MarkdownRenderer>{ticket?.answer.question_prompt ?? ticket?.question_prompt ?? questionPrompt ?? t("gradeAppeal.promptFallback", "請說明這題需要重新檢視的部分。")}</MarkdownRenderer>
            {ticket && <>
              <AnswerDisplay questionType={ticket.answer.question_type} answerFormat={ticket.answer_format} answerContent={ticket.answer.answer} options={ticket.answer.question_options} correctAnswer={null} showCorrectness={false} />
              {ticket.answer.feedback && <div className={styles.feedback}>
                <h4 className={styles.sectionTitle}>{t("gradeAppeal.feedback", "批改評語")}</h4>
                <MarkdownRenderer>{ticket.answer.feedback}</MarkdownRenderer>
              </div>}
            </>}
          </section>}
          <section aria-label={t("gradeAppeal.thread", "申訴對話")} className={styles.conversation}>
            <h4 className={styles.sectionTitle}>{t("gradeAppeal.thread", "申訴對話")}{ticket ? ` · ${ticket.messages.length}` : ""}</h4>
            <ol className={styles.thread}>
              {ticket?.messages.map(message => {
                if (message.kind === "system" && message.grade_change) {
                  const { score, feedback } = message.grade_change;
                  const points = (value: number | null) => value === null
                    ? t("gradeAppeal.pendingGrade", "未批改") : formatScore(value);
                  const empty = t("gradeAppeal.emptyFeedback", "無評語");
                  return <li className={styles.change} key={message.id}>
                    <div className={styles.byline}>
                      <Tag tone="neutral">{t("gradeAppeal.system", "系統")}</Tag>
                      <time className={styles.time} dateTime={message.created_at}>{formatDate(message.created_at, { includeSeconds: true })}</time>
                    </div>
                    {score && <p className={styles.content}>
                      {t("gradeAppeal.rawGrade", "原始評分")} {points(score.before)} → {points(score.after)} / {formatScore(score.max)}
                    </p>}
                    {feedback && <>
                      <p className={styles.content}>{t("gradeAppeal.previousFeedback", "原評語")} · {feedback.before || empty}</p>
                      <p className={styles.content}>{t("gradeAppeal.updatedFeedback", "新評語")} · {feedback.after || empty}</p>
                    </>}
                  </li>;
                }
                const fromStudent = message.author_id === ticket.student_id;
                return <li className={styles.post} key={message.id}>
                  <div className={styles.rail}><Avatar identity={message.author_id ?? undefined} name={message.author_username} url={message.author_avatar_url ?? undefined} size="sm" /></div>
                  <div className={styles.body}>
                    <div className={styles.byline}>
                      <span className={styles.author}>{message.author_username}</span>
                      <Tag tone={fromStudent ? "neutral" : "accent"}>{fromStudent ? t("gradeAppeal.roleStudent", "考生") : t("gradeAppeal.roleStaff", "教師")}</Tag>
                      {user && String(message.author_id) === String(user.id) && <span className={styles.meta}>{t("gradeAppeal.you", "（你）")}</span>}
                      <time className={styles.time} dateTime={message.created_at}>{formatDate(message.created_at, { includeSeconds: true })}</time>
                    </div>
                    <p className={styles.content}>{message.content}</p>
                  </div>
                </li>;
              })}
              {closed && <li className={styles.post}>
                <div className={styles.rail}><span className={styles.railIcon}><Locked size={16} /></span></div>
                <p className={`${styles.body} ${styles.meta}`} role="status">{managing ? t("gradeAppeal.closedNoteStaff", "此申訴已結案，可查閱對話。") : t("gradeAppeal.closedNoteStudent", "此申訴已結案。如仍有疑問，請填寫理由重新開啟，原對話將保留。")}</p>
              </li>}
              {(!closed || reopening) && <li className={styles.post}>
                <div className={styles.rail}><Avatar identity={user?.id} name={user?.username} url={user?.profile?.avatar_url ?? undefined} size="sm" /></div>
                <div className={styles.composer}>
                  <TextArea id={messageInputId} label={reopening ? t("gradeAppeal.reopenReason", "重開理由") : managing ? t("gradeAppeal.staffReply", "複核回覆") : t("gradeAppeal.studentExplain", "說明原答案（不得補作答）")} value={draft} onChange={e => setDraft(e.target.value)} error={tooLong ? t("gradeAppeal.tooLong", "請將訊息縮短至 5000 字內。") : undefined} rows={3} disabled={saving} />
                  <div className={styles.composerActions}>
                    {managing && currentId && <Button kind="ghost" size="sm" disabled={saving} onClick={() => void close()}>{t("gradeAppeal.close", "結案")}</Button>}
                    <Button kind="primary" size="sm" disabled={saving || !draft.trim() || tooLong} onClick={() => void send()}>{saving ? t("gradeAppeal.processing", "處理中…") : reopening ? t("gradeAppeal.reopen", "重新開啟申訴") : currentId ? managing ? t("gradeAppeal.sendReply", "送出回覆") : t("gradeAppeal.sendExplanation", "送出說明") : t("gradeAppeal.submit", "送出申訴")}</Button>
                  </div>
                </div>
              </li>}
            </ol>
          </section>
        </>}
      </div>
  );
  if (inline) return content;
  return (
    <Dialog open size="lg" onClose={onClose}>
      <DialogBar>
        <DialogTitle>{displayLabel ? `${t("gradeAppeal.title", "成績申訴")} · ${displayLabel}.` : t("gradeAppeal.title", "成績申訴")}</DialogTitle>
        <DialogClose label={t("common:button.close", "關閉")} />
      </DialogBar>
      <DialogBody>{content}</DialogBody>
    </Dialog>
  );
}
