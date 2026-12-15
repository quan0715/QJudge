import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ClassroomDetail, ClassroomScopeRole } from "@/core/entities/classroom.entity";
import { ClassroomSettingsMembersPanel } from "./ClassroomSettingsMembersPanel";

vi.mock("@/infrastructure/api/repositories/classroom.repository");
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("./InviteCodeDisplay", () => ({ InviteCodeDisplay: () => null }));

const classroomFor = (currentUserRole: ClassroomScopeRole) =>
  ({
    id: "classroom-1",
    ownerUsername: "teacher",
    currentUserRole,
    inviteCode: "CODE1234",
    inviteCodeEnabled: true,
    members: [
      { userId: 2, username: "ta-two", email: "ta@example.com", role: "ta", joinedAt: "" },
      { userId: 3, username: "student-three", email: "s@example.com", role: "student", joinedAt: "" },
    ],
  }) as unknown as ClassroomDetail;

const renderPanel = (role: ClassroomScopeRole) =>
  render(
    <ClassroomSettingsMembersPanel classroom={classroomFor(role)} onRefresh={vi.fn()} onOpenAddMembers={vi.fn()} />,
  );

// Renders the table and the Carbon modals, which is slow under CI coverage.
describe("ClassroomSettingsMembersPanel", { timeout: 20_000 }, () => {
  it("lets a TA remove students but not change roles or touch other TAs", () => {
    renderPanel("manager");

    const editButtons = screen.getAllByRole("button", { name: "button.edit" });
    expect(editButtons).toHaveLength(1);

    const removeLabelsBefore = screen.queryAllByText("removeMember").length;
    fireEvent.click(editButtons[0]);

    expect(document.getElementById("edit-member-role")).toBeNull();
    // The student's edit modal adds its own remove button.
    expect(screen.queryAllByText("removeMember").length).toBeGreaterThan(removeLabelsBefore);
  });

  it("protects the only teacher and allows editing either teacher after handover", () => {
    const room = classroomFor("owner");
    const creator = { userId: 1, username: "teacher", email: "t@example.com", role: "teacher" as const, joinedAt: "" };
    const panel = (members: ClassroomDetail["members"]) => (
      <ClassroomSettingsMembersPanel classroom={{ ...room, members }} onRefresh={vi.fn()} onOpenAddMembers={vi.fn()} />
    );
    const { rerender } = render(panel([creator]));
    expect(screen.getByText("teacher")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "button.edit" })).toBeNull();
    rerender(panel([creator, { ...creator, userId: 4, username: "peer" }]));
    expect(screen.getAllByRole("button", { name: "button.edit" })).toHaveLength(2);
  });

  it("lets teachers change student and TA roles", () => {
    renderPanel("owner");

    const editButtons = screen.getAllByRole("button", { name: "button.edit" });
    expect(editButtons).toHaveLength(2);

    fireEvent.click(editButtons[0]);

    expect(document.getElementById("edit-member-role")).not.toBeNull();
  });

  it("narrows the list by search text and by role", () => {
    renderPanel("owner");
    const usernames = () => screen.getAllByRole("row").slice(1).map((row) => row.querySelector("td")?.textContent);
    expect(usernames()).toEqual(["student-three", "ta-two"]);

    fireEvent.change(screen.getByRole("searchbox", { name: "memberSearchPlaceholder" }), { target: { value: "ta@" } });
    expect(usernames()).toEqual(["ta-two"]);

    fireEvent.change(screen.getByRole("searchbox", { name: "memberSearchPlaceholder" }), { target: { value: "" } });
    fireEvent.change(screen.getByRole("combobox", { name: "memberRoleFilter" }), { target: { value: "student" } });
    expect(usernames()).toEqual(["student-three"]);
  });

  it("sorts by a column when its header is pressed", () => {
    renderPanel("owner");
    const header = screen.getByRole("button", { name: "memberUsername" });
    fireEvent.click(header);
    expect(header.closest("th")).toHaveAttribute("aria-sort", "descending");
    const first = screen.getAllByRole("row")[1].querySelector("td")?.textContent;
    expect(first).toBe("ta-two");
  });

  it("shows the role as plain text, not a coloured tag", () => {
    renderPanel("owner");
    const cell = screen.getByRole("cell", { name: "role.ta" });
    expect(cell.querySelector("[class*=tag]")).toBeNull();
  });
});

