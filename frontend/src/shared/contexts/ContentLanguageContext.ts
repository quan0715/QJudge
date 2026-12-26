import { createContext, useContext } from "react";
import type { SupportedLanguage } from "@/i18n";

export type ContentLanguage = SupportedLanguage;

interface ContentLanguageContextType {
  contentLanguage: ContentLanguage;
  setContentLanguage: (lang: ContentLanguage) => void;
}

export const ContentLanguageContext = createContext<
  ContentLanguageContextType | undefined
>(undefined);

export const useContentLanguage = () => {
  const context = useContext(ContentLanguageContext);
  if (!context) {
    throw new Error(
      "useContentLanguage must be used within ContentLanguageProvider"
    );
  }
  return context;
};
