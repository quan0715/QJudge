import type { UpsertBankQuestionPayload } from "@/core/ports/questionBank.repository";
import { httpClient, requestJson, ensureOk } from "@/infrastructure/api/http.client";
import type {
  QuestionBank,
  BankQuestion,
  QuestionInboxSummary,
  BankCategory,
} from "@/core/entities/question-bank.entity";
import {
  mapQuestionBankDto,
  mapBankQuestionDto,
  mapQuestionInboxSummaryDto,
} from "@/infrastructure/mappers/questionBank.mapper";
import type {
  QuestionBankDto,
  IngestQuestionsResultDto,
  BankQuestionDto,
  QuestionInboxSummaryDto,
} from "@/infrastructure/api/dto/question-bank.dto";

// ============================================================================
// Question Bank Repository Implementation
// ============================================================================

export const getBank = async (bankId: string): Promise<QuestionBank> => {
  const responseData = await requestJson<QuestionBankDto>(
    httpClient.get(`/api/v1/question-banks/${bankId}/`),
    "Failed to fetch question bank"
  );
  return mapQuestionBankDto(responseData);
};

export const getQuestionBanks = async (): Promise<QuestionBank[]> => {
  const data = await requestJson<{ results?: QuestionBankDto[] } | QuestionBankDto[]>(
    httpClient.get("/api/v1/question-banks/"),
    "Failed to fetch question banks"
  );
  const results = Array.isArray(data) ? data : data.results || [];
  return results.map(mapQuestionBankDto);
};

export const listMine = async (): Promise<QuestionBank[]> => {
  return getQuestionBanks();
};

type BankFields = Pick<QuestionBankDto, "name" | "description" | "category" | "cover_url" | "icon">;

export const create = async (payload: BankFields): Promise<QuestionBank> => {
  const responseData = await requestJson<QuestionBankDto>(
    httpClient.post(`/api/v1/question-banks/`, payload),
    "Failed to create question bank"
  );
  return mapQuestionBankDto(responseData);
};

export const update = async (id: string, payload: Partial<BankFields>): Promise<QuestionBank> => {
  const responseData = await requestJson<QuestionBankDto>(
    httpClient.patch(`/api/v1/question-banks/${id}/`, payload),
    "Failed to update question bank"
  );
  return mapQuestionBankDto(responseData);
};

export const uploadCover = async (id: string, file: File): Promise<string> => {
  const formData = new FormData();
  formData.append("file", file);
  const data = await requestJson<{ cover_url: string }>(
    httpClient.request(`/api/v1/question-banks/${id}/upload_cover/`, {
      method: "POST",
      body: formData,
    }),
    "Failed to upload cover"
  );
  return data.cover_url;
};

// Questions
export const listQuestions = async (bankId: string): Promise<BankQuestion[]> => {
  const data = await requestJson<{ results?: BankQuestionDto[] } | BankQuestionDto[]>(
    httpClient.get(`/api/v1/question-banks/${bankId}/questions/`),
    "Failed to fetch questions"
  );
  const results = Array.isArray(data) ? data : data.results || [];
  return results.map(mapBankQuestionDto);
};

export const createQuestion = async (bankId: string, payload: UpsertBankQuestionPayload): Promise<BankQuestion> => {
  const responseData = await requestJson<BankQuestionDto>(
    httpClient.post(`/api/v1/question-banks/${bankId}/questions/`, payload),
    "Failed to create question"
  );
  return mapBankQuestionDto(responseData);
};

export const updateQuestion = async (
  bankId: string,
  bankItemId: string,
  payload: Partial<Pick<BankQuestionDto,
    "question_type" | "title" | "difficulty" | "time_limit" | "memory_limit" | "coding_ext" |
    "prompt" | "options" | "correct_answer" | "metadata"
  >>
): Promise<BankQuestion> => {
  const responseData = await requestJson<BankQuestionDto>(
    httpClient.patch(`/api/v1/question-banks/${bankId}/questions/${bankItemId}/`, payload),
    "Failed to update question"
  );
  return mapBankQuestionDto(responseData);
};

export const deleteQuestion = async (bankId: string, bankItemId: string): Promise<void> => {
  await ensureOk(
    httpClient.delete(`/api/v1/question-banks/${bankId}/questions/${bankItemId}/`),
    "Failed to delete question"
  );
};

// Inbox
export const listInbox = async (category?: BankCategory): Promise<QuestionInboxSummary> => {
  const query = category ? `?category=${category}` : "";
  const data = await requestJson<QuestionInboxSummaryDto>(
    httpClient.get(`/api/v1/question-banks/inbox/${query}`),
    "Failed to fetch inbox"
  );
  return mapQuestionInboxSummaryDto(data);
};

export const ingestInbox = async (params: {
  targetBankId: string;
  items: Array<{ sourceType: string; sourceId: string }>;
}): Promise<IngestQuestionsResultDto> => {
  return requestJson<IngestQuestionsResultDto>(
    httpClient.post(`/api/v1/question-banks/inbox/ingest/`, {
      target_bank_id: params.targetBankId,
      items: params.items.map((item) => ({
        source_type: item.sourceType,
        source_id: item.sourceId,
      })),
    }),
    "Failed to ingest questions"
  );
};
