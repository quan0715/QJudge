import { SkeletonText } from "@carbon/react";

export const ClassroomSkeleton = () => (
  <div
    style={{
      width: "100%",
      maxWidth: "68.75rem",
      margin: "0 auto",
      padding: "1.5rem 2rem",
      display: "flex",
      flexDirection: "column",
      gap: "1rem",
    }}
  >
    <SkeletonText heading width="32%" />
    <SkeletonText width="70%" />
    <SkeletonText width="55%" />
  </div>
);
