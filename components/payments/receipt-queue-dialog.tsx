"use client";

import { useState } from "react";
import { CheckCircle2Icon, MessageCircleIcon, PhoneOffIcon, SkipForwardIcon } from "lucide-react";
import { WhatsAppPreview } from "@/components/fees/whatsapp-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getSiteUrl } from "@/lib/core/env";
import { formatLKR } from "@/lib/core/format";
import { receiptWhatsAppText } from "@/lib/payments/receipt";
import { whatsAppLink } from "@/lib/tasks/whatsapp";
import type { PayoutRow } from "./payouts-table";

/** The receipt message for a row. */
export function receiptText(row: PayoutRow): string {
  return receiptWhatsAppText(
    {
      memberName: row.name,
      monthKey: row.monthKey,
      payslipNo: row.payslipNo,
      salary: row.salary,
      work: row.work,
      items: row.items,
      total: row.total,
      paidOn: row.paidOn ?? "",
      reference: row.reference,
      token: row.receiptToken,
    },
    getSiteUrl(),
  );
}

/** WhatsApp link with the receipt filled in, or null when the member has no number. */
export function receiptHref(row: PayoutRow): string | null {
  return row.waPhone ? whatsAppLink(row.waPhone, receiptText(row)) : null;
}

/**
 * After "Mark as paid": one member at a time, open WhatsApp with their receipt, or skip.
 * Rows carry the saved date and reference. Give each new queue a new `key` to start it fresh.
 */
export function ReceiptQueueDialog({
  rows,
  open,
  onOpenChange,
  onSent,
}: {
  rows: PayoutRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called as WhatsApp opens for a row, to record the receipt as sent. */
  onSent: (row: PayoutRow) => void;
}) {
  const [index, setIndex] = useState(0);
  const [opened, setOpened] = useState(0);

  const row = rows[index];
  const done = index >= rows.length;
  const href = row ? receiptHref(row) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{done ? "Receipts done" : "Send receipts on WhatsApp"}</DialogTitle>
          <DialogDescription>
            {done
              ? `${opened} opened, ${rows.length - opened} skipped.`
              : `${index + 1} of ${rows.length} · press send in WhatsApp, then come back for the next.`}
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="flex justify-center py-4">
            <CheckCircle2Icon className="text-success size-10" aria-hidden />
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-medium">{row.name}</p>
              <span className="font-semibold tabular-nums">{formatLKR(row.total)}</span>
            </div>
            {href ? (
              <WhatsAppPreview text={receiptText(row)} className="max-h-72 overflow-y-auto" />
            ) : (
              <Badge variant="warning" className="w-fit">
                <PhoneOffIcon /> No number
              </Badge>
            )}
          </div>
        )}

        <DialogFooter>
          {done ? (
            <Button onClick={() => onOpenChange(false)}>Close</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setIndex((i) => i + 1)}>
                <SkipForwardIcon /> Skip
              </Button>
              {href && (
                <Button asChild variant="success">
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => {
                      onSent(row);
                      setOpened((n) => n + 1);
                      setIndex((i) => i + 1);
                    }}
                  >
                    <MessageCircleIcon /> Open WhatsApp
                  </a>
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
