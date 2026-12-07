import React, { useMemo, useState } from "react";
import ReactDOM from "react-dom";
import { useTranslation } from "react-i18next";
import { getModalPortalRoot } from "@/shared/ui/theme/portalRoot";
import { Button, Dropdown, Modal } from "@carbon/react";
import { Add, ArrowDown, ArrowUp, Edit, Search, TrashCan } from "@carbon/icons-react";
import { Button as KitButton } from "@/shared/ui/kit";
import {
  isClassroomOwnerRole,
  type ClassroomDetail,
  type ClassroomMember,
} from "@/core/entities/classroom.entity";
import { useToast } from "@/shared/contexts/ToastContext";
import { Section } from "@/shared/layout/SettingsPanel";
import {
  removeMember,
  updateMemberRole,
  regenerateCode,
} from "@/infrastructure/api/repositories/classroom.repository";
import { InviteCodeDisplay } from "./InviteCodeDisplay";
import styles from "./ClassroomSettingsMembersPanel.module.scss";

interface ClassroomSettingsMembersPanelProps {
  classroom: ClassroomDetail;
  onRefresh: () => Promise<void>;
  /** Called when the user clicks "Add Members" — caller is responsible for rendering the modal */
  onOpenAddMembers: () => void;
}

type SortKey = "username" | "email" | "role";

const ROLE_ITEMS = [
  { id: "student" as const, label: "" },
  { id: "ta" as const, label: "" },
];

