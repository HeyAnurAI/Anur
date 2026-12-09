import { describe, expect, it } from "vitest";
import type { Person } from "./marks.tsx";
import { personSaid } from "./person-said.ts";

const people: Person[] = [
  { handle: "sam-lee", name: "Sam Lee", icon: "fox", me: true },
  { handle: null, name: "Priya Shah", icon: "owl" },
  { handle: null, name: "Priya Rao", icon: "cat" },
  { handle: null, name: "Dee", icon: "bee" },
] as Person[];

describe("the person a word names", () => {
  it("knows me as the person using this computer", () => {
    expect(personSaid("me", people)).toBe(people[0]);
    expect(personSaid("Myself.", people)).toBe(people[0]);
    // On a map that doesn't say who is here, "me" is no one: it is asked, not guessed.
    expect(personSaid("me", people.slice(1))).toBeNull();
  });

  it("takes a whole name, a first name or a handle, but not one that fits two people", () => {
    expect(personSaid("dee", people)).toBe(people[3]);
    expect(personSaid("Sam", people)).toBe(people[0]);
    expect(personSaid("sam-lee", people)).toBe(people[0]);
    expect(personSaid("Priya", people)).toBeNull();
    expect(personSaid("Priya Rao's", people)).toBe(people[2]);
    expect(personSaid("Alex", people)).toBeNull();
  });

  it("reads nobody as clearing the owner", () => {
    expect(personSaid("nobody", people)).toBe("nobody");
    expect(personSaid("no one", people)).toBe("nobody");
  });
});
