"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { HELP_KIND, LANG_COOKIE, WORDS, type Lang } from "@/lib/help/words";
import { cn } from "@/lib/utils";

const HelpLang = createContext<Lang>("si");
export function useHelp() {
  const lang = useContext(HelpLang);
  return { lang, t: WORDS[lang], kinds: HELP_KIND[lang] };
}

export const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
/** 16px, so a phone does not zoom in. */
export const FIELD = "border-input bg-card placeholder:text-muted-foreground w-full min-w-0 rounded-lg border px-3 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const BUTTON = cn("inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-base font-medium transition-[color,background-color,transform] active:scale-[0.98] disabled:opacity-60", FOCUS);
export const MAIN = cn(BUTTON, "bg-primary text-primary-foreground hover:bg-primary/90");
export const SOFT = cn(BUTTON, "bg-card hover:bg-accent border");

const keepLang = (l: Lang) => {
  document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
};

/** Logo, language, and one narrow column. Sinhala first; the choice is kept for the next visit. */
export function HelpFrame({ first, children }: { first: Lang; children: ReactNode }) {
  const [lang, setLang] = useState(first);
  const choose = (l: Lang) => {
    setLang(l);
    keepLang(l);
  };
  return (
    <HelpLang value={lang}>
      <div lang={lang} className="mx-auto min-h-svh w-full max-w-md px-4 pt-4 pb-12 text-base leading-relaxed">
        <header className="mb-7 flex items-center justify-between">
          <BrandLogo className="h-9" priority />
          <div role="group" aria-label="භාෂාව, Language" className="bg-muted flex rounded-lg p-0.5">
            {(["si", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
                lang={l}
                aria-pressed={lang === l}
                onClick={() => choose(l)}
                className={cn("h-10 rounded-md px-3 text-sm transition-colors", FOCUS, lang === l ? "bg-card font-medium shadow-xs" : "text-muted-foreground")}
              >
                {l === "si" ? "සිංහල" : "English"}
              </button>
            ))}
          </div>
        </header>
        <main>{children}</main>
      </div>
    </HelpLang>
  );
}
