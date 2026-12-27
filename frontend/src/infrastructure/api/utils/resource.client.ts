import { isJsonObject, readJsonBody } from "./jsonBody.client";

/** Unwrapped DRF list responses. Keep totals even for a partial or empty page. */
export type ResourceList<T> = T[] | { results?: T[]; count?: number };

export function mapResourceList<T, R>(data: ResourceList<T>, map: (row: T) => R) {
  const rows = Array.isArray(data) ? data : data.results ?? [];
  const count = Array.isArray(data) ? rows.length : data.count ?? rows.length;
  return { results: rows.map(map), count };
}

/** Detail endpoints with DRF's plain detail field and endpoint-specific 403 messages. */
export async function readResource<T>(response: Response, forbidden: string, fallback: string): Promise<T> {
  if (response.ok) return response.json();
  if (response.status === 403) throw new Error(forbidden);
  const body = await readJsonBody(response);
  const detail = isJsonObject(body) ? body.detail : undefined;
  throw new Error(typeof detail === "string" && detail ? detail : fallback);
}
