// Auth Feature - Main exports

// Routes
export { guestRoutes, oauthCallbackRoute, onboardingRoute, inviteLinkRoute, oauthAuthorizeRoute } from "./routes";

// Screens
export { default as LoginScreen } from "./screens/LoginScreen";
export { default as RegisterScreen } from "./screens/RegisterScreen";
export { default as OAuthCallbackScreen } from "./screens/OAuthCallbackScreen";
export { default as OnboardingScreen } from "./screens/OnboardingScreen";
export { default as InviteLinkScreen } from "./screens/InviteLinkScreen";

// Components
export { default as AuthLayout } from "./components/layout/AuthLayout";
export { default as UserPreferencesHydrator } from "./components/UserPreferencesHydrator";
export {
  RequireAuth,
  RequireGuest,
  RequireAdmin,
  RequireTeacherOrAdmin,
  RequirePendingOnboarding,
  RequireCompletedOnboarding,
} from "./components/RouteGuards";

// Context
export { useAuth } from "./contexts/AuthContext";
export { AuthProvider } from "./contexts/AuthProvider";
export { SettingsDialogProvider } from "./contexts/SettingsDialogProvider";
export { useSettingsDialog } from "./contexts/SettingsDialogContext";

// Settings Dialog
export { SettingsDialog } from "./components/SettingsDialog";
