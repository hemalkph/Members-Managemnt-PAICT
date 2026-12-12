"use client";

import { Keyboard } from "@/components/aceternity/keyboard";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { Kbd } from "@/components/ui/kbd";

const KEYS: [string, string][] = [
  ["/", "Go to the search"],
  ["Enter", "Open the student, save the mark, go on to the next"],
  ["N", "Did not write, in an empty mark box"],
  ["Esc", "Bring the saved mark back, or close the slip"],
  ["↑", "Open the last student again, in an empty search"],
  ["@", "Choose the hall, in an empty search"],
  ["?", "Show these keys, in an empty search"],
];

export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Keyboard shortcuts"
      description="Keys that work on the Marks desk"
      className="sm:max-w-xl"
    >
      <div className="grid gap-5">
        <Keyboard lit={["/", "Enter", "N", "Esc", "↑", "2"]} className="hidden sm:grid" />
        <dl className="grid gap-2 text-sm">
          {KEYS.map(([key, does]) => (
            <div key={key} className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3">
              <dt>
                <Kbd>{key}</Kbd>
              </dt>
              <dd>{does}</dd>
            </div>
          ))}
        </dl>
      </div>
    </StepSheet>
  );
}
