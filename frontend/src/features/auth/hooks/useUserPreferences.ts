import { useState, useCallback, useEffect, useSyncExternalStore } from "react";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import {
  useContentLanguage,
  type ContentLanguage,
} from "@/shared/contexts/ContentLanguageContext";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import {
  getPreferences as getUserPreferences,
  updatePreferences as updateUserPreferences,
  uploadAvatar as uploadUserAvatarApi,
} from "@/infrastructure/api/repositories/user.repository";
import type {
  ThemePreference,
  UserPreferences,
  UserSettings,
  UserProfile,
} from "@/core/entities/auth.entity";
import { notifyAuthSessionChanged } from "@/infrastructure/api/http.client";

// Flat presentation state; the API boundary remains the nested UserSettings contract.
type PreferencesFormState = UserPreferences & Partial<UserProfile>;
const toFormState = (settings: UserSettings): PreferencesFormState => ({
  ...settings.preferences, ...settings.profile,
});

// Module-level state to prevent multiple instances from loading simultaneously
let globalLoadedForUserId: number | null = null;
let globalPreferencesCache: PreferencesFormState | null = null;
let globalLoadPromise: Promise<PreferencesFormState | null> | null = null;
let globalPreferencesMutationEpoch = 0;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notifyPreferences() {
  listeners.forEach(listener => listener());
}

export const __resetUserPreferencesCacheForTests = () => {
  globalLoadedForUserId = null;
  globalPreferencesCache = null;
  globalLoadPromise = null;
  globalPreferencesMutationEpoch = 0;
};

export interface UseUserPreferencesReturn {
  // Current preferences
  preferences: PreferencesFormState | null;
  loading: boolean;
  error: Error | null;

  // Theme
  themePreference: ThemePreference;
  effectiveTheme: "light" | "dark";
  updateTheme: (theme: ThemePreference) => Promise<void>;

  // Language
  language: string;
  updateLanguage: (lang: string) => Promise<void>;

  // Editor settings
  editorFontSize: number;
  editorTabSize: 2 | 4;
  updateEditorSettings: (settings: {
    fontSize?: number;
    tabSize?: 2 | 4;
  }) => Promise<void>;

  // Display name
  displayName: string;
  updateDisplayName: (name: string) => Promise<void>;
  avatarUrl: string;
  updateAvatar: (url: string) => Promise<void>;
  uploadAvatar: (file: File) => Promise<string>;
  removeAvatar: () => Promise<void>;

  // Refresh
  refresh: () => Promise<void>;
}

