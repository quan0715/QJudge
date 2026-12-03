import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Loading } from "@carbon/react";
import { useTranslation } from "react-i18next";

import {
  ContestProvider,
  ContestAdminProvider,
  AdminPanelRefreshProvider,
  useContest,
} from "@/features/contest/contexts";
import { getContestTypeModule } from "@/features/contest/modules/registry";
import { getAdminPanelRenderer } from "@/features/contest/modules/AdminPanelRendererRegistry";
// import { useWorkspacePanelMode } from "@/features/app/contexts/useWorkspacePanelMode";
import { getClassroomContestDashboardPath } from "@/features/contest/domain/contestRoutePolicy";
import type {
  AdminPanelId,
  AdminPanelProps,
  ContestSettingsSectionId,
  ContestTypeModule,
} from "@/features/contest/modules/types";
import { isContestManagerScopeRole } from "@/core/entities/contest.entity";
import { useTabWithUrlParam } from "@/shared/hooks";
import { useAdminParticipantsPolling } from "@/features/contest/hooks/useAdminParticipantsPolling";
import { resolveRetiredAdminQuery } from "@/features/contest/domain/retiredAdminQuery";
import type { ContestDetail } from "@/core/entities/contest.entity";
import styles from "./AdminDashboardScreen.module.scss";

const ContestExportDialog = lazy(
  () => import("@/features/contest/components/admin/ContestExportDialog"),
);
const ContestSettingsOverlay = lazy(() =>
  import("@/features/contest/screens/admin/panels/AdminContestSettingsScreen").then(
    ({ ContestSettingsOverlay: Overlay }) => ({ default: Overlay }),
  ),
);

/** Dynamic panel dispatch — registry pattern requires runtime lookup; state is stable because
 *  each panelId maps to a fixed component reference within a given contestModule. */
const AdminPanelSlot = ({
  panelId,
  contestModule,
  ...rest
}: AdminPanelProps & { panelId: AdminPanelId; contestModule: ContestTypeModule }) => {
  const { t } = useTranslation("common");
  /* eslint-disable react-hooks/static-components */
  const Renderer = useMemo(
    () => getAdminPanelRenderer(panelId, contestModule),
    [contestModule, panelId],
  );
  return (
    <Suspense
      fallback={(
        <div className={styles.loadingState}>
          <Loading
            small
            withOverlay={false}
            description={t("message.loading")}
          />
        </div>
      )}
    >
      <Renderer {...rest} />
    </Suspense>
  );
  /* eslint-enable react-hooks/static-components */
};

/** Owns roster polling; rendered inside ContestAdminProvider so it can reach the roster. */
const ParticipantsPolling = ({ contest }: { contest: ContestDetail | null }) => {
  useAdminParticipantsPolling(contest);
  return null;
};

