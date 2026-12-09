import { describe, it, expect } from "vitest";
import { parseNumberedChoices as p } from "@/features/agents/components/ChatChoices";
describe("choices", () => {
  it("numbered question", () => expect(p("เลือกแบบไหนดีคะ?\n1. สีแดง\n2. **สีทอง**\n3) สีฟ้า")).toEqual(["สีแดง","สีทอง","สีฟ้า"]));
  it("report no question", () => expect(p("สรุป\n1. ทำแล้ว\n2. ส่งแล้ว")).toEqual([]));
  it("one item", () => expect(p("อยากให้ทำ?\n1. a")).toEqual([]));
  it("long", () => expect(p("เลือก?\n1. "+"x".repeat(100)+"\n2. b")).toEqual([]));
});
