import { useState } from "react";
import type { OpenAnswerDocument } from "@/core/entities/contest.entity";
import { OpenAnswerDocumentEditor, OpenAnswerDocumentRenderer } from "@/shared/ui/editor/openAnswerDocument";
import { createRoot } from "react-dom/client";
import { Theme } from "@carbon/react";
import "@/i18n";
import "@/styles/globals.scss";
import AnswerDisplay from "@/features/contest/components/exam/AnswerDisplay";

// Synthetic text only: never copy student submissions into regression fixtures.
const text =
  'a * b * c; *value*\n    cout << "< >";\n\na*=2; i++; j=i;\n' +
  '<span style="color:red">literal</span><script>alert(1)</script>\n' +
  "long_token_".repeat(30);

export function WritingSample() {
  const [value, setValue] = useState<OpenAnswerDocument>();
  return (
    <>
      <OpenAnswerDocumentEditor value={value} onChange={setValue} />
      {value && <section aria-label="Preview"><OpenAnswerDocumentRenderer document={value} /></section>}
    </>
  );
}

document.documentElement.dataset.carbonTheme = "white";
createRoot(document.getElementById("root")!).render(
  <Theme theme="white">
    <main style={{ margin: "24px", maxWidth: "720px" }}>
      <h1>Synthetic plain-text answer</h1>
      <AnswerDisplay
        questionType="essay"
        answerContent={{ text }}
        answerFormat="plain_text"
        options={[]}
        correctAnswer="**Reference stays bold**"
      />
      <WritingSample />
    </main>
  </Theme>,
);
