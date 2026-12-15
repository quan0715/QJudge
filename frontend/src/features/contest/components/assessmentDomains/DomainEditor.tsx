import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Add, ArrowDown, ArrowUp, Edit, TrashCan } from "@carbon/icons-react";
import type { AssessmentDomain } from "@/core/entities/assessmentDomain.entity";
import { getDomainPlan, saveDomainPlan } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { Button, Choice, ConfirmDialog, TextInput } from "@/shared/ui/kit";
import styles from "./Domains.module.scss";

type Props = {
  contestId: string;
  questionId?: string;
  tiles?: { id: string; counted: boolean; score: number }[];
};

const LIMIT = 8;

/** A plan is scoped to one exam. The editor tab only changes membership of its own question. */
export function DomainEditor({ contestId, questionId, tiles = [] }: Props) {
  const { t } = useTranslation("contest");
  const client = useQueryClient();
  const queryKey = ["domain-plan", contestId];
  const plan = useQuery({ queryKey, queryFn: () => getDomainPlan(contestId) });
  const [editing, setEditing] = useState<{ name: string } | "new" | null>(null);
  const [removeName, setRemoveName] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const change = useMutation({
    mutationFn: (domains: AssessmentDomain[]) => saveDomainPlan(contestId, { revision: plan.data!.revision, domains }),
    onSuccess: (next) => {
      client.setQueryData(queryKey, next);
      void client.invalidateQueries({ queryKey: ["domain-results", contestId] });
      void client.invalidateQueries({ queryKey: ["my-domain-results", contestId] });
      setEditing(null);
      setRemoveName(null);
    },
    onError: () => {
      setEditing(null);
      setRemoveName(null);
      void plan.refetch();
    },
  });

  if (plan.isError) return <Button onClick={() => void plan.refetch()}>{t("domains.retry")}</Button>;
  if (!plan.data) return <span role="status">{t("domains.loading")}</span>;
  const domains = plan.data.domains;
  const name = draft.trim();
  const removing = domains.find(d => d.name === removeName);
  const original = editing && editing !== "new" ? editing.name : null;
  const duplicate = domains.some(d => d.name !== original && d.name.toLowerCase() === name.toLowerCase());
  const busy = change.isPending || plan.isFetching;
  function move(index: number, offset: number) {
    const next = domains.slice();
    next.splice(index + offset, 0, ...next.splice(index, 1));
    change.mutate(next);
  }
  function toggle(domain: AssessmentDomain, id: string) {
    const ids = domain.questions;
    const questions = ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id];
    change.mutate(domains.map(d => d === domain ? { ...domain, questions } : d));
  }
  const add = t("domains.add");
  const cancel = t("domains.cancel");
  const assigned = new Set(domains.flatMap(d => d.questions));
  return <div className={styles.editor}>
    <div className={styles.row}>
      <span>{questionId ? t("domains.choose") : t("domains.limit", { count: domains.length })}</span>
      {!editing && domains.length < LIMIT && <Button size="sm" disabled={busy}
        onClick={() => { setEditing("new"); setDraft(""); }}><Add />{add}</Button>}
    </div>
    {editing && <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      if (busy || duplicate || !name) return;
      change.mutate(editing === "new"
        ? [...domains, { name, questions: questionId ? [questionId] : [] }]
        : domains.map(d => d.name === original ? { ...d, name } : d));
    }}>
      <TextInput label={t("domains.name")} hideLabel autoFocus placeholder={t("domains.name")} value={draft}
        maxLength={32} disabled={busy} onChange={event => setDraft(event.target.value)}
        error={duplicate ? t("domains.duplicate") : undefined} />
      <Button type="submit" kind="primary" disabled={busy || duplicate || !name}>{editing === "new" ? add : t("domains.save")}</Button>
      <Button kind="ghost" disabled={busy} onClick={() => setEditing(null)}>{cancel}</Button>
    </form>}
    {change.isError && <p role="alert">{t("domains.saveFailed")}</p>}
    {questionId ? <div className={styles.choices}>{domains.map(d =>
      <Choice type="checkbox" variant="outlined" key={d.name} checked={d.questions.includes(questionId)}
        disabled={busy || !!editing} onChange={() => toggle(d, questionId)}>{d.name}</Choice>
    )}</div> : <>
      {domains.map((d, i) => {
        const covered = tiles.filter(tile => tile.counted && d.questions.includes(tile.id));
        return <div key={d.name} className={styles.row}>
          <span className={styles.name}>{d.name}</span>
          <span className={styles.dim}>{t("domains.coverage", { count: covered.length, points: covered.reduce((n, tile) => n + tile.score, 0) })}</span>
          <div className={styles.actions}>
            {([-1, 1] as const).map(offset => <Button key={offset} size="sm" kind="ghost"
              aria-label={t(offset < 0 ? "domains.up" : "domains.down", { name: d.name })}
              disabled={busy || !!editing || !domains[i + offset]} onClick={() => move(i, offset)}>
              {offset < 0 ? <ArrowUp /> : <ArrowDown />}</Button>)}
            <Button size="sm" kind="ghost" disabled={busy || !!editing} aria-label={t("domains.rename", { name: d.name })}
              onClick={() => { setEditing(d); setDraft(d.name); }}><Edit /></Button>
            <Button size="sm" kind="ghost" disabled={busy || !!editing} aria-label={t("domains.remove", { name: d.name })}
              onClick={() => setRemoveName(d.name)}><TrashCan /></Button>
          </div>
        </div>;
      })}
      {domains.length > 0 && tiles.length > 0 && <span className={styles.dim}>
        {t("domains.assigned", { count: tiles.filter(tile => assigned.has(tile.id)).length, total: tiles.length })}
      </span>}
      <ConfirmDialog open={!!removing} danger title={t("domains.remove", { name: removing?.name })}
        body={t("domains.confirm", { count: removing?.questions.length ?? 0 })}
        confirmLabel={t("domains.delete")} cancelLabel={cancel} onCancel={() => setRemoveName(null)}
        onConfirm={() => { if (!busy) change.mutate(domains.filter(d => d !== removing)); }} />
    </>}
  </div>;
}
