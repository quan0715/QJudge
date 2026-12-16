import { PrepareOverview } from "@/features/contest/screens/exam/steps/prepare/PrepareOverview";
import { usePrepareSettings } from "@/features/contest/screens/exam/steps/prepare/usePrepareSettings";
import type { PrepareTabKey } from "@/features/contest/screens/exam/steps/prepare/prepareModel";
import { useState } from "react";
import { ExamWorkspaceSlots } from "@/features/contest/screens/exam/ExamWorkspaceSlots";
import { ExamStepHeader } from "@/features/contest/screens/exam/ExamStepHeader";
import {createRoot} from "react-dom/client";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {MemoryRouter, Route, Routes, Link, useSearchParams} from "react-router-dom";
import {Theme} from "@carbon/react";
import { ContentLanguageProvider } from "@/shared/contexts/ContentLanguageContext";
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
// Standalone projection demo. Browser tests without sample=1 still exercise the repository.
if (new URLSearchParams(location.search).get("sample") === "1") {
  const start = Date.now() + 20 * 60_000;
  contest.startTime = new Date(start).toISOString();
  contest.endTime = new Date(start + 90 * 60_000).toISOString();
  const names = "林語晴 許博鈞 黃子涵 陳奕辰 何以安 林品妍 蔡宜庭 李冠廷 周昱廷 郭書妤 林柏翰 吳欣怡 曾宇翔 洪詩涵 鄭子軒 楊心瑜 劉庭安 江承恩 張予希 賴品蓁 胡家銘 謝孟哲 江沛蓉 趙宥辰 邱詠晴 陳家豪 王冠宇 蘇子恩 蕭雅筑 曾柏勳 林雨彤 黃宥翔 李承澤 葉家欣 陳彥廷 張舒涵 徐靖雯 蔡秉宏 楊子晴 王俊傑 方安琪 郭宇軒 鄭雅文 劉思妤 陳冠霖 李沛恩 蔡孟庭 高子睿 杜書瑋 何佩珊 趙晨曦 黃俊宏 曾宥安 謝昀潔 邱柏毅 吳佳蓉 張庭瑋 李欣妤 沈家齊 唐予安".split(" ");
  const grid = Array.from({ length: 6 }, (_, i) => {
    const row = names.slice(i * 10, i * 10 + 10);
    return [...row.slice(0, 3), null, ...row.slice(3, 7), null, ...row.slice(7)];
  });
  qc.setQueryDefaults(["seat-projection", contest.id], { enabled: false, initialData: { grid, version: 1 } });
  if (new URLSearchParams(location.search).get("demo") === "projection") {
    // Keep the preview offline. This QR value cannot check anyone in.
    qc.setQueryDefaults(["attendanceProjection", contest.id], {
      enabled: false,
      initialData: { qrValue: "projection-preview", manualCode: "123456", expiresAt: contest.endTime },
    });
  }
}
function Preparation({ legacy }: { legacy: boolean }) {
  const [tab, setTab] = useState<PrepareTabKey>("settings");
  const [exam] = useState(() => ({
    ...contest, contestType: "coding", status: legacy ? "published" : "draft",
    attendancePhotoPolicy: "room", attendanceCheckEnabled: legacy, attendanceProctorOnly: legacy,
    permissions: { canEditContest: true, canChangeTiming: true, canToggleStatus: true },
  } as ContestDetail));
  const [now] = useState(Date.now);
  const settings = usePrepareSettings(exam);
  return <ExamWorkspaceSlots.Provider value={{ actionHost: null, requestStep: () => {}, registerBeforeLeave: () => () => {} }}>
    <PrepareOverview contest={exam} paper={null} now={now} settings={settings} tab={tab} onTab={setTab} />
  </ExamWorkspaceSlots.Provider>;
}

function Demo() {
  const [actionHost,setHost] = useState<HTMLElement | null>(null);
  const [p] = useSearchParams();
  const view = p.get("demo") || "editor";
  const dark = p.get("theme")==="dark";
  const link = (name:string) => "?demo="+name+(dark?"&theme=dark":"");
  return <Theme theme={dark?"g100":"white"} data-carbon-theme={dark?"g100":"white"} style={{minHeight:"100dvh",background:"var(--qj-surface)"}}>
    <ContestProvider initialContest={contest} initialScoreboardData={{ contestId: contest.id, contestName: contest.name, problems: [], rows: [] }} contestId="exam" enableRuntimePolling={false} enableLiveMonitoring={false}>
    {view==="prepare" ? <Preparation legacy={p.has("legacy")} /> : view==="projection" ? <ContentLanguageProvider><AttendanceProjectionScreen/></ContentLanguageProvider> :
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
  <ThemeProvider><QueryClientProvider client={qc}><MemoryRouter initialEntries={["/demo/exam/fixture"+location.search]}><Routes><Route path="/:classroomId/:contestId/:file" element={<Demo/>}/></Routes></MemoryRouter></QueryClientProvider></ThemeProvider>
));
