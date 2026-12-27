const CODES = ["unsaved", "invalidScore", "minOptions", "blankOption", "conflict", "questionMissing"] as const;

export type SaveProblem = { code: (typeof CODES)[number] | "saveFailed" } | { message: string };

/** Why a question was not saved: a check on this page, or what the server said about it. */
export function saveProblem(error: unknown): SaveProblem {
  const { message, response } = error as {
    message?: string;
    response?: { status?: number; data?: { error?: { message?: unknown } } };
  };
  const code = CODES.find((known) => known === message);
  if (code) return { code };
  const refused = response?.status !== undefined && response.status < 500;
  const reason = response?.data?.error?.message;
  return refused && typeof reason === "string" && reason ? { message: reason } : { code: "saveFailed" };
}
