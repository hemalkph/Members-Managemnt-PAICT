// Which admin pages an account can open, and whether only to look (read only).
// Shared by the server (guards) and the browser (menus, the Edit member form).
// The database has the same rules in public.has_page().

export type PageKey =
  | "overview"
  | "analytics"
  | "money"
  | "payments"
  | "tasks"
  | "papers"
  | "review"
  | "members"
  | "team"
  | "reports"
  | "notices"
  | "rates"
  | "classes"
  | "students"
  | "student_results"
  | "al_results"
  | "marks"
  | "student_details"
  | "fee_reminders"
  | "student_issues"
  | "class_ops"
  | "roster"
  | "guides"
  | "equipment"
  | "tutes"
  | "post"
  | "post_pack"
  | "post_label"
  | "structure"
  | "activity";

export type AccessLevel = "edit" | "view" | "none";
export type PageAccessMap = Partial<Record<PageKey, AccessLevel>>;

export type PageInfo = {
  key: PageKey;
  title: string;
  href: string;
  /** Only main admins (money and the audit log). Never given to anyone else. */
  mainOnly?: boolean;
  /** Can be given to a member (not an admin). */
  forMembers?: boolean;
  /** The page has nothing to edit, so "Read only" makes no difference. */
  viewOnly?: boolean;
  /** Off by default, even for admins: given only on purpose (main admins still have everything). */
  explicit?: boolean;
  /** A job inside another page: no menu entry of its own, it opens that page. */
  within?: PageKey;
};

export const PAGES: PageInfo[] = [
  { key: "overview", title: "Overview", href: "/admin", viewOnly: true },
  { key: "analytics", title: "Analytics", href: "/admin/analytics", mainOnly: true },
  // Class fees, income against costs, profit.
  { key: "money", title: "Income & profit", href: "/admin/money", mainOnly: true },
  { key: "payments", title: "Payments", href: "/admin/payments", mainOnly: true },
  { key: "tasks", title: "Tasks", href: "/admin/tasks", forMembers: true },
  { key: "papers", title: "Papers", href: "/admin/papers", forMembers: true },
  { key: "review", title: "Work review", href: "/admin/review" },
  { key: "members", title: "Members", href: "/admin/members" },
  { key: "team", title: "Team performance", href: "/admin/team", viewOnly: true },
  { key: "reports", title: "Monthly report", href: "/admin/reports", viewOnly: true },
  { key: "notices", title: "Notice board", href: "/admin/notices", forMembers: true },
  { key: "rates", title: "Rates & budget", href: "/admin/rates", mainOnly: true },
  { key: "classes", title: "Batches & exams", href: "/admin/classes", forMembers: true },
  // GN certificates and family details: give it only to staff trusted with them.
  { key: "students", title: "Concession students", href: "/admin/students", forMembers: true },
  // Names and marks only (no private details), so it can be given to markers.
  { key: "student_results", title: "Student results", href: "/admin/student-results", forMembers: true },
  // National G.C.E. A/L results collection, checking queue, and verification.
  { key: "al_results", title: "A/L Results", href: "/admin/al-results", forMembers: true },
  // Exam marks entered by the marking team. Opening exams and sharing papers also needs Student details.
  { key: "marks", title: "Marks desk", href: "/admin/marks", forMembers: true },
  // Names, emails and student IDs from the LMS, for exam marking: give it to Operators.
  { key: "student_details", title: "Student details", href: "/admin/student-details", forMembers: true },
  // Monthly paid-class comparison & WhatsApp due reminders.
  { key: "fee_reminders", title: "Fee reminders", href: "/admin/fee-reminders", forMembers: true },
  // What students write to us about on WhatsApp. Main admins, and the people they add on the page itself
  // (lib/issues/team-check.ts), so it is never part of the Edit member form.
  { key: "student_issues", title: "Student issues", href: "/admin/issues", mainOnly: true },
  // Classes in each batch (Physical / Online), their month-by-month tutes and daily paid counts.
  { key: "class_ops", title: "Classes", href: "/admin/class-ops", forMembers: true },
  // Plan duties and decide leave without seeing classes or paid counts: only Classes → Staff.
  { key: "roster", title: "Staff roster", href: "/admin/class-ops?tab=staff", forMembers: true },
  // Write, publish and archive team guides. Everyone reads the guides published for their roles.
  { key: "guides", title: "Guides", href: "/work/guides", forMembers: true },
  // Issue, take back and repair tagged equipment. Everyone confirms what they hold on Profile.
  { key: "equipment", title: "Equipment", href: "/admin/class-ops?tab=equipment", forMembers: true },
  // Tute stock and print jobs (no student details), e.g. for the Physical Coordinator.
  { key: "tutes", title: "Tute stock", href: "/admin/tutes", forMembers: true },
  // Postal addresses of Online students: give it only to staff who post the tutes.
  { key: "post", title: "Speed Post", href: "/admin/post", forMembers: true },
  // Jobs on a released Speed Post round. A coordinator also assigns the person to each round.
  // Packing: trays, books and counts only (no names or addresses). Labels: that round's delivery details.
  { key: "post_pack", title: "Speed Post packing", href: "/admin/post", forMembers: true, viewOnly: true, explicit: true, within: "post" },
  { key: "post_label", title: "Speed Post labels and tracking", href: "/admin/post", forMembers: true, viewOnly: true, explicit: true, within: "post" },
  { key: "structure", title: "Sections & roles", href: "/admin/structure" },
  { key: "activity", title: "Activity log", href: "/admin/activity", mainOnly: true },
];

