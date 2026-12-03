import { fireEvent, render, screen, within } from "@testing-library/react";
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
        activeId="a"
        classrooms={classrooms}
        canCreate={false}
        readOnly={false}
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
    expect(screen.queryByRole("button", { name: /演算法/ })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-haspopup", "true");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const rows = [
      ["全平台教室", "平台管理員"],
      ["資料結構", "建立者"],
      ["演算法", "助教"],
      ["程式設計", "學生"],
    ] as const;
    for (const [name, role] of rows) {
      const row = screen.getAllByRole("button", { name: new RegExp(name) }).find((el) => el !== trigger)!;
      expect(within(row).getByText(role)).toBeInTheDocument();
    }
    const current = screen.getAllByRole("button", { name: /資料結構/ }).find((el) => el !== trigger)!;
    expect(current).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /演算法/ })).not.toHaveAttribute("aria-current");
  });

  it("hides creating a classroom and the question banks from students", () => {
    const { trigger } = renderSwitcher({ canCreate: false });
    fireEvent.click(trigger);
    expect(screen.queryByRole("button", { name: "建立教室" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "我的題庫" })).not.toBeInTheDocument();
  });

  it("offers creating a classroom and the question banks to teachers", () => {
    const { trigger, onCreate } = renderSwitcher({ canCreate: true });
    fireEvent.click(trigger);
    expect(screen.getByRole("link", { name: "我的題庫" })).toHaveAttribute("href", "/question-banks");
    fireEvent.click(screen.getByRole("button", { name: "建立教室" }));
    expect(onCreate).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /演算法/ })).not.toBeInTheDocument();
  });

  it("switches only to another classroom", () => {
    const { trigger, onSwitch } = renderSwitcher();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: /演算法/ }));
    expect(onSwitch).toHaveBeenCalledWith("b");

    fireEvent.click(trigger);
    const current = screen.getAllByRole("button", { name: /資料結構/ }).find((el) => el !== trigger)!;
    fireEvent.click(current);
    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("moves between entries with the arrow keys and returns to the trigger on Escape", () => {
    const { trigger } = renderSwitcher({ canCreate: true });
    fireEvent.click(trigger);
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: /全平台教室/ })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    const current = screen.getAllByRole("button", { name: /資料結構/ }).find((el) => el !== trigger)!;
    expect(current).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(screen.getByRole("link", { name: "我的題庫" })).toHaveFocus();

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("link", { name: "我的題庫" })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("stays closed while navigation is locked", () => {
    const { trigger } = renderSwitcher({ readOnly: true });
    expect(trigger).not.toHaveAttribute("aria-haspopup");
    fireEvent.click(trigger);
    expect(trigger).not.toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: /演算法/ })).not.toBeInTheDocument();
  });

  it("shows the user's name outside a classroom", () => {
    renderSwitcher({ label: "王小明", activeId: null }, "/question-banks");
    expect(screen.getByRole("button", { name: "王小明" })).toBeInTheDocument();
  });

  it("draws the mark at once and holds the name's place until it arrives", () => {
    render(
      <MemoryRouter initialEntries={["/classrooms/a"]}>
        <ClassroomSwitcher
          label={null}
          activeId="a"
          classrooms={[]}
          canCreate={false}
          readOnly={false}
          onSwitch={vi.fn()}
          onCreate={vi.fn()}
        />
      </MemoryRouter>,
    );
    const trigger = screen.getByTestId("classroom-switcher-trigger");
    expect(trigger.querySelector("svg[role='img']")).not.toBeNull();
    expect(trigger).toHaveTextContent(/^$/);
    expect(trigger).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "所有教室" })).toBe(trigger);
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
          activeId="a"
          classrooms={classrooms}
          canCreate={false}
          readOnly={false}
          onSwitch={vi.fn()}
          onCreate={vi.fn()}
        />
        <Routes>
          <Route path="*" element={<Jump />} />
        </Routes>
      </MemoryRouter>,
    );
    const trigger = screen.getByRole("button", { name: /資料結構/ });
    fireEvent.click(trigger);
    expect(screen.getByRole("button", { name: /演算法/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "jump" }));
    expect(screen.queryByRole("button", { name: /演算法/ })).not.toBeInTheDocument();
  });
});
