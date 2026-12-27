import { isJsonObject, readJsonBody } from "./jsonBody.client";
import { httpClient } from "../http.client";

// Django emits filename* for non-ASCII names. Accept older quoted and bare names too.
function attachmentName(header: string): string | undefined {
  const encoded = /(?:^|;)\s*filename\*\s*=\s*utf-8'[^']*'([^;]+)/i.exec(header)?.[1]?.trim();
  if (encoded) {
    try {
      const name = decodeURIComponent(encoded);
      if (validName(name)) return name;
    } catch {
      // A malformed escape must not prevent downloading the file.
    }
  }
  const plain = /(?:^|;)\s*filename\s*=\s*(?:"([^"]*)"|([^;"]+))/i.exec(header);
  const name = plain?.[1] ?? plain?.[2]?.trim();
  return name && validName(name) ? name : undefined;
}

function validName(name: string) {
  return !!name.trim() && name !== "." && name !== ".." && !/[/\\\p{Cc}]/u.test(name);
}

export async function saveAttachment(response: Response, fallback: string) {
  const filename = attachmentName(response.headers.get("Content-Disposition") ?? "");
  saveBlob(await response.blob(), filename ?? fallback);
}

export function saveBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.URL.revokeObjectURL(url);
  }
}

// Avoid JSON negotiation for CSV, PDF and Markdown responses.
export async function requestDownload(url: string, kind: "csv" | "document" | "participant") {
  const response = await httpClient.get(url, { headers: { Accept: "*/*" } });
  if (response.ok) return response;

  if (kind === "csv") {
    throw new Error(response.status === 403 ? "權限不足" : "匯出失敗");
  }

  const fallback = `Download failed: ${response.status} ${response.statusText}`;
  if (kind === "participant") {
    const data = await readJsonBody(response).catch(() => null);
    if (isJsonObject(data)) {
      const error = isJsonObject(data.error) ? data.error.message : data.error;
      for (const message of [error, data.message, data.detail]) {
        if (typeof message === "string" && message) throw new Error(message);
      }
    }
  }
  throw new Error(fallback);
}

export function setPdfScale(params: URLSearchParams, scale: number) {
  if (scale === 1) return;
  if (!Number.isFinite(scale) || scale < 0.5 || scale > 2) {
    throw new Error("Scale must be between 0.5 and 2.0");
  }
  params.append("scale", scale.toString());
}

export async function saveReport(
  url: string,
  params: URLSearchParams,
  scale: number,
  fallback: string,
  kind: "document" | "participant",
) {
  setPdfScale(params, scale);
  const response = await requestDownload(`${url}?${params}`, kind);
  await saveAttachment(response, fallback);
}
