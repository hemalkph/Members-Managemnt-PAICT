// The campaign's "send us your results" WhatsApp message. Members can edit it; the
// reply lines use the same labels the result-paste parser reads, so a student's
// reply can be pasted into the drawer to fill the fields.

export const AL_MESSAGE_PLACEHOLDERS = ["first_name", "name", "year", "form_link", "sender"] as const;
export type AlMessagePlaceholder = (typeof AL_MESSAGE_PLACEHOLDERS)[number];

export const AL_MESSAGE_PLACEHOLDER_HINTS: Record<AlMessagePlaceholder, string> = {
  first_name: "Student's first name",
  name: "Student's full name",
  year: "Exam year, e.g. 2026",
  form_link: "Link to the results form",
  sender: "Your first name",
};

export const AL_MESSAGE_MAX = 2000;

export const DEFAULT_AL_MESSAGE = `ආයුබෝවන් {first_name}! 👋
PA ICT {year} A/L ප්‍රතිඵල එකතු කිරීම සඳහා, කරුණාකර මෙම පණිවිඩයට පිළිතුරු ලෙස පහත විස්තර එවන්න.

Index Number:
Stream:
ICT:
(අනෙක් විෂයයන් එක පේළියකට එකක්, උදා: Engineering Technology - B)
General English:
Z-Score:
District Rank:
Island Rank:

මෙය එවීමෙන්, ඔබේ ප්‍රතිඵලය PA ICT හි තබා ගැනීමට ඔබ එකඟ වේ.
කැමති නම් මෙම form එක හරහාද එවිය හැක: {form_link}

ස්තූතියි! 🙏
{sender}`;

/** The campaign's own message, or the built-in one when it has none. */
export function alMessageTemplate(campaignMessage: string | null | undefined): string {
  return campaignMessage?.trim() ? campaignMessage : DEFAULT_AL_MESSAGE;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export function renderAlMessage(
  template: string,
  args: { studentName: string; examYear: number; formLink: string; senderName: string },
): string {
  const vars: Record<AlMessagePlaceholder, string> = {
    first_name: firstName(args.studentName) || "Student",
    name: args.studentName.trim() || "Student",
    year: String(args.examYear),
    form_link: args.formLink,
    sender: firstName(args.senderName),
  };
  // One pass, so a value containing "{name}" is never replaced again.
  return template
    .replace(/\{(first_name|name|year|form_link|sender)\}/g, (_, key: AlMessagePlaceholder) => vars[key])
    .trim();
}
