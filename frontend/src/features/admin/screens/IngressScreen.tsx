import { AdminRecords } from "../components/AdminRecords";
import { Button, Renew } from "@popcornt/ui";
import { SkeletonParagraph, Notice, StatusIndicator } from "@/shared/ui/kit";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { PageHeader } from "@/shared/ui/kit";
import ContainerCard from "@/shared/layout/ContainerCard";
import { getIngress } from "@/infrastructure/api/repositories/system.repository";
import type { IngressReport } from "@/core/entities/ingress.entity";
import AgentStateNote from "../components/AgentStateNote";
import styles from "./AdminScreens.module.scss";

const IngressScreen = () => {
  const { t } = useTranslation("admin");
  const [report, setReport] = useState<IngressReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Bumped by the retest button; each bump runs one probe round on the host.
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getIngress().then(
      (next) => {
        if (cancelled) return;
        setReport(next);
        setLoading(false);
      },
      (caught: unknown) => {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : String(caught));
        setLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [round]);

  const retest = () => {
    setLoading(true);
    setError("");
    setRound((current) => current + 1);
  };

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.pageInner}>
        <PageHeader
          title={t("system.ingress.title", "Ingress")}
          meta={t("system.ingress.subtitle", "結果是從主機本身測試，不保證外部網路一定連得到")}
          actions={
            <Button kind="ghost" size="sm" icon={<Renew />} disabled={loading} onClick={retest}>
              {t("system.ingress.retest", "重新測試")}
            </Button>
          }
        />

        {error ? (
          <Notice
            tone="danger"
            title={t("system.ingress.loadFailed", "無法讀取 Ingress 狀態")}
            description={error}
          />
        ) : null}

        {loading && !report ? (
          <ContainerCard>
            <SkeletonParagraph lines={5} />
          </ContainerCard>
        ) : null}

        {report ? (
          <ContainerCard>
            {report.agent !== "ok" ? (
              <AgentStateNote
                agent={report.agent}
                unsupported={t("system.ingress.agent.unsupported", "此環境沒有主機 agent，無法測試入口")}
              />
            ) : (
              <div className={styles.tableScroll}>
                <div data-testid="ingress-entries">
                  <AdminRecords
                    label={t("system.ingress.title", "Ingress")}
                    rows={report.entries}
                    rowKey={(entry) => entry.id}
                    testId={(entry) => `ingress-${entry.id}`}
                    columns={[
                      {
                        key: "entry",
                        label: t("system.ingress.columns.entry", "入口"),
                        cell: (entry) => t(`system.ingress.entries.${entry.id}`, entry.id),
                      },
                      {
                        key: "public",
                        label: t("system.ingress.columns.public", "對外位址"),
                        cell: (entry) => <code className={styles.probeDetail}>{entry.public}</code>,
                      },
                      {
                        key: "target",
                        label: t("system.ingress.columns.target", "應轉到"),
                        cell: (entry) => <code className={styles.probeDetail}>{entry.target}</code>,
                      },
                      {
                        key: "result",
                        label: t("system.ingress.columns.result", "結果"),
                        cell: (entry) => (
                          <StatusIndicator tone={entry.ok ? "success" : "danger"}>
                            {entry.ok
                              ? t("system.ingress.result.ok", "正常")
                              : t("system.ingress.result.fail", "異常")}
                          </StatusIndicator>
                        ),
                      },
                      {
                        key: "detail",
                        label: t("system.ingress.columns.detail", "細節"),
                        cell: (entry) => <code className={styles.probeDetail}>{entry.detail}</code>,
                      },
                    ]}
                  />
                </div>
              </div>
            )}
          </ContainerCard>
        ) : null}
      </div>
    </div>
  );
};

export default IngressScreen;
