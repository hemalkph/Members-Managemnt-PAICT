"use client";

import type { ComponentProps, ReactNode } from "react";
import { CheckIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import "./kit.css";

/** A small list of things to do that opens under its button. */
export function PaperMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button type="button">{label}</button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="pk-menu" align="end" sideOffset={6} collisionPadding={12}>
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export const MenuItem = DropdownMenu.Item;

export function MenuSwitch({ children, note, ...props }: ComponentProps<typeof DropdownMenu.CheckboxItem> & { note?: string }) {
  return (
    <DropdownMenu.CheckboxItem {...props}>
      <span>
        {children}
        {note && <small>{note}</small>}
      </span>
      <DropdownMenu.ItemIndicator>
        <CheckIcon className="size-4" />
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.CheckboxItem>
  );
}
