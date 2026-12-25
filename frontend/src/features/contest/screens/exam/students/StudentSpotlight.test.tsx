import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { StudentSpotlight } from "./StudentSpotlight";

const person = (userId: string, username: string, displayName: string, email = "") => ({
  userId, username, displayName, email, score: 0, joinedAt: "", examStatus: "in_progress", violationCount: 0,
});
const roster = {
  participants: [
    person("1", "b11201001", "林 品妍", "pin@example.com"),
    person("2", "b11201017", "王小華", "hua@example.com"),
    person("3", "b11201020", ""),
  ],
  participantsLoaded: true,
  participantsStale: false,
};
const state = { ...roster };
vi.mock("../../../contexts", () => ({ useContestAdmin: () => state }));
beforeEach(() => { Object.assign(state, roster); });

function open() {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  render(<StudentSpotlight onSelect={onSelect} onClose={onClose} />);
  return { onSelect, onClose, input: screen.getByRole("combobox") };
}

it.each([
  ["a name typed without its space", "林品妍", "林 品妍"],
  ["part of a username", "1017", "王小華"],
  ["an email", "HUA@example", "王小華"],
  ["full-width digits", "１００１", "林 品妍"],
])("finds a student by %s", (_, query, name) => {
  const { input } = open();
  fireEvent.change(input, { target: { value: query } });
  expect(screen.getByRole("option")).toHaveTextContent(name);
});

it("shows a student with no name by their username, once", () => {
  const { input } = open();
  fireEvent.change(input, { target: { value: "b11201020" } });
  expect(screen.getByRole("option").textContent?.match(/b11201020/g)).toHaveLength(1);
});

it("opens the highlighted student with the whole roster to walk through", () => {
  const { input, onSelect, onClose } = open();
  fireEvent.change(input, { target: { value: "王小華" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onSelect).toHaveBeenCalledWith("2", ["1", "2", "3"]);
  expect(onClose).toHaveBeenCalled();
});

it("says so when no student matches", () => {
  const { input } = open();
  fireEvent.change(input, { target: { value: "nobody" } });
  expect(screen.queryByRole("option")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("examWorkspace.spotlight.noMatch");
});

it("tells a roster still loading from one that failed to load", () => {
  Object.assign(state, { participants: [], participantsLoaded: false });
  const { unmount } = render(<StudentSpotlight onSelect={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByRole("status")).toHaveTextContent("examWorkspace.students.loading");
  unmount();
  Object.assign(state, { participantsStale: true });
  render(<StudentSpotlight onSelect={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByRole("status")).toHaveTextContent("examWorkspace.spotlight.loadFailed");
});
