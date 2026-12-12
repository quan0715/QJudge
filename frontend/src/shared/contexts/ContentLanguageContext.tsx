import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import type { SupportedLanguage } from "@/i18n";

export type ContentLanguage = SupportedLanguage;

interface ContentLanguageContextType {
  contentLanguage: ContentLanguage;
  setContentLanguage: (lang: ContentLanguage) => void;
}

const ContentLanguageContext = createContext<
  ContentLanguageContextType | undefined
>(undefined);

export const ContentLanguageProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const { i18n } = useTranslation();
  const [contentLanguage, setContentLanguageState] =
    useState<ContentLanguage>("zh-TW");

  const setContentLanguage = useCallback(
    (lang: ContentLanguage) => {
      setContentLanguageState(lang);
      i18n.changeLanguage(lang);
    },
    [i18n]
  );

  const value = useMemo(
    () => ({ contentLanguage, setContentLanguage }),
    [contentLanguage, setContentLanguage]
  );

  return (
    <ContentLanguageContext.Provider value={value}>
      {children}
    </ContentLanguageContext.Provider>
  );
};

export const useContentLanguage = () => {
  const context = useContext(ContentLanguageContext);
  if (!context) {
    throw new Error(
      "useContentLanguage must be used within ContentLanguageProvider"
    );
  }
  return context;
};
