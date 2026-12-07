"use client";

import { useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { cn } from "@/lib/utils";

const TINTS = [
  "bg-sky-300 text-sky-950",
  "bg-amber-300 text-amber-950",
  "bg-emerald-300 text-emerald-950",
  "bg-rose-300 text-rose-950",
  "bg-violet-300 text-violet-950",
  "bg-lime-300 text-lime-950",
  "bg-orange-300 text-orange-950",
  "bg-fuchsia-300 text-fuchsia-950",
  "bg-teal-300 text-teal-950",
  "bg-indigo-300 text-indigo-950",
];

/** FNV-1a over the first name, so "Minindu" and "Minindu Matheesha" get the same colour. */
function tintIndex(name: string) {
  let h = 0x811c9dc5;
  for (const c of (name.trim().split(/\s+/)[0] ?? "").toLowerCase()) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % TINTS.length;
}

/** A person's colour: the same for the same name, everywhere. */
export function personTint(name: string) {
  return TINTS[tintIndex(name)];
}

/** Colours for a group shown together: each person's own colour unless someone already has it. */
function groupTints(names: string[]) {
  const used = new Set<number>();
  return names.map((n) => {
    let i = tintIndex(n);
    for (let k = 0; k < TINTS.length && used.has(i); k++) i = (i + 1) % TINTS.length;
    used.add(i);
    return TINTS[i];
  });
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "?";

export function Avatar({ name, className, tint }: { name: string; className?: string; tint?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
        tint ?? personTint(name),
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export type Person = { id: string; name: string; role?: string | null };

/**
 * Overlapping avatars; hovering one lifts it and shows a tooltip that tilts with
 * the pointer (Aceternity's animated tooltip).
 */
export function PeopleStack({
  people,
  className,
  ring = "ring-white",
}: {
  people: Person[];
  className?: string;
  ring?: string;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const x = useMotionValue(0);
  const spring = { stiffness: 120, damping: 8 };
  const rotate = useSpring(useTransform(x, [-50, 50], [-20, 20]), spring);
  const shift = useSpring(useTransform(x, [-50, 50], [-10, 10]), spring);
  const tints = groupTints(people.map((p) => p.name));

  return (
    <ul className={cn("flex items-center", className)} aria-label="People on this paper">
      {people.map((p, i) => (
        <li
          key={p.id}
          className="group relative -mr-1.5 last:mr-0"
          onMouseEnter={() => setHovered(p.id)}
          onMouseLeave={() => setHovered(null)}
          onMouseMove={(e) => {
            const half = (e.currentTarget as HTMLElement).offsetWidth / 2;
            x.set(e.nativeEvent.offsetX - half);
          }}
        >
          <AnimatePresence>
            {hovered === p.id && (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.6 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 260, damping: 12 } }}
                exit={{ opacity: 0, y: 16, scale: 0.6 }}
                style={{ translateX: shift, rotate }}
                className="absolute -top-14 left-0 z-50 flex w-44 sm:right-0 sm:left-auto flex-col items-center rounded-lg bg-slate-950 px-3 py-1.5 text-center shadow-xl"
              >
                <span className="truncate text-sm font-medium text-white">{p.name}</span>
                {p.role && <span className="truncate text-xs text-white/70">{p.role}</span>}
                <span
                  aria-hidden
                  className="absolute inset-x-6 -bottom-px h-px bg-gradient-to-r from-transparent via-sky-400 to-transparent"
                />
              </motion.div>
            )}
          </AnimatePresence>
          <span className="sr-only">
            {p.name}
            {p.role ? `, ${p.role}` : ""}
          </span>
          <Avatar
            name={p.name}
            tint={tints[i]}
            className={cn(
              "size-9 ring-2 transition-transform duration-200 group-hover:z-30 group-hover:-translate-y-1",
              ring,
            )}
          />
        </li>
      ))}
    </ul>
  );
}
