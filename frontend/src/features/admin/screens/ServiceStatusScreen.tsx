import { type StatusTone, SkeletonParagraph, StatusIndicator, Notice } from "@/shared/ui/kit";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Renew } from "@carbon/icons-react";
import {
  Button,
  StructuredListBody,
  StructuredListCell,
  StructuredListHead,
  StructuredListRow,
  StructuredListWrapper,
  Tile,
} from "@carbon/react";

import { PageHeader } from "@/shared/layout/PageHeader";
import ContainerCard from "@/shared/layout/ContainerCard";
import { getServiceStatus } from "@/infrastructure/api/repositories/serviceStatus.repository";
import {
  summarizeServices,
  type ContainerStatus,
  type ServiceComponentStatus,
  type ServiceStatusReport,
} from "@/core/entities/serviceStatus.entity";
import AgentStateNote from "../components/AgentStateNote";
import styles from "./AdminScreens.module.scss";

const STATUS_TONE = {
  up: "success",
  down: "danger",
  unknown: "neutral",
} as const satisfies Record<ServiceComponentStatus, StatusTone>;

/** Compose projects in the order the agent first listed them. */
const groupByProject = (items: ContainerStatus[]): [string, ContainerStatus[]][] => {
  const groups = new Map<string, ContainerStatus[]>();
  for (const item of items) {
    groups.set(item.project, [...(groups.get(item.project) ?? []), item]);
  }
  return [...groups];
};

const ContainerSection = ({ containers }: { containers: ServiceStatusReport["containers"] }) => {
  const { t } = useTranslation("admin");
  const groups = useMemo(() => groupByProject(containers.items), [containers.items]);

  if (containers.agent !== "ok") {
    return (
      <AgentStateNote
        agent={containers.agent}
        unsupported={t(
          "service.containers.agent.unsupported",
          "此環境沒有主機 agent，無法顯示容器狀態",
        )}
      />
    );
  }
  if (groups.length === 0) {
    return (
      <p className={styles.statLabel}>
        {t("service.containers.empty", "主機 agent 沒有回報任何容器")}
      </p>
    );
  }

  return (
    <div data-testid="service-containers">
      {groups.map(([project, items]) => (
        <div
          key={project}
          className={styles.containerGroup}
          data-testid={`container-group-${project}`}
        >
          <h4 className={styles.containerGroupTitle}>{project}</h4>
          <div className={styles.tableScroll}>
            <StructuredListWrapper isCondensed className={styles.containerList}>
              <StructuredListHead>
                <StructuredListRow head>
                  <StructuredListCell head>{t("service.component", "服務")}</StructuredListCell>
                  <StructuredListCell head>{t("service.status", "狀態")}</StructuredListCell>
                  <StructuredListCell head>
                    {t("service.containers.health", "健康檢查")}
                  </StructuredListCell>
                </StructuredListRow>
              </StructuredListHead>
              <StructuredListBody>
                {items.map((container, index) => (
                  <StructuredListRow
                    key={`${container.service}-${index}`}
                    data-testid={`container-${project}-${container.service}`}
                  >
                    <StructuredListCell>
                      <code className={styles.probeDetail}>{container.service}</code>
                    </StructuredListCell>
                    <StructuredListCell>
                      <StatusIndicator tone={container.state === "running" ? "success" : "danger"}>
                        {container.state}
                      </StatusIndicator>
                    </StructuredListCell>
                    <StructuredListCell>
                      {container.health === "" ? (
                        "—"
                      ) : (
                        <StatusIndicator tone={container.health === "healthy" ? "success" : "danger"}>
                          {container.health}
                        </StatusIndicator>
                      )}
                    </StructuredListCell>
                  </StructuredListRow>
                ))}
              </StructuredListBody>
            </StructuredListWrapper>
          </div>
        </div>
      ))}
    </div>
  );
};

