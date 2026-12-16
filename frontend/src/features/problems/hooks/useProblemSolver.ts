import { useSubmission } from "./useSubmission";
import { useState, useEffect, useCallback, useMemo } from "react";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import type { TestCaseItem } from "@/core/entities/testcase.entity";
import {
  LANGUAGE_OPTIONS,
  DEFAULT_TEMPLATES,
} from "@/features/problems/constants/codeTemplates";
import { getLanguageConfig } from "@/core/config/language.config";
import type {
  ResultMode,
  ExecutionState,
  TestRunResult,
  SubmissionResult,
  TestCaseResult,
  ExecutionStatus,
  ExecutionType,
} from "@/core/types/solver.types";
import { loadCode, loadCustomCases, saveCode, saveCustomCases as persistCustomCases } from "./solverStorage";
import { useWatchProblem } from "@/features/problems/contexts/useJudgeQueue";

export type { ResultMode, ExecutionState, SubmissionResult, TestCaseResult, ExecutionStatus, ExecutionType };
export type TestResult = TestRunResult;

interface UseProblemSolverProps {
  /** The problem to solve - can be provided directly or loaded */
  problem: CodingProblemDetail | null;
  /** Contest that owns this solve session */
  contestId: string;
  userId: string | null;
  draftStorage?: Pick<Storage, "getItem" | "setItem">;
  /** Problem label (e.g. "A") for contest mode */
  problemLabel?: string;
}

interface UseProblemSolverReturn {
  // Result panel state
  resultOpen: boolean;
  resultMode: ResultMode;
  setResultMode: (mode: ResultMode) => void;
  selectedCaseId: string | null;
  selectCase: (id: string | null) => void;
  
  // Code state
  code: string;
  setCode: (code: string) => void;
  language: string;
  setLanguage: (lang: string) => void;
  languageOptions: Array<{ id: string; label: string }>;
  
  // Test cases
  testCases: TestCaseItem[];
  addTestCase: (input: string, output: string) => void;
  updateTestCase: (id: string, input: string, output: string) => void;
  deleteTestCase: (id: string) => void;
  
  // Actions
  runTest: () => Promise<void>;
  submit: () => Promise<void>;
  
  // Unified State
  executionState: ExecutionState;
  /** This problem has a submission still waiting for its verdict. */
  hasPendingSubmission: boolean;
  testRunning: boolean;
  submitting: boolean;
  
  // Error state
  error: string | null;
}

/**
 * useProblemSolver - Core hook for problem solving UI
 * 
 * Manages code state, test cases, and execution for a contest-bound problem.
 */
