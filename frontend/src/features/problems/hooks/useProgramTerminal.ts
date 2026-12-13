import { useCallback, useEffect, useRef, useState } from "react";
import type { TerminalCommand, TerminalSnapshot } from "@/core/ports/problem.repository";
import { terminalCommand } from "@/infrastructure/api/repositories/problem.repository";

type Pending = { session?: string; timer?: number; lines: string[]; waiting: boolean };
const live = (status: TerminalSnapshot["status"]) => ["queued", "compiling", "running"].includes(status);

/** Serialize input and polling so a late response cannot replace a newer transcript. */
export function useProgramTerminal(problemId: string, contestId: string, disabled = false) {
  const [snapshot, setSnapshot] = useState<TerminalSnapshot>();
  const pending = useRef<Pending | null>(null);
  const release = useCallback((session: string) => {
    void terminalCommand(problemId, contestId, { action: "stop", session }).catch(() => {
      // The worker also stops when the browser lease expires.
    });
  }, [problemId, contestId]);

  const cancel = useCallback(() => {
    const job = pending.current;
    pending.current = null;
    window.clearTimeout(job?.timer);
    if (job?.session) release(job.session);
  }, [release]);

  const stop = useCallback(() => {
    cancel();
    setSnapshot(previous => previous && live(previous.status) ? { ...previous, status: "stopped" } : previous);
  }, [cancel]);

  useEffect(() => cancel, [cancel]);
  useEffect(() => {
    if (disabled) cancel();
  }, [disabled, cancel]);
  if (disabled && snapshot && live(snapshot.status)) {
    setSnapshot({ ...snapshot, status: "stopped" });
  }

  async function exchange(job: Pending, start?: TerminalCommand) {
    if (job.waiting || job !== pending.current) return;
    window.clearTimeout(job.timer);
    const line = job.lines.shift();
    const session = job.session;
    let command = start;
    if (!command) {
      if (!session) return;
      command = line === undefined ? { action: "poll", session } : { action: "input", session, line };
    }
    job.waiting = true;
    try {
      const next = await terminalCommand(problemId, contestId, command);
      if (pending.current !== job) {
        if (start && live(next.status)) release(next.session);
        return;
      }
      job.session = next.session;
      setSnapshot(next);
      if (!live(next.status)) {
        pending.current = null;
        return;
      }
      job.waiting = false;
      const delay = job.lines.length ? 0 : line !== undefined ? 150 : 650;
      job.timer = window.setTimeout(() => void exchange(job), delay);
    } catch (error) {
      if (pending.current !== job) return;
      cancel();
      const busy = start && (error as { status?: number } | null)?.status === 429;
      setSnapshot(previous => previous && { ...previous, status: busy ? "busy" : "SE" });
    }
  }

  function start(language: string, code: string) {
    if (disabled || pending.current) return;
    const job: Pending = { lines: [], waiting: false };
    pending.current = job;
    setSnapshot({ session: "", output: "", status: "queued" });
    void exchange(job, { action: "start", language, code });
  }

  function send(line: string) {
    const job = pending.current;
    if (!job || snapshot?.status !== "running" || disabled || job.lines.length >= 16) return false;
    job.lines.push(line);
    void exchange(job);
    return true;
  }

  return { snapshot, active: !!snapshot && live(snapshot.status), start, send, stop };
}
