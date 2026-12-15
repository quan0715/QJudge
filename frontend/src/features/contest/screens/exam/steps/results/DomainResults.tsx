import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { DomainResult } from "@/core/entities/assessmentDomain.entity";
import { getDomainResults } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { Button, Select } from "@/shared/ui/kit";
import { DomainChart, percent } from "../../../../components/assessmentDomains/DomainChart";
import styles from "../../../../components/assessmentDomains/Domains.module.scss";
import { ResultsHero, type HeroView } from "./ResultsHero";
import { ATTENTION_RATE, previewText, type ResultsData } from "./resultsModel";

function low(domain: DomainResult) {
  return Object.values(domain.rates).filter(rate => rate != null && rate < ATTENTION_RATE).length;
}

type Props = {
  contestId: string;
  data: ResultsData;
  views: HeroView[];
  loading: boolean;
  onQuestion(id: string): void;
  onStudent(id: string): void;
};

export function DomainResults({ contestId, data, views, loading, onQuestion, onStudent }: Props) {
  const { t } = useTranslation("contest");
  const [student, setStudent] = useState("");
  const [selected, setSelected] = useState("");
  const [heat, setHeat] = useState(false);
  const query = useQuery({
    queryKey: ["domain-results", contestId],
    queryFn: () => getDomainResults(contestId),
    refetchOnMount: "always",
  });
  const domains = query.isError ? [] : query.data ?? [];
  const ordered = domains.slice().sort((a, b) => low(b) - low(a) || (a.average ?? 2) - (b.average ?? 2));
  const active = ordered.find(d => d.name === selected) ?? ordered[0];
  const rate = (d: DomainResult) => student ? d.rates[student] ?? null : d.average;
  const value = active && rate(active);
  const rows = domains.map(d => ({ ...d, count: d.questions.length, rate: rate(d) }));
  const students = data.students.slice().sort((a, b) =>
    (active?.rates[a.id] ?? 2) - (active?.rates[b.id] ?? 2));
  const questions = data.questions.filter(q => active?.questions.includes(q.id));
  const pending = loading || query.isLoading;
  return <>
    <ResultsHero viewsLabel={t("examWorkspace.results.views")} views={views} loading={pending}
      kicker={active ? active.name + " · " + t(student ? "domains.personal" : "domains.average") : t("domains.title")}
      value={value == null ? null : Math.round(value * 1000) / 10} suffix="%"
      stats={active ? [
        { label: t("domains.count"), value: String(active.questions.length) },
        { label: t("domains.below"), value: active.average == null ? "—" : String(low(active)) },
      ] : []}
      note={!active ? t(query.isError ? "domains.error" : "domains.empty") :
        value == null ? t("domains.noData") : active.questions.length === 1 ? t("domains.single") : undefined}
      chartTitle={t("domains.performance")} legend={[]}
      chart={<DomainChart rows={rows} personal={!!student} />} />
    {query.isError && <Button onClick={() => void query.refetch()}>{t("domains.retry")}</Button>}
    {active && <section className={styles.section}>
      <div className={styles.row}>
        <Select hideLabel label={t("domains.student")} value={student} onChange={setStudent}
          options={[{ value: "", label: t("domains.class") }, ...data.students.map(s => ({ value: s.id, label: s.name }))]} />
        <Button onClick={() => setHeat(!heat)}>{t(heat ? "domains.summary" : "domains.heat")}</Button>
      </div>
      {heat ? <div className={styles.scroll}>
        <table className={styles.table}>
          <thead><tr><th>{t("domains.student")}</th>{domains.map(d => <th key={d.name}>
            <Button kind="ghost" size="sm" aria-pressed={d === active} onClick={() => setSelected(d.name)}>{d.name}</Button>
          </th>)}</tr></thead>
          <tbody>{students.map(s => <tr key={s.id}><th scope="row">
            <Button kind="ghost" size="sm" onClick={() => setStudent(s.id)}>{s.name}</Button>
          </th>{domains.map(d => {
            const score = d.rates[s.id];
            return <td key={d.name} style={score == null ? undefined : {
              background: "var(--qj-heat-" + Math.min(5, Math.max(1, Math.ceil(score * 5))) + ")",
            }}>{percent(score)}</td>;
          })}</tr>)}</tbody>
        </table>
      </div> : <div className={styles.scroll}>
        <table className={styles.table}>
          <thead><tr><th>{t("domains.title")}</th><th>{t("domains.count")}</th>
            <th>{t("domains.points")}</th>{student && <th>{t("domains.personal")}</th>}
            <th>{t("domains.average")}</th><th>{t("domains.below")}</th></tr></thead>
          <tbody>{ordered.map(d => <tr key={d.name} data-active={d === active || undefined}>
            <th scope="row"><Button kind="ghost" size="sm" aria-pressed={d === active} onClick={() => setSelected(d.name)}>{d.name}</Button></th>
            <td>{d.questions.length}</td><td>{Math.round(d.maximum * 100) / 100}</td>
            {student && <td>{percent(rate(d))}</td>}<td>{percent(d.average)}</td>
            <td>{d.average == null ? "—" : low(d)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <div className={styles.details}>
        <div><h3>{active.name} · {t("domains.questions")} · {t("domains.average")}</h3>
          {questions.map(q => <div key={q.id} className={styles.row}>
            <Button kind="ghost" onClick={() => onQuestion(q.id)}>{q.label}</Button>
            <span className={styles.preview}>{previewText(q.prompt.split(/```|~~~/)[0] || q.prompt)}</span><span>{percent(active.questionRates[q.id])}</span>
          </div>)}
        </div>
        <div><h3>{t("domains.below")}</h3>
          {students.filter(s => (active.rates[s.id] ?? 1) < ATTENTION_RATE).map(s =>
            <div key={s.id} className={styles.row}>
              <Button kind="ghost" onClick={() => onStudent(s.id)}>{s.name}</Button>
              <span>{percent(active.rates[s.id])}</span>
            </div>)}
        </div>
      </div>
    </section>}
  </>;
}
