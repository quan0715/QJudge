import { startTransition, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Select } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { getDomainPlan } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { useDomainTheme } from "./useDomainTheme";
import styles from "./Domains.module.scss";

type Item = { id: string; parent?: string };

/** Keep numbering and membership in paper order, even for a question on multiple axes. */
export function useDomainFilter(
  contestId: string,
  items: Item[],
  current: string | null,
  select: (id: string) => Promise<boolean> | void,
) {
  const { t } = useTranslation("contest");
  const theme = useDomainTheme();
  const [filter, setFilter] = useState("");
  const { data } = useQuery({
    queryKey: ["domain-plan", contestId],
    queryFn: () => getDomainPlan(contestId),
    enabled: !!contestId && items.length > 0,
  });
  const domains = data?.domains ?? [];
  const assigned = new Set(domains.flatMap(d => d.questions));
  const groups = [
    { value: "", name: t("domains.all"), items },
    { value: "unassigned", name: t("domains.unassigned"), items: items.filter(q => !assigned.has(q.id)) },
    ...domains.map(d => {
      const ids = new Set(d.questions);
      return { value: "domain:" + d.name, name: d.name, items: items.filter(q => ids.has(q.id)) };
    }),
  ];
  const active = groups.find(g => g.value === filter);
  const visible = new Set(active?.items.flatMap(q => q.parent ? [q.id, q.parent] : [q.id]));
  // Adding a question, opening a publish issue or changing membership must leave the editor in view.
  if (filter && (!current || !visible.has(current) || !domains.length)) setFilter("");

  async function change(value: string) {
    const group = groups.find(g => g.value === value);
    if (!group?.items.length) return;
    if (value && !group.items.some(q => q.id === current)) {
      const saved = select(group.items[0].id);
      if (saved) {
        // The paper editor flushes drafts before the router transitions to the next item.
        if (await saved) startTransition(() => setFilter(value));
        return;
      }
    }
    setFilter(value);
  }

  return {
    filtered: !!filter,
    matches: (key: string) => !filter || visible.has(key),
    control: domains.length > 0 && items.length > 0 ? (
      <div className={styles.filter} {...theme}>
        <Select data-navigation="" label={t("domains.filter")} hideLabel value={filter} onChange={change}
          options={groups.map(g => ({
            value: g.value, label: g.name + " (" + g.items.length + ")", disabled: !g.items.length,
          }))} />
      </div>
    ) : null,
  };
}
