import { createExamMediaHandoffs } from "./mediaStreamHandoff";

const { precheck, runtime } = createExamMediaHandoffs();

export const {
  clear: clearPrecheckScreenShareHandoff,
  set: setPrecheckScreenShareHandoff,
  consume: consumePrecheckScreenShareHandoff,
  peek: peekPrecheckScreenShareHandoff,
} = precheck;

export const {
  clear: clearRuntimeScreenShareHandoff,
  set: setRuntimeScreenShareHandoff,
  consume: consumeRuntimeScreenShareHandoff,
  peek: peekRuntimeScreenShareHandoff,
} = runtime;
