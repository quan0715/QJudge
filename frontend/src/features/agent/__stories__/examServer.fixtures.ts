import type { ContestDetailDto, ExamQuestionDto, ExamQuestionGroupDto } from "@/infrastructure/api/dto/contest.dto";

export function examQuestion(id: string, extra: Partial<ExamQuestionDto> = {}): ExamQuestionDto {
  return {
    id,
    contest: "c1",
    question_type: "single_choice",
    prompt: `Prompt ${id}`,
    options: ["Alpha", "Beta", "Gamma"],
    correct_answer: 1,
    explanation: `Explanation ${id}`,
    score: 10,
    answer_format: "plain_text",
    updated_at: "2026-12-25T01:00:00Z",
    ...extra,
  };
}

export interface ExamServerOptions {
  contest?: Partial<ContestDetailDto>;
  questions?: ExamQuestionDto[];
  groups?: ExamQuestionGroupDto[];
  /** Students' answers, by question. */
  answers?: { question_id: string; score: number | null }[];
}

type SavedFields = Record<string, unknown>;

const failure = (status: number, message: string) =>
  Response.json({ success: false, error: { message } }, { status });

/** One paper exam (`c1`) behind a stand-in for `fetch`. `state` is what the server holds. */
export function createExamServer({
  contest,
  questions = [examQuestion("q1")],
  groups = [],
  answers = [],
}: ExamServerOptions = {}) {
  const state = {
    contest: {
      id: "c1",
      name: "期中考",
      status: "draft",
      contest_type: "paper_exam",
      bound_classroom_id: "room-1",
      has_exam_attempts: false,
      permissions: { can_edit_contest: true },
      ...contest,
    } as ContestDetailDto,
    questions: questions.map((question, order) => ({ order, ...question })),
  };
  /** Saves in the order they arrived. */
  const saves: { questionId: string; fields: SavedFields }[] = [];
  /** Set these to hold a save back or to refuse it. */
  const control: { hold: Promise<void> | null; refuse: { status: number; message: string } | null; offline: boolean } = {
    hold: null,
    refuse: null,
    offline: false,
  };

  async function save(questionId: string, fields: SavedFields) {
    saves.push({ questionId, fields });
    await control.hold;
    if (control.refuse) return failure(control.refuse.status, control.refuse.message);
    const stored = state.questions.find(({ id }) => id === questionId);
    if (!stored) return failure(400, "question block not found");
    const { existing_grades_action: _action, ...values } = fields;
    const question = {
      ...stored,
      ...values,
      updated_at: new Date(Date.UTC(2026, 11, 25, 2, 0, saves.length)).toISOString(),
    };
    state.questions = state.questions.map((item) => (item === stored ? question : item));
    return Response.json({ kind: "question", id: questionId, question });
  }

  async function handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (control.offline) throw new TypeError("Failed to fetch");
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), location.origin);
    const [, contestId, rest] = /^\/api\/v1\/contests\/([^/]+)\/(.*)$/.exec(pathname) ?? [];
    if (contestId !== state.contest.id) return failure(404, "Not found");
    if (rest === "") return Response.json(state.contest);
    if (rest === "exam-paper/") return Response.json({ questions: state.questions, groups });
    if (rest === "exam-answers/all-answers/") {
      const data = answers.map((answer, id) => ({ id, participant_user_id: id, answer: {}, ...answer }));
      return Response.json({ data, meta: {} });
    }
    const questionId = /^exam-paper\/([^/]+)\/$/.exec(rest)?.[1];
    if (questionId && init?.method === "PATCH") {
      return save(questionId, (JSON.parse(String(init.body)) as { question: SavedFields }).question);
    }
    return failure(404, "Not found");
  }

  return { state, saves, control, fetch: handle };
}
