"use client";

import { CheckCircle2Icon, DownloadIcon, ExternalLinkIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { DoenetsHelper } from "@/components/al-results/use-doenets-helper";
import { HELPER_INSTALL_PATH, helperNeedsUpdate } from "@/lib/al-results/doenets-helper";

const TAMPERMONKEY_URL = "https://www.tampermonkey.net/";

/** Short label for the helper's state, used on the header button too. */
export function helperStatus(helper: DoenetsHelper): { label: string; variant: "success" | "warning" | "outline" } {
  if (!helper.version) return { label: "Not set up", variant: "outline" };
  if (helperNeedsUpdate(helper.version)) return { label: "Update helper", variant: "warning" };
  return { label: "Helper ready", variant: "success" };
}

export function DoenetsHelperDialog({
  open,
  onOpenChange,
  helper,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  helper: DoenetsHelper;
}) {
  const status = helperStatus(helper);
  const installed = Boolean(helper.version);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            doenets.lk helper
            <Badge variant={status.variant}>{status.label}</Badge>
          </DialogTitle>
          <DialogDescription>
            Fills in the doenets.lk form for each student and brings the result back here. You only tick &quot;I am
            human&quot; and press Submit. Works on a computer, not on phones.
          </DialogDescription>
        </DialogHeader>

        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            Install <span className="font-medium">Tampermonkey</span>, a free add-on for Chrome, Edge or Firefox.
            <div className="mt-1.5">
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={TAMPERMONKEY_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLinkIcon className="mr-1.5 size-3.5" />
                  Get Tampermonkey
                </a>
              </Button>
            </div>
          </li>
          <li>
            In Chrome or Edge, let Tampermonkey run scripts: open{" "}
            <span className="font-mono text-xs">chrome://extensions</span> (Edge:{" "}
            <span className="font-mono text-xs">edge://extensions</span>), choose{" "}
            <span className="font-medium">Tampermonkey → Details</span> and switch on{" "}
            <span className="font-medium">Allow User Scripts</span>. Firefox doesn&apos;t need this.
          </li>
          <li>
            Install the helper. Tampermonkey opens its own page; press <span className="font-medium">Install</span>{" "}
            there, then come back to this tab.
            <div className="mt-1.5">
              <Button type="button" size="sm" asChild>
                <a href={HELPER_INSTALL_PATH} target="_blank" rel="noopener noreferrer">
                  <DownloadIcon className="mr-1.5 size-3.5" />
                  {installed ? "Install again / update" : "Install helper"}
                </a>
              </Button>
            </div>
          </li>
          <li>
            Reload this page. The badge above turns green:{" "}
            <span className="inline-flex items-center gap-1 font-medium">
              <CheckCircle2Icon className="size-3.5 text-emerald-600" /> Helper ready
            </span>
            .
          </li>
          <li>
            Put this page and doenets.lk <span className="font-medium">side by side</span> (Chrome split view, or two
            windows). Press <span className="font-medium">Check on doenets.lk</span> on a student; the same doenets.lk
            tab is used for every student.
          </li>
        </ol>

        <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <div className="space-y-0.5">
            <Label htmlFor="al-auto-check" className="text-sm">
              Check the next student automatically
            </Label>
            <p className="text-muted-foreground text-xs">
              After Save &amp; Next, the doenets.lk tab fills in the next student by itself.
            </p>
          </div>
          <Switch id="al-auto-check" checked={helper.autoCheck} onCheckedChange={helper.setAutoCheck} />
        </div>

        <p className="text-muted-foreground text-xs">
          You always do the CAPTCHA yourself. The NIC and result only pass between your two tabs, and nothing is saved
          until you press Save.
        </p>
      </DialogContent>
    </Dialog>
  );
}
