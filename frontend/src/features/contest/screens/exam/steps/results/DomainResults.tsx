import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getDomainResults } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { Button, Close, Tooltip } from "@popcornt/ui";
import { DomainHint } from "../../../../components/assessmentDomains/DomainHint";
import { useDomainTheme } from "../../../../components/assessmentDomains/useDomainTheme";
import { percent } from "../../../../components/assessmentDomains/domainPercent";
import { DomainChart } from "../../../../components/assessmentDomains/DomainChart";
import styles from "../../../../components/assessmentDomains/Domains.module.scss";
import { ratePercent } from "./resultsView";
import { ResultsHero, type HeroView } from "./ResultsHero";
import { StudentList, type StudentViewProps } from "./StudentList";
import { gradeBand, previewText } from "./resultsModel";

type Props = Pick<StudentViewProps, "data" | "maxTotal" | "coding" | "appealing"> & {
  hero: Pick<Parameters<typeof ResultsHero>[0], "kicker" | "value" | "suffix" | "stats" | "legend" | "chartTitle">;
  note?: string;
  contestId: string;
  views: HeroView[];
  loading: boolean;
  slide?: "back" | "forward";
  onQuestion(id: string): void;
};

export function DomainResults({ hero, note, contestId, data, views, loading, slide, onQuestion, maxTotal, coding, appealing }: Props) {
  const { t } = useTranslation("contest");
  const theme = useDomainTheme();
  const reduced = useReducedMotion();
  const [student, setStudent] = useState("");
  const [selected, setSelected] = useState("");
  const chartTitle = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (student) chartTitle.current?.scrollIntoView?.({ block: "nearest", behavior: reduced ? "instant" : "smooth" });
  }, [student, reduced]);
  const query = useQuery({
    queryKey: ["domain-results", contestId],
    queryFn: () => getDomainResults(contestId),
    refetchOnMount: "always",
  });
  const domains = query.isError ? [] : query.data ?? [];
  const active = domains.find(d => d.name === selected);
  const toggle = (name: string) => setSelected(current => current === name ? "" : name);
  const person = data.students.find(s => s.id === student);
  const rows = domains.map(d => ({
    ...d, count: d.questions.length, rate: person ? d.rates[person.id] ?? null : d.average,
  }));
  const columns = { "--domains": domains.length } as CSSProperties;
  const questions = data.questions.filter(q => active?.questions.includes(q.id));
  const hasScores = rows.some(row => row.rate != null);
  const classAxes = domains.filter(domain => domain.average != null).length;
  const empty = query.isError ? "domains.error" : !domains.length ? "domains.empty" : "domains.noData";
  return <>
    <ResultsHero slide={slide} viewsLabel={t("examWorkspace.results.views")} views={views} loading={loading}
      kicker={hero.kicker} value={hero.value} suffix={hero.suffix} stats={hero.stats} note={note}
      chartTitle={<span ref={chartTitle} className={styles.person} data-domain-title {...theme}>
        <span>{person ? t("domains.studentChart", { name: person.name }) : hero.chartTitle}</span>
        {person && <Tooltip label={t("domains.backToClass")}>
          <Button kind="ghost" size="sm" aria-label={t("domains.backToClass")} onClick={() => setStudent("")}>
            <Close aria-hidden="true" />
          </Button>
        </Tooltip>}
      </span>}
      legend={classAxes ? hero.legend : []}
      chart={<div {...theme} className={styles.chartSlot} data-axes={Math.min(classAxes, 3)}>{hasScores
        ? <DomainChart rows={rows} personal={!!person} selected={active?.name} onSelect={toggle} />
        : <div className={styles.dim} role="status">
            {t(query.isLoading ? "domains.loading" : empty)}
            {query.isError && <Button onClick={() => void query.refetch()}>{t("domains.retry")}</Button>}
          </div>}</div>} />
    {domains.length > 0 && <section className={styles.section} data-slide={slide} {...theme}>
      {active && <motion.div key={active.name + "-details"} className={styles.details}
        initial={reduced ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
        <div><h3>{active.name} · {t("domains.questions")}</h3>
          {active.average == null ? <p className={styles.dim}>{t("domains.noData")}</p>
            : active.questions.length === 1 && <p className={styles.dim}>{t("domains.single")}</p>}
          {questions.map(q => <div key={q.id} className={styles.row}>
            <Button kind="ghost" onClick={() => onQuestion(q.id)}>{q.label}</Button>
            <span className={styles.preview}>{previewText(q.prompt.split(/```|~~~/)[0] || q.prompt)}</span><span className={styles.score} data-grade={q.counted ? gradeBand(q.rate) : undefined}>{ratePercent(q)}</span>
          </div>)}
        </div>
      </motion.div>}
      <StudentList data={data} maxTotal={maxTotal} coding={coding} appealing={appealing}
        selected={person?.id ?? null} onOpen={id => setStudent(current => current === id ? "" : id)}
        breakdown={{
          header: <div role="group" aria-label={t("domains.title")} className={styles.domainStrip} style={columns}>
            {domains.map(d => <DomainHint key={d.name} label={d.name + " · " + t("domains.coverage", {
              count: d.questions.length, points: Math.round(d.maximum * 100) / 100,
            })}>
              {show => <Button kind="ghost" size="sm" className={styles.domainLabel} aria-pressed={d === active}
                onClick={event => {
                  toggle(d.name);
                  if (window.matchMedia?.("(hover: none)").matches) show(event);
                }}><span>{d.name}</span></Button>}
            </DomainHint>)}
          </div>,
          render: s => <div className={styles.domainStrip} style={columns}>
            {domains.map(d => {
              const score = d.rates[s.id] ?? null;
              const label = [s.name, d.name, score == null ? t("domains.ungraded") : percent(score),
                d.average != null && t("domains.average") + " " + percent(d.average)].filter(Boolean).join(" · ");
              return <DomainHint key={d.name} label={label}>
                {show => <Button kind="ghost" size="sm" className={styles.domainCell}
                  data-grade={gradeBand(score)} data-active={d === active || undefined} aria-label={label}
                  onClick={event => { event.stopPropagation(); show(event); }}>
                  {score == null ? <span aria-hidden="true" className={styles.dim}>—</span> :
                    <span aria-hidden="true" className={styles.domainMeter} data-zero={score === 0 || undefined}>
                      <span style={{ width: percent(score) }} />
                    </span>}
                </Button>}
              </DomainHint>;
            })}
          </div>,
        }} />
    </section>}
  </>;
}