export const ClassroomSettingsMembersPanel: React.FC<ClassroomSettingsMembersPanelProps> = ({
  classroom,
  onRefresh,
  onOpenAddMembers,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");

  const roleItems = useMemo(
    () => [
      { id: "all", label: t("memberRoleAll") },
      { id: "student", label: tc("role.student") },
      { id: "ta", label: tc("role.ta") },
    ],
    [t, tc],
  );

  const localizedRoleItems = useMemo(
    () => ROLE_ITEMS.map((r) => ({ ...r, label: tc(`role.${r.id}`) })),
    [tc],
  );

  const { showToast } = useToast();
  // TAs manage students; only the owner changes roles or removes TAs.
  const canManageRoles = isClassroomOwnerRole(classroom.currentUserRole);

  const [regenerateConfirmOpen, setRegenerateConfirmOpen] = useState(false);
  const [roleFilter, setRoleFilter] = useState<"all" | "student" | "ta">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "ascending" | "descending" }>({ key: "username", direction: "ascending" });

  // Edit modal state
  const [editingMember, setEditingMember] = useState<ClassroomMember | null>(null);
  const [editRole, setEditRole] = useState<"student" | "ta">("student");

  // Delete confirm state (triggered from edit modal)
  const [pendingMemberRemoval, setPendingMemberRemoval] = useState<ClassroomMember | null>(null);

  type RowRole = "student" | "ta";

  const memberMap = useMemo(() => {
    const map = new Map<number, ClassroomMember>();
    for (const m of classroom.members) map.set(m.userId, m);
    return map;
  }, [classroom.members]);

  const allRows = useMemo(() => {
    return classroom.members.map((m) => ({
      id: `member-${m.userId}`,
      numericId: m.userId,
      username: m.username,
      email: m.email,
      role: m.role as RowRole,
    })).filter((row) => row.numericId !== undefined && row.username !== classroom.ownerUsername);
  }, [classroom.members, classroom.ownerUsername]);

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sign = sort.direction === "ascending" ? 1 : -1;
    return allRows
      .filter((row) => roleFilter === "all" || row.role === roleFilter)
      .filter((row) => !needle || row.username.toLowerCase().includes(needle) || (row.email ?? "").toLowerCase().includes(needle))
      .sort((left, right) => sign * String(left[sort.key] ?? "").localeCompare(String(right[sort.key] ?? "")));
  }, [allRows, roleFilter, query, sort]);

  const columns: { key: SortKey; label: string }[] = [
    { key: "username", label: t("memberUsername") },
    { key: "email", label: t("memberEmail") },
    { key: "role", label: t("memberRole") },
  ];

  const toggleSort = (key: SortKey) =>
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending",
    }));

  const handleRegenerateCode = async () => {
    try {
      await regenerateCode(classroom.id);
      showToast({ kind: "success", title: t("codeRegenerated") });
      setRegenerateConfirmOpen(false);
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("codeRegenerateFailed"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const handleRemoveMember = async (member: ClassroomMember) => {
    try {
      await removeMember(classroom.id, member.userId);
      showToast({ kind: "success", title: t("memberRemoved") });
      setPendingMemberRemoval(null);
      setEditingMember(null);
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("removeMemberFailed"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const handleUpdateMemberRole = async (member: ClassroomMember, role: "student" | "ta") => {
    try {
      await updateMemberRole(classroom.id, member.userId, role);
      showToast({ kind: "success", title: t("memberRoleUpdated") });
      setEditingMember(null);
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("memberRoleUpdateFailed"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const openEditModal = (member: ClassroomMember) => {
    setEditingMember(member);
    setEditRole(member.role as "student" | "ta");
  };

  const handleEditSave = () => {
    if (!editingMember) return;
    if (editRole !== editingMember.role) {
      void handleUpdateMemberRole(editingMember, editRole);
    } else {
      setEditingMember(null);
    }
  };

  return (
    <>
      {classroom.inviteCode && (
        <Section title={t("inviteLinkSection")}>
          <InviteCodeDisplay
            code={classroom.inviteCode}
            enabled={classroom.inviteCodeEnabled}
            onRegenerate={() => setRegenerateConfirmOpen(true)}
          />
        </Section>
      )}

      <Section title={t("membersTitle")}>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label={t("memberSearchPlaceholder")}
              placeholder={t("memberSearchPlaceholder")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <select
            className={styles.roleFilter}
            aria-label={t("memberRoleFilter")}
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as "all" | "student" | "ta")}
          >
            {roleItems.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
          <KitButton kind="primary" onClick={onOpenAddMembers}>
            <Add size={16} aria-hidden="true" />
            {t("addMembers")}
          </KitButton>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              {columns.map((column) => {
                const active = sort.key === column.key;
                return (
                  <th key={column.key} scope="col" aria-sort={active ? sort.direction : undefined}>
                    <button type="button" className={styles.sortButton} onClick={() => toggleSort(column.key)}>
                      {column.label}
                      {active && (sort.direction === "ascending"
                        ? <ArrowUp size={14} aria-hidden="true" />
                        : <ArrowDown size={14} aria-hidden="true" />)}
                    </button>
                  </th>
                );
              })}
              <th scope="col" className={styles.actionsColumn}><span className={styles.visuallyHidden}>{tc("edit")}</span></th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className={styles.noResult}>{t("memberNoResult")}</td>
              </tr>
            ) : (
              visibleRows.map((row) => {
                const member = memberMap.get(row.numericId);
                return (
                  <tr key={row.id}>
                    <td>{row.username}</td>
                    <td className={styles.secondary}>{row.email}</td>
                    <td className={styles.secondary}>{tc(`role.${row.role}`)}</td>
                    <td className={styles.actionsColumn}>
                      {(canManageRoles || row.role !== "ta") && (
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label={tc("edit")}
                          title={tc("edit")}
                          onClick={() => {
                            if (member) openEditModal(member);
                          }}
                        >
                          <Edit size={16} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </Section>

      {/* Edit member modal */}
      {ReactDOM.createPortal(
        <Modal
          open={Boolean(editingMember) && !pendingMemberRemoval}
          onRequestClose={() => setEditingMember(null)}
          onRequestSubmit={handleEditSave}
          modalHeading={t("editMember")}
          primaryButtonText={tc("button.save")}
          secondaryButtonText={tc("button.cancel")}
          size="sm"
        >
          {editingMember && (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <strong>{editingMember.username}</strong>
                <span style={{ color: "var(--cds-text-secondary)", marginLeft: "0.5rem" }}>
                  {editingMember.email}
                </span>
              </div>
              {canManageRoles && (
              <Dropdown
                id="edit-member-role"
                label=""
                titleText={t("memberRole")}
                items={localizedRoleItems}
                itemToString={(item: { id: string; label: string } | null) => item?.label ?? ""}
                selectedItem={localizedRoleItems.find((r) => r.id === editRole) ?? localizedRoleItems[0]}
                onChange={({ selectedItem }: { selectedItem: { id: string; label: string } | null }) => {
                  if (selectedItem) setEditRole(selectedItem.id as "student" | "ta");
                }}
              />
              )}
              <div style={{ borderTop: "1px solid var(--cds-border-subtle-01)", paddingTop: "1rem" }}>
                <Button
                  kind="danger--ghost"
                  size="sm"
                  renderIcon={TrashCan}
                  onClick={() => setPendingMemberRemoval(editingMember)}
                >
                  {t("removeMember")}
                </Button>
              </div>
            </div>
          )}
        </Modal>,
        getModalPortalRoot(),
      )}

      {/* Regenerate code confirm */}
      {ReactDOM.createPortal(
        <Modal
          open={regenerateConfirmOpen}
          size="sm"
          danger
          modalHeading={t("confirmRegenerateLinkTitle")}
          primaryButtonText={tc("button.confirm")}
          secondaryButtonText={tc("button.cancel")}
          onRequestClose={() => setRegenerateConfirmOpen(false)}
          onRequestSubmit={() => {
            void handleRegenerateCode();
          }}
        >
          <p>
            {t("confirmRegenerateLinkBody")}
          </p>
        </Modal>,
        getModalPortalRoot(),
      )}

      {/* Remove member confirm */}
      {ReactDOM.createPortal(
        <Modal
          open={Boolean(pendingMemberRemoval)}
          size="sm"
          danger
          modalHeading={t("confirmRemoveMemberTitle")}
          primaryButtonText={t("removeMember")}
          secondaryButtonText={tc("button.cancel")}
          onRequestClose={() => setPendingMemberRemoval(null)}
          onRequestSubmit={() => {
            if (pendingMemberRemoval) {
              void handleRemoveMember(pendingMemberRemoval);
            }
          }}
        >
          <p>
            {t("confirmRemoveMemberBody")}{" "}
            <strong>{pendingMemberRemoval?.username}</strong>
          </p>
        </Modal>,
        getModalPortalRoot(),
      )}
    </>
  );
};
