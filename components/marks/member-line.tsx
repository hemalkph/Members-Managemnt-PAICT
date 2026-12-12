import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { dayOff } from "@/components/marks/parts";
import { formatDay, initials } from "@/lib/core/format";
import type { TeamMember } from "@/lib/marks/types";

export function MemberAvatar({ member }: { member: TeamMember }) {
  return (
    <Avatar className="size-8">
      {member.avatarUrl && <AvatarImage src={member.avatarUrl} alt="" />}
      <AvatarFallback className="text-xs">{initials(member.fullName)}</AvatarFallback>
    </Avatar>
  );
}

/** A marker's name, roles and next day off. */
export function MemberLine({ member, today, detail }: { member: TeamMember; today: string; detail?: string }) {
  const off = dayOff(member, today);
  const next = member.daysOff.find((d) => d.to >= today);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left">
      <MemberAvatar member={member} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm">
          <span className="truncate">{member.fullName}</span>
          {off && (
            <Badge variant="outline" className="shrink-0">
              {off === "today" ? "Day off" : `Off ${formatDay(next?.from)}`}
            </Badge>
          )}
        </span>
        <span className="text-muted-foreground block truncate text-xs">
          {[member.roleNames.join(", "), detail].filter(Boolean).join(", ")}
        </span>
      </span>
    </span>
  );
}