const ServiceStatusScreen = () => {
  const { t } = useTranslation("admin");
  const [report, setReport] = useState<ServiceStatusReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setReport(await getServiceStatus());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const integrity = report?.integrity;
  const { failed, containersUnread } = report
    ? summarizeServices(report)
    : { failed: 0, containersUnread: false };

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.pageInner}>
      <PageHeader
        title={t("service.title", "服務狀態")}
        subtitle={t(
          "service.subtitle",
          "平台自身服務的即時探測結果。開啟或按下重新探測時才會探測，不會持續輪詢。",
        )}
        action={
          <Button
            kind="ghost"
            size="sm"
            renderIcon={Renew}
            disabled={loading}
            onClick={() => void load()}
          >
            {t("service.refresh", "重新探測")}
          </Button>
        }
      />

      {error ? (
        <Notice
          tone="danger"
          title={t("service.loadFailed", "無法讀取服務狀態")}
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
          <div className={styles.statusSummary} data-testid="service-summary">
            <StatusIndicator tone={failed > 0 ? "danger" : containersUnread ? "neutral" : "success"}>
              {failed > 0
                ? t("service.someDown", "{{count}} 項服務異常", { count: failed })
                : containersUnread
                  ? t("service.containersUnread", "探測正常，無法讀取容器狀態")
                  : t("service.allUp", "全部服務正常")}
            </StatusIndicator>
            <span className={styles.statLabel}>
              {t("service.generatedAt", "探測時間")}:{" "}
              {new Date(report.generatedAt).toLocaleString()}
            </span>
          </div>

          <StructuredListWrapper isCondensed data-testid="service-components">
            <StructuredListHead>
              <StructuredListRow head>
                <StructuredListCell head>{t("service.component", "服務")}</StructuredListCell>
                <StructuredListCell head>{t("service.status", "狀態")}</StructuredListCell>
                <StructuredListCell head>{t("service.latency", "延遲")}</StructuredListCell>
                <StructuredListCell head>{t("service.detail", "細節")}</StructuredListCell>
              </StructuredListRow>
            </StructuredListHead>
            <StructuredListBody>
              {report.components.map((component) => (
                <StructuredListRow key={component.id} data-testid={`service-${component.id}`}>
                  <StructuredListCell>
                    {t(`service.components.${component.id}`, component.id)}
                  </StructuredListCell>
                  <StructuredListCell>
                    <StatusIndicator tone={STATUS_TONE[component.status]}>{component.status}</StatusIndicator>
                  </StructuredListCell>
                  <StructuredListCell>
                    {component.latencyMs === null ? "—" : `${component.latencyMs} ms`}
                  </StructuredListCell>
                  <StructuredListCell>
                    <code className={styles.probeDetail}>{component.detail}</code>
                  </StructuredListCell>
                </StructuredListRow>
              ))}
            </StructuredListBody>
          </StructuredListWrapper>
        </ContainerCard>
      ) : null}

      {report ? (
        <ContainerCard title={t("service.containers.title", "容器")}>
          <ContainerSection containers={report.containers} />
        </ContainerCard>
      ) : null}

      {integrity ? (
        <ContainerCard>
          <h3 className={styles.statValue}>
            {t("service.integrityTitle", "監考 Run")}
          </h3>
          <div className={styles.statTileRow} data-testid="integrity-metrics">
            <Tile>
              <p className={styles.statLabel}>{t("service.liveRuns", "進行中")}</p>
              <p className={styles.statValue}>{integrity.liveRunCount}</p>
            </Tile>
            <Tile>
              <p className={styles.statLabel}>{t("service.unhealthyRuns", "unhealthy")}</p>
              <p className={styles.statValue}>{integrity.unhealthyRunCount}</p>
            </Tile>
            <Tile>
              <p className={styles.statLabel}>
                {t("service.staleHeartbeats", "心跳逾時")}
              </p>
              <p className={styles.statValue}>{integrity.staleHeartbeatCount}</p>
            </Tile>
            <Tile>
              <p className={styles.statLabel}>
                {t("service.neverReported", "從未回報")}
              </p>
              <p className={styles.statValue}>{integrity.neverReportedCount}</p>
            </Tile>
          </div>
          <p className={styles.statLabel}>
            {t("service.staleHint", "心跳超過 {{seconds}} 秒未更新視為逾時。", {
              seconds: integrity.heartbeatStaleAfterSeconds,
            })}
          </p>

          {integrity.unhealthyRuns.length > 0 ? (
            <StructuredListWrapper isCondensed data-testid="unhealthy-runs">
              <StructuredListHead>
                <StructuredListRow head>
                  <StructuredListCell head>{t("service.contest", "競賽")}</StructuredListCell>
                  <StructuredListCell head>{t("service.runState", "狀態")}</StructuredListCell>
                  <StructuredListCell head>{t("service.worker", "Worker")}</StructuredListCell>
                  <StructuredListCell head>{t("service.lastError", "最後錯誤")}</StructuredListCell>
                </StructuredListRow>
              </StructuredListHead>
              <StructuredListBody>
                {integrity.unhealthyRuns.map((run) => (
                  <StructuredListRow key={run.id}>
                    <StructuredListCell>
                      <code className={styles.probeDetail}>{run.contestId}</code>
                    </StructuredListCell>
                    <StructuredListCell>
                      {run.sessionState} / {run.dataState}
                    </StructuredListCell>
                    <StructuredListCell>
                      <span>{run.workerVersion || "—"}</span>
                      <br />
                      <span className={styles.probeDetail}>
                        {run.lastWorkerHeartbeatAt
                          ? new Date(run.lastWorkerHeartbeatAt).toLocaleString()
                          : t("service.noHeartbeat", "無心跳")}
                      </span>
                    </StructuredListCell>
                    <StructuredListCell>
                      <code className={styles.probeDetail}>{run.lastError || "—"}</code>
                    </StructuredListCell>
                  </StructuredListRow>
                ))}
              </StructuredListBody>
            </StructuredListWrapper>
          ) : null}
        </ContainerCard>
      ) : null}
      </div>
    </div>
  );
};

export default ServiceStatusScreen;
