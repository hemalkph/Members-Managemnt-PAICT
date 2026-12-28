"use client";

import { MAIN, useHelp } from "@/components/help/frame";

/** The app's own error page has a way back into the app, so the students' pages have theirs. */
export default function HelpError({ retry }: { error: Error; retry: () => void }) {
  const { t } = useHelp();
  return (
    <div className="grid justify-items-start gap-4">
      <p role="alert">{t.tryAgain}</p>
      <button type="button" onClick={retry} className={MAIN}>
        {t.retry}
      </button>
    </div>
  );
}
