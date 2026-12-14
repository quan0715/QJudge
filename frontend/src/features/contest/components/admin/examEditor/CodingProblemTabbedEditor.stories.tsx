import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router-dom";
import { FormProvider, useForm } from "react-hook-form";
import "@/i18n";
import { AuthProvider } from "@/features/auth/contexts/AuthContext";
import { ToastProvider } from "@/shared/contexts/ToastContext";
import { ProblemEditProvider } from "@/features/problems/contexts/ProblemEditContext";
import { DEFAULT_PROBLEM_FORM_VALUES, type ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import CodingProblemTabbedEditor from "./CodingProblemTabbedEditor";
import styles from "./CodingCompose.module.scss";

const title = "連續子陣列最大和";

function ContestEditor() {
  const [score, setScore] = useState(100);
  const form = useForm<ProblemFormSchema>({
    defaultValues: {
      ...DEFAULT_PROBLEM_FORM_VALUES,
      title,
      translationZh: {
        title,
        description: "給定一個長度為 **N** 的整數陣列，請找出總和最大的非空連續子陣列，並輸出它的總和。",
        inputDescription: "第一行是一個整數 N。第二行有 N 個以空格分隔的整數。",
        outputDescription: "輸出一個整數，表示最大的連續子陣列總和。",
        hint: "即使所有元素都是負數，也必須選取至少一個元素。",
      },
      testCases: [
        { input: "8\n-2 1 -3 4 -1 2 1 -5", output: "6", isSample: true, isHidden: false, weightPercent: 0 },
        { input: "3\n-5 -2 -8", output: "-2", isSample: false, isHidden: true, weightPercent: 100 },
      ],
    },
  });
  return (
    <MemoryRouter initialEntries={["/compose"]}>
      <AuthProvider>
        <ToastProvider>
          <FormProvider {...form}>
            <ProblemEditProvider target="storybook:contest-editor" write={async () => {}}>
              <div className={styles.root} data-rail-docked="" style={{ height: "100dvh" }}>
                <main className={styles.main}>
                  <div className={styles.canvasShell}>
                    <CodingProblemTabbedEditor
                      contestProblemId="demo"
                      orderLabel="A"
                      score={score}
                      difficulty="medium"
                      contestBinding={{ sourceBank: null, sourceMode: "manual" }}
                      problemId="demo"
                      onScoreChange={async (next) => setScore(next)}
                    />
                  </div>
                </main>
              </div>
            </ProblemEditProvider>
          </FormProvider>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

const meta = {
  title: "Contest/Editor/CodingProblemTabbedEditor",
  component: ContestEditor,
  parameters: { layout: "fullscreen" },
  // Keep the preview self-contained, including the settings tab and bank menu.
  beforeEach() {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!url.pathname.startsWith("/api/v1/")) return original(input, init);
      if (url.pathname === "/api/v1/users/me") {
        return Response.json({ data: { id: 1, username: "demo", role: "teacher" }, meta: {} });
      }
      return Response.json([]);
    };
    return () => { window.fetch = original; };
  },
} satisfies Meta<typeof ContestEditor>;

export default meta;
export const Playground: StoryObj<typeof meta> = {};
