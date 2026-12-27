import { expect, it } from "vitest";
import { parseCsvIdentifiers, previewMemberImport } from "./memberImport";

it("combines pasted and imported identifiers without changing the first spelling", () => {
  const rows = parseCsvIdentifiers('\ufeff帳號,信箱\r\nAlice,"A@EXAMPLE.ORG"\r\nbob,\r\nusername,email');
  expect(rows).toEqual(["A@EXAMPLE.ORG", "bob"]);
  expect(previewMemberImport(["a@example.org;Carol", ...rows, "BOB\tbad name"].join("\n"))).toEqual({
    valid: ["a@example.org", "Carol", "bob"],
    duplicated: ["A@EXAMPLE.ORG", "BOB"],
    invalid: ["bad name"],
  });
});

it("handles single-line lists, header-only files and empty previews", () => {
  expect(parseCsvIdentifiers("alice;bob\tcarol")).toEqual(["alice", "bob", "carol"]);
  expect(parseCsvIdentifiers("ACCOUNT,MAIL")).toEqual([]);
  expect(previewMemberImport(" \n,;;\t")).toBeNull();
});
