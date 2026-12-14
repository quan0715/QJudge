import { motion, useReducedMotion } from "motion/react";

/** Only animated selections need a motion preference subscription. */
export function SelectionIndicator({ id, className, spring = false }: {
  id: string;
  className: string;
  spring?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      layoutId={id}
      className={className}
      transition={reduceMotion ? { duration: 0 } : spring
        ? { type: "spring", stiffness: 500, damping: 35 }
        : { duration: 0.22, ease: [0.2, 0, 0, 1] }}
    />
  );
}
