import {
  AuthShell,
  ProgressiveImage,
  ThemeSwitch,
  LanguageSwitch,
} from "@popcornt/ui";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import lightLogo from "./art/edu-light.svg";
import darkLogo from "./art/edu-dark.svg";
import { useMemo, useState } from "react";
import { useLocation, useOutlet, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "@carbon/icons-react";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { useContentLanguage } from "@/shared/contexts/ContentLanguageContext";
import { SUPPORTED_LANGUAGES } from "@/i18n";
import {
  AuthLayoutContext,
  type AuthMetadata,
} from "../../contexts/AuthLayoutContext";

import "./EduAuth.scss";
const images = import.meta.glob<string>(
  ["./art/*.{avif,webp}", "!./art/*-tiny.webp"],
  { eager: true, query: "?url", import: "default" },
);
const previews = import.meta.glob<string>("./art/*-tiny.webp", {
  eager: true,
  query: "?inline",
  import: "default",
});

function EduIllustration({
  dark,
  consent,
}: {
  dark: boolean;
  consent: boolean;
}) {
  const base =
    "./art/" + (consent ? "consent" : "edu") + (dark ? "-night" : "-day");
  const sources = (type: string) =>
    images[base + "-small." + type] +
    " 640w, " +
    images[base + "." + type] +
    " 1122w";
  return (
    <ProgressiveImage
      alt=""
      width={1122}
      height={1402}
      fetchPriority="high"
      src={images[base + ".webp"]!}
      placeholder={previews[base + "-tiny.webp"]}
      srcSet={sources("webp")}
      avifSrcSet={sources("avif")}
      sizes="(max-width: 800px) 100vw, max(49vw, 80vh)"
    />
  );
}

const AuthLayout = () => {
  const { t } = useTranslation();
  const { theme, preference, setPreference } = useTheme();
  const { contentLanguage, setContentLanguage } = useContentLanguage();
  const location = useLocation();
  const outlet = useOutlet();
  const [override, setOverride] = useState<{
    path: string;
    metadata: AuthMetadata | null;
  } | null>(null);
  const themeValue =
    preference === "system"
      ? theme === "g100" || theme === "g90"
        ? "dark"
        : "light"
      : preference;

  const authScreen = useMemo(() => {
    const path = location.pathname.replace(/\/+$/, "").toLowerCase();
    if (path.startsWith("/invite/")) return "invite";
    if (path === "/login") return "login";
    if (path === "/register") return "register";
    if (
      path.startsWith("/login/campus-sso") ||
      path.startsWith("/register/campus-sso")
    )
      return "campus-sso";
    if (path.startsWith("/oauth/authorize")) return "oauth-authorize";
    if (path.startsWith("/auth/")) return "callback";
    if (path === "/onboarding") return "onboarding";
    if (path === "/forgot-password" || path === "/reset-password")
      return "recovery";
    return "auth";
  }, [location.pathname]);

  const pathMetadata = useMemo<AuthMetadata | null>(() => {
    const path = location.pathname.replace(/\/+$/, "").toLowerCase();
    if (path === "/login") {
      return {
        title: t("auth.login.title"),
        subtitle: t("auth.login.subtitle"),
      };
    }
    if (path === "/register") {
      return {
        title: t("auth.register.title"),
        subtitle: t("auth.register.subtitle"),
      };
    }
    if (path === "/forgot-password") {
      return {
        title: t("auth.passwordReset.requestTitle"),
        subtitle: t("auth.passwordReset.requestSubtitle"),
      };
    }
    if (path === "/reset-password") {
      return {
        title: t("auth.passwordReset.resetTitle"),
        subtitle: t("auth.passwordReset.resetSubtitle"),
      };
    }
    if (
      path.startsWith("/login/campus-sso") ||
      path.startsWith("/register/campus-sso")
    ) {
      return {
        title: t("auth.campusSso.title"),
        subtitle: t("auth.campusSso.subtitle"),
      };
    }
    if (path.startsWith("/auth/")) {
      return {
        title: t("auth.callback.loading"),
        subtitle: "",
      };
    }
    if (path.startsWith("/oauth/authorize")) {
      return {
        title: t("oauth.authorize.title"),
        subtitle: t("oauth.authorize.description", {
          clientName: t("oauth.authorize.defaultClient", "外部應用程式"),
        }),
      };
    }
    if (path === "/onboarding") {
      return {
        title: t("auth.onboarding.title"),
      };
    }
    return null;
  }, [location.pathname, t]);

  const metadata =
    (override?.path === location.pathname && override.metadata) || pathMetadata;

  const authLayoutValue = useMemo(
    () => ({
      setMetadata: (metadata: AuthMetadata | null) =>
        setOverride({ path: location.pathname, metadata }),
    }),
    [location.pathname],
  );

  const consent = authScreen === "oauth-authorize";
  const dark = themeValue === "dark";
  return (
    <AuthLayoutContext.Provider value={authLayoutValue}>
      <div
        data-pt-root=""
        data-product="edu"
        data-theme={themeValue}
        data-auth-screen={authScreen}
      >
        <AuthShell
          className="edu-auth"
          width={consent || authScreen === "invite" ? "wide" : "form"}
          visual={<EduIllustration dark={dark} consent={consent} />}
          brand={
            <img
              src={dark ? darkLogo : lightLogo}
              width={176}
              alt="QJudge @Edu"
            />
          }
          toolbar={
            authScreen !== "onboarding" && (
              <>
                <LanguageSwitch
                  size="lg"
                  label={t("language.title", "語言")}
                  options={SUPPORTED_LANGUAGES.map(({ id, label }) => ({
                    value: id,
                    label,
                  }))}
                  value={contentLanguage}
                  onChange={setContentLanguage}
                />
                <ThemeSwitch
                  size="lg"
                  label={t("theme.title", "主題")}
                  value={themeValue}
                  onChange={setPreference}
                />
              </>
            )
          }
        >
          <div className="edu-stack">
            {metadata?.title && (
              <h1
                className={authScreen === "login" ? "pt-sr-only" : "edu-title"}
              >
                {metadata.title}
              </h1>
            )}
            {(consent || authScreen === "recovery") && (
              <p className="edu-intro">{metadata?.subtitle}</p>
            )}
            {outlet}
            {metadata?.backTo && (
              <Link className="edu-link" to={metadata.backTo}>
                <ArrowLeft />{" "}
                {metadata.backLabel || t("auth.campusSso.backToLogin")}
              </Link>
            )}
          </div>
        </AuthShell>
      </div>
    </AuthLayoutContext.Provider>
  );
};
export default AuthLayout;
