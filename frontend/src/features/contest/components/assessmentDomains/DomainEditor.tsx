import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Reorder, useDragControls, useReducedMotion } from "motion/react";
import { Add, Draggable, Edit, TrashCan } from "@carbon/icons-react";
import type { AssessmentDomain } from "@/core/entities/assessmentDomain.entity";
import { getDomainPlan, saveDomainPlan } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { Button, Choice, ConfirmDialog, InformationFilled, TextInput } from "@popcornt/ui";
import { useDomainTheme } from "./useDomainTheme";
import { DomainHint } from "./DomainHint";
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
  const theme = useDomainTheme();
  const client = useQueryClient();
  const queryKey = ["domain-plan", contestId];
  const plan = useQuery({ queryKey, queryFn: () => getDomainPlan(contestId) });
  const [editing, setEditing] = useState<{ name: string } | "new" | null>(null);
  const [removeName, setRemoveName] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // Preview the order while dragging, then persist the whole move in one revision.
  const [preview, setPreview] = useState<{ source: AssessmentDomain[]; order: AssessmentDomain[] } | null>(null);
  const change = useMutation({
    onSettled: () => setPreview(null),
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
  const order = preview?.source === domains ? preview.order : domains;
  function finish(next: AssessmentDomain[]) {
    if (busy || editing || removeName || !next.some((d, i) => d !== domains[i])) {
      setPreview(null);
      return;
    }
    setPreview({ source: domains, order: next });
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
  const unassigned = tiles.filter(tile => !assigned.has(tile.id)).length;
  const canAdd = !editing && domains.length < LIMIT;
  return <div className={styles.editor} {...theme}>
    {(!questionId || canAdd) && <div className={styles.row}>
      {!questionId && <span className={styles.actions}>
        {t("domains.limit", { count: domains.length })}
        <DomainHint label={t("domains.purpose")}>
          {show => <Button kind="ghost" size="sm" data-navigation="" aria-label={t("domains.about")}
            onClick={show}><InformationFilled aria-hidden="true" /></Button>}
        </DomainHint>
      </span>}
      {questionId && !domains.length && <span className={styles.dim}>{t("domains.choose")}</span>}
      {canAdd && <Button size="sm" className={styles.add} disabled={busy}
        onClick={() => { setEditing("new"); setDraft(""); }}><Add />{add}</Button>}
    </div>}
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
      <Choice type="checkbox" variant="outlined" key={d.name} aria-label={d.name}
        checked={d.questions.includes(questionId)}
        disabled={busy || !!editing} onChange={() => toggle(d, questionId)}>{d.name}</Choice>
    )}</div> : <>
      {domains.length > 0 && <Reorder.Group as="div" axis="y" values={order} role="list"
        aria-label={t("domains.title")} onReorder={next => setPreview({ source: domains, order: next })}>
        {order.map((d, i) => {
          const covered = tiles.filter(tile => tile.counted && d.questions.includes(tile.id));
          return <DomainRow key={d.name} domain={d} disabled={busy || !!editing || !!removeName}
            sortable={domains.length > 1} onDrop={cancelled => cancelled ? setPreview(null) : finish(order)}
            onMove={offset => {
              if (!domains[i + offset]) return;
              const next = domains.slice();
              next.splice(i + offset, 0, ...next.splice(i, 1));
              finish(next);
            }}
            coverage={t("domains.coverage", { count: covered.length, points: covered.reduce((n, tile) => n + tile.score, 0) })}
            onRename={() => { setEditing(d); setDraft(d.name); }}
            onRemove={() => setRemoveName(d.name)} />;
        })}
      </Reorder.Group>}
      {domains.length > 0 && unassigned > 0 && <span className={styles.dim}>
        {t("domains.unassignedCount", { count: unassigned })}
      </span>}
      <ConfirmDialog open={!!removing} danger title={t("domains.remove", { name: removing?.name })}
        body={t("domains.confirm", { count: removing?.questions.length ?? 0 })}
        confirmLabel={t("domains.delete")} cancelLabel={cancel} onCancel={() => setRemoveName(null)}
        onConfirm={() => { if (!busy) change.mutate(domains.filter(d => d !== removing)); }} />
    </>}
  </div>;
}

function DomainRow({ domain, disabled, sortable, coverage, onDrop, onMove, onRename, onRemove }: {
  domain: AssessmentDomain;
  disabled: boolean;
  sortable: boolean;
  coverage: string;
  onDrop(cancelled: boolean): void;
  onMove(offset: number): void;
  onRename(): void;
  onRemove(): void;
}) {
  const { t } = useTranslation("contest");
  const controls = useDragControls();
  const reduced = useReducedMotion();
  const { name } = domain;
  const label = t("workbench.edit.dragHandle", { label: name });
  return <Reorder.Item as="div" role="listitem" tabIndex={-1} value={domain} className={styles.domain}
    dragListener={false} dragControls={controls} drag={sortable && !disabled ? "y" : false}
    dragMomentum={false} layout="position" transition={{ duration: reduced ? 0 : 0.2 }}
    onDragEnd={event => onDrop(event.type === "pointercancel")}>
    {sortable ? <button type="button" className={styles.handle} aria-label={label} title={label}
      aria-keyshortcuts="ArrowUp ArrowDown" aria-disabled={disabled}
      onPointerDown={event => {
        if (!disabled && event.button === 0 && event.isPrimary) controls.start(event);
      }}
      onKeyDown={event => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        if (!disabled) onMove(event.key === "ArrowUp" ? -1 : 1);
      }}>
      <Draggable size={16} aria-hidden="true" />{name}
    </button> : <span className={styles.name}>{name}</span>}
    <div className={styles.actions}>
      <Button size="sm" kind="ghost" disabled={disabled} aria-label={t("domains.rename", { name })}
        onClick={onRename}><Edit /></Button>
      <Button size="sm" kind="ghost" disabled={disabled} aria-label={t("domains.remove", { name })}
        onClick={onRemove}><TrashCan /></Button>
    </div>
    <span className={styles.dim}>{coverage}</span>
  </Reorder.Item>;
}
