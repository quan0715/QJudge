import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight, Renew } from "@popcornt/ui";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { Button } from "@/shared/ui/kit";
import { parseStudentLocatorQrValue } from "@/features/contest/attendance/attendanceQr";
import { useCameraStream } from "@/features/contest/screens/attendance/hooks/useCameraStream";
import { useQrScanner } from "@/features/contest/screens/attendance/hooks/useQrScanner";
import s from "./Patrol.module.scss";

export function PatrolCamera({ contestId, people, paused, select, manual }: {
  contestId: string; people: ContestParticipant[]; paused: boolean; select(id: string): void; manual(): void;
}) {
  const { t } = useTranslation("contest");
  const [retry, restart] = useState(0);
  const [error, report] = useState("");
  const last = useRef("");
  // Keep one camera stream while the confirmation sheet suspends decoding.
  const { videoRef, setVideoElement, cameraState } = useCameraStream({ active: true, facingMode: "environment", retry });
  useQrScanner({ videoRef, active: !paused && cameraState === "ready", onDetected(raw) {
    if (last.current === raw) return false;
    last.current = raw;
    const parsed = parseStudentLocatorQrValue(raw);
    if (!parsed || parsed.contestId !== contestId) {
      report(t("rollCall.invalid"));
      return false;
    }
    if (!people.some(p => String(p.userId) === parsed.userId)) {
      report(t("rollCall.notFound"));
      return false;
    }
    report("");
    select(parsed.userId);
    return true;
  } });
  return <div className={s.scanner}>
    <div className={s.lens}>
      {cameraState === "unavailable" ?
        <Button onClick={() => restart(n => n + 1)}><Renew/>{t("patrol.cameraRetry")}</Button> :
        <video ref={setVideoElement} autoPlay playsInline muted/>}
    </div>
    <p role="status">{cameraState === "unavailable" ? t("patrol.noCamera") : error || t("rollCall.ready")}</p>
    <Button kind="ghost" onClick={manual}>{t("patrol.manual")}<ChevronRight/></Button>
    <Button kind="ghost" onClick={() => { last.current = ""; report(""); }}><Renew/>{t("patrol.again")}</Button>
  </div>;
}
