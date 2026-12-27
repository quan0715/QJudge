import { z } from "zod";

/**
 * Zod validation schema for problem form
 * 
 * Required fields:
 * - title: 題目名稱
 * - difficulty: 難度
 * - timeLimit: 時間限制
 * - memoryLimit: 記憶體限制
 * 
 * Optional fields: All content fields, test cases, language configs, etc.
 */
export const problemFormSchema = z.object({
  // Basic Info - Required
  title: z.string().min(1, { message: "題目名稱為必填" }),
  difficulty: z.enum(["easy", "medium", "hard"]),
  timeLimit: z
    .number()
    .min(100, { message: "時間限制至少 100ms" })
    .max(60000, { message: "時間限制最多 60000ms" }),
  memoryLimit: z
    .number()
    .min(16, { message: "記憶體限制至少 16MB" })
    .max(1024, { message: "記憶體限制最多 1024MB" }),
  existingTagIds: z.array(z.number()),
  newTagNames: z.array(z.string()).optional(),

  // Content - Translations (all fields are strings, empty allowed)
  translationZh: z.object({
    title: z.string(),
    description: z.string(),
    inputDescription: z.string(),
    outputDescription: z.string(),
    hint: z.string(),
  }),
  translationEn: z.object({
    title: z.string(),
    description: z.string(),
    inputDescription: z.string(),
    outputDescription: z.string(),
    hint: z.string(),
  }),

  // Test Cases
  testCases: z.array(
    z.object({
      input: z.string(),
      output: z.string(),
      isSample: z.boolean(),
      explanation: z.string().optional(),
      order: z.number().optional(),
      isHidden: z.boolean().optional(),
      weightPercent: z.number().optional(),
    })
  ),

  // Language Config
  languageConfigs: z.array(
    z.object({
      language: z.string(),
      isEnabled: z.boolean(),
      templateCode: z.string(),
      order: z.number().optional(),
    })
  ),

  // Code Restrictions - Optional
  forbiddenKeywords: z.array(z.string()),
  requiredKeywords: z.array(z.string()),
});
