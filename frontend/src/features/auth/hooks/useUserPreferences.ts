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

// A pending load belongs to its account even before the first response arrives.
type PreferenceSession = {
  userId: number | null;
  data: PreferencesFormState | null;
  pending: Promise<PreferencesFormState | null> | null;
  revision: number;
};
const newSession = (userId: number | null): PreferenceSession =>
  ({ userId, data: null, pending: null, revision: 0 });
let session = newSession(null);
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notifyPreferences() {
  listeners.forEach(listener => listener());
}

export const __resetUserPreferencesCacheForTests = () => {
  session = newSession(null);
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

  const userId = user?.id ?? null;
  const preferences = useSyncExternalStore(subscribe, () =>
    session.userId === userId ? session.data : null,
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

  const updateCache = useCallback((patch: Partial<PreferencesFormState>) => {
    if (session.userId !== userId) return;
    session.revision++;
    session.data = {
      ...(session.data ?? {
        preferred_language: contentLanguage,
        preferred_theme: preference,
        editor_font_size: 12,
        editor_tab_size: 4,
      }),
      ...patch,
    };
    notifyPreferences();
  }, [contentLanguage, preference, userId]);

  const syncAuthUserProfile = useCallback(
    (owner: PreferenceSession, patch: Partial<UserProfile>) => {
      if (!user || owner !== session || owner.userId !== user.id) return;
      updateCache(patch);
      const profile = user.profile ?? { display_name: "", avatar_url: null };
      setUser({ ...user, profile: { ...profile, ...patch } });
      notifyAuthSessionChanged();
    },
    [updateCache, user, setUser]
  );

  const loadPreferences = useCallback(async () => {
    if (session.userId !== userId) return;
    const owner = session;
    setError(null);
    if (userId === null || owner.data) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const revision = owner.revision;
    const pending = owner.pending ??= getUserPreferences().then(({ data }) => data ? toFormState(data) : null);
    try {
      const loaded = await pending;
      // Ignore a late response after logout, account change or a local mutation.
      if (session !== owner || owner.revision !== revision || !loaded || owner.data) return;
      owner.data = loaded;
      notifyPreferences();
      // Theme belongs to this device.
      setContentLanguage(loaded.preferred_language as ContentLanguage);
    } catch (err) {
      if (session !== owner) return;
      setError(err instanceof Error ? err : new Error("Failed to load preferences"));
      console.error("Failed to load preferences:", err);
    } finally {
      if (session === owner) setLoading(false);
      if (owner.pending === pending) owner.pending = null;
    }
  }, [userId, setContentLanguage]);

  // Load preferences on mount or when user changes
  useEffect(() => {
    if (session.userId !== userId) {
      session = newSession(userId);
      notifyPreferences();
    }
    void loadPreferences();
  }, [loadPreferences, userId]);

  // Update theme preference
  const updateTheme = useCallback(
    async (newPref: ThemePreference) => {
      // Update ThemeContext (which also persists to localStorage)
      updateCache({ preferred_theme: newPref });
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
      updateCache({ preferred_language: lang });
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

      updateCache(updates);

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
          const owner = session;
          await updateUserPreferences({ profile: { display_name: name } });
          syncAuthUserProfile(owner, { display_name: name });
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
      const owner = session;
      await updateUserPreferences({ profile: { avatar_url: url || null } });
      syncAuthUserProfile(owner, { avatar_url: url });
    },
    [user, syncAuthUserProfile]
  );

  const uploadAvatar = useCallback(
    async (file: File) => {
      if (!user) {
        throw new Error("Must be logged in to upload avatar");
      }
      const owner = session;
      const response = await uploadUserAvatarApi(file);
      const url = response.data.avatar_url;
      syncAuthUserProfile(owner, { avatar_url: url });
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
