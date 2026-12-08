/** The headline on the Dashboard band: a member with no roles gets the one step that unblocks them. */
export function bandCopy({
  hasRoles,
  monthName,
  deadline,
}: {
  hasRoles: boolean;
  monthName: string;
  deadline: { monthName: string; lastDay: string; daysLeft: number } | null;
}): { title: string; note: string; canLog: boolean } {
  if (!hasRoles) {
    return { title: "No roles yet", note: "Ask an admin to assign your roles, then you can log work here", canLog: false };
  }
  if (deadline) {
    return {
      title: `Get your ${deadline.monthName} work in by ${deadline.lastDay}`,
      note: deadline.daysLeft <= 1 ? "Last day" : `${deadline.daysLeft} days left`,
      canLog: true,
    };
  }
  return { title: `Your ${monthName} work`, note: "Log each piece of work when it is done", canLog: true };
}
