import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SeatSpotlight } from "./SeatSpotlight";

it("searches duplicate names and full-width coordinates without treating seats as shortcuts", () => {
  const seats = [
    { name: "林 品妍", position: "1-7", page: 0 },
    { name: "林 品妍", position: "8-1", page: 1 },
  ];
  const choose = vi.fn();
  render(<SeatSpotlight seats={seats} choose={choose} close={vi.fn()} />);
  const input = screen.getByRole("combobox");
  fireEvent.change(input, { target: { value: "林品妍" } });
  expect(screen.getAllByRole("option")).toHaveLength(2);
  fireEvent.change(input, { target: { value: "８－１" } });
  const match = screen.getByRole("option");
  expect(match).toHaveTextContent("8-1");
  expect(match.querySelector("kbd")).toBeNull();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(choose).toHaveBeenCalledWith(seats[1]);
});
