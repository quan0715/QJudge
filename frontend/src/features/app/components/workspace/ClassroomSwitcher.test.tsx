import { waitFor, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Classroom, ClassroomScopeRole } from "@/core/entities/classroom.entity";
import { ClassroomSwitcher } from "./ClassroomSwitcher";

const classroom = (id: string, name: string, role: ClassroomScopeRole | null): Classroom => ({
  id,
  name,
  description: "",
  ownerUsername: "teacher",
  memberCount: 0,
  isArchived: false,
  currentUserRole: role,
  icon: "",
  coverUrl: "",
  createdAt: "2026-01-01T00:00:00Z",
});

const classrooms = [
  classroom("p", "全平台教室", "platform_admin"),
  classroom("a", "資料結構", "owner"),
  classroom("b", "演算法", "manager"),
  classroom("c", "程式設計", "member"),
];

type Props = Partial<Parameters<typeof ClassroomSwitcher>[0]>;

const renderSwitcher = (props: Props = {}, initialPath = "/classrooms/a") => {
  const onSwitch = vi.fn();
  const onCreate = vi.fn();
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ClassroomSwitcher
        label="資料結構"
        classrooms={classrooms}
        canCreate={false}
        onSwitch={onSwitch}
        onCreate={onCreate}
        {...props}
      />
    </MemoryRouter>,
  );
  return { onSwitch, onCreate, trigger: screen.getByRole("button", { name: /資料結構|王小明/ }) };
};

describe("ClassroomSwitcher", () => {
  it("lists every classroom with its role once the trigger is opened", () => {
    const { trigger } = renderSwitcher();
    expect(screen.queryByRole("menuitem", { name: /演算法/ })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const rows = [
      ["全平台教室", "平台管理員"],
      ["資料結構", "教師"],
      ["演算法", "助教"],
      ["程式設計", "學生"],
    ] as const;
    for (const [name, role] of rows) {
      const row = screen.getAllByRole("menuitem", { name: new RegExp(name) }).find((el) => el !== trigger)!;
      expect(within(row).getByText(role)).toBeInTheDocument();
    }
  });

  it("hides creating a classroom and the question banks from students", () => {
    const { trigger } = renderSwitcher({ canCreate: false });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    expect(screen.queryByRole("menuitem", { name: "建立教室" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "我的題庫" })).not.toBeInTheDocument();
  });

  it("offers creating a classroom and the question banks to teachers", () => {
    const { trigger, onCreate } = renderSwitcher({ canCreate: true });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    expect(screen.getByRole("menuitem", { name: "我的題庫" })).toHaveAttribute("href", "/question-banks");
    fireEvent.click(screen.getByRole("menuitem", { name: "建立教室" }));
    expect(onCreate).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menuitem", { name: /演算法/ })).not.toBeInTheDocument();
  });

  it("switches to a classroom and closes the menu", async () => {
    const { trigger, onSwitch } = renderSwitcher();
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("menuitem", { name: /演算法/ }));
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith("b"));

    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
  });

  it("moves between entries with the arrow keys and returns to the trigger on Escape", async () => {
    const { trigger } = renderSwitcher({ canCreate: true });
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /全平台教室/ })).toHaveFocus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    const current = screen.getAllByRole("menuitem", { name: /資料結構/ }).find((el) => el !== trigger)!;
    expect(current).toHaveAttribute("aria-current", "true");
    expect(current).toHaveAttribute("aria-disabled", "true");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /演算法/ })).toHaveFocus());
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "我的題庫" })).toHaveFocus());

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("menuitem", { name: "我的題庫" })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("shows the user's name outside a classroom", () => {
    renderSwitcher({ label: "王小明" }, "/question-banks");
    expect(screen.getByRole("button", { name: "王小明" })).toBeInTheDocument();
  });

  it("closes when the page changes", () => {
    const Jump = () => {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate("/classrooms/b")}>jump</button>;
    };
    render(
      <MemoryRouter initialEntries={["/classrooms/a"]}>
        <ClassroomSwitcher
          label="資料結構"
          classrooms={classrooms}
          canCreate={false}
          onSwitch={vi.fn()}
          onCreate={vi.fn()}
        />
        <Routes>
          <Route path="*" element={<Jump />} />
        </Routes>
      </MemoryRouter>,
    );
    const trigger = screen.getByRole("button", { name: /資料結構/ });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    expect(screen.getByRole("menuitem", { name: /演算法/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "jump" }));
    expect(screen.queryByRole("menuitem", { name: /演算法/ })).not.toBeInTheDocument();
  });
});
