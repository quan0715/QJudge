import { ActionRow, FormSection, SkeletonParagraph } from "@/shared/ui/kit";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { Button, Laptop, SubjectIcon, Tag, TextInput } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { PortraitPicker } from "@/shared/ui/avatar/PortraitPicker";
import { SettingsImageUpload } from "@/shared/ui/image";
import { ConnectedApps } from "@/features/auth/components/settings/ConnectedApps";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import { useToast } from "@/shared/contexts";
import {
  getAuthSessions,
  logoutOtherSessions,
} from "@/infrastructure/api/repositories/auth.repository";
import type { UserLoginRecord } from "@/core/entities/auth.entity";
import "./ProfilePanel.scss";

// ── helpers ──

type DeviceType = "mobile" | "tablet" | "desktop";

function parseUA(ua: string): { browser: string; os: string; deviceType: DeviceType } {
  if (!ua) return { browser: "Unknown", os: "", deviceType: "desktop" };

  let browser = "Unknown";
  if (ua.includes("Firefox")) browser = "Firefox";
  else if (ua.includes("Edg/")) browser = "Edge";
  else if (ua.includes("Chrome")) browser = "Chrome";
  else if (ua.includes("Safari")) browser = "Safari";

  let os = "";
  let deviceType: DeviceType = "desktop";
  if (ua.includes("iPhone") || (ua.includes("Android") && ua.includes("Mobile"))) {
    os = ua.includes("iPhone") ? "iOS" : "Android";
    deviceType = "mobile";
  } else if (ua.includes("iPad") || ua.includes("Android")) {
    os = ua.includes("iPad") ? "iPadOS" : "Android";
    deviceType = "tablet";
  } else if (ua.includes("Windows")) {
    os = "Windows";
  } else if (ua.includes("Mac OS")) {
    os = "macOS";
  } else if (ua.includes("Linux")) {
    os = "Linux";
  }

  return { browser, os, deviceType };
}

