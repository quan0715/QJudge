import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import type { CopilotSessionLocation } from "@copilot";

type SetSearchParams = (
  next: URLSearchParams,
  options?: { replace?: boolean; state?: unknown },
) => void;

const SESSION_PARAM = "ai_session_id";

export class ReactRouterCopilotSessionLocation
  implements CopilotSessionLocation
{
  private readonly listeners = new Set<(id: string | null) => void>();
  private currentId: string | null;
  private searchParams: URLSearchParams;
  private setSearchParams: SetSearchParams;
  /** The current entry's navigation state, carried over when the param is written back. */
  private navigationState: unknown = null;
  private readonly paramName: string;

  constructor(
    searchParams: URLSearchParams,
    setSearchParams: SetSearchParams,
    paramName: string = SESSION_PARAM,
  ) {
    this.paramName = paramName;
    this.searchParams = searchParams;
    this.setSearchParams = setSearchParams;
    this.currentId = searchParams.get(paramName);
  }

  get(): string | null {
    return this.currentId;
  }

  set(id: string | null, options: { replace?: boolean } = {}): void {
    if (this.searchParams.get(this.paramName) !== id) {
      const next = new URLSearchParams(this.searchParams);
      if (id) next.set(this.paramName, id);
      else next.delete(this.paramName);
      this.searchParams = next;
      this.setSearchParams(next, { replace: options.replace ?? true, state: this.navigationState });
    }
    this.updateId(id);
  }

  subscribe(listener: (id: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Points writes at the latest router state; safe to call during render. */
  bind(
    searchParams: URLSearchParams,
    setSearchParams: SetSearchParams,
    navigationState: unknown = null,
  ): void {
    this.searchParams = searchParams;
    this.setSearchParams = setSearchParams;
    this.navigationState = navigationState;
  }

  /**
   * Notifies listeners when the URL names another session outside of `set`.
   * The session is not page state: a navigation that drops the param keeps the
   * current session and writes it back onto the new URL.
   */
  syncFromUrl(): void {
    const fromUrl = this.searchParams.get(this.paramName);
    if (fromUrl === null && this.currentId !== null) {
      const next = new URLSearchParams(this.searchParams);
      next.set(this.paramName, this.currentId);
      this.searchParams = next;
      // Replace the entry the navigation just made, keeping the state it was given.
      this.setSearchParams(next, { replace: true, state: this.navigationState });
      return;
    }
    this.updateId(fromUrl);
  }

  private updateId(id: string | null): void {
    if (id === this.currentId) return;
    this.currentId = id;
    for (const listener of [...this.listeners]) listener(id);
  }
}

export function useReactRouterCopilotSessionLocation(): CopilotSessionLocation {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: navigationState } = useLocation();
  const [location] = useState(
    () => new ReactRouterCopilotSessionLocation(searchParams, setSearchParams),
  );
  // Bind during render: CopilotProvider writes from layout effects, which run
  // before this hook's passive effect. A setter bound later would resolve
  // against a stale URL and navigate back to it (e.g. the previous panel).
  location.bind(searchParams, setSearchParams, navigationState);
  useEffect(() => {
    location.syncFromUrl();
  }, [location, searchParams]);
  return location;
}
