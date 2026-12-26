import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ContentLanguageContext, type ContentLanguage } from "./ContentLanguageContext";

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
