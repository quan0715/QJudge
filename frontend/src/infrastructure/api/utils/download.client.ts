import { httpClient } from "../http.client";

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
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || data?.error || data?.message || data?.detail || fallback);
  }
  throw new Error(fallback);
}

export function setPdfScale(params: URLSearchParams, scale: number) {
  if (scale === 1) return;
  if (scale < 0.5 || scale > 2) {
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
  const disposition = response.headers.get("Content-Disposition");
  const filename = disposition?.match(/filename="?(.+)"?/)?.[1].replace(/"/g, "");
  saveBlob(await response.blob(), filename ?? fallback);
}
