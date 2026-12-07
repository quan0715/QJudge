import { useEffect, useState } from "react";
import { Add } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { QuestionBank } from "@/core/entities/question-bank.entity";
import { StandaloneMobileNav } from "@/features/app/components/workspace/MobileNavDrawer";
import {
  StandaloneWorkspaceTopBar,
  TeacherWorkspaceFrame,
} from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { listMine } from "@/infrastructure/api/repositories/questionBank.repository";
import { AppShell, Button, PageHeader } from "@/shared/ui/kit";
import { BankGalleryCard } from "../components/BankGalleryCard";
import { CreateBankModal } from "../components/CreateBankModal";
import styles from "./QuestionBankListScreen.module.scss";

type ListState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; banks: QuestionBank[] };

const QuestionBankListScreen = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listMine()
      .then((banks) => {
        if (!cancelled) setState({ status: "ready", banks });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const createLabel = t("questionBank.createBank", "建立題庫");
  const createButton = (
    <Button kind="primary" onClick={() => setCreateOpen(true)}>
      <Add size={16} aria-hidden="true" />
      {createLabel}
    </Button>
  );

  const renderBody = () => {
    if (state.status === "loading") {
      return (
        <div className={styles.grid}>
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className={styles.skeletonCard} aria-hidden="true" />
          ))}
        </div>
      );
    }
    if (state.status === "error") {
      return (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>{t("questionBank.loadFailed", "載入題庫失敗")}</p>
        </div>
      );
    }
    if (state.banks.length === 0) {
      return (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>
            {t("dashboard.questionBanksSection.empty", "尚無題庫")}
          </p>
          {createButton}
        </div>
      );
    }
    return (
      <div className={styles.grid}>
        {state.banks.map((bank) => (
          <BankGalleryCard
            key={bank.id}
            title={bank.name}
            category={bank.category}
            provider={bank.ownerUsername || user?.username || ""}
            questionCount={String(bank.questionCount)}
            coverUrl={bank.coverUrl || undefined}
            identity={bank.id}
            icon={bank.icon}
            onClick={() => navigate(`/question-banks/${bank.id}`)}
          />
        ))}
      </div>
    );
  };

  const pageTitle = t("dashboard.questionBanksSection.title", "我的題庫");
  const hasBanks = state.status === "ready" && state.banks.length > 0;

  return (
    <TeacherWorkspaceFrame>
      <AppShell
        topBar={<StandaloneWorkspaceTopBar currentSection="banks" label={pageTitle} />}
        mobileDrawer={<StandaloneMobileNav currentSection="banks" label={pageTitle} />}
      >
        <PageHeader
          variant="classroom"
          title={pageTitle}
          actions={hasBanks ? createButton : undefined}
        />
        <div className={styles.content}>{renderBody()}</div>
        <CreateBankModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={(bank) => {
            setCreateOpen(false);
            navigate(`/question-banks/${bank.id}`);
          }}
        />
      </AppShell>
    </TeacherWorkspaceFrame>
  );
};

export default QuestionBankListScreen;
