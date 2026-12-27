// ============================================================================
// Test Run Types
// ============================================================================

export interface TestRunCustomCase {
  input: string;
  /** Blank means "just show the output"; the case is not judged. */
  expected_output?: string;
}

export interface TestRunPayload {
  language: string;
  code: string;
  contest_id?: string;
  asynchronous?: boolean;
  /** Run after the public samples, in this order. */
  custom_test_cases?: TestRunCustomCase[];
}

interface TestRunResultItem {
  case_id?: number | string;
  is_hidden?: boolean;
  status: string;
  input: string;
  output: string;
  expected_output?: string | null;
  exec_time?: number;
  memory_usage?: number;
  error_message?: string;
}

export interface TestRunResult {
  run_id?: string;
  execution_status?: "pending" | "judging" | "complete";
  total?: number;
  status: string;
  results: TestRunResultItem[];
}

export type TerminalCommand =
  | { action: "start"; language: string; code: string }
  | { action: "poll" | "stop"; session: string }
  | { action: "input"; session: string; line: string };

export interface TerminalSnapshot {
  session: string;
  status: "queued" | "compiling" | "running" | "busy" | "finished" | "stopped" | "expired" | "CE" | "RE" | "TLE" | "OLE" | "SE";
  output: string;
}
