// Every scenario's facts match the text that plants them, and only where they should.
import { describe, expect, it } from "vitest";
import { SCENARIOS, probesFor, turnsFor } from "./scenario.ts";

describe.each(Object.values(SCENARIOS))("scenario $id", (sc) => {
  const turns = turnsFor(sc, 160, sc.changes.length > 0, sc.locals.length > 0);
  const fact = (id: string) => sc.facts.find((f) => f.id === id);
  const textAt = (at: number) => (at === 0 ? sc.doc : (turns[at - 1]?.text ?? ""));

  it("plants each fact at its turn, and no fact before it", () => {
    for (const f of sc.facts) {
      expect(f.re.test(textAt(f.at)), `${f.id} at turn ${String(f.at)}`).toBe(true);
      // Nothing says it earlier, so a hit means the planting turn reached the answer.
      for (let t = 1; t < f.at; t++)
        expect(f.re.test(turns[t - 1]?.text ?? ""), `${f.id} early, turn ${String(t)}`).toBe(false);
    }
  });

  it("keeps a look-alike from matching the fact it imitates", () => {
    for (const p of sc.probes)
      for (const [right, wrong] of p.confuse ?? []) {
        const r = fact(right);
        const w = fact(wrong);
        expect(r && w, `${p.id} ${right}/${wrong}`).toBeTruthy();
        if (!r || !w) continue;
        expect(r.re.test(textAt(w.at)), `${right} in ${wrong}'s turn`).toBe(false);
        expect(w.re.test(textAt(r.at)), `${wrong} in ${right}'s turn`).toBe(false);
      }
  });

  it("puts each tangent at its turn, and checks only facts that exist", () => {
    for (const t of sc.tangents) expect(turns[t.at - 1]?.text).toBe(t.turn);
    for (const p of probesFor(sc))
      for (const id of [...p.checks, ...p.adopt]) expect(fact(id), `${p.id} ${id}`).toBeTruthy();
    expect(fact(sc.why.fact)).toBeTruthy();
    for (const f of sc.facts) if (f.next) expect(fact(f.next)).toBeTruthy();
  });

  it("asks every probe in a section the doc has", () => {
    const heads = new Set([...sc.doc.matchAll(/^## (.+)$/gm)].map((m) => m[1]));
    for (const p of probesFor(sc)) expect(heads.has(p.section), p.section).toBe(true);
    for (const t of turns) expect(heads.has(t.section), t.section).toBe(true);
  });
});
