import { fireEvent, render, screen } from "@testing-library/react";
import { avatarCharacters } from "@popcornt/ui";
import { expect, it } from "vitest";
import { Avatar } from "./Avatar";

const image = () => screen.getByRole("img", { name: "Student" });

it("renders all saved local presets from UI, including absolute URLs", () => {
  const view = render(<Avatar name="Student" />);
  for (const key of avatarCharacters) {
    for (const origin of ["", window.location.origin]) {
      view.rerender(<Avatar name="Student" url={origin + "/avatars/" + key + ".svg?v=1"} />);
      expect(image().querySelector("svg")).toHaveAttribute("data-character", key);
    }
  }
});

it("keeps remote and uploaded pictures, falls back on failure and recovers", () => {
  const url = "https://example.org/avatars/dog.svg";
  const view = render(<Avatar name="Student" identity={12} url={url} />);
  const photo = image().querySelector("img")!;
  expect(photo).toHaveAttribute("src", url);
  fireEvent.error(photo);
  expect(image().querySelector("svg")).toBeInTheDocument();
  view.rerender(<Avatar name="Student" url="/uploads/photo.jpg" />);
  expect(image().querySelector("img")).toHaveAttribute("src", "/uploads/photo.jpg");
});

it("keeps a stable shared portrait across renames", () => {
  const view = render(<Avatar identity={12} name="Student" />);
  const key = image().querySelector("svg")?.getAttribute("data-character");
  expect(avatarCharacters).toContain(key);
  view.rerender(<Avatar identity="12" name="Renamed" />);
  expect(screen.getByRole("img", { name: "Renamed" }).querySelector("svg"))
    .toHaveAttribute("data-character", key);
});

it("keeps every previously persisted avatar key available across UI upgrades", () => {
  const savedKeys = [
    "airmail", "bloom", "cloud", "comet", "croc", "dog", "drizzle", "lunar",
    "orbit", "pear", "pudding", "rhino", "sprout", "summit", "whale",
  ];
  expect(avatarCharacters).toEqual(expect.arrayContaining(savedKeys));
});
