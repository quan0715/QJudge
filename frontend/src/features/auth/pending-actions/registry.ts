import type { PendingActionConfig } from "./types";

export const OAUTH_NEXT_STORAGE_KEY = "qjudge.oauth_next";

/** Only the authorization endpoint of this site can resume after sign-in. */
const isAuthorizationRequest = (value: string): boolean => {
  try {
    const url = new URL(value, window.location.origin);
    return (
      url.origin === window.location.origin && url.pathname === "/o/authorize/"
    );
  } catch {
    return false;
  }
};

/**
 * Central registry of all pending action types.
 *
 * To add a new action:
 * 1. Add a config entry here
 * 2. Add i18n keys (banner title/subtitle) in all locales
 * 3. Create the action screen (store on unauth → clear + execute on auth)
 */
export const PENDING_ACTIONS: PendingActionConfig[] = [
  {
    key: "oauth_next",
    storageKey: OAUTH_NEXT_STORAGE_KEY,
    priority: -20,
    queryParam: "next",
    banner: {
      titleKey: "auth.pendingAction.oauthTitle",
      subtitleKey: "auth.pendingAction.oauthSubtitle",
    },
    accepts: isAuthorizationRequest,
    getRedirectPath: (url) => url,
  },
  {
    key: "action_link",
    storageKey: "qjudge.action_link_token",
    priority: -10,
    queryParam: "action_link_token",
    banner: {
      titleKey: "auth.pendingAction.actionLinkTitle",
      subtitleKey: "auth.pendingAction.actionLinkSubtitle",
    },
    getRedirectPath: (token) =>
      `/invite/${encodeURIComponent(token)}`,
  },
];
