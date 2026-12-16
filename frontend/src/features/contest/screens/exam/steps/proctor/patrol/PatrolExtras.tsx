import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Edit, Renew, TrashCan, View } from "@popcornt/ui";
import { Camera } from "@carbon/icons-react";
import { Button, TextArea } from "@/shared/ui/kit";
import { getPatrolRecord } from "@/infrastructure/api/repositories/attendance.repository";
import { useCameraStream } from "@/features/contest/screens/attendance/hooks/useCameraStream";
import s from "./Patrol.module.scss";

export function PatrolCapture({ stream, cancel, take }: {
  stream: MediaStream | null; cancel(): void; take(photo: Blob): void;
}) {
  const { t } = useTranslation("contest");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const preview = useRef<HTMLVideoElement>(null);
  // Borrow the QR camera when available. Only the seat/list path needs a new stream.
  const camera = useCameraStream({ active: !stream, facingMode: "environment" });
  useEffect(() => {
    const video = preview.current;
    if (!stream || !video) return;
    video.srcObject = stream;
    return () => { video.srcObject = null; };
  }, [stream]);

  function capture() {
    const video = stream ? preview.current : camera.videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) return;
    const frame = document.createElement("canvas");
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    frame.width = Math.round(video.videoWidth * scale);
    frame.height = Math.round(video.videoHeight * scale);
    const ctx = frame.getContext("2d");
    if (!ctx) return setFailed(true);
    ctx.drawImage(video, 0, 0, frame.width, frame.height);
    setReady(false);
    frame.toBlob(blob => {
      if (!(stream ? preview.current : camera.videoRef.current)) return;
      if (blob && blob.size <= 1024 * 1024) take(blob);
      else setFailed(true);
    }, "image/jpeg", 0.84);
  }

  const unavailable = camera.cameraState === "unavailable" || failed;
  return <div className={s.capture}>
    {unavailable ? <p role="alert">{t("patrol.photoFailed")}</p> :
      <video ref={stream ? preview : camera.setVideoElement} autoPlay muted playsInline
        onCanPlay={() => setReady(true)} onError={() => setFailed(true)}/>}
    <div className={s.bar}>
      <Button kind="ghost" onClick={cancel}>{t("patrol.cancel")}</Button>
      {!unavailable && <Button kind="primary" disabled={!ready} onClick={capture}>
        <Camera size={20}/>{t("patrol.shutter")}
      </Button>}
    </div>
  </div>;
}

export function PatrolExtras({ photo, remove, open, note, change, busy }: {
  photo?: Blob; remove(): void; open(): void; note: string; change(value: string): void; busy: boolean;
}) {
  const { t } = useTranslation("contest");
  const [writing, write] = useState(!!note);
  const thumbnail = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!photo || !thumbnail.current) return;
    const url = URL.createObjectURL(photo);
    thumbnail.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return <div className={s.extras}>
    <div className={s.tools}>
      <Button kind="ghost" disabled={busy} onClick={open}>
        {photo ? <Renew size={18}/> : <Camera size={20}/>}{t(photo ? "patrol.retake" : "patrol.photo")}
      </Button>
      {photo && <Button kind="ghost" disabled={busy} aria-label={t("patrol.removePhoto")} onClick={remove}><TrashCan size={18}/></Button>}
      <Button kind="ghost" disabled={busy} aria-expanded={writing} onClick={() => write(!writing)}>
        <Edit size={18}/>{t("patrol.note")}{!writing && note.trim() ? " ✓" : ""}
      </Button>
    </div>
    {photo && <img ref={thumbnail} alt={t("patrol.photo")}/>}
    {writing && <TextArea autoFocus label={t("patrol.note")} hideLabel placeholder={t("patrol.noteHint")}
      rows={2} maxLength={200} value={note} disabled={busy} onChange={e => change(e.target.value)}/>}
  </div>;
}

export function SavedPatrolRecord({ contestId, userId, eventId }: {
  contestId: string; userId: string; eventId: string;
}) {
  const { t } = useTranslation("contest");
  const [record, setRecord] = useState<Awaited<ReturnType<typeof getPatrolRecord>>>();
  const [loading, load] = useState(false);
  const [error, fail] = useState(false);
  async function show() {
    if (record) return setRecord(undefined);
    load(true);
    fail(false);
    try {
      setRecord(await getPatrolRecord(contestId, userId, eventId));
    } catch {
      fail(true);
    } finally {
      load(false);
    }
  }
  return <div className={s.extras}>
    <Button kind="ghost" disabled={loading} aria-expanded={!!record} onClick={() => void show()}>
      <View size={18}/>{t(record ? "patrol.hideRecord" : "patrol.showRecord")}
    </Button>
    {error && <p role="alert">{t("patrol.recordFailed")}</p>}
    {record?.photo && <img src={`data:image/jpeg;base64,${record.photo}`} alt={t("patrol.photo")}/>}
    {record?.note && <p>{record.note}</p>}
  </div>;
}
