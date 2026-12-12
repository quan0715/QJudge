import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogFooter, DialogTitle } from "@/shared/ui/kit";
import { useToast } from "@/shared/contexts/ToastContext";
import styles from "./ExamHandIn.module.scss";

export interface ExamHandInItem { id: string; label: string; marked?: boolean; state: "answered" | "unanswered" | "notSubmitted" | "judging" | "rejected" }
export interface ExamHandInHandler {
  items: () => ExamHandInItem[];
  jumpTo: (id: string) => void;
  submit: () => Promise<boolean>;
  receiptPath: string;
}

const HandInContext = createContext({ available: false, open: () => {}, submitting: false });
const RegisterContext = createContext<((handler: ExamHandInHandler | null) => void) | null>(null);
export const useExamHandIn = () => useContext(HandInContext);

export function useRegisterExamHandIn(handler: ExamHandInHandler | null) {
  const register = useContext(RegisterContext);
  const current = useRef(handler);
  useLayoutEffect(() => { current.current = handler; });
  const active = !!handler;
  useLayoutEffect(() => {
    if (!active || !register) return;
    register({
      items: () => current.current?.items() ?? [],
      jumpTo: id => current.current?.jumpTo(id),
      submit: () => current.current?.submit() ?? Promise.resolve(false),
      get receiptPath() { return current.current!.receiptPath; },
    });
    return () => register(null);
  }, [active, register]);
}

export function ExamHandInProvider({ fallback, children }: { fallback: ExamHandInHandler | null; children: ReactNode }) {
  const [registered, register] = useState<ExamHandInHandler | null>(null);
  const handler = registered ?? fallback;
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { t } = useTranslation("contest");
  const open = useCallback(() => setVisible(true), []);
  const close = () => { if (!pending.current) setVisible(false); };
  const available = !!handler;
  const value = useMemo(() => ({ available, open, submitting }), [available, open, submitting]);
  const items = visible ? handler?.items() ?? [] : [];

  async function confirm() {
    if (!handler || pending.current) return;
    const path = handler.receiptPath;
    pending.current = true;
    setSubmitting(true);
    try {
      if (!await handler.submit()) throw new Error("Hand-in failed");
      setVisible(false);
      navigate(path, { replace: true });
    } catch {
      showToast({ kind: "error", title: t("studentWorkspace.handIn.failed") });
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  const groups = (["unanswered", "notSubmitted", "judging", "rejected", "marked"] as const)
    .map((state) => ({ state, items: items.filter((item) => state === "marked" ? item.marked : item.state === state) }))
    .filter((group) => group.items.length > 0);

  return (
    <RegisterContext.Provider value={register}>
      <HandInContext.Provider value={value}>
        {children}
        <Dialog open={visible && available} onClose={close}>
          <DialogBar>
            <DialogTitle>{t("studentWorkspace.handIn.title", "交卷")}</DialogTitle>
          </DialogBar>
          {groups.length > 0 && (
            <DialogBody>
              {groups.map((group) => (
                <section key={group.state} className={styles.group}>
                  <h3 className={styles.groupLabel}>
                    {t("studentWorkspace.handIn." + group.state)}
                    <span>{group.items.length}</span>
                  </h3>
                  <div className={styles.numbers}>
                    {group.items.map((item) => (
                      <button key={item.id} type="button" className={styles.number} disabled={submitting}
                        onClick={() => {
                          handler?.jumpTo(item.id);
                          close();
                        }}>
                        {item.label}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </DialogBody>
          )}
          <DialogFooter>
            <DialogCancel disabled={submitting} onClick={close}>{t("studentWorkspace.handIn.cancel", "回到作答")}</DialogCancel>
            <DialogAction disabled={submitting} onClick={confirm}>
              {submitting ? t("studentWorkspace.handIn.submitting", "交卷中…") : t("studentWorkspace.handIn.confirm", "確定交卷")}
            </DialogAction>
          </DialogFooter>
        </Dialog>
      </HandInContext.Provider>
    </RegisterContext.Provider>
  );
}
