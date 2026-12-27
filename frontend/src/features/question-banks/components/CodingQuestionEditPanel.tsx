import { useLayoutEffect, type ReactNode } from "react";
import { useForm, FormProvider, useWatch, useFormContext } from "react-hook-form";
import type { BankQuestion } from "@/core/entities/question-bank.entity";
import { updateQuestion } from "@/infrastructure/api/repositories/questionBank.repository";
import { useProblemEdit } from "@/features/problems/contexts/ProblemEditContext";
import { ProblemEditProvider } from "@/features/problems/contexts/ProblemEditProvider";
import CodingProblemTabbedEditor from "@/features/contest/components/admin/examEditor/CodingProblemTabbedEditor";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { formSchemaToPreview } from "@/features/problems/forms/problemPreviewAdapter";
import { ProblemPreview } from "@/shared/ui/problem";
import { bankQuestionToForm, bankQuestionFormPayload } from "../forms/codingQuestionForm";

interface BankCodingProps {
  bankId: string;
  question: BankQuestion;
  onSaved: (question: BankQuestion) => void;
  close: ReactNode;
  label: string;
  onDuplicate: () => Promise<void>;
  onDelete: () => Promise<void>;
  registerFlush: (save: (() => Promise<void>) | null, discard?: () => void) => void;
}

function Preview() {
  const { control } = useFormContext<ProblemFormSchema>();
  const values = useWatch({ control });
  return <ProblemPreview problem={formSchemaToPreview(values as ProblemFormSchema)} />;
}

function Editor({ label, close, onDelete, onDuplicate, registerFlush }: BankCodingProps) {
  const { autoSave: { flushPending, discardPending } } = useProblemEdit();
  const difficulty = useWatch<ProblemFormSchema, "difficulty">({ name: "difficulty" });
  useLayoutEffect(() => {
    registerFlush(async () => {
      if (!(await flushPending())) throw new Error("Pending changes");
    }, discardPending);
    return () => registerFlush(null);
  }, [registerFlush, flushPending, discardPending]);

  return (
    <CodingProblemTabbedEditor
      orderLabel={label}
      difficulty={difficulty}
      bank={{ close, preview: <Preview /> }}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
    />
  );
}

export default function CodingQuestionEditPanel(props: BankCodingProps) {
  const { bankId, question, onSaved } = props;
  const methods = useForm<ProblemFormSchema>({ defaultValues: bankQuestionToForm(question) });
  return (
    <FormProvider {...methods}>
      <ProblemEditProvider
        target={`bank:${bankId}:${question.bankItemId}`}
        write={async () => {
          const row = await updateQuestion(bankId, question.bankItemId, bankQuestionFormPayload(methods.getValues()));
          onSaved(row);
        }}
      >
        <Editor {...props} />
      </ProblemEditProvider>
    </FormProvider>
  );
}
