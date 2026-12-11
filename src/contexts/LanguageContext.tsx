import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import {
  Language,
  getLanguage,
  initLanguageFromDevice,
  onLanguageChange,
  setLanguage as setLangStorage,
} from "@/lib/i18n";
import { saveLanguageChoice } from "@/lib/syncLanguage";

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [language, setLanguageState] = useState<Language>(getLanguage());

  useEffect(() => {
    // On native, seed from the OS language when the user hasn't chosen yet,
    // then re-read. No-op on web and whenever a choice already exists.
    let cancelled = false;
    initLanguageFromDevice().finally(() => {
      if (!cancelled) setLanguageState(getLanguage());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Follow changes made outside React, e.g. the profile's language applied on sign-in.
  useEffect(() => onLanguageChange(setLanguageState), []);

  // Declare the shown language on <html>. It was always "en", so browsers
  // could offer (or auto-run) a translation of the Italian UI, which garbles
  // short labels (likely why a student saw "Arabo" next to "Sei iscritto").
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLangStorage(lang);
    setLanguageState(lang);
    void saveLanguageChoice(lang);
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
};