const AdminDashboardInner = () => {
  const { contestId, classroomId } = useParams<{ contestId: string; classroomId?: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { contest, loading } = useContest();
  const effectiveClassroomId = classroomId || contest?.boundClassroomId || undefined;
  const hasManagementRole = isContestManagerScopeRole(contest?.currentUserRole);
  const canAccessAdminPanel =
    !!contest?.permissions?.canEditContest || hasManagementRole;

  // Redirect non-owner/co-owner users away from admin dashboard
  useEffect(() => {
    if (
      !loading &&
      contest &&
      !canAccessAdminPanel
    ) {
      const fallbackPath = effectiveClassroomId
        ? getClassroomContestDashboardPath(effectiveClassroomId, contestId || "")
        : "/classrooms";
      navigate(fallbackPath, { replace: true });
    }
  }, [loading, contest, canAccessAdminPanel, contestId, effectiveClassroomId, navigate]);

  if (loading && !contest) {
    return (
      <div className={styles.loadingState}>
        <Loading
          withOverlay={false}
          description="載入競賽管理資料"
        />
      </div>
    );
  }

  // Resolve retired bookmarks before the panel hook normalizes unknown panel IDs.
  if (contest && canAccessAdminPanel) {
    const canonical = resolveRetiredAdminQuery(searchParams, contest.contestType);
    if (canonical) return <Navigate to={{ search: `?${canonical.toString()}` }} replace />;
  }

  // Panels mount only once the contest is known: panel validity depends on its type.
  return <AdminDashboardPanels />;
};

const AdminDashboardPanels = () => {
  const { t } = useTranslation("common");
  const { contestId, classroomId } = useParams<{ contestId: string; classroomId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { contest } = useContest();
  const effectiveClassroomId = classroomId || contest?.boundClassroomId || undefined;
  const contestModule = useMemo(
    () => getContestTypeModule(contest?.contestType),
    [contest?.contestType],
  );

  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<
    ContestSettingsSectionId | undefined
  >(undefined);
  // Keep mini view infrastructure available, but do not enable it for contest admin for now.
  // useWorkspacePanelMode("mini");
  const availablePanels = useMemo(
    () => contestModule.admin.getAvailablePanels(contest),
    [contestModule, contest],
  );
  const routablePanels = useMemo(
    () =>
      Array.from(
        new Set([
          ...availablePanels,
          ...(contestModule.admin.getHiddenPanels?.(contest) ?? []),
          "settings" as const,
          "clarifications" as const,
        ]),
      ),
    [availablePanels, contestModule, contest],
  );
  useEffect(() => {
    if (searchParams.get("panel") !== "clarifications") return;
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("panel", "overview");
      next.set("tab", "clarifications");
      return next;
    }, { replace: true });
  }, [searchParams, setSearchParams]);
  const { activeKey: activePanel } = useTabWithUrlParam({
    param: "panel",
    keys: routablePanels,
    defaultKey: "overview",
  });

  const panelParam = searchParams.get("panel");
  const settingsRequestedByUrl = panelParam === "settings";
  const isSettingsOpen = settingsOpen || settingsRequestedByUrl;
  const closeSettings = () => {
    setSettingsOpen(false);
    setSettingsSection(undefined);
    if (!settingsRequestedByUrl) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("panel", "overview");
      return next;
    }, { replace: true });
  };

  const handlePreview = () => {
    const previewPath = effectiveClassroomId
      ? `/classrooms/${effectiveClassroomId}/contest/${contestId}/exam-preview`
      : "/classrooms";
    window.open(previewPath, "_blank");
  };

  return (
    <ContestAdminProvider contestId={contestId} loadEvents={activePanel === "overview"}>
      <ParticipantsPolling contest={contest} />
      <div className={styles.page}>
        <div className={styles.panelBody}>
          <AdminPanelSlot
            panelId={activePanel}
            contestModule={contestModule}
            contestId={contestId || ""}
            contest={contest}
            onExport={() => setExportOpen(true)}
            onPreview={handlePreview}
            onOpenSettings={(section?: ContestSettingsSectionId) => {
              setSettingsSection(section);
              setSettingsOpen(true);
            }}
          />
        </div>

        {exportOpen && contest && contestId && (
          <Suspense fallback={<Loading description={t("message.loading")} />}>
            <ContestExportDialog
              open
              onClose={() => setExportOpen(false)}
              contest={contest}
              contestId={contestId}
            />
          </Suspense>
        )}

        {isSettingsOpen && (
          <Suspense fallback={<Loading description={t("message.loading")} />}>
            <ContestSettingsOverlay
              open
              onClose={closeSettings}
              initialSection={settingsSection}
            />
          </Suspense>
        )}
      </div>
    </ContestAdminProvider>
  );
};

const AdminDashboardScreen = () => {
  const { contestId } = useParams<{ contestId: string }>();

  return (
    <ContestProvider contestId={contestId} enableRuntimePolling={false}>
      <AdminPanelRefreshProvider>
        <AdminDashboardInner />
      </AdminPanelRefreshProvider>
    </ContestProvider>
  );
};

export default AdminDashboardScreen;
