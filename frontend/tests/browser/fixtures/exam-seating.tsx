import {createRoot} from "react-dom/client";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {MemoryRouter, Route, Routes, Link, useSearchParams} from "react-router-dom";
import {Theme} from "@carbon/react";
import {ContestAdminProvider, ContestProvider} from "@/features/contest/contexts";
import AttendanceProjectionScreen from "@/features/contest/screens/admin/attendance/AttendanceProjectionScreen";
import SeatingWorkbench from "@/features/contest/screens/exam/steps/seating/SeatingWorkbench";
import type {ContestDetail} from "@/core/entities/contest.entity";
import "@/styles/globals.scss";
import "@/shared/ui/kit/tokens.scss";
import "@/i18n";
import i18n from "@/i18n";
const contest = { id:"exam", name:"計算機概論期末考", seatingEnabled:true, attendanceCheckEnabled:true, status:"published" } as ContestDetail;
const qc = new QueryClient();
function Demo() {
  const [p] = useSearchParams();
  const view = p.get("demo") || "editor";
  const dark = p.get("theme")==="dark";
  const link = (name:string) => "?demo="+name+(dark?"&theme=dark":"");
  return <Theme theme={dark?"g100":"white"} data-carbon-theme={dark?"g100":"white"} style={{minHeight:"100dvh",background:"var(--qj-surface)"}}>
    <ContestProvider initialContest={contest} initialScoreboardData={{ contestId: contest.id, contestName: contest.name, problems: [], rows: [] }} contestId="exam" enableRuntimePolling={false} enableLiveMonitoring={false}>
    {view==="projection" ? <AttendanceProjectionScreen/> : <>
      <header style={{display:"flex",gap:20,alignItems:"center",height:44,paddingInline:16,borderBottom:"1px solid var(--qj-border)",fontFamily:"var(--qj-font)"}}>
        <b>QJudge</b><span>計算機概論期末考</span><Link to={link("editor")}>編輯座位表</Link><Link to={link("monitor")}>監考座位圖</Link><Link to={link("projection")}>考場投影</Link>
      </header>
      <ContestAdminProvider contestId="exam" loadOverviewMetrics={false}><SeatingWorkbench key={view} contestId="exam" editing={view==="editor"}/></ContestAdminProvider>
    </>}
    </ContestProvider>
  </Theme>;
}
i18n.changeLanguage("zh-TW").then(()=>createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={qc}><MemoryRouter initialEntries={["/demo/exam/fixture"+location.search]}><Routes><Route path="/:classroomId/:contestId/:file" element={<Demo/>}/></Routes></MemoryRouter></QueryClientProvider>
));
