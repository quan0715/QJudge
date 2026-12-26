import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AttendancePhotoKind, AttendancePhotoPolicy } from "@/core/entities/contest.entity";
import { getPhotoRequirementsByPolicy, type AttendanceTranslate } from "../lib/photoRequirements";

type Options = { tr: AttendanceTranslate; photoPolicy: AttendancePhotoPolicy };
type PhotoMap<T> = Partial<Record<AttendancePhotoKind, T>>;

export function useAttendancePhotos({ tr, photoPolicy }: Options) {
  const photoRequirements = useMemo(
    () => getPhotoRequirementsByPolicy(tr)[photoPolicy],
    [photoPolicy, tr],
  );
  const [photoBlobs, setPhotoBlobs] = useState<PhotoMap<Blob>>({});
  const [photoUrls, setPhotoUrls] = useState<PhotoMap<string>>({});
  const [reviewKind, setReviewKind] = useState<AttendancePhotoKind | null>(null);
  // Keep ownership synchronous even when React batches capture, retake and reset.
  const liveUrls = useRef<PhotoMap<string>>({});

  const releaseAll = useCallback(() => {
    for (const url of Object.values(liveUrls.current)) {
      if (url) URL.revokeObjectURL(url);
    }
    liveUrls.current = {};
  }, []);
  useEffect(() => releaseAll, [releaseAll]);

  const reviewIndex = photoRequirements.findIndex((item) => item.id === reviewKind);
  const reviewPhotoRequirement = photoRequirements[reviewIndex] ?? null;
  const nextPhoto = reviewIndex >= 0 ? photoRequirements[reviewIndex + 1] : undefined;
  const captured = photoRequirements.filter(({ id }) => photoBlobs[id]);
  const missing = photoRequirements.find(({ id }) => !photoBlobs[id]);
  const currentPhoto = reviewPhotoRequirement ?? missing ?? photoRequirements[photoRequirements.length - 1];

  const applyCapture = useCallback((blob: Blob) => {
    const id = currentPhoto.id;
    // Allocate outside state updaters, which StrictMode may replay.
    const url = URL.createObjectURL(blob);
    const previous = liveUrls.current[id];
    if (previous) URL.revokeObjectURL(previous);
    liveUrls.current = { ...liveUrls.current, [id]: url };
    setPhotoUrls(liveUrls.current);
    setPhotoBlobs((prev) => ({ ...prev, [id]: blob }));
    setReviewKind(id);
  }, [currentPhoto.id]);

  const acceptPhoto = useCallback(() => setReviewKind(null), []);

  const retakeKind = reviewPhotoRequirement?.id ?? captured.at(-1)?.id;
  const retakePhoto = useCallback(() => {
    if (!retakeKind) return;
    const urls = { ...liveUrls.current };
    const previous = urls[retakeKind];
    if (previous) URL.revokeObjectURL(previous);
    delete urls[retakeKind];
    liveUrls.current = urls;
    setPhotoUrls(urls);
    setPhotoBlobs((prev) => {
      const next = { ...prev };
      delete next[retakeKind];
      return next;
    });
    setReviewKind(null);
  }, [retakeKind]);

  const reset = useCallback(() => {
    releaseAll();
    setPhotoBlobs({});
    setPhotoUrls({});
    setReviewKind(null);
  }, [releaseAll]);

  return {
    photoRequirements,
    currentPhoto,
    photoBlobs,
    photoUrls,
    reviewPhotoRequirement,
    reviewPhotoUrl: reviewPhotoRequirement ? photoUrls[reviewPhotoRequirement.id] : undefined,
    completedPhotoCount: captured.length,
    allPhotosCaptured: !missing,
    nextPhoto,
    applyCapture,
    acceptPhoto,
    retakePhoto,
    reset,
  };
}
