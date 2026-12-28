"use client";

import type { ComponentProps, ReactNode } from "react";
import { Gabarito } from "next/font/google";
import { DropdownMenu } from "radix-ui";
import { CheckIcon } from "lucide-react";
import { Avatar } from "@/components/fx/people";
import type { IssueKind } from "@/lib/issues/types";
import { cn } from "@/lib/utils";

const gabarito = Gabarito({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-gabarito" });

/** On the page itself and on everything that opens above it (menus, dialogs), for the colours and the font. */
export const SI = cn("si", gabarito.variable);

/**
 * The page's one shape is a speech shape: a round box with one square corner. What a student says has it
 * at the bottom left, what we say or do has it at the bottom right.
 */

/** Something we do. */
export function Press({ tone = "soft", className, ...props }: ComponentProps<"button"> & { tone?: "ink" | "soft" | "plain" }) {
  return <button type="button" data-tone={tone} className={cn("si-press", className)} {...props} />;
}

/** Something the student said or wants: one of a few to pick from. */
export function Pick({ on, className, children, ...props }: ComponentProps<"button"> & { on: boolean }) {
  return (
    <button type="button" aria-pressed={on} className={cn("si-pick", className)} {...props}>
      {children}
    </button>
  );
}

/** The small coloured shape in front of a kind. */
export function Mark({ kind }: { kind: IssueKind }) {
  return <span aria-hidden data-kind={kind} className="si-mark" />;
}

export function Face({ name, className }: { name: string; className?: string }) {
  return <Avatar name={name} className={cn("si-face", className)} />;
}

export function Menu({ trigger, children, align = "end" }: { trigger: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={cn(SI, "si-menu")} align={align} sideOffset={6} collisionPadding={12}>
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({ children, note, on, onSelect }: { children: ReactNode; note?: string; on?: boolean; onSelect: () => void }) {
  return (
    <DropdownMenu.Item className="si-menu-item" onSelect={onSelect}>
      {children}
      {note && <span className="si-menu-note">{note}</span>}
      {on && <CheckIcon className="ml-auto size-4" />}
    </DropdownMenu.Item>
  );
}
