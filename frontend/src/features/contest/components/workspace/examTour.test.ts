import { it, expect, vi } from "vitest";
import type { TFunction } from "i18next";
import { buildExamTourSteps } from "./examTour";
function targets(ids: string[]) {
  const root=document.createElement("div");
  for (const id of ids) {
    const el=root.appendChild(document.createElement("div")); el.dataset.examTour=id;
    vi.spyOn(el,"getClientRects").mockReturnValue([{}] as DOMRectList);
  }
  return root;
}
const t = ((key:string) => key) as TFunction;
it("skips anchors that are not on screen", () => {
  const root=targets(["clock","answer"]); root.firstElementChild!.setAttribute("hidden","");
  expect(buildExamTourSteps(root,t,false).map(s=>s.element)).toEqual([root.lastElementChild]);
});
it("orders steps from clock to the rail tools", () => {
  const ids=["clock","hand-in","questions","answer","rail","tools"]; const root=targets([...ids].reverse());
  expect(buildExamTourSteps(root,t,true).map(s=>(s.element as HTMLElement).dataset.examTour)).toEqual(ids);
});
