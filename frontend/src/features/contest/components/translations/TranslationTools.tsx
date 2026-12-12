import { useCallback, useEffect, useRef, useState } from "react";
import { Translate } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, DialogAction, DialogBar, DialogBody, DialogClose, DialogFooter, DialogTitle, Select } from "@/shared/ui/kit";
import {
  getContestTranslations, saveContestTranslation, startContestTranslations,
  type ContestTranslationQuestion,
} from "@/infrastructure/api/repositories/contestTranslations.repository";
import { inProgress, languageName, languageOptions, needsUpdate, pendingPairs } from "./translationState";
import { TranslationFields } from "./TranslationFields";
import styles from "./TranslationTools.module.scss";

interface Props {
  contestId: string;
  currentId?: string;
  sourceRevision?: unknown;
  flushSource?: () => Promise<void>;
}

type View = "batch" | "review" | null;
export function TranslationTools({ contestId, currentId, sourceRevision, flushSource }: Props) {
  const { t } = useTranslation("contest");
  const [view, setView] = useState<View>(null);
  const [state, setState] = useState<Awaited<ReturnType<typeof getContestTranslations>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [selectedTargets, setTargets] = useState<string[]>();
  const [source, setSource] = useState("");
  const [questionId, setQuestionId] = useState("");
  const [language, setLanguage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [leaveWarning, setLeaveWarning] = useState(false);
  const [batchTotal, setBatchTotal] = useState(0);
  const latest = useRef(0);
  const transaction = useRef(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const request = ++latest.current;
    const next = await getContestTranslations(contestId, signal);
    if (!signal?.aborted && request === latest.current) {
      setState(next);
      setError(false);
    }
    return next;
  }, [contestId]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [refresh, sourceRevision]);

  const questions = state?.questions ?? [];
  const versions = questions.flatMap(q => q.versions);
  const active = versions.filter(inProgress).length;
  const stale = versions.filter(needsUpdate);
  const failed = versions.filter(v => v.status === "failed").length;
  const reviewCount = versions.filter(v => Object.keys(v.suggestions).length).length;
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try { await refresh(); } catch { if (alive) setError(true); }
      if (alive) timer = setTimeout(() => void poll(), 1100);
    };
    timer = setTimeout(() => void poll(), 800);
    return () => { alive = false; clearTimeout(timer); };
  }, [active, refresh]);

  const q = questions.find(item => item.id === questionId) ?? questions.find(item => item.id === currentId) ?? questions[0];
  const v = q?.versions.find(item => item.language === language) ?? q?.versions[0];
  const effectiveSources = new Set(questions.map(item => source || item.source_language));
  const options = languageOptions.filter(option => effectiveSources.size !== 1 || !effectiveSources.has(option.value));
  const targets = (selectedTargets ?? [effectiveSources.has("zh-TW") ? "en" : "zh-TW"])
    .filter(value => options.some(option => option.value === value));
  const pairs = pendingPairs(questions, targets, source);

  // Both a second click and a delayed poll can arrive while a write is in flight.
  async function perform(work: () => Promise<void>) {
    if (transaction.current) return false;
    transaction.current = true;
    setBusy(true);
    setError(false);
    try {
      await work();
      await refresh();
      return true;
    } catch {
      // Earlier languages in a batch may already be queued; resume their progress.
      await refresh().catch(() => undefined);
      setError(true);
      return false;
    } finally {
      transaction.current = false;
      setBusy(false);
    }
  }

  async function open(next: View) {
    const needsReview = (item: ContestTranslationQuestion) => item.versions.some(v => Object.keys(v.suggestions).length > 0);
    const current = questions.find(item => item.id === currentId);
    const focus = next === "review" && (!current || !needsReview(current))
      ? questions.find(needsReview) ?? current : current;
    setQuestionId(focus?.id ?? currentId ?? "");
    setLanguage(focus?.versions.find(v => Object.keys(v.suggestions).length)?.language ?? "");
    setView(next);
    await perform(async () => { await flushSource?.(); });
  }

  function start(syncOnly: boolean) {
    void perform(async () => {
      await flushSource?.();
      if (!syncOnly) {
        await startContestTranslations(contestId, {
          target_languages: targets,
          ...(source ? { source_language: source } : {}),
        });
        setBatchTotal(pairs.length);
      } else {
        const current = await getContestTranslations(contestId);
        const grouped = new Map<string, string[]>();
        for (const question of current.questions) {
          for (const version of question.versions.filter(needsUpdate)) {
            const group = grouped.get(version.language) ?? [];
            group.push(question.id);
            grouped.set(version.language, group);
          }
        }
        setBatchTotal([...grouped.values()].reduce((n, ids) => n + ids.length, 0));
        for (const [target, ids] of grouped) {
          await startContestTranslations(contestId, { target_languages: [target], question_ids: ids });
        }
      }
      setView(null);
    });
  }

  function close() {
    if (dirty) setLeaveWarning(true);
    else setView(null);
  }

  const questionLabel = (item: ContestTranslationQuestion, i: number) => {
    const text = (item.fields.title || item.fields.prompt || "").split("\n")[0].slice(0, 55);
    const waiting = item.versions.filter(inProgress).length;
    const status = waiting ? t("translations.progress", { count: waiting })
      : item.versions.some(v => Object.keys(v.suggestions).length) ? t("translations.reviewNeeded")
      : item.versions.some(needsUpdate) ? t("translations.sourceChanged") : "";
    return [t("translations.question", { n: i + 1 }), text, status].filter(Boolean).join(" · ");
  };
  const total = Math.max(batchTotal, active);
  const canEdit = Boolean(state?.can_edit);
  return (
    <div className={styles.tools}>
      <Button size="sm" onClick={() => void open("batch")}>
        <Translate size={16} aria-hidden="true" />{t("translations.batch")}
      </Button>
      {(versions.length > 0 || canEdit) && <Button kind="ghost" size="sm" onClick={() => void open("review")}>
        {t("translations.versions")}{reviewCount > 0 && ` · ${reviewCount}`}
      </Button>}
      {stale.length > 0 && canEdit && !active && <Button size="sm" disabled={busy} onClick={() => start(true)}>
        {t("translations.sync", { count: stale.length })}
      </Button>}
      {active > 0 && <span role="status" className={styles.progress}>
        <span className={styles.spinner} aria-hidden="true" />
        {t("translations.progress", { count: active })}
        {batchTotal > 0 && <progress value={total - active} max={total} aria-label={t("translations.batch")} />}
      </span>}
      {batchTotal > 0 && !active && !busy && !error && <span role="status" className={styles.progress}>
        {failed ? t("translations.failed", { count: failed }) : t("translations.completed")}
      </span>}
      {error && !view && <span role="alert">{t("translations.error")}</span>}
      <Dialog open={Boolean(view)} onClose={close} size={view === "review" ? "lg" : "md"}>
        <DialogBar><DialogTitle>{t(view === "review" ? "translations.versions" : "translations.batch")}</DialogTitle>
          <DialogClose label={t("translations.close")} /></DialogBar>
        <DialogBody className={styles.panel}>
          {error && <div role="alert">{t("translations.error")} <Button size="sm" onClick={() => void perform(async () => { await flushSource?.(); })}>{t("translations.reload")}</Button></div>}
          {!state && !error && <span role="status">{t("translations.loading")}</span>}
          {state && !canEdit && <p>{t("translations.readOnly")}</p>}
          {state && view === "batch" && <>
            <Select label={t("translations.original")} value={source} onChange={setSource}
              options={[{ value: "", label: t("translations.perQuestion") }, ...languageOptions]} disabled={busy || !canEdit} />
            <fieldset className={styles.choices} disabled={busy || !canEdit}>
              <legend>{t("translations.targets")}</legend>
              {options.map(option => <label key={option.value}>
                <input type="checkbox" checked={targets.includes(option.value)} onChange={e =>
                  setTargets(e.target.checked ? [...targets, option.value] : targets.filter(value => value !== option.value))} />
                {option.label}
              </label>)}
            </fieldset>
            {targets.length > 0 && pairs.length === 0 && !active && <span>{t("translations.upToDate")}</span>}
          </>}
          {state && view === "review" && q && <>
            <Select label={t("translations.questionLabel")} value={q.id}
              options={questions.map((item, i) => ({ value: item.id, label: questionLabel(item, i) }))}
              onChange={setQuestionId} disabled={busy || dirty} />
            <Select label={t("translations.original")} value={q.source_language} options={languageOptions}
              disabled={!canEdit || busy || dirty || !!active} onChange={value => void perform(async () => {
                await saveContestTranslation(contestId, { question_id: q.id, source_language: value });
              })} />
            {v ? <>
              <Select label={t("translations.version")} value={v.language}
                options={q.versions.map(item => ({ value: item.language, label: languageName(item.language) }))}
                onChange={setLanguage} disabled={busy || dirty} />
              {inProgress(v) && <span role="status">{t("translations.progress", { count: 1 })}</span>}
              {v.status === "failed" && <span role="status">{t("translations.failed", { count: 1 })}</span>}
              {dirty && leaveWarning && <p role="alert">{t("translations.unsaved")}</p>}
              <TranslationFields key={q.id + v.language} question={q} version={v}
                onDirtyChange={value => { setDirty(value); setLeaveWarning(false); }}
                disabled={!canEdit || busy || inProgress(v)}
                save={(fields, revision) => perform(async () => {
                  await saveContestTranslation(contestId, { question_id: q.id, language: v.language, fields, revision });
                })} />
            </> : <span>{t("translations.noVersion")}</span>}
          </>}
        </DialogBody>
        {view === "batch" && <DialogFooter>
          <DialogAction disabled={!canEdit || busy || !!active || !pairs.length || error} onClick={() => start(false)}>
            {t("translations.start", { count: pairs.length })}
          </DialogAction>
        </DialogFooter>}
      </Dialog>
    </div>
  );
}
