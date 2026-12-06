import { useCallback, useMemo, useState } from "react";
import { Close, Search as SearchIcon, UserMultiple } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { SectionHeader } from "@/shared/ui/kit";
import { MemberGrid, type MemberCardData } from "../../components/MemberTable";
import styles from "./MembersPanel.module.scss";

interface MembersPanelProps {
  classroom: ClassroomDetail;
  hideHeader?: boolean;
}

export const MembersPanel: React.FC<MembersPanelProps> = ({
  classroom,
  hideHeader = false,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");
  const [keyword, setKeyword] = useState("");

  const managers: MemberCardData[] = useMemo(() => {
    const owner: MemberCardData = { key: "owner", username: classroom.ownerUsername, role: "owner" };
    const taCards: MemberCardData[] = classroom.members
      .filter((m) => m.role === "ta")
      .map((m) => ({ key: `ta-${m.userId}`, username: m.username, email: m.email, avatarUrl: m.avatarUrl, role: "manager" as const }));
    return [owner, ...taCards];
  }, [classroom.ownerUsername, classroom.members]);

  const members: MemberCardData[] = useMemo(
    () =>
      classroom.members
        .filter((m) => m.role === "student" && m.username !== classroom.ownerUsername)
        .map((m) => ({ key: `student-${m.userId}`, username: m.username, email: m.email, avatarUrl: m.avatarUrl, role: "member" as const })),
    [classroom.members, classroom.ownerUsername],
  );

  const filterList = useCallback(
    (list: MemberCardData[]) => {
      const q = keyword.trim().toLowerCase();
      if (!q) return list;
      return list.filter(
        (m) => m.username.toLowerCase().includes(q) || (m.email ?? "").toLowerCase().includes(q),
      );
    },
    [keyword],
  );

  const groups = [
    { key: "manager", label: t("memberGroupTeacher", "教師"), members: filterList(managers) },
    { key: "member", label: t("memberGroupStudent", "學生"), members: filterList(members) },
  ];

  const totalVisible = groups.reduce((sum, g) => sum + g.members.length, 0);

  return (
    <section className={styles.section}>
      {!hideHeader && (
        <h3 className={styles.heading}>{t("membersTitle", "成員列表")}</h3>
      )}
      <div className={styles.searchWrap}>
        <SearchIcon size={16} aria-hidden="true" />
        <input
          id="classroom-member-search"
          type="search"
          className={styles.searchInput}
          aria-label={t("memberSearch", "搜尋成員")}
          placeholder={t("memberSearchPlaceholder", "搜尋 username 或 email")}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        {keyword ? (
          <button
            type="button"
            className={styles.clearBtn}
            aria-label={tc("button.clear", "清除")}
            onClick={() => setKeyword("")}
          >
            <Close size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {totalVisible === 0 ? (
        <div className={styles.empty}>
          <UserMultiple size={20} aria-hidden="true" />
          <span>{t("memberNoResult", "找不到符合篩選條件的成員")}</span>
        </div>
      ) : (
        <div className={styles.groups}>
          {groups.map((group) =>
            group.members.length > 0 ? (
              <div key={group.key}>
                <SectionHeader count={group.members.length}>{group.label}</SectionHeader>
                <MemberGrid members={group.members} />
              </div>
            ) : null,
          )}
        </div>
      )}
    </section>
  );
};
