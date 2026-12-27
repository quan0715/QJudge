export function responseRetryAfterMs(response: Response): number | undefined {
  const header = response.headers.get("Retry-After");
  if (!header) return undefined;
  const seconds = Number(header);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}

/** Reads an AI Service response; a failure keeps the `envelope` with the service's error code. */
export async function requestAiJson<T>(
  fetchPromise: Promise<Response>,
  errorMessage: string
): Promise<T> {
  try {
    const response = await fetchPromise;
    if (!response.ok) {
      let envelope: unknown;
      try {
        envelope = await response.clone().json();
      } catch {
        envelope = undefined;
      }
      const upstreamMessage =
        envelope &&
        typeof envelope === "object" &&
        "error" in envelope &&
        envelope.error &&
        typeof envelope.error === "object" &&
        "message" in envelope.error &&
        typeof envelope.error.message === "string"
          ? envelope.error.message
          : undefined;
      const error = new Error(upstreamMessage ?? errorMessage) as Error & {
        response?: Response;
        envelope?: unknown;
      };
      error.response = response;
      error.envelope = envelope;
      throw error;
    }
    return response.json();
  } catch (error: unknown) {
    const httpError = error as Error & { response?: Response };
    const status = httpError.response?.status;
    const localizedMessage =
      status === 401
        ? "請先登入以使用 AI 助教功能"
        : status === 403
          ? "無權存取此對話"
          : status === 404
            ? "對話不存在或已被刪除"
            : status === 426
              ? "請更新前端版本以使用 AI 助教功能"
              : undefined;
    if (localizedMessage) {
      throw Object.assign(new Error(localizedMessage), { status });
    }
    if (status !== undefined) {
      Object.assign(httpError, { status, retryAfterMs: responseRetryAfterMs(httpError.response!) });
    }
    throw error;
  }
}