export function useProblemSolver({
  problem,
  contestId,
  userId,
  draftStorage,
}: UseProblemSolverProps): UseProblemSolverReturn {
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  // Error state
  const [error, setError] = useState<string | null>(null);

  // Code state
  const [code, setCode] = useState<string>("");
  const [language, setLanguage] = useState<string>("cpp");
  
  // Language configs (internal use only for template loading)
  const [languageConfigs, setLanguageConfigs] = useState<{ language: string; templateCode: string; isEnabled: boolean }[]>([]);
  const languageOptions = useMemo(
    () =>
      languageConfigs
        .filter((cfg) => cfg.isEnabled)
        .map((cfg) => ({
          id: cfg.language,
          label: getLanguageConfig(cfg.language).label,
        })),
    [languageConfigs]
  );

  // Test cases
  const [testCases, setTestCases] = useState<TestCaseItem[]>([]);

  // Unified Execution State
  const customTestCases = useMemo(
    () => testCases
      .filter((testCase) => testCase.source === "custom")
      .map((testCase) => ({ input: testCase.input, expected_output: testCase.output ?? "" })),
    [testCases],
  );
  const { executionState, showing, execute, hasPendingSubmission, testRunning, submitting } = useSubmission({ problemId: problem?.id, contestId, code, language, customTestCases });
  // Start folded for an idle problem or a previous result. A new run or a notification
  // that selects a different showing opens the result, without losing manual choices.
  const [panelChoice, setPanelChoice] = useState<{ showing?: number; open?: boolean; mode?: ResultMode }>(() => ({
    showing,
    open: executionState.status === "running" || executionState.status === "polling",
  }));
  const hasRun = executionState.status !== "idle";
  const choice = panelChoice.showing === showing ? panelChoice : {};
  const resultOpen = choice.open ?? hasRun;
  const resultMode = choice.mode ?? (hasRun ? "results" : "testcases");
  const setResultMode = useCallback((mode: ResultMode) => {
    setPanelChoice({ showing, mode, open: true });
  }, [showing]);
  useWatchProblem(problem?.id, resultOpen && resultMode === "results");

  // Initialize when problem changes
  useEffect(() => {
    if (!problem) return;

    // Reset execution on problem change
    setError(null);

    // Setup language configs
    let configs = (problem.languageConfigs || [])
      .map((cfg) => ({
        language: String(cfg.language || "").trim(),
        templateCode: cfg.templateCode || "",
        isEnabled: cfg.isEnabled !== false,
      }))
      .filter((cfg) => Boolean(cfg.language));

    if (configs.length === 0) {
      configs = LANGUAGE_OPTIONS.map((opt) => ({
        language: opt.id,
        templateCode: DEFAULT_TEMPLATES[opt.id] || "",
        isEnabled: true,
      }));
    }
    setLanguageConfigs(configs);

    // Load saved code
    const targetLang = configs.find((c) => c.language === language && c.isEnabled)
      ? language
      : configs.find((c) => c.isEnabled)?.language || configs[0]?.language || "cpp";
    
    setLanguage(targetLang);

    const savedCode = userId ? loadCode(problem.id, targetLang, contestId, userId, draftStorage) : null;
    if (savedCode !== null) {
      setCode(savedCode);
    } else {
      const tmpl = configs.find((c) => c.language === targetLang)?.templateCode;
      setCode(tmpl || DEFAULT_TEMPLATES[targetLang] || "");
    }

    // Load test cases
    // Same cases, same order as the backend test run: public samples only.
    const publicCases: TestCaseItem[] = (problem.testCases || [])
      .filter((tc) => tc.isSample && !tc.isHidden)
      .map((tc, idx) => ({
        id: `public_${idx}`,
        input: tc.input,
        output: tc.output,
        isSample: true,
        source: "public" as const,
        enabled: true,
      }));

    const customCases = userId ? loadCustomCases(problem.id, contestId, userId, draftStorage) : [];

    setTestCases([...publicCases, ...customCases]);
  }, [problem?.id, contestId, userId, draftStorage]);

  // Persist edits only. Hydration must never write the previous problem's
  // content under the new key, and an intentional empty string is a draft.
  const changeCode = useCallback((value: string) => {
    setCode(value);
    if (userId && problem?.id && language) {
      saveCode(problem.id, language, value, contestId, userId, draftStorage);
    }
  }, [language, problem?.id, contestId, userId, draftStorage]);

  // Save custom cases
  const saveCustomCases = useCallback(
    (cases: TestCaseItem[]) => {
      if (!problem?.id || !userId) return;
      const customOnly = cases.filter((c) => c.source === "custom");
      persistCustomCases(problem.id, customOnly, contestId, userId, draftStorage);
    },
    [problem?.id, contestId, userId, draftStorage]
  );

  const selectCase = useCallback((id: string | null) => {
    setSelectedCaseId(id);
  }, []);

  const handleLanguageChange = useCallback(
    (newLang: string) => {
      if (!problem?.id) return;
      const selected = languageConfigs.find(
        (cfg) => cfg.language === newLang && cfg.isEnabled
      );
      if (!selected) return;

      setLanguage(newLang);
      const savedCode = userId ? loadCode(problem.id, newLang, contestId, userId, draftStorage) : null;
      if (savedCode !== null) {
        setCode(savedCode);
      } else {
        setCode(selected.templateCode || DEFAULT_TEMPLATES[newLang] || "");
      }
    },
    [problem?.id, languageConfigs, contestId, userId, draftStorage]
  );

  const addTestCase = useCallback(
    (input: string, output: string) => {
      const newCase: TestCaseItem = {
        id: `custom_${Date.now()}`,
        input,
        output,
        source: "custom" as const,
      };
      setTestCases((prev) => {
        const next = [...prev, newCase];
        saveCustomCases(next);
        return next;
      });
    },
    [saveCustomCases]
  );

  const updateTestCase = useCallback(
    (id: string, input: string, output: string) => {
      setTestCases((prev) => {
        const next = prev.map((tc) => 
          tc.id === id ? { ...tc, input, output } : tc
        );
        saveCustomCases(next);
        return next;
      });
    },
    [saveCustomCases]
  );

  const deleteTestCase = useCallback(
    (id: string) => {
      setTestCases((prev) => {
        const next = prev.filter((tc) => tc.id !== id);
        saveCustomCases(next);
        return next;
      });
    },
    [saveCustomCases]
  );

  const runTest = useCallback(() => {
    setResultMode('results');
    return execute('test');
  }, [execute, setResultMode]);

  const submit = useCallback(() => {
    setResultMode('results');
    return execute('submit');
  }, [execute, setResultMode]);

  return {
    resultOpen,
    resultMode,
    setResultMode,
    selectedCaseId,
    selectCase,
    code,
    setCode: changeCode,
    language,
    setLanguage: handleLanguageChange,
    languageOptions,
    testCases,
    addTestCase,
    updateTestCase,
    deleteTestCase,
    runTest,
    submit,
    executionState,
    hasPendingSubmission,
    testRunning,
    submitting,
    error,
  };
}

export default useProblemSolver;
