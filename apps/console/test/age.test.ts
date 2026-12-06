import { describe, expect, it } from "vitest";
import { provesMinimumAge } from "../src/lib/age";

const now = new Date("2026-12-06T12:00:00Z");
const dob = (upper: string, extra: Record<string, unknown> = {}) => [{ statement: [{ type: "AttributeInRange", attributeTag: "dob", lower: "18000101", upper, ...extra }] }];

describe("provesMinimumAge", () => {
  it("accepts the bound the wallet is asked for today (exclusive upper = cutoff day + 1)", () => {
    expect(provesMinimumAge(dob("20081207"), 18, now)).toBe(true);
  });
  it("accepts a stricter bound, e.g. a request made the day before", () => {
    expect(provesMinimumAge(dob("20081206"), 18, now)).toBe(true);
  });
  it("rejects a looser bound that would admit a 17-year-old", () => {
    expect(provesMinimumAge(dob("20081208"), 18, now)).toBe(false);
  });
  it("accepts other key orders and the numeric attribute tag", () => {
    expect(provesMinimumAge([{ statement: [{ upper: "20081207", lower: "18000101", attributeTag: "3", type: "AttributeInRange" }] }], 18, now)).toBe(true);
  });
  it("rejects other attributes, other statement types and empty proofs", () => {
    expect(provesMinimumAge([{ statement: [{ type: "AttributeInRange", attributeTag: "idDocExpiresAt", lower: "18000101", upper: "20081207" }] }], 18, now)).toBe(false);
    expect(provesMinimumAge([{ statement: [{ type: "RevealAttribute", attributeTag: "dob" }] }], 18, now)).toBe(false);
    expect(provesMinimumAge([], 18, now)).toBe(false);
  });
  it("requires every proved credential to show the age", () => {
    expect(provesMinimumAge([...dob("20081207"), { statement: [] }], 18, now)).toBe(false);
  });
});
