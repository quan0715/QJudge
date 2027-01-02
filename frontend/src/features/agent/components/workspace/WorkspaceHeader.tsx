import { Notebook } from "@popcornt/ui";
import { useWorkbench } from "./WorkbenchContext";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  Close,
  PanelBar,
  PanelBarTitle,
  StatusIndicator,
  ToolbarSegment,
} from "@/shared/ui/kit";
import type { OpenFinding } from "../../domain/findings";
import type { ReviewItem, ReviewNavigation } from "../../hooks/useReviewNavigation";
import type { Workspace } from "../../hooks/useWorkspace";
import { QuestionStrip, type StripItem } from "./QuestionStrip";
import { WorkspaceLink } from "./WorkspaceLink";
import styles from "./Workspace.module.scss";

interface WorkspaceHeaderProps {
  workspace: Workspace;
  findings: readonly OpenFinding[];
  /** Null where nothing is reviewed. */
  navigation: ReviewNavigation | null;
  way?: WayBack;
}

/** The way back to the conversation, where that is not on screen as well. */
export interface WayBack {
  go(): void;
  /** Something waits for the teacher there. */
  isCalling: boolean;
}

export function WorkspaceHeader({ workspace, findings, navigation, way }: WorkspaceHeaderProps) {
  const { t } = useTranslation("agent");
  const { paper, question, labels, editorPath } = workspace;
  const name = paper.contest?.name ?? t("workspace.name");

  const changes = navigation?.items ?? [];
  const withFindings = new Set(findings.map(({ questionId }) => questionId));
  const markOf = ({ proposal }: ReviewItem) =>
    navigation?.review.drafts[proposal.key].verdict ? "decided" : "pending";
  const items: StripItem[] = [
    ...paper.questions.map(({ id }): StripItem => {
      const change = changes.find((item) => item.id === id);
      return {
        id,
        label: labels.get(id) ?? "",
        name: t("workspace.question", { label: labels.get(id) }),
        mark: change ? markOf(change) : withFindings.has(id) ? "finding" : null,
      };
    }),
    ...changes
      .filter(({ isListed }) => !isListed)
      .map(
        (item): StripItem => ({
          id: item.id,
          label: item.proposal.kind === "create" ? "＋" : "？",
          name: item.name,
          mark: markOf(item),
        }),
      ),
  ];

  const bench = useWorkbench();
  const backName = t("workspace.back");
  // One element in either place, so that it keeps the focus when the width changes.
  const leave = (
    <ToolbarSegment
      key="leave"
      square
      aria-label={
        way
          ? way.isCalling
            ? t("workspace.marked", { name: backName, mark: t("workspace.findings") })
            : backName
          : t("workspace.close")
      }
      onClick={way ? way.go : workspace.close}
    >
      {way ? <ChevronLeft size={16} aria-hidden="true" /> : <Close size={16} aria-hidden="true" />}
      {way?.isCalling && <StatusIndicator iconOnly tone="warning" />}
    </ToolbarSegment>
  );

  return (
    <PanelBar className={styles.examBar}>
      {way && leave}
      <PanelBarTitle key="title" className={styles.title}>
        {editorPath ? (
          <WorkspaceLink to={editorPath} leave={workspace.leave} className={styles.titleLink}>
            {name}
          </WorkspaceLink>
        ) : (
          name
        )}
      </PanelBarTitle>
      <div className={styles.stripArea}>
        {items.length > 0 && (
          <QuestionStrip
            items={items}
            selectedId={navigation?.shown?.id ?? question?.id ?? null}
            onSelect={(id) => (navigation ?? workspace).select(id)}
          />
        )}
      </div>
      {way && bench?.showPapers && (
        <ToolbarSegment square aria-label={t("bench.allPapers")} onClick={bench.showPapers}>
          <Notebook size={18} aria-hidden />
        </ToolbarSegment>
      )}
      {!way && leave}
    </PanelBar>
  );
}