function formatDateTime(dateStr: string, locale: string): string {
  return new Date(dateStr).toLocaleString(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Device grouping ──

interface DeviceGroup {
  key: string;
  browser: string;
  os: string;
  deviceType: DeviceType;
  isCurrent: boolean;
  lastActive: string;
  ip: string;
  loginMethod: string;
  records: UserLoginRecord[];
}

function groupByDevice(records: UserLoginRecord[]): DeviceGroup[] {
  const map = new Map<string, DeviceGroup>();
  for (const r of records) {
    const { browser, os, deviceType } = parseUA(r.user_agent);
    const key = `${browser}|${os}`;
    let group = map.get(key);
    if (!group) {
      group = {
        key, browser, os, deviceType, isCurrent: false,
        lastActive: r.created_at, ip: r.ip_address,
        loginMethod: r.login_method, records: [],
      };
      map.set(key, group);
    }
    group.records.push(r);
    if (r.is_current) group.isCurrent = true;
    // Track the most recent record
    if (new Date(r.created_at) > new Date(group.lastActive)) {
      group.lastActive = r.created_at;
      group.ip = r.ip_address;
      group.loginMethod = r.login_method;
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime();
  });
}

// ── Component ──

export const ProfilePanel = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    displayName,
    updateDisplayName,
    avatarUrl,
    updateAvatar,
    uploadAvatar,
    removeAvatar,
  } = useUserPreferences();

  const isPasswordUser = !user?.auth_provider || user.auth_provider === "email" || user.auth_provider === "password";

  // ── Display name ──
  const [localDisplayName, setLocalDisplayName] = useState(displayName);
  const [dnState, setDnState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const savedNameRef = useRef(displayName);
  const debounceRef = useRef<number | undefined>(undefined);
  const resetRef = useRef<number | undefined>(undefined);
  const reqIdRef = useRef(0);

  useEffect(() => {
    setLocalDisplayName(displayName);
    savedNameRef.current = displayName;
    setDnState("idle");
  }, [displayName]);

  const persistDN = useCallback(async (val: string) => {
    const trimmed = val.trim();
    if (trimmed === savedNameRef.current) { setDnState("idle"); return; }
    const id = ++reqIdRef.current;
    setDnState("saving");
    window.clearTimeout(resetRef.current);
    try {
      await updateDisplayName(trimmed);
      if (id !== reqIdRef.current) return;
      savedNameRef.current = trimmed;
      setDnState("saved");
      resetRef.current = window.setTimeout(() => setDnState("idle"), 1200);
    } catch {
      if (id !== reqIdRef.current) return;
      setDnState("error");
    }
  }, [updateDisplayName]);

  const handleDNChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalDisplayName(e.target.value);
    if (dnState === "error") setDnState("idle");
    window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => persistDN(e.target.value), 800);
  };

  const handleDNBlur = () => {
    window.clearTimeout(debounceRef.current);
    persistDN(localDisplayName);
  };

  useEffect(() => () => {
    window.clearTimeout(debounceRef.current);
    window.clearTimeout(resetRef.current);
  }, []);

  // ── Avatar ──
  const [avatarState, setAvatarState] = useState<"idle" | "saving" | "error">("idle");

  async function saveAvatar(input: File | string | null) {
    setAvatarState("saving");
    try {
      if (input === null) await removeAvatar();
      else if (typeof input === "string") await updateAvatar(input);
      else await uploadAvatar(input);
      setAvatarState("idle");
      return true;
    } catch {
      setAvatarState("error");
      return false;
    }
  }

  // ── Devices ──
  const [records, setRecords] = useState<UserLoginRecord[]>([]);
  const [devLoading, setDevLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  const fetchRecords = useCallback(async () => {
    setDevLoading(true);
    try {
      const res = await getAuthSessions();
      setRecords(res.data ?? []);
    } catch { /* silent */ }
    finally { setDevLoading(false); }
  }, []);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  const handleLogoutOther = async () => {
    setLoggingOut(true);
    try {
      await logoutOtherSessions();
      showToast({ kind: "success", title: t("settings.loginRecords.logoutSuccess", "已登出其他裝置") });
      fetchRecords();
    } catch {
      showToast({ kind: "error", title: t("settings.loginRecords.logoutError", "登出其他裝置失敗") });
    } finally { setLoggingOut(false); }
  };

  const deviceGroups = groupByDevice(records);
  const locale = t("common.locale", "zh-TW");

  return (
    <>
      {/* ── Section: Profile ── */}
      <FormSection
        title={t("profile.personalInfo", "個人資訊")}
      >
        <TextInput
          id="profile-display-name"
          label={t("preferences.displayName", "顯示名稱")}
          value={localDisplayName}
          onChange={handleDNChange}
          onBlur={handleDNBlur}
          maxLength={50}
          hint={
            dnState === "saving" ? t("preferences.savingDisplayName", "儲存中...") :
            dnState === "saved" ? t("preferences.displayNameSaved", "已更新") :
            dnState === "error" ? t("preferences.displayNameSaveFailed", "更新失敗") :
            undefined
          }
        />

        <PortraitPicker
          label={t("preferences.avatarPresets", "預設頭像")}
          value={avatarUrl}
          disabled={avatarState === "saving"}
          onChange={saveAvatar}
        />
        <SettingsImageUpload
          shape="circle"
          value={avatarUrl}
          alt={localDisplayName.trim() || user?.username || "avatar"}
          disabled={avatarState === "saving"}
          error={avatarState === "error" ? t("message.saveFailed", "儲存失敗") : undefined}
          onSave={saveAvatar}
        />
      </FormSection>

      <FormSection title={t("preferences.accountInfo", "帳號資訊")}>
        <ActionRow label={t("preferences.username", "使用者名稱")}>
          <span>{user?.username}</span>
        </ActionRow>
        <ActionRow label={t("preferences.email", "電子郵件")}>
          <span>{user?.email}</span>
        </ActionRow>
        <ActionRow label={t("preferences.role", "角色")}>
          <Tag>
            {t(`user.role.${user?.role ?? "student"}`)}
          </Tag>
        </ActionRow>
        <ActionRow label={t("preferences.loginMethod", "登入方式")}>
          <Tag>
            {isPasswordUser
              ? t("auth.providers.password.displayName", "密碼憑證")
              : (user?.auth_provider ?? "").toUpperCase()}
          </Tag>
        </ActionRow>
      </FormSection>

      {/* ── Section: Devices ── */}
      <FormSection
        title={t("profile.devices", "裝置管理")}
        description={t("profile.devicesDesc", "最近 30 天登入的裝置")}
      >
        <ActionRow
          label={t("settings.loginRecords.logoutOther", "登出其他裝置")}
          description={t("settings.loginRecords.logoutOtherDesc", "登出除了此裝置以外的所有作用中工作階段")}
        >
          <Button
            kind="secondary"
            size="sm"
            onClick={handleLogoutOther}
            disabled={loggingOut}
          >
            {loggingOut ? t("action.processing", "處理中...") : t("settings.loginRecords.logoutOther", "登出其他裝置")}
          </Button>
        </ActionRow>
        {devLoading ? (
          <SkeletonParagraph lines={3} />
        ) : deviceGroups.length === 0 ? (
          <p className="profile-panel__empty">{t("settings.loginRecords.empty", "沒有登入紀錄")}</p>
        ) : (
          <div className="profile-panel__devices">
            {/* Table header */}
            <div className="profile-panel__device-table-head">
              <span className="profile-panel__device-col profile-panel__device-col--name">
                {t("profile.deviceName", "裝置名稱")}
              </span>
              <span className="profile-panel__device-col profile-panel__device-col--time">
                {t("profile.lastActive", "最後活動")}
              </span>
              <span className="profile-panel__device-col profile-panel__device-col--ip">
                IP
              </span>
            </div>

            {/* Device rows */}
            <div className="profile-panel__device-list">
              {deviceGroups.map((g) => {
                const deviceLabel = g.os || g.browser;
                const isNow = g.isCurrent;
                return (
                  <div key={g.key} className="profile-panel__device-row">
                    <div className="profile-panel__device-col profile-panel__device-col--name">
                      {g.deviceType === "desktop"
                        ? <Laptop size={20} aria-hidden="true" className="profile-panel__device-icon" />
                        : <SubjectIcon name="mobile" size={20} className="profile-panel__device-icon" />}
                      <div>
                        <span className="profile-panel__device-name">{deviceLabel}</span>
                        {isNow && (
                          <span className="profile-panel__device-current">
                            {t("settings.loginRecords.current", "此裝置")}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="profile-panel__device-col profile-panel__device-col--time">
                      {isNow ? t("profile.now", "現在") : formatDateTime(g.lastActive, locale)}
                    </span>
                    <span className="profile-panel__device-col profile-panel__device-col--ip">
                      {g.ip}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </FormSection>

      <ConnectedApps />
    </>
  );
};

export default ProfilePanel;
