import { describe, expect, it } from "vitest";
import { alMessageTemplate, DEFAULT_AL_MESSAGE, renderAlMessage } from "@/lib/al-results/message";
import { parseDoenetsText } from "@/lib/al-results/parse-doenets";

const args = { studentName: "Kamal Perera", examYear: 2026, formLink: "https://x.test/al-results/t", senderName: "Hemal P" };

describe("A/L WhatsApp message", () => {
  it("fills every placeholder", () => {
    const out = renderAlMessage("{first_name}|{name}|{year}|{form_link}|{sender}", args);
    expect(out).toBe("Kamal|Kamal Perera|2026|https://x.test/al-results/t|Hemal");
  });

  it("does not replace placeholders inside a filled value", () => {
    expect(renderAlMessage("Hi {name}", { ...args, studentName: "{year}" })).toBe("Hi {year}");
  });

  it("uses the built-in message when the campaign has none", () => {
    expect(alMessageTemplate("  ")).toBe(DEFAULT_AL_MESSAGE);
    expect(alMessageTemplate("Hi {first_name}")).toBe("Hi {first_name}");
  });

  it("a student's reply to the built-in message fills the result fields", () => {
    const reply = renderAlMessage(DEFAULT_AL_MESSAGE, args)
      .replace("Index Number:", "Index Number: 1234567")
      .replace("Stream:", "Stream: Technology")
      .replace("ICT:", "ICT: A")
      .replace("General English:", "General English: B")
      .replace("Z-Score:", "Z-Score: 1.8452")
      .replace("District Rank:", "District Rank: 12")
      .replace("Island Rank:", "Island Rank: 340")
      .replace("(අනෙක්", "Engineering Technology - B\nScience for Technology - C\n(අනෙක්");
    const parsed = parseDoenetsText(reply);
    expect(parsed.examIndexNumber).toBe("1234567");
    expect(parsed.zScore).toBe(1.8452);
    expect(parsed.districtRank).toBe(12);
    expect(parsed.islandRank).toBe(340);
    expect(parsed.ictGrade).toBe("A");
    expect(parsed.generalEnglishGrade).toBe("B");
    expect(parsed.subjects.map((s) => s.grade).sort()).toEqual(["A", "B", "C"]);
  });
});
