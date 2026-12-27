import i18n, { type BackendModule } from "i18next";
import { SUPPORTED_LANGUAGES } from "./languages";
import { initReactI18next } from "react-i18next";
export {
  SUPPORTED_LANGUAGES,
  type SupportedLanguageOption,
  type SupportedLanguage,
} from "./languages";

// Chinese Traditional
import zhTWCommon from "./locales/zh-TW/common.json";
import zhTWProblem from "./locales/zh-TW/problem.json";
import zhTWContest from "./locales/zh-TW/contest.json";
import zhTWAdmin from "./locales/zh-TW/admin.json";
import zhTWClassroom from "./locales/zh-TW/classroom.json";
import zhTWAgent from "./locales/zh-TW/agent.json";
import zhTWChatbot from "./locales/zh-TW/chatbot.json";

// Keep fallback translations available synchronously, including during offline startup.
const translations = import.meta.glob<Record<string, unknown>>(
  ["./locales/*/*.json", "!./locales/zh-TW/*.json"],
  { import: "default" },
);

const languageBackend: BackendModule = {
  type: "backend",
  init() {},
  read(language, namespace, done) {
    const load = translations["./locales/" + language + "/" + namespace + ".json"];
    if (!load) {
      done(new Error("Missing translations for " + language + "/" + namespace), false);
      return;
    }
    load().then(resource => done(null, resource), error => done(error, false));
  },
};

const resources = {
  "zh-TW": {
    common: zhTWCommon,
    problem: zhTWProblem,
    contest: zhTWContest,
    admin: zhTWAdmin,
    classroom: zhTWClassroom,
    chatbot: zhTWChatbot,
    agent: zhTWAgent,
  },
};

i18n.use(languageBackend).use(initReactI18next).init({
  partialBundledLanguages: true,
  supportedLngs: SUPPORTED_LANGUAGES.map(({ id }) => id),
  resources,
  lng: "zh-TW",
  fallbackLng: "zh-TW",
  ns: ["common", "problem", "contest", "admin", "classroom", "chatbot", "agent"],
  defaultNS: "common",
  interpolation: {
    escapeValue: false,
  },
  react: {
    useSuspense: false,
  },
});

export default i18n;
