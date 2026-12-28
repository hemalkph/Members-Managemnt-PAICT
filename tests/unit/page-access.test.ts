import { describe, expect, test } from "vitest";
import { ADMIN_NAV, adminNav } from "@/lib/auth/navigation";
import { ACTIVITY_CATEGORIES, activityGroupLabel } from "@/lib/notifications/activity";
import {
  accessMap,
  editablePages,
  PAGES,
  pageAccess,
  pageNeedsTwoStep,
  sameStoredAccess,
  toStoredAccess,
} from "@/lib/auth/page-access";

const member = { is_admin: false, is_main_admin: false };
const admin = { is_admin: true, is_main_admin: false };

describe("a member page in the page-access model", () => {
  test("members can be given it; admins have it by default; main admins always", () => {
    expect(editablePages(member).map((p) => p.key)).toContain("notices");
    expect(pageAccess({ ...member, page_access: null }, "notices")).toBe("none");
    expect(pageAccess({ ...member, page_access: { notices: "view" } }, "notices")).toBe("view");
    expect(pageAccess({ ...admin, page_access: null }, "notices")).toBe("edit");
    expect(pageAccess({ ...admin, page_access: { notices: "none" } }, "notices")).toBe("none");
    expect(accessMap({ is_admin: true, is_main_admin: true, page_access: { notices: "none" } }).notices).toBe("edit");
  });

  test("saving the Edit member form keeps the choices and nothing else sneaks in", () => {
    const stored = toStoredAccess(member, { notices: "edit", papers: "view" });
    expect(stored).toEqual({ papers: "view", notices: "edit" });
    expect(sameStoredAccess(stored, { notices: "edit", papers: "view" })).toBe(true);
  });

  test("unknown keys, like the removed dispatch page, are dropped", () => {
    const loaded = { notices: "edit", dispatch: "edit" } as unknown;
    expect(toStoredAccess(member, { ...(loaded as object) } as never)).toEqual({ notices: "edit" });
    expect(sameStoredAccess(loaded, { notices: "edit" })).toBe(true);
    expect(editablePages(admin).map((p) => p.key)).not.toContain("dispatch");
  });
});

test("members can be given Student results, Concession students, Fee reminders and Tute stock, but not by default", () => {
  const keys = editablePages(member).map((p) => p.key);
  expect(keys).toContain("student_results");
  expect(keys).toContain("students");
  expect(keys).toContain("fee_reminders");
  expect(pageAccess({ ...member, page_access: null }, "students")).toBe("none");
  expect(pageAccess({ ...member, page_access: { students: "view" } }, "students")).toBe("view");
  expect(pageAccess({ ...member, page_access: null }, "fee_reminders")).toBe("none");
  expect(pageAccess({ ...member, page_access: { fee_reminders: "edit" } }, "fee_reminders")).toBe("edit");
  expect(keys).toContain("tutes");
  expect(pageAccess({ ...member, page_access: null }, "tutes")).toBe("none");
  expect(pageAccess({ ...member, page_access: { tutes: "view" } }, "tutes")).toBe("view");
  expect(keys).toContain("post");
  expect(pageAccess({ ...member, page_access: null }, "post")).toBe("none");
  expect(keys).toContain("al_results");
  expect(pageAccess({ ...member, page_access: null }, "al_results")).toBe("none");
  expect(pageAccess({ ...member, page_access: { al_results: "edit" } }, "al_results")).toBe("edit");
  expect(pageAccess({ ...admin, page_access: null }, "al_results")).toBe("edit");
});

test("members can be given Student details, but not by default, and it needs the two-step code", () => {
  expect(editablePages(member).map((p) => p.key)).toContain("student_details");
  expect(pageAccess({ ...member, page_access: null }, "student_details")).toBe("none");
  expect(pageAccess({ ...member, page_access: { student_details: "edit" } }, "student_details")).toBe("edit");
  expect(pageNeedsTwoStep(member, "student_details")).toBe(true);
  expect(activityGroupLabel("student_details.imported")).toBe("Marking");
  expect(ACTIVITY_CATEGORIES.marking.prefixes).toContain("student_details.");
});

test("the Marks desk can be given on its own, and only an Operator needs the two-step code for it", () => {
  const marker = { ...member, page_access: { marks: "edit" } };
  expect(editablePages(member).map((p) => p.key)).toContain("marks");
  expect(pageAccess({ ...member, page_access: null }, "marks")).toBe("none");
  expect([pageAccess(marker, "marks"), pageAccess(marker, "student_details")]).toEqual(["edit", "none"]);
  expect(pageNeedsTwoStep(marker, "marks")).toBe(false);
  for (const student_details of ["edit", "view"])
    expect(pageNeedsTwoStep({ ...member, page_access: { marks: "edit", student_details } }, "marks")).toBe(true);
  expect(pageNeedsTwoStep({ ...admin, page_access: null }, "marks")).toBe(true);
});

test("every page that can be given has a place in the sidebar, with the same name and address", () => {
  const nav = new Map(ADMIN_NAV.map((n) => [n.page, n]));
  const topLevel = PAGES.filter((p) => !p.within);
  for (const p of topLevel) {
    expect(nav.get(p.key), p.key).toMatchObject({ title: p.title, href: p.href });
    expect(nav.get(p.key)!.section, p.key).toBeTruthy();
  }
  for (const p of PAGES.filter((x) => x.within)) {
    const parent = nav.get(p.within!);
    expect(parent, p.key).toBeDefined();
    expect(p.href, p.key).toBe(parent!.href);
  }
  expect(ADMIN_NAV).toHaveLength(topLevel.length);
});

test("Speed Post packing and label duties are off by default (even for admins), require two-step, and open the single Speed Post menu entry", () => {
  expect(pageAccess({ ...member, page_access: null }, "post_pack")).toBe("none");
  expect(pageAccess({ ...admin, page_access: null }, "post_pack")).toBe("none");
  expect(pageAccess({ ...admin, page_access: null }, "post_label")).toBe("none");
  expect(pageNeedsTwoStep(member, "post_pack")).toBe(true);
  expect(pageNeedsTwoStep(member, "post_label")).toBe(true);
  const packer = accessMap({ ...member, page_access: { post_pack: "edit" } });
  expect(adminNav(packer).map((n) => n.href)).toEqual(["/admin/post"]);
});

describe("pages that open without the two-step code", () => {
  test("members can open A/L Results without the two-step code, admins can't", () => {
    expect(pageNeedsTwoStep(member, "al_results")).toBe(false);
    expect(pageNeedsTwoStep(member, "papers")).toBe(true);
    expect(pageNeedsTwoStep(admin, "al_results")).toBe(true);
    const mainAdmin = { is_admin: true, is_main_admin: true };
    expect(pageNeedsTwoStep(mainAdmin, "al_results")).toBe(true);
  });
});

test("Student issues is never given in the Edit member form, its team is chosen on the page itself", () => {
  expect(editablePages(member).map((p) => p.key)).not.toContain("student_issues");
  expect(editablePages(admin).map((p) => p.key)).not.toContain("student_issues");
  expect(pageAccess({ ...member, page_access: { student_issues: "edit" } }, "student_issues")).toBe("none");
  expect(pageAccess({ ...admin, page_access: null }, "student_issues")).toBe("none");
  expect(pageAccess({ is_admin: true, is_main_admin: true, page_access: null }, "student_issues")).toBe("edit");
  expect(ADMIN_NAV.map((i) => i.href)).toContain("/admin/issues");
  expect(ACTIVITY_CATEGORIES.issues.prefixes).toContain("student_issue.");
});
