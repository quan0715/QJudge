export type ThemePreference = "light" | "dark" | "system";

export interface UserPreferences {
  preferred_language: string;
  preferred_theme: ThemePreference;
  editor_font_size: number;
  editor_tab_size: 2 | 4;
}

export interface UserProfile {
  display_name: string;
  avatar_url: string | null;
}

export interface UserSettings {
  profile: UserProfile;
  preferences: UserPreferences;
  onboarding_completed_at: string | null;
}

export type ManagedUser = User;

export type ActionLinkPurpose = "teacher_activation" | "classroom_join";
export type ActionLinkStatus = "pending" | "consumed" | "expired" | "revoked";

export interface ActionLinkTarget {
  type: "classroom";
  id: string;
  name: string;
}

export interface ActionLinkPreview {
  id?: number;
  purpose: ActionLinkPurpose;
  status: ActionLinkStatus;
  requires_login: boolean;
  current_user_email?: string | null;
  current_user_role?: string | null;
  can_redeem: boolean;
  can_consume?: boolean;
  expires_at?: string;
  consumed_at?: string | null;
  created_at?: string;
  target?: ActionLinkTarget;
}

export interface ActionLinkIssueData {
  id?: number;
  purpose: ActionLinkPurpose;
  email?: string;
  expires_at?: string;
  consumed_at?: string | null;
  created_at?: string;
  status?: ActionLinkStatus;
  action_link_url?: string;
  activation_url?: string;
  token?: string;
  target?: ActionLinkTarget;
  existing_user?: {
    id: number;
    username: string;
    role: "student" | "teacher" | "admin";
  } | null;
}

export interface User {
  id: number;
  username: string;
  email?: string;
  role: "student" | "teacher" | "admin" | "guest";
  auth_provider?: string;
  last_login_at?: string | null;
  onboarding_completed_at?: string | null;
  profile?: UserProfile;
}

export interface AuthProviderOption {
  key: string;
  type?: "credentials" | "oauth2" | "oidc";
  category: "campus" | "social" | "password";
  display_name: string;
  display_name_i18n_key?: string;
  logo_url?: string;
}

export interface AuthOptions {
  password_enabled: boolean;
  password_reset_enabled?: boolean;
  providers: AuthProviderOption[];
}

export interface LoginCredentials {
  identifier?: string;
  username?: string;
  password?: string;
}

export interface RegisterCredentials {
  email: string;
  password: string;
}

export interface UpdatePreferencesRequest {
  profile?: Partial<UserProfile>;
  preferences?: Partial<UserPreferences>;
  onboarding_completed_at?: string | null;
}

// Login Records
export interface UserLoginRecord {
  id: number;
  device_id: string;
  ip_address: string;
  user_agent: string;
  login_method: string;
  created_at: string;
  is_current: boolean;
}

export interface ConnectedApp {
  id: number;
  name: string;
  hosts: string[];
  lastActiveAt: string;
}

export interface UserSummary {
  total: number;
  teachers: number;
  pendingOnboarding: number;
}