export const useUserPreferences = (): UseUserPreferencesReturn => {
  const { user, setUser } = useAuth();
  const { preference, setPreference, theme } = useTheme();
  const { setContentLanguage, contentLanguage } = useContentLanguage();

  const preferences = useSyncExternalStore(subscribe, () =>
    globalLoadedForUserId === (user?.id ?? null) ? globalPreferencesCache : null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const resolvedDisplayName = preferences
    ? preferences.display_name?.trim() || ""
    : user?.profile?.display_name || "";
  const resolvedAvatarUrl = preferences
    ? preferences.avatar_url?.trim() || ""
    : user?.profile?.avatar_url || "";

  // Derive effectiveTheme from ThemeContext's resolved theme
  const effectiveTheme: "light" | "dark" =
    theme === "g100" || theme === "g90" ? "dark" : "light";

  const applyPreferencesToState = useCallback(
    (nextPreferences: PreferencesFormState) => {
      notifyPreferences();
      // Sync backend preference into ThemeContext (single source of truth)
      setPreference(nextPreferences.preferred_theme);
      setContentLanguage(nextPreferences.preferred_language as ContentLanguage);
    },
    [setContentLanguage, setPreference]
  );

  const updateCache = useCallback((patch: Partial<PreferencesFormState>, initialize = false) => {
    // Consumers mount independently. Merge into the latest shared state before
    // notifying React so a stale component cannot restore unrelated preferences.
    if (!globalPreferencesCache && !initialize) return;
    globalPreferencesCache = {
      ...(globalPreferencesCache ?? {
        preferred_language: contentLanguage,
        preferred_theme: preference,
        editor_font_size: 12,
        editor_tab_size: 4,
      }),
      ...patch,
    };
    if (user) {
      globalLoadedForUserId = user.id;
    }
    notifyPreferences();
  }, [contentLanguage, preference, user]);

  const syncAuthUserProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      if (!user) return;
      updateCache(patch, true);
      const profile = user.profile ?? { display_name: "", avatar_url: null };
      setUser({ ...user, profile: { ...profile, ...patch } });
      notifyAuthSessionChanged();
    },
    [updateCache, user, setUser]
  );

  // Load preferences from backend when user is logged in
  const loadPreferences = useCallback(async () => {
    if (!user) {
      globalLoadedForUserId = null;
      globalPreferencesCache = null;
      globalLoadPromise = null;
      notifyPreferences();
      return;
    }

    // User switched: clear stale cache from previous account.
    if (globalLoadedForUserId !== null && globalLoadedForUserId !== user.id) {
      globalLoadedForUserId = null;
      globalPreferencesCache = null;
      globalLoadPromise = null;
    }

    // Fast path: reuse cached preferences for this user.
    if (globalLoadedForUserId === user.id && globalPreferencesCache) {
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const loadStartedAtEpoch = globalPreferencesMutationEpoch;

    if (!globalLoadPromise) {
      globalLoadPromise = (async () => {
        const response = await getUserPreferences();
        if (response.data) {
          return toFormState(response.data);
        }
        return null;
      })();
    }

    const pendingLoad = globalLoadPromise;

    try {
      const loadedPreferences = await pendingLoad;
      if (loadedPreferences) {
        // A local preference mutation happened while this request was inflight.
        // Keep the newer optimistic state instead of overwriting it with stale data.
        if (loadStartedAtEpoch !== globalPreferencesMutationEpoch) {
          if (globalPreferencesCache) {
            applyPreferencesToState(globalPreferencesCache);
          }
          return;
        }
        globalPreferencesCache = loadedPreferences;
        globalLoadedForUserId = user.id;
        applyPreferencesToState(loadedPreferences);
      }
    } catch (err) {
      setError(err as Error);
      console.error("Failed to load preferences:", err);
    } finally {
      setLoading(false);
      if (globalLoadPromise === pendingLoad) {
        globalLoadPromise = null;
      }
    }
  }, [user, applyPreferencesToState]);

  // Load preferences on mount or when user changes
  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  // Update theme preference
  const updateTheme = useCallback(
    async (newPref: ThemePreference) => {
      // Update ThemeContext (which also persists to localStorage)
      globalPreferencesMutationEpoch += 1;
      updateCache({ preferred_theme: newPref }, true);
      setPreference(newPref);

      if (user) {
        try {
          await updateUserPreferences({ preferences: { preferred_theme: newPref } });
        } catch (err) {
          console.error("Failed to update theme preference:", err);
          throw err;
        }
      }
    },
    [user, setPreference, updateCache]
  );

  // Update language preference
  const updateLanguage = useCallback(
    async (lang: string) => {
      globalPreferencesMutationEpoch += 1;

      updateCache({ preferred_language: lang }, true);
      setContentLanguage(lang as ContentLanguage);

      if (user) {
        try {
          await updateUserPreferences({ preferences: { preferred_language: lang } });
        } catch (err) {
          console.error("Failed to update language preference:", err);
          throw err;
        }
      }
    },
    [updateCache, user, setContentLanguage]
  );

  // Update editor settings
  const updateEditorSettings = useCallback(
    async (settings: { fontSize?: number; tabSize?: 2 | 4 }) => {
      const updates: Partial<UserPreferences> = {};

      if (settings.fontSize !== undefined) {
        updates.editor_font_size = settings.fontSize;
      }
      if (settings.tabSize !== undefined) {
        updates.editor_tab_size = settings.tabSize;
      }

      // Update localStorage for immediate effect
      if (settings.fontSize !== undefined) {
        localStorage.setItem("editorFontSize", String(settings.fontSize));
      }
      if (settings.tabSize !== undefined) {
        localStorage.setItem("editorTabSize", String(settings.tabSize));
      }

      globalPreferencesMutationEpoch += 1;
      updateCache(updates, true);

      if (user) {
        try {
          await updateUserPreferences({ preferences: updates });
        } catch (err) {
          console.error("Failed to update editor settings:", err);
          throw err;
        }
      }
    },
    [user, updateCache]
  );

  // Update display name
  const updateDisplayName = useCallback(
    async (name: string) => {
      if (user) {
        try {
          await updateUserPreferences({ profile: { display_name: name } });
          syncAuthUserProfile({ display_name: name });
        } catch (err) {
          console.error("Failed to update display name:", err);
          throw err;
        }
      }
    },
    [user, syncAuthUserProfile]
  );

  const updateAvatar = useCallback(
    async (url: string) => {
      if (!user) {
        throw new Error("Must be logged in to update avatar");
      }
      await updateUserPreferences({ profile: { avatar_url: url || null } });
      syncAuthUserProfile({ avatar_url: url });
    },
    [user, syncAuthUserProfile]
  );

  const uploadAvatar = useCallback(
    async (file: File) => {
      if (!user) {
        throw new Error("Must be logged in to upload avatar");
      }
      const response = await uploadUserAvatarApi(file);
      const url = response.data.avatar_url;
      syncAuthUserProfile({ avatar_url: url });
      return url;
    },
    [user, syncAuthUserProfile]
  );

  const removeAvatar = useCallback(async () => {
    await updateAvatar("");
  }, [updateAvatar]);

  return {
    preferences,
    loading,
    error,
    themePreference: preference,
    effectiveTheme,
    updateTheme,
    language: contentLanguage,
    updateLanguage,
    editorFontSize: preferences?.editor_font_size ?? 12,
    editorTabSize: preferences?.editor_tab_size ?? 4,
    updateEditorSettings,
    displayName: resolvedDisplayName,
    avatarUrl: resolvedAvatarUrl,
    updateDisplayName,
    updateAvatar,
    uploadAvatar,
    removeAvatar,
    refresh: loadPreferences,
  };
};
