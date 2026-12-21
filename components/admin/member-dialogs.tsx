"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useForm, useWatch, type Control, type FieldValues, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangleIcon, MailIcon, KeyRoundIcon, RotateCcwIcon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";

import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createMemberAction, updateMemberAction } from "@/lib/actions/admin";
import { currentMonthKey, monthLabel, shiftMonth } from "@/lib/core/month";
import { ADMIN_NAV } from "@/lib/auth/navigation";
import { accessMap, editablePages, PAGE_BY_KEY, type AccessLevel, type PageAccessMap, type PageKey } from "@/lib/auth/page-access";
import {
  memberCreateSchema,
  memberUpdateSchema,
  type MemberCreateInput,
  type MemberUpdateInput,
} from "@/lib/core/validation";

type CommonFields = {
  full_name: string;
  phone: string;
  whatsapp: string;
  nic: string;
  role_ids: string[];
  is_admin: boolean;
  pay_start?: "this" | "next";
};

/** Fields shared by the add and edit forms. */
function MemberFields<T extends FieldValues & CommonFields>({
  control,
  roleOptions,
  canSetAdmin = false,
}: {
  control: Control<T>;
  roleOptions: MultiSelectOption[];
  canSetAdmin?: boolean;
}) {
  const name = (n: keyof CommonFields) => n as Path<T>;
  const thisMonth = currentMonthKey();
  const nextMonth = shiftMonth(thisMonth, 1);
  return (
    <>
      <FormField
        control={control}
        name={name("full_name")}
        render={({ field }) => (
          <FormItem className="sm:col-span-2">
            <FormLabel>Full name</FormLabel>
            <FormControl>
              <Input {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name={name("phone")}
        render={({ field }) => (
          <FormItem>
            <FormLabel>Phone</FormLabel>
            <FormControl>
              <Input type="tel" inputMode="tel" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name={name("whatsapp")}
        render={({ field }) => (
          <FormItem>
            <FormLabel>WhatsApp</FormLabel>
            <FormControl>
              <Input type="tel" inputMode="tel" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name={name("nic")}
        render={({ field }) => (
          <FormItem className="sm:col-span-2">
            <FormLabel>NIC (optional)</FormLabel>
            <FormControl>
              <Input {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name={name("role_ids")}
        render={({ field, fieldState }) => (
          <FormItem className="sm:col-span-2">
            <FormLabel>Roles</FormLabel>
            <MultiSelect
              options={roleOptions}
              value={field.value as string[]}
              onChange={field.onChange}
              placeholder="Choose one or more roles"
              aria-invalid={Boolean(fieldState.error)}
            />
            <FormDescription>A member can have several roles across sections.</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name={name("pay_start")}
        render={({ field }) => (
          <FormItem className="sm:col-span-2">
            <FormLabel>Paid from</FormLabel>
            <Select value={field.value ?? "this"} onValueChange={field.onChange}>
              <FormControl>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="this">This month ({monthLabel(thisMonth)})</SelectItem>
                <SelectItem value="next">Next month ({monthLabel(nextMonth)})</SelectItem>
              </SelectContent>
            </Select>
            <FormDescription>
              Next month: their salary starts then, and work they log before it counts for {monthLabel(nextMonth)}.
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
      {canSetAdmin && (
        <FormField
          control={control}
          name={name("is_admin")}
          render={({ field }) => (
            <FormItem className="flex items-center justify-between gap-4 rounded-lg border p-3 sm:col-span-2">
              <div className="space-y-0.5">
                <FormLabel>Admin access</FormLabel>
                <FormDescription>Admins can manage members and review all work.</FormDescription>
              </div>
              <FormControl>
                <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} />
              </FormControl>
            </FormItem>
          )}
        />
      )}
    </>
  );
}

/** Effective access for every page an account type can be given (the form's starting point). */
function startingAccess(account: { is_admin: boolean; is_main_admin: boolean; page_access?: unknown }): PageAccessMap {
  const all = accessMap(account);
  return Object.fromEntries(editablePages(account).map((p) => [p.key, all[p.key]]));
}

/** Where each page sits in the sidebar ("Work", "Students", …), so the form lists them the same way. */
const PLACE = new Map(ADMIN_NAV.map((n, i) => [n.page, { group: n.folder ?? n.section, order: i }]));
const placeOf = (key: PageKey): { group: string; order: number } => {
  const own = PLACE.get(key);
  if (own) return own;
  // A job inside a page (Speed Post packing) is listed just after that page.
  const within = PAGE_BY_KEY[key].within;
  const host = within ? PLACE.get(within) : undefined;
  return host ? { group: host.group, order: host.order + 0.5 } : { group: "Other", order: ADMIN_NAV.length };
};

/**
 * Page access for one account: tick Access to open a page, and Read only to
 * let them look without adding, changing or deleting anything.
 */
function PageAccessTable({
  control,
  setValue,
  isMainAdmin,
}: {
  control: Control<MemberUpdateInput>;
  setValue: (value: PageAccessMap) => void;
  isMainAdmin: boolean;
}) {
  const isAdmin = Boolean(useWatch({ control, name: "is_admin" }));
  const chosen = (useWatch({ control, name: "page_access" }) ?? {}) as PageAccessMap;
  const account = { is_admin: isAdmin, is_main_admin: isMainAdmin };
  const pages = editablePages(account).sort((a, b) => placeOf(a.key).order - placeOf(b.key).order);
  const defaults = startingAccess(account);

  // Turning Admin access on or off starts from that account type's defaults.
  const firstAdmin = useRef(isAdmin);
  useEffect(() => {
    if (firstAdmin.current === isAdmin) return;
    firstAdmin.current = isAdmin;
    setValue(startingAccess({ is_admin: isAdmin, is_main_admin: isMainAdmin }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the switch changes
  }, [isAdmin]);

  const level = (key: (typeof pages)[number]["key"]): AccessLevel => chosen[key] ?? defaults[key] ?? "none";
  const set = (key: (typeof pages)[number]["key"], next: AccessLevel) => setValue({ ...chosen, [key]: next });
  const isDefault = pages.every((p) => level(p.key) === defaults[p.key]);

  if (isMainAdmin) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 rounded-lg border p-3 text-sm sm:col-span-2">
        <ShieldCheckIcon className="text-primary size-4 shrink-0" />
        Main admins can open every page with full access.
      </div>
    );
  }

  return (
    <div className="space-y-2 sm:col-span-2">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Page access</p>
          <p className="text-muted-foreground text-xs">
            {isAdmin
              ? "Admins get every page by default. Untick a page to hide it, or tick Read only."
              : "Members get no admin pages by default. They need two-step login turned on before these pages open, except A/L Results and, without Student details, the Marks desk. A marker also needs a hall, given on the Marks desk."}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isDefault}
          onClick={() => setValue(startingAccess(account))}
        >
          <RotateCcwIcon /> Defaults
        </Button>
      </div>
      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-muted-foreground text-[11px] tracking-wide uppercase">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Page</th>
              <th className="w-16 px-2 py-2 text-center font-semibold sm:w-20">Access</th>
              <th className="w-20 px-2 py-2 text-center font-semibold sm:w-24">Read only</th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p, i) => {
              const l = level(p.key);
              const group = placeOf(p.key).group;
              const newGroup = i === 0 || placeOf(pages[i - 1].key).group !== group;
              return (
                <Fragment key={p.key}>
                  {newGroup && (
                    <tr className="bg-muted/30 border-t">
                      <th
                        colSpan={3}
                        scope="colgroup"
                        className="text-muted-foreground px-3 py-1.5 text-left text-xs font-medium"
                      >
                        {group}
                      </th>
                    </tr>
                  )}
                  <tr className="border-t">
                    <td className="px-3 py-2">{p.title}</td>
                    <td className="px-2 py-2 text-center">
                      <Checkbox
                        aria-label={`Access to ${p.title}`}
                        checked={l !== "none"}
                        onCheckedChange={(v) => set(p.key, v === true ? "edit" : "none")}
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      {p.viewOnly ? (
                        <span className="text-muted-foreground text-xs" title="This page has nothing to edit">
                          —
                        </span>
                      ) : (
                        <Checkbox
                          aria-label={`${p.title} read only`}
                          disabled={l === "none"}
                          checked={l === "view"}
                          onCheckedChange={(v) => set(p.key, v === true ? "view" : "edit")}
                        />
                      )}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground text-xs">
        Read only: they can view the page but can&apos;t add, change or delete anything. Money pages (Analytics,
        Payments, Rates, Activity log) stay with main admins.
      </p>
    </div>
  );
}

export function AddMemberDialog({
  roleOptions,
  canCreate,
  canSetAdmin = false,
  children,
}: {
  roleOptions: MultiSelectOption[];
  canCreate: boolean;
  canSetAdmin?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const empty: MemberCreateInput = {
    email: "",
    full_name: "",
    phone: "",
    whatsapp: "",
    nic: "",
    role_ids: [],
    is_admin: false,
    pay_start: "this",
    mode: "invite",
    password: "",
  };
  const form = useForm<MemberCreateInput>({ resolver: zodResolver(memberCreateSchema), defaultValues: empty });
  const mode = useWatch({ control: form.control, name: "mode" });

  const onSubmit = (values: MemberCreateInput) =>
    startTransition(async () => {
      const result = await createMemberAction(values);
      if (!result.ok) {
        toast.error(result.error);
        if (result.fieldErrors?.email?.[0]) form.setError("email", { message: result.fieldErrors.email[0] });
        return;
      }
      toast.success(result.message);
      form.reset(empty);
      setOpen(false);
      router.refresh();
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add member</DialogTitle>
          <DialogDescription>Invite by email, or create the account with a temporary password.</DialogDescription>
        </DialogHeader>
        {!canCreate && (
          <div className="bg-warning/15 flex gap-2 rounded-lg p-3 text-sm">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-warning" />
            <p>
              <code>SUPABASE_SERVICE_ROLE_KEY</code> is not set on the server, so new accounts can&apos;t be created
              yet.
            </p>
          </div>
        )}
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
            <Tabs
              value={mode}
              onValueChange={(v) => form.setValue("mode", v as MemberCreateInput["mode"])}
              className="sm:col-span-2"
            >
              <TabsList className="w-full">
                <TabsTrigger value="invite">
                  <MailIcon /> Send invite email
                </TabsTrigger>
                <TabsTrigger value="password">
                  <KeyRoundIcon /> Set a password
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input type="email" autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {mode === "password" && (
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>Temporary password</FormLabel>
                    <FormControl>
                      <Input type="text" autoComplete="new-password" {...field} />
                    </FormControl>
                    <FormDescription>Share it privately. They can change it with “Forgot password”.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
            <MemberFields control={form.control} roleOptions={roleOptions} canSetAdmin={canSetAdmin} />
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pending={pending} disabled={!canCreate}>
                {mode === "invite" ? "Send invite" : "Create member"}
              </SubmitButton>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export function EditMemberDialog({
  member,
  roleOptions,
  open,
  onOpenChange,
  access,
}: {
  member: MemberUpdateInput & { email: string };
  roleOptions: MultiSelectOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Page access (only main admins get this, so only they can change it). */
  access?: { isMainAdmin: boolean; stored: unknown };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { email, ...rest } = member;
  const defaults: MemberUpdateInput = access
    ? {
        ...rest,
        page_access: startingAccess({
          is_admin: rest.is_admin,
          is_main_admin: access.isMainAdmin,
          page_access: access.stored,
        }),
      }
    : rest;
  const form = useForm<MemberUpdateInput>({ resolver: zodResolver(memberUpdateSchema), defaultValues: defaults });

  const onSubmit = (values: MemberUpdateInput) =>
    startTransition(async () => {
      const result = await updateMemberAction(values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      onOpenChange(false);
      router.refresh();
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) form.reset(defaults);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit member</DialogTitle>
          <DialogDescription>{email}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
            <MemberFields control={form.control} roleOptions={roleOptions} canSetAdmin={Boolean(access)} />
            {access && (
              <PageAccessTable
                control={form.control}
                isMainAdmin={access.isMainAdmin}
                setValue={(value) => form.setValue("page_access", value, { shouldDirty: true })}
              />
            )}
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <SubmitButton pending={pending}>Save</SubmitButton>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