export const PAGE_BY_KEY = Object.fromEntries(PAGES.map((p) => [p.key, p])) as Record<PageKey, PageInfo>;

type AccountType = { is_admin: boolean; is_main_admin: boolean };
type Account = AccountType & { page_access?: unknown };

/** Pages whose access can be set for this kind of account (main admins: none – they have everything). */
export function editablePages(account: AccountType): PageInfo[] {
  if (account.is_main_admin) return [];
  return PAGES.filter((p) => !p.mainOnly && (account.is_admin || p.forMembers));
}

/** Default access for an account type. */
export function defaultAccess(account: AccountType, key: PageKey): AccessLevel {
  const page = PAGE_BY_KEY[key];
  if (account.is_admin && account.is_main_admin) return "edit";
  if (page.mainOnly || page.explicit) return "none";
  return account.is_admin ? "edit" : "none";
}

function storedMap(value: unknown): PageAccessMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: PageAccessMap = {};
  for (const [k, v] of Object.entries(value)) {
    if (k in PAGE_BY_KEY && (v === "edit" || v === "view" || v === "none")) out[k as PageKey] = v;
  }
  return out;
}

/** What this account can do on a page, after its own settings. */
export function pageAccess(account: Account, key: PageKey): AccessLevel {
  const page = PAGE_BY_KEY[key];
  if (account.is_admin && account.is_main_admin) return "edit";
  if (page.mainOnly) return "none";
  if (!account.is_admin && !page.forMembers) return "none";
  return storedMap(account.page_access)[key] ?? defaultAccess(account, key);
}

/** Every page and its access level for this account. */
export function accessMap(account: Account): Record<PageKey, AccessLevel> {
  return Object.fromEntries(PAGES.map((p) => [p.key, pageAccess(account, p.key)])) as Record<PageKey, AccessLevel>;
}

/**
 * Whether this account needs the two-step code for this page (the database's has_page() agrees).
 * Admins always do. Members open A/L Results without it, and markers the Marks desk: not someone
 * who can also see Student details, such as an Operator.
 */
export function pageNeedsTwoStep(account: Account, key: PageKey): boolean {
  if (account.is_admin) return true;
  return key !== "al_results" && !(key === "marks" && pageAccess(account, "student_details") === "none");
}

/** True when the account can open at least one admin page. */
export function hasAnyPage(account: Account): boolean {
  return PAGES.some((p) => pageAccess(account, p.key) !== "none");
}

/**
 * What to save for the form's choices: null when they match the defaults for
 * the account type, otherwise only the pages that differ.
 */
export function toStoredAccess(account: AccountType, chosen: PageAccessMap): PageAccessMap | null {
  const out: PageAccessMap = {};
  for (const page of editablePages(account)) {
    const level = chosen[page.key] ?? defaultAccess(account, page.key);
    if (level !== defaultAccess(account, page.key)) out[page.key] = level;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** True when two stored values mean the same (key order doesn't matter; null = {}). */
export function sameStoredAccess(a: unknown, b: unknown): boolean {
  const x = storedMap(a);
  const y = storedMap(b);
  return PAGES.every((p) => x[p.key] === y[p.key]);
}
