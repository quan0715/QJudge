import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp } from "@/shared/ui/kit/TeacherIcons";
import {
  Add,
  Edit,
  Search,
  TrashCan,
  Button,
  ConfirmDialog,
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
  Select,
  TextInput,
} from "@/shared/ui/kit";
import {
  isClassroomTeacherRole,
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

type RoleFilter = "all" | ClassroomMember["role"];

export const ClassroomSettingsMembersPanel: React.FC<ClassroomSettingsMembersPanelProps> = ({
  classroom,
  onRefresh,
  onOpenAddMembers,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");

  const roleOptions = useMemo(
    () => [
      { value: "student" as const, label: tc("role.student") },
      { value: "ta" as const, label: tc("role.ta") },
      { value: "teacher" as const, label: tc("role.teacher") },
    ],
    [tc],
  );
  const roleFilterOptions = useMemo(
    () => [{ value: "all" as const, label: t("memberRoleAll") }, ...roleOptions],
    [t, roleOptions],
  );

  const { showToast } = useToast();
  // TAs manage students; teachers manage the entire roster.
  const canManageRoles = isClassroomTeacherRole(classroom.currentUserRole);

  const [regenerateConfirmOpen, setRegenerateConfirmOpen] = useState(false);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "ascending" | "descending" }>({ key: "username", direction: "ascending" });

  // Edit modal state
  const [editingMember, setEditingMember] = useState<ClassroomMember | null>(null);
  const [editRole, setEditRole] = useState<ClassroomMember["role"]>("student");

  // Delete confirm state (triggered from edit modal)
  const [pendingMemberRemoval, setPendingMemberRemoval] = useState<ClassroomMember | null>(null);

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
      role: m.role,
    })).filter((row) => row.numericId !== undefined);
  }, [classroom.members]);

  const teacherCount = allRows.filter((row) => row.role === "teacher").length;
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

  const handleUpdateMemberRole = async (member: ClassroomMember, role: ClassroomMember["role"]) => {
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
    setEditRole(member.role);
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
            onRegenerate={canManageRoles ? () => setRegenerateConfirmOpen(true) : undefined}
          />
        </Section>
      )}

      <Section title={t("membersTitle")}>
        <div className={styles.toolbar}>
          <TextInput
            type="search"
            className={styles.search}
            label={t("memberSearchPlaceholder")}
            hideLabel
            icon={<Search size={16} />}
            placeholder={t("memberSearchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Select
            label={t("memberRoleFilter")}
            hideLabel
            options={roleFilterOptions}
            value={roleFilter}
            onChange={setRoleFilter}
          />
          <Button kind="primary" onClick={onOpenAddMembers}>
            <Add size={16} aria-hidden="true" />
            {t("addMembers")}
          </Button>
        </div>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                {columns.map((column) => {
                  const active = sort.key === column.key;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={active ? sort.direction : undefined}
                      className={column.key === "email" ? styles.emailColumn : undefined}
                    >
                      <Button kind="ghost" size="sm" className={styles.sortButton} onClick={() => toggleSort(column.key)}>
                        {column.label}
                        {active && (sort.direction === "ascending"
                          ? <ArrowUp size={14} aria-hidden="true" />
                          : <ArrowDown size={14} aria-hidden="true" />)}
                      </Button>
                    </th>
                  );
                })}
                <th scope="col" className={styles.actionsColumn}><span className={styles.visuallyHidden}>{tc("button.edit")}</span></th>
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
                      <td className={`${styles.secondary} ${styles.emailColumn}`}>{row.email}</td>
                      <td className={styles.secondary}>{tc(`role.${row.role}`)}</td>
                      <td className={styles.actionsColumn}>
                        {(row.role === "student" || (canManageRoles && (row.role !== "teacher" || teacherCount > 1))) && (
                          <Button
                            kind="ghost"
                            size="sm"
                            className={styles.iconButton}
                            aria-label={tc("button.edit")}
                            title={tc("button.edit")}
                            onClick={() => {
                              if (member) openEditModal(member);
                            }}
                          >
                            <Edit size={16} aria-hidden="true" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Section>

      <Dialog open={Boolean(editingMember) && !pendingMemberRemoval} onClose={() => setEditingMember(null)} size="sm">
        <DialogBar>
          <DialogClose label={tc("button.close")} />
        </DialogBar>
        <DialogBody>
        <DialogTitle display>{t("editMember")}</DialogTitle>
        {editingMember && (
          <div className={styles.editBody}>
            <div className={styles.editIdentity}>
              <span className={styles.editUsername}>{editingMember.username}</span>
              <span className={styles.secondary}>{editingMember.email}</span>
            </div>
            {canManageRoles && (
              <Select
                id="edit-member-role"
                label={t("memberRole")}
                options={roleOptions}
                value={editRole}
                onChange={setEditRole}
              />
            )}
            <div className={styles.editDanger}>
              <Button
                kind="ghost"
                size="sm"
                className={styles.removeButton}
                onClick={() => setPendingMemberRemoval(editingMember)}
              >
                <TrashCan size={16} aria-hidden="true" />
                {t("removeMember")}
              </Button>
            </div>
          </div>
        )}
        </DialogBody>
        <DialogFooter>
          <DialogCancel onClick={() => setEditingMember(null)}>{tc("button.cancel")}</DialogCancel>
          {canManageRoles && <DialogAction onClick={handleEditSave}>{tc("button.save")}</DialogAction>}
        </DialogFooter>
      </Dialog>

      <ConfirmDialog
        open={regenerateConfirmOpen}
        danger
        title={t("confirmRegenerateLinkTitle")}
        body={t("confirmRegenerateLinkBody")}
        confirmLabel={tc("button.confirm")}
        cancelLabel={tc("button.cancel")}
        onCancel={() => setRegenerateConfirmOpen(false)}
        onConfirm={() => {
          void handleRegenerateCode();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingMemberRemoval)}
        danger
        title={t("confirmRemoveMemberTitle")}
        body={
          <>
            {t("confirmRemoveMemberBody")}{" "}
            <strong>{pendingMemberRemoval?.username}</strong>
          </>
        }
        confirmLabel={t("removeMember")}
        cancelLabel={tc("button.cancel")}
        onCancel={() => setPendingMemberRemoval(null)}
        onConfirm={() => {
          if (pendingMemberRemoval) {
            void handleRemoveMember(pendingMemberRemoval);
          }
        }}
      />
    </>
  );
};
