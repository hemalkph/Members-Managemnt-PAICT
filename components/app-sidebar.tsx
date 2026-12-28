"use client";

import { useLinkStatus } from "next/link";
import { HoverPrefetchLink } from "@/components/hover-prefetch-link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRightIcon, ChevronsUpDownIcon, LandmarkIcon, LogOutIcon, UserIcon } from "lucide-react";

import { BrandLogo } from "@/components/brand-logo";
import ShinyText from "@/components/reactbits/shiny-text";
import { submitSignOut } from "@/lib/auth/client-signout";
import { hasUnsent, leaveAnyway, sendBeforeSignOut } from "@/lib/marks/before-sign-out";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { initials } from "@/lib/core/format";
import { cn } from "@/lib/utils";
import {
  adminNav as getAdminNav,
  MEMBER_NAV,
  NAV_FOLDERS,
  type NavFolder,
  type NavItem as BaseNavItem,
} from "@/lib/auth/navigation";
import type { AccessLevel, PageKey } from "@/lib/auth/page-access";

type NavItem = BaseNavItem & { badge?: number };
type Entry = { kind: "item"; item: NavItem } | { kind: "folder"; name: NavFolder; items: NavItem[] };

const SECTION_ORDER = ["Overview", "Work", "Team", "Manage", "My space"];

/** Items → sections (in SECTION_ORDER), related items gathered into their fold-out. */
function toSections(items: NavItem[]) {
  const sections = new Map<string, Entry[]>();
  for (const item of items) {
    const section = item.section ?? "Menu";
    const entries = sections.get(section) ?? [];
    sections.set(section, entries);
    const folder = item.folder && entries.find((e) => e.kind === "folder" && e.name === item.folder);
    if (folder && folder.kind === "folder") folder.items.push(item);
    else if (item.folder) entries.push({ kind: "folder", name: item.folder, items: [item] });
    else entries.push({ kind: "item", item });
  }
  // A fold-out with one page left (page access) is just that page.
  const flat = (entries: Entry[]): Entry[] =>
    entries.map((e) => (e.kind === "folder" && e.items.length === 1 ? { kind: "item", item: e.items[0] } : e));
  const rank = (s: string) => (SECTION_ORDER.includes(s) ? SECTION_ORDER.indexOf(s) : SECTION_ORDER.length);
  return [...sections]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([label, entries]) => ({ label, entries: flat(entries) }));
}

export type SidebarUser = {
  name: string;
  email: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  /** Admin pages this account can open. */
  pages: Record<PageKey, AccessLevel>;
};

/** Filled in after the menu paints: the avatar, work waiting for review, tutes low or out of stock, and students waiting for an answer. */
export type SidebarCounts = { avatarUrl: string | null; pendingReviews: number; tuteAlerts: number; studentIssues: number };

