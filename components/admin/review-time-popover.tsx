"use client";

import { Settings2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ReviewLimitForm } from "./review-limit-form";

/** "Review within 48 h" in the header; the setting opens in a small popover. Editors only. */
export function ReviewTimePopover({ hours }: { hours: number }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">
          <Settings2Icon /> Review within {hours} h
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3">
        <p className="text-muted-foreground text-sm">
          Reminders go out and waiting work is marked once it has waited longer than this
        </p>
        <ReviewLimitForm key={hours} hours={hours} />
      </PopoverContent>
    </Popover>
  );
}
