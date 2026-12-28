import { Suspense, type ComponentProps } from "react";
import { BellIcon } from "lucide-react";
import { cookies } from "next/headers";
import { AppSidebar, type SidebarCounts } from "@/components/app-sidebar";
import { IdleTimeoutGuard } from "@/components/auth/idle-timeout-guard";
import { BirthdayCelebration } from "@/components/birthday-celebration";
import { CommandMenu } from "@/components/command-menu";
import { WebVitalsLog } from "@/components/dev/web-vitals";
import { LiquidRim } from "@/components/class-desk/liquid-rim";
import { MotionRoot } from "@/components/fx/motion-root";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { PushSessionSync } from "@/components/pwa/push-session-sync";
import { RouteTransition } from "@/components/route-transition";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { requireUser } from "@/lib/auth";
import { accessMap } from "@/lib/auth/page-access";
import { isAlHelper } from "@/lib/al-results/helper-check";
import { onIssueTeam } from "@/lib/issues/team-check";
import { ageOn, isBirthdayToday } from "@/lib/members/birthday";
import { todayISO } from "@/lib/core/month";
import { getBellNotifications } from "@/lib/notifications";
import { signedAvatarUrl } from "@/lib/core/storage";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const profile = await requireUser();
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const today = todayISO();
  const access = accessMap(profile);
  // A/L Results helpers and the Student issues team have no page access but see their page in the menu (it checks them itself).
  const [alHelper, issueTeam] = await Promise.all([isAlHelper(profile), onIssueTeam(profile)]);
  const pages = {
    ...access,
    ...(alHelper && access.al_results === "none" && { al_results: "view" as const }),
    ...(issueTeam && { student_issues: "edit" as const }),
  };
  const birthdayToday = isBirthdayToday(profile.date_of_birth, today);

  const user = {
    name: profile.full_name || profile.email,
    email: profile.email,
    avatarUrl: null,
    isAdmin: profile.is_admin,
    pages,
  };

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      {/* The menu paints at once; the avatar and the review and tute counts fill in when they arrive. */}
      <AppSidebar user={user} counts={sidebarCounts(user, profile.avatar_path, profile.id)} />
      <SidebarInset>
        <header className="print:hidden glass-bar sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b px-3 sm:px-5">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <span className="text-muted-foreground truncate text-xs sm:text-sm">
            {profile.is_main_admin ? "Main admin" : profile.is_admin ? "Admin" : "Member"} ·{" "}
            {profile.full_name || profile.email}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <CommandMenu pages={pages} />
            <Suspense fallback={<BellPlaceholder />}>
              <BellWithItems userId={profile.id} />
            </Suspense>
            <ThemeToggle />
          </div>
        </header>
        <div className="mx-auto w-full max-w-[88rem] flex-1 px-4 py-4 sm:px-6 sm:py-5">
          <MotionRoot>{children}</MotionRoot>
          <LiquidRim />
        </div>
      </SidebarInset>
      <Suspense fallback={null}>
        <RouteTransition />
      </Suspense>
      <PushSessionSync />
      {process.env.NODE_ENV === "development" && <WebVitalsLog />}
      <IdleTimeoutGuard userId={profile.id} />
      {birthdayToday && profile.date_of_birth && (
        <BirthdayCelebration
          userId={profile.id}
          firstName={(profile.full_name || "friend").split(" ")[0]}
          age={ageOn(profile.date_of_birth, today)}
          today={today}
        />
      )}
    </SidebarProvider>
  );
}

type SidebarUser = ComponentProps<typeof AppSidebar>["user"];

/** Not awaited by the layout: the sidebar reads it after it has painted. */
async function sidebarCounts(user: SidebarUser, avatarPath: string | null, me: string): Promise<SidebarCounts> {
  const supabase = await createClient();
  const [avatarUrl, pending, tutes, issues] = await Promise.all([
    signedAvatarUrl(supabase, avatarPath),
    user.pages.review !== "none"
      ? supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", "pending")
      : Promise.resolve({ count: 0 }),
    user.pages.tutes !== "none" ? supabase.rpc("tute_today") : Promise.resolve({ data: null }),
    // Student issues I have or nobody has, without the ones put off to another day.
    user.pages.student_issues !== "none"
      ? supabase
          .from("student_issues")
          .select("id", { count: "exact", head: true })
          .eq("state", "open")
          .is("removed_at", null)
          .or(`holder.is.null,holder.eq.${me}`)
          .or(`later_until.is.null,later_until.lte.${todayISO()}`)
      : Promise.resolve({ count: 0 }),
  ]);
  return {
    avatarUrl,
    pendingReviews: pending.count ?? 0,
    tuteAlerts: (tutes.data?.low ?? 0) + (tutes.data?.out ?? 0),
    studentIssues: issues.count ?? 0,
  };
}

async function BellWithItems({ userId }: { userId: string }) {
  const bell = await getBellNotifications(await createClient(), userId);
  return <NotificationBell userId={userId} initialItems={bell.items} initialUnread={bell.unread} />;
}

/** The bell's place while its items load, so the header does not move. */
function BellPlaceholder() {
  return (
    <Button variant="ghost" size="icon" disabled aria-label="Notifications">
      <BellIcon />
    </Button>
  );
}
