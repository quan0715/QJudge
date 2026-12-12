import { createExamMediaHandoffs } from "./mediaStreamHandoff";

const { precheck, runtime } = createExamMediaHandoffs();

export const {
  clear: clearPrecheckWebcamHandoff,
  set: setPrecheckWebcamHandoff,
  consume: consumePrecheckWebcamHandoff,
  peek: peekPrecheckWebcamHandoff,
} = precheck;

export const {
  clear: clearRuntimeWebcamHandoff,
  set: setRuntimeWebcamHandoff,
  consume: consumeRuntimeWebcamHandoff,
  peek: peekRuntimeWebcamHandoff,
} = runtime;
