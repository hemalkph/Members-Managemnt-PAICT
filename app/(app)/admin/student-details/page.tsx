import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { StudentDetailsSkeleton } from "@/components/student-details/skeleton";
import { StudentDetailsWorkspace } from "@/components/student-details/workspace";
import { requirePage } from "@/lib/auth";
import { readDetailsFilters, type DetailsFilters } from "@/lib/marks/details-filters";
import { getDetailsPage } from "@/lib/marks/details-queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Student details" };

export default async function StudentDetailsPage({ searchParams }: PageProps<"/admin/student-details">) {
  const { canEdit } = await requirePage("student_details");
  const filters = readDetailsFilters(await searchParams);
  return (
    <div className="space-y-4">
      <PageHeader title="Student details" description="Every student who can sit an RFP paper, from the LMS list" />
      <Suspense fallback={<StudentDetailsSkeleton />}>
        <Details filters={filters} canEdit={canEdit} />
      </Suspense>
    </div>
  );
}

async function Details({ filters, canEdit }: { filters: DetailsFilters; canEdit: boolean }) {
  const data = await getDetailsPage(await createClient(), filters);
  return <StudentDetailsWorkspace {...data} filters={filters} canEdit={canEdit} />;
}
