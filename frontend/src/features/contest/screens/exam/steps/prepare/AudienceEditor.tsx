import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAudienceOptions } from "@/infrastructure/api/repositories";
import { Button, Choice, RadioGroup, TextInput } from "@/shared/ui/kit";
import styles from "./AudienceEditor.module.scss";

type Audience = number[] | null;
type Options = Awaited<ReturnType<typeof getAudienceOptions>>;

export function AudienceSummary({ value }: { value: Audience }) {
  const { t } = useTranslation("contest");
  if (value === null) return <span>{t("audience.all", "全班學生")}</span>;
  if (!value.length) return <span role="alert">{t("audience.required", "請至少選擇一位學生。")}</span>;
  return <span>{t("audience.summary", "已指定 {{total}} 人", { total: value.length })}</span>;
}

export function AudienceEditor({ contestId, value, locked, canPrune, onChange }: {
  contestId: string;
  value: Audience;
  locked: boolean;
  canPrune?: boolean;
  onChange(value: Audience): void;
}) {
  const { t } = useTranslation("contest");
  const [options, setOptions] = useState<Options | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const restricted = value !== null;
  useEffect(() => {
    if (!restricted || options || failed) return;
    let current = true;
    getAudienceOptions(contestId).then(
      (rows) => { if (current) setOptions(rows); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [contestId, restricted, options, failed]);

  const selected = new Set(value);
  const search = query.trim().toLowerCase();
  const rows = options?.filter(({ id, username, name }) =>
    (!locked || selected.has(id)) && (username + " " + name).toLowerCase().includes(search));
  const available = new Set(options?.map((row) => row.id));
  const missing = options && value?.some((id) => !available.has(id));
  const placeholder = t("audience.search", "搜尋姓名或帳號");
  return (
    <div className={styles.editor}>
      {!locked && <RadioGroup<"all" | "selected"> name="exam-audience" label={t("audience.title", "應考對象")} hideLabel
        value={restricted ? "selected" : "all"} onChange={(mode) => onChange(mode === "all" ? null : [])}
        options={[
          { value: "all", label: t("audience.all", "全班學生") },
          { value: "selected", label: t("audience.selected", "指定學生") },
        ]} />}
      {(locked || restricted) && <div aria-live="polite"><AudienceSummary value={value} /></div>}
      {restricted && (failed
        ? <div role="alert">{t("audience.error", "無法載入學生名單。")}
            <Button size="sm" kind="ghost" onClick={() => setFailed(false)}>{t("audience.retry", "重試")}</Button>
          </div>
        : !rows ? <span role="status">{t("audience.loading", "正在載入學生名單…")}</span>
        : <>
          {missing && <div role="alert">
            {t("audience.stale", "部分已選學生已不在班級學生名單中。")}
            {(!locked || canPrune) && <Button size="sm" kind="ghost" onClick={() => onChange(value.filter((id) => available.has(id)))}>
              {t("audience.remove", "移除失效的選項")}
            </Button>}
          </div>}
          <TextInput type="search" label={placeholder} placeholder={placeholder} hideLabel value={query}
            onChange={(event) => setQuery(event.target.value)} />
          <div className={styles.list}>
            {rows.length === 0 && <span>{t("audience.empty", "找不到學生")}</span>}
            {rows.map(({ id, username, name }) => (
              <Choice type="checkbox" key={id} checked={selected.has(id)} disabled={locked}
                onChange={(event) => onChange(event.target.checked ? [...value, id] : value.filter((uid) => uid !== id))}>
                {name ? name + " · " + username : username}
              </Choice>
            ))}
          </div>
        </>)}
    </div>
  );
}
