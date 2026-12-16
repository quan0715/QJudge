import { ContentLanguageProvider } from "@/shared/contexts/ContentLanguageContext";
import { useState } from "react";
import { ExamWorkspaceSlots } from "@/features/contest/screens/exam/ExamWorkspaceSlots";
import { ExamStepHeader } from "@/features/contest/screens/exam/ExamStepHeader";
import {createRoot} from "react-dom/client";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {MemoryRouter, Route, Routes, Link, useSearchParams} from "react-router-dom";
import {Theme} from "@carbon/react";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import {ContestAdminProvider, ContestProvider} from "@/features/contest/contexts";
import AttendanceProjectionScreen from "@/features/contest/screens/admin/attendance/AttendanceProjectionScreen";
import SeatingWorkbench from "@/features/contest/screens/exam/steps/seating/SeatingWorkbench";
import type {ContestDetail} from "@/core/entities/contest.entity";
import "@/styles/globals.scss";
import "@/shared/ui/kit/tokens.scss";
import "@/i18n";
import i18n from "@/i18n";
const contest = { id:"exam", name:"計算機概論期末考", seatingEnabled:true, attendanceCheckEnabled:true, status:"published", startTime:"2099-01-02T00:00:00Z", endTime:"2099-01-02T01:30:00Z" } as ContestDetail;
const qc = new QueryClient();
function Demo() {
  const [actionHost,setHost] = useState<HTMLElement | null>(null);
  const [p] = useSearchParams();
  const view = p.get("demo") || "editor";
  const dark = p.get("theme")==="dark";
  const link = (name:string) => "?demo="+name+(dark?"&theme=dark":"");
  return <Theme theme={dark?"g100":"white"} data-carbon-theme={dark?"g100":"white"} style={{minHeight:"100dvh",background:"var(--qj-surface)"}}>
    <ContestProvider initialContest={contest} initialScoreboardData={{ contestId: contest.id, contestName: contest.name, problems: [], rows: [] }} contestId="exam" enableRuntimePolling={false} enableLiveMonitoring={false}>
    {view==="projection" ? <AttendanceProjectionScreen/> :
      <div style={{height:"100dvh", display:"flex", flexDirection:"column", color:"var(--qj-text)", fontFamily:"var(--qj-font)"}}>
        <nav style={{display:"flex", gap:16, padding:"10px 16px", alignItems:"center", fontSize:13, background:"var(--qj-canvas)"}}>
          <b>QJudge</b>
          {["editor","monitor","projection"].map((name, i) =>
            <Link key={name} style={{color:"var(--qj-text)",textDecoration:view === name ? "underline" : "none",textUnderlineOffset:5}} to={link(name)}>
              {["編輯座位表","監考座位圖","考場投影"][i]}
            </Link>)}
        </nav>
        <ExamStepHeader contest={contest} step={view==="editor"?"publish":"proctor"} title={contest.name}
          actions={<div style={{display:"flex", minWidth:0}} ref={setHost}/>} />
        <ExamWorkspaceSlots.Provider value={{actionHost,registerBeforeLeave:()=>()=>{},requestStep:()=>{}}}>
          <div style={{flex:1,minHeight:0}}>
            <ContestAdminProvider contestId="exam" loadOverviewMetrics={false}>
              <SeatingWorkbench key={view} contestId="exam" editing={view==="editor"}/>
            </ContestAdminProvider>
          </div>
        </ExamWorkspaceSlots.Provider>
      </div>}
    </ContestProvider>
  </Theme>;
}
i18n.changeLanguage("zh-TW").then(()=>createRoot(document.getElementById("root")!).render(
  <ThemeProvider><ContentLanguageProvider><QueryClientProvider client={qc}><MemoryRouter initialEntries={["/demo/exam/fixture"+location.search]}><Routes><Route path="/:classroomId/:contestId/:file" element={<Demo/>}/></Routes></MemoryRouter></QueryClientProvider></ContentLanguageProvider></ThemeProvider>
));