export function AppSidebar({ user: base, counts }: { user: SidebarUser; counts: Promise<SidebarCounts> }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  // Read in an effect, not with use(): suspending the sidebar would hydrate it after the phone
  // check has switched it to the drawer, so the server's markup would not match.
  const [extra, setExtra] = useState<SidebarCounts>({ avatarUrl: null, pendingReviews: 0, tuteAlerts: 0, studentIssues: 0 });
  useEffect(() => {
    let live = true;
    counts.then(
      (c) => live && setExtra(c),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [counts]);
  const user = { ...base, avatarUrl: extra.avatarUrl ?? base.avatarUrl };
  const { pendingReviews, tuteAlerts, studentIssues } = extra;

  const adminNav: NavItem[] = getAdminNav(user.pages).map((item) =>
    item.href === "/admin/review"
      ? { ...item, badge: pendingReviews }
      : item.href === "/admin/tutes"
        ? { ...item, badge: tuteAlerts }
        : item.href === "/admin/issues"
          ? { ...item, badge: studentIssues }
          : item,
  );

  /** Marks that could not be sent when signing out. */
  const [unsent, setUnsent] = useState(0);
  const signOut = async (event: React.FormEvent) => {
    event.preventDefault();
    if (hasUnsent()) {
      const sending = toast.loading("Sending your marks");
      const left = await sendBeforeSignOut();
      toast.dismiss(sending);
      if (left) {
        setUnsent(left);
        return;
      }
    }
    await submitSignOut();
  };

  const reduceMotion = useReducedMotion();
  const isActive = (item: NavItem) => {
    // "/work/new" has its own item, so "My work" only matches the list and edit pages.
    if (item.href === "/work") return pathname === "/work" || /^\/work\/[^/]+\/edit$/.test(pathname);
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const link = (item: NavItem, sub = false) => (
    <SidebarMenuItem key={item.href}>
      {/* The active item sits on a glass pill that slides from item to item. */}
      {isActive(item) && (
        <motion.span
          layoutId={reduceMotion ? undefined : "sidebar-active"}
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
          className="glass-pill pointer-events-none absolute inset-0 rounded-md border"
        />
      )}
      <SidebarMenuButton
        asChild
        isActive={isActive(item)}
        tooltip={sub ? undefined : item.title}
        className="relative data-[active=true]:bg-transparent"
      >
        <HoverPrefetchLink href={item.href} onClick={() => setOpenMobile(false)}>
          {!sub && <item.icon />}
          <span className="truncate">{item.title}</span>
          <PendingMark besideBadge={Boolean(item.badge)} />
        </HoverPrefetchLink>
      </SidebarMenuButton>
      {item.badge ? <SidebarMenuBadge>{item.badge > 99 ? "99+" : item.badge}</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  );

  const sections = toSections([...adminNav, ...MEMBER_NAV]);

  return (
    <Sidebar collapsible="icon" className="print:hidden">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <HoverPrefetchLink
                href={user.pages.overview !== "none" ? "/admin" : "/dashboard"}
                onClick={() => setOpenMobile(false)}
              >
                <div className="flex aspect-square size-7 shrink-0 items-center justify-center group-data-[collapsible=icon]:size-8">
                  <BrandLogo className="h-auto w-7" priority />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <ShinyText text="Team WorkSpace PAICT" className="truncate text-[13px] font-semibold" />
                  <span className="text-muted-foreground truncate text-[11px]">A/L ICT class team</span>
                </div>
              </HoverPrefetchLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {sections.map(({ label, entries }) => (
          <SidebarGroup key={label}>
            <SidebarGroupLabel>{label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {entries.map((e) =>
                  e.kind === "item" ? (
                    link(e.item)
                  ) : (
                    <NavFolderItem
                      key={e.name}
                      name={e.name}
                      active={e.items.some(isActive)}
                      badge={e.items.reduce((n, i) => n + (i.badge ?? 0), 0)}
                    >
                      {e.items.map((i) => link(i, true))}
                    </NavFolderItem>
                  ),
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                  <Avatar className="size-7 rounded-lg group-data-[collapsible=icon]:size-8">
                    {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
                    <AvatarFallback className="rounded-lg text-[11px]">{initials(user.name)}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-xs font-medium">{user.name}</span>
                    <span className="text-muted-foreground truncate text-[11px]">{user.email}</span>
                  </div>
                  <ChevronsUpDownIcon className="ml-auto size-3.5" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-56" side="top" align="end">
                <DropdownMenuLabel className="font-normal">
                  <div className="grid text-sm leading-tight">
                    <span className="truncate font-medium">{user.name}</span>
                    <span className="text-muted-foreground truncate text-xs">
                      {user.isAdmin ? "Admin" : "Member"} · {user.email}
                    </span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <HoverPrefetchLink href="/profile" onClick={() => setOpenMobile(false)}>
                    <UserIcon /> Profile
                  </HoverPrefetchLink>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <HoverPrefetchLink href="/bank" onClick={() => setOpenMobile(false)}>
                    <LandmarkIcon /> Bank details
                  </HoverPrefetchLink>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <form action="/auth/signout" method="post" onSubmit={signOut}>
                  <DropdownMenuItem asChild variant="destructive">
                    <button type="submit" className="w-full">
                      <LogOutIcon /> Log out
                    </button>
                  </DropdownMenuItem>
                </form>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
      <AlertDialog open={unsent > 0} onOpenChange={(open) => !open && setUnsent(0)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{unsent === 1 ? "1 mark is" : `${unsent} marks are`} not sent yet</AlertDialogTitle>
            <AlertDialogDescription>
              There is no connection. If you sign out, they stay on this device and are sent when you open the same exam
              again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                leaveAnyway();
                void submitSignOut();
              }}
            >
              Sign out, keep them here
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sidebar>
  );
}

/** A fold-out of related pages. Opens by itself when one of its pages is open. */
function NavFolderItem({
  name,
  active,
  badge,
  children,
}: {
  name: NavFolder;
  active: boolean;
  badge: number;
  children: React.ReactNode;
}) {
  const { state, setOpen: setSidebarOpen } = useSidebar();
  const [open, setOpen] = useState(active);
  // Opening one of its pages from elsewhere (search, a link) opens the fold-out too.
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (active) setOpen(true);
  }
  const Icon = NAV_FOLDERS[name];
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={name}
        aria-expanded={open}
        isActive={active && state === "collapsed"}
        onClick={() => {
          // Icon-only sidebar: widen it and show the pages.
          if (state === "collapsed") {
            setSidebarOpen(true);
            setOpen(true);
          } else setOpen(!open);
        }}
      >
        <Icon />
        <span>{name}</span>
        <ChevronRightIcon className={cn("ml-auto transition-transform duration-200", open && "rotate-90")} />
      </SidebarMenuButton>
      {!open && badge > 0 ? (
        <SidebarMenuBadge className="right-6">{badge > 99 ? "99+" : badge}</SidebarMenuBadge>
      ) : null}
      {open && (
        <ul className="border-sidebar-border mt-0.5 ml-3 flex min-w-0 translate-x-px flex-col gap-0.5 border-l py-0.5 pr-px pl-2 group-data-[collapsible=icon]:hidden">
          {children}
        </ul>
      )}
    </SidebarMenuItem>
  );
}

/**
 * A quiet dot on the pressed link while its page is on the way. It only shows when a
 * navigation takes longer than a moment, so fast ones never flash. It floats over the link,
 * so it never takes room from the label.
 */
function PendingMark({ besideBadge }: { besideBadge: boolean }) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      data-pending={pending}
      className={cn(
        "bg-muted-foreground absolute top-1/2 right-1 size-1.5 -translate-y-1/2 rounded-full opacity-0 transition-opacity duration-150 data-[pending=true]:opacity-60 data-[pending=true]:delay-150 group-data-[collapsible=icon]:hidden",
        besideBadge && "right-8",
      )}
    />
  );
}
