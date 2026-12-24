import { useState } from "react";
import { UserMultiple } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { Close, Search as SearchIcon, SectionHeader } from "@/shared/ui/kit";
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

  const query = keyword.trim().toLowerCase();
  const groups = (["teacher", "ta", "student"] as const).map((role) => ({
    key: role,
    label: tc(`role.${role}`),
    members: classroom.members
      .filter((m) => m.role === role && (
        m.username.toLowerCase().includes(query) || (m.email ?? "").toLowerCase().includes(query)
      ))
      .map((m): MemberCardData => ({ ...m, key: String(m.userId) })),
  }));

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
