import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Theme } from "@carbon/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "@/features/auth/contexts/AuthContext";
import { ToastProvider } from "@/shared/contexts/ToastContext";
import GradeAppealStatusTag from "@/features/contest/components/GradeAppealStatusTag";
import GradeAppealDialog from "@/features/contest/components/GradeAppealDialog";
import { useGradeAppeals } from "@/features/contest/hooks/useGradeAppeals";
import "@/i18n";
import "@/styles/globals.scss";

// Uses actual UI and repositories; Playwright supplies synthetic API responses.
const theme = new URLSearchParams(location.search).get("theme") === "g100" ? "g100" : "white";
document.documentElement.dataset.carbonTheme = theme;
export default function Fixture() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const { appeals, loading, updateAppeal } = useGradeAppeals("exam", true, refreshKey);
  const selected = appeals.find(ticket => ticket.id === selectedId);
  return <Theme theme={theme}>
    <main style={{ margin: "1rem", maxWidth: "60rem" }}>
      <Button kind="ghost" onClick={() => setRefreshKey(key => key + 1)}>Reset</Button>
      <section aria-label="成績申訴管理" aria-busy={loading}>
        {/* A bare picker: the dialog under test is what the teacher opens from the workbench's appeal filter. */}
        <table>
          <tbody>
            {appeals.map(ticket => <tr key={ticket.id}>
              <td><button type="button" onClick={() => setSelectedId(ticket.id)}>{ticket.student_username}</button></td>
              <td><GradeAppealStatusTag appeal={ticket} /></td>
              <td><button type="button" onClick={() => setSelectedId(ticket.id)}>Review</button></td>
            </tr>)}
          </tbody>
        </table>
        {selected && <GradeAppealDialog key={selected.id} contestId="exam" appealId={selected.id}
          managing inline showContext={false} refreshKey={refreshKey} onChanged={updateAppeal}
          onClose={() => setSelectedId(null)} />}
      </section>
    </main>
  </Theme>;
}
createRoot(document.getElementById("root")!).render(
  <AuthProvider><ToastProvider><MemoryRouter><Fixture /></MemoryRouter></ToastProvider></AuthProvider>,
);
