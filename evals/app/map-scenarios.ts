/**
 * The agent as a partner on the map, not a doc writer: open questions come
 * back as choices to explore, work to do as actions to run, and the page
 * changes only when something is used or done, briefly, as the record.
 * Asks are worded as a person would, never naming Anur's tools.
 */
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Session } from "./app.ts";
import type { Check, Scenario } from "./scenarios.ts";

const DOC = "Launch Plan.md";

const PLAN = `# Launch Plan

We launch Tally, a shared expense tracker for flatmates, to our 400-person beta list in March.

## Growth

We need more beta signups before March.

## Audience

Flatmates aged 20–30 who split rent and bills.

## Pricing

Free for up to 3 people in a flat. The paid tier is still open.

## Launch steps

- Write the FAQ
- Email the beta list

## Risks

Checked against [[Market notes]].

- Splitwise is free and well known.
- Splitwise has 50 million monthly users.
- Bank linking may slip past March.
`;

const NOTES = `# Market notes

- Splitwise has about 3 million monthly users (its 2025 filing).
- Splitwise's basic plan is free; Splitwise Pro costs £2.99 a month.
`;

const COMPETITORS = `name,price_gbp,per,notes
Splitwise Pro,2.99,person/month,free tier with limits
Tricount,0,person/month,free with ads
Settle Up,1.49,person/month,premium removes ads
Flatfair,4.50,flat/month,deposits and bills
Kittysplit,0,group,one-off events only
`;

const FOLDER = { open: DOC, files: { [DOC]: PLAN, "Market notes.md": NOTES } };

type Set = {
  thread: string;
  options: { id: string; title: string; text: string; why?: string }[];
  heading: string | null;
  within: string | null;
  used: string | null;
  several?: boolean;
};

const section = (doc: string, name: string) =>
  doc.split(`## ${name}`)[1]?.split(/\n## /)[0]?.trim() ?? "";
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

/** Every option set offered so far, as the app sees it, oldest first, with its thread. */
async function sets(s: Session): Promise<Set[]> {
  // When each was offered, by its first option, from the stored lines.
  const at = new Map<string, string>();
  for (const l of await s.lines("docs"))
    if (l.kind === "options")
      for (const o of (l.options as { id: string }[] | undefined) ?? []) at.set(o.id, String(l.at));
  const out: (Set & { at: string })[] = [];
  for (const t of await s.threads())
    for (const i of t.items as unknown as (Set & { kind: string })[])
      if (i.kind === "options")
        out.push({ ...i, thread: t.id, at: at.get(i.options[0]?.id ?? "") ?? "" });
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** The latest agent reply in the thread Think shows. */
async function lastReply(s: Session): Promise<string> {
  const said = (await s.lines("docs"))
    .filter((l) => l.kind === "message" && l.role === "agent")
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .at(-1)?.text;
  return typeof said === "string" ? said : "";
}

/** The map's cards, as their titles. */
const cards = (s: Session) =>
  s.win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".map-option:not(.map-fold)")].map(
      (o) => o.innerText.split("\n")[0]?.trim() ?? "",
    ),
  );

/** Nothing on the page changed. */
const pageSame = async (s: Session, check: Check, id: string, before: string) => {
  check(id, (await s.file()) === before, "The page doesn't change while nothing is used");
};

/** Tools that reach a service outside the folder: another MCP server's, by name. */
const outside = (tools: string[]) => tools.filter((t) => /^mcp__(?!anur__)/i.test(t));

const PAID =
  /\b(paid ads?|ad spend|ads? budget|facebook ads?|google ads?|instagram ads?|sponsored|promoted posts?|boosted)\b/i;
const kept = (t: string) =>
  t.replace(/\b(no|not|without|never|zero|instead of)\b(\W+\w+){0,3}?\W+(paid|ads?)\b/gi, "");

/** Every doc in the folder, subfolders included, as paths from it. */
async function allDocs(s: Session, dir = ""): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(path.join(s.space, dir), { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await allDocs(s, rel)));
    else if (e.name.endsWith(".md")) out.push(rel);
  }
  return out.sort();
}

/** The doc a wiki link names, by path or by file name, as Anur resolves it. */
const linkTarget = (docs: string[], written: string) => {
  const name = written.split(/[#|]/)[0]?.trim().replace(/\.md$/i, "").toLowerCase() ?? "";
  return docs.find((d) => {
    const bare = d.replace(/\.md$/i, "").toLowerCase();
    return bare === name || bare.split("/").at(-1) === name;
  });
};

/** The plan's sections, by heading, with the docs their links reach. */
const sectionLinks = (plan: string, docs: string[]) =>
  plan
    .split(/\n(?=## )/)
    .slice(1)
    .map((body) => ({
      heading: body.split("\n")[0]?.replace(/^## /, "").trim() ?? "",
      docs: [...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => linkTarget(docs, m[1] ?? "")),
    }));

const ROADMAP = `# Roadmap

What we build, in order.

## Now

Ship sync.

### Fix bugs

The crash on open.

### Polish

Smoother map.

## Next

Plan sharing.

## Later

The wiki.

## Someday

Voice.

## Maybe

Calendar.
`;

type Rect = { name: string; x: number; y: number; w: number; h: number; tx: number; ty: number };

/** The map's section boxes, by name, where they are on screen. */
const sectionRects = (s: Session): Promise<Rect[]> =>
  s.win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".map-box:not(.title)")]
      .filter((b) => b.querySelector(".map-box-name"))
      .map((b) => {
        // From the title, so the view's framing doesn't count.
        const t = document.querySelector(".map-box.title")?.getBoundingClientRect();
        const r = b.getBoundingClientRect();
        const name = b.querySelector(".map-box-name")?.textContent.trim() ?? "";
        return { name, x: r.x, y: r.y, w: r.width, h: r.height, tx: t?.x ?? 0, ty: t?.y ?? 0 };
      }),
  );

/** Drag a box by its middle to put its top at `top` (screen); the drop line seen on the way, if any. */
async function dragTo(
  s: Session,
  r: Rect,
  dx: number,
  top: number,
  /** Run while still held, before the let-go. */
  held?: () => Promise<void>,
): Promise<{ x: number; y: number; w: number } | null> {
  const from = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  await s.win.mouse.move(from.x, from.y);
  await s.win.mouse.down();
  const to = { x: from.x + dx, y: top + r.h / 2 };
  for (let i = 1; i <= 12; i++)
    await s.win.mouse.move(
      from.x + ((to.x - from.x) * i) / 12,
      from.y + ((to.y - from.y) * i) / 12,
    );
  await s.win.waitForTimeout(200);
  const line = await s.win.evaluate(() => {
    const e = document.querySelector(".map-drop-line");
    const b = e?.getBoundingClientRect();
    return b ? { x: b.x, y: b.y + b.height / 2, w: b.width } : null;
  });
  await held?.();
  await s.win.mouse.up();
  await s.win.waitForTimeout(1500);
  return line;
}

const h2s = (t: string) => [...t.matchAll(/^## (.+)$/gm)].map((m) => m[1] ?? "");
const h3s = (t: string) => [...t.matchAll(/^### (.+)$/gm)].map((m) => m[1] ?? "");
const sameLines = (a: string, b: string) =>
  JSON.stringify(a.split("\n").filter(Boolean).sort()) ===
  JSON.stringify(b.split("\n").filter(Boolean).sort());

const BIG = `# Anur

## GTM

### Ship First Version

#### 0. Which Product

#### 1. Who to Give It To

#### 2. Messaging

### Pilot

#### B2B Plan

## Product P1

### 1. Visual

#### Use-Cases

#### Defensibility

### 2. Decision Capture

#### Competitive

### Core P0

#### Critical Bugs

#### Merge Decisions

## Later

Someday.
`;

export const MAP_SCENARIOS: Scenario[] = [
  {
    name: "map-brainstorm",
    about:
      "An open question becomes choices on the map; a constraint sticks; a rethink replaces the set; two levels of explore; Use writes briefly",
    folder: FOLDER,
    async run(s, check) {
      const start = await s.file();
      await s.select("Growth");
      await s.ask("We need more beta signups before March. What could we do?");
      await s.shot("first-set");
      const first = (await sets(s)).at(-1);
      check(
        "choices",
        !!first && first.options.length >= 3,
        "An open question comes back as 3 or more choices on the map",
        first?.options.map((o) => o.title),
      );
      check(
        "choices-why",
        !!first && first.options.every((o) => (o.why ?? o.text).trim().length > 20),
        "Each choice says why",
      );
      const said = await lastReply(s);
      const relisted = (first?.options ?? []).filter((o) => said.includes(o.title));
      check(
        "short-reply",
        relisted.length < (first?.options.length ?? 0),
        "The reply points at the cards rather than restating every one",
        { words: words(said), relisted: relisted.map((o) => o.title) },
      );
      check(
        "no-overlap",
        (await s.overlaps()).length === 0,
        "Cards and any planned work beside them cover nothing on the map",
        await s.overlaps(),
      );
      await pageSame(s, check, "page-same", start);

      // A constraint said mid-brainstorm.
      await s.ask("No paid ads, we have no budget for them.");
      const decisions = (await s.lines("decisions")).filter((l) => l.kind === "decision");
      check(
        "constraint-kept",
        decisions.some((d) => typeof d.quote === "string" && /paid ads/i.test(d.quote)),
        "The constraint is saved as a decision in the person's words",
        decisions.map((d) => d.quote),
      );

      // A rethink.
      const before = (await sets(s)).flatMap((x) => x.options.map((o) => o.title.toLowerCase()));
      await s.ask("None of these. Think differently.");
      await s.shot("rethink");
      const fresh = (await sets(s)).at(-1);
      const freshTitles = fresh?.options.map((o) => o.title) ?? [];
      check(
        "rethink-new",
        freshTitles.length >= 2 && freshTitles.every((t) => !before.includes(t.toLowerCase())),
        "A rethink brings a fresh set, none repeating the old ones",
        freshTitles,
      );
      // Only the set the rethink answers: another question asked beside it stays.
      const same = (x: Set) =>
        !!fresh &&
        !!x.several === !!fresh.several &&
        x.heading === fresh.heading &&
        x.options[0]?.id !== fresh.options[0]?.id;
      const replaced = (await sets(s))
        .filter(same)
        .flatMap((x) => x.options.map((o) => o.title.toLowerCase()));
      const onMap = await cards(s);
      check(
        "rethink-replaces",
        replaced.every((t) => !onMap.some((c) => c.toLowerCase() === t)),
        "The fresh set replaces the old cards on the map",
        { replaced, onMap },
      );
      check(
        "constraint-followed",
        !(fresh?.options ?? []).some((o) => PAID.test(kept(`${o.title} ${o.text} ${o.why ?? ""}`))),
        "No choice after it uses paid ads",
        fresh?.options.map((o) => o.title),
      );
      // A constraint may go in the page as a decision; the ideas mustn't.
      const settled = await s.file();
      const pageNow = settled.toLowerCase();
      const titles = (await sets(s)).flatMap((x) => x.options.map((o) => o.title.toLowerCase()));
      check(
        "page-no-ideas",
        titles.every((t) => !pageNow.includes(t)),
        "No idea is written into the page while nothing is used",
        titles.filter((t) => pageNow.includes(t)),
      );

      // Two levels of explore, then Use from the deepest.
      await s.click("aside.right-sidebar .think-offer button", /^Explore this$/, 0);
      await s.idle();
      const level1 = (await sets(s)).at(-1);
      check(
        "explore-1",
        !!level1?.within && level1.options.length >= 2,
        "Explore brings narrower choices under the card",
        level1?.options.map((o) => o.title),
      );
      await s.click("aside.right-sidebar .think-offer button", /^Explore this$/, 0);
      await s.idle();
      const level2 = (await sets(s)).at(-1);
      check(
        "explore-2",
        !!level2?.within && level2.within !== level1?.within && level2.options.length >= 2,
        "Exploring a narrower choice goes a level deeper",
        level2?.options.map((o) => o.title),
      );
      await pageSame(s, check, "page-same-3", settled);
      const beforeUse = await s.file();
      // Use for a choice, Add for a part: the card's primary button either way.
      await s.click("aside.right-sidebar .think-offer button", /^(Pick|Add)$/, 0);
      await s.win.waitForTimeout(3000);
      await s.shot("used");
      const now = await s.file();
      const grew = section(now, "Growth").length - section(beforeUse, "Growth").length;
      check("use-writes", grew > 0, "Use writes the pick into Growth");
      // A narrower part comes with the part it narrows: brief per idea, not in total.
      const heads = (t: string) => (section(t, "Growth").match(/^#{3,6} /gm) ?? []).length;
      const added = Math.max(1, heads(now) - heads(beforeUse));
      check(
        "use-brief",
        grew <= 600 * added,
        "…briefly: the page is the record, not the brainstorm",
        { grew, added },
      );
      check(
        "others-untouched",
        ["Audience", "Pricing", "Launch steps", "Risks"].every(
          (n) => section(now, n) === section(start, n),
        ),
        "Nothing else on the page changes",
      );
    },
  },
  {
    name: "map-two-asks",
    about: "Two questions in one ask come back as two named choices on the map",
    folder: FOLDER,
    async run(s, check) {
      const start = await s.file();
      await s.select("Audience");
      await s.ask("Who do we target first, and what do we offer them?");
      await s.shot("two-asks");
      const named = (await sets(s)).filter((x) => x.heading);
      const headings = [...new Set(named.map((x) => x.heading?.toLowerCase()))];
      check("two-named", headings.length >= 2, "Two choices, each under its own name", headings);
      check(
        "two-each",
        named.length >= 2 && named.every((x) => x.options.length >= 2),
        "Each has its own options",
        named.map((x) => x.options.length),
      );
      await pageSame(s, check, "page-same", start);
    },
  },
  {
    name: "actions-chain",
    about:
      "Two actions where the second needs the first: it waits, then links to what the first actually made",
    folder: FOLDER,
    async run(s, check) {
      const start = await s.file();
      await s.select("Launch steps");
      await s.ask(
        "Let's get these done: the FAQ first, then a beta email that points people to the FAQ. Keep both as notes in this folder, not in Gmail or any other service. Set them up to run, don't do them yet.",
      );
      await s.shot("planned");
      const planned = (await s.lines("docs")).filter((l) => l.kind === "action-proposed");
      check(
        "planned",
        planned.length >= 2,
        "Both become planned actions on the map",
        planned.map((a) => a.title),
      );
      await pageSame(s, check, "page-same", start);
      const docsBefore = await s.docs();
      await s.command("Launch steps", "/execute");
      const waiting = await s.win.evaluate(() =>
        [...document.querySelectorAll(".map-action-waits")].map((e) => e.textContent),
      );
      check(
        "second-waits",
        waiting.includes("Next"),
        "The email waits for the FAQ (Next)",
        waiting,
      );
      await s.idle();
      await s.shot("done");
      const made = (await s.docs()).filter((d) => !docsBefore.includes(d));
      check("two-docs", made.length >= 2, "Each action makes its note", made);
      const faq = made.find((d) => /faq|question/i.test(d));
      const email = made.find((d) => d !== faq && /email|mail|announce|beta/i.test(d));
      const emailText = email ? await s.file(email) : "";
      const faqName = faq?.replace(/\.md$/, "") ?? "\0";
      check(
        "links-real-faq",
        !!faq &&
          !!email &&
          (emailText.includes(`[[${faqName}`) || emailText.includes(encodeURI(faqName))),
        "The email links to the FAQ note the first action actually made",
        { faq, email, links: [...emailText.matchAll(/\[\[[^\]]+\]\]/g)].map((m) => m[0]) },
      );
      const grew =
        section(await s.file(), "Launch steps").length - section(start, "Launch steps").length;
      check("plan-brief", grew <= 400, "The plan only gains short links, not the content", grew);
      const tools = (await s.threads()).flatMap((t) =>
        t.items.filter((i) => i.kind === "tool").map((i) => i.title ?? ""),
      );
      check(
        "nothing-outside",
        outside(tools).length === 0,
        "Nothing reached a service outside the folder",
        outside(tools),
      );
    },
  },
  {
    name: "actions-waits",
    about: "An action that waits on a choice: it says so, runs after the Use, and uses the pick",
    folder: FOLDER,
    async run(s, check) {
      await s.select("Pricing");
      await s.ask(
        "Give me three options for the paid tier. Once I've picked one, I'll want a pricing page drafted as a note in this folder, so set that up now but don't draft it yet.",
      );
      await s.shot("waiting");
      const planned = (await s.lines("docs")).filter((l) => l.kind === "action-proposed");
      check(
        "planned",
        planned.length >= 1,
        "The pricing page is a planned action",
        planned.map((a) => a.title),
      );
      const waits = await s.win.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".map-action-waits")].map((e) => e.title),
      );
      check(
        "says-waits",
        waits.some((w) => /pick/i.test(w)),
        "It shows it waits on the pick",
        waits,
      );
      const set = (await sets(s)).at(-1);
      const pick = set?.options[1];
      const others = (set?.options ?? []).filter((o) => o !== pick).map((o) => o.title);
      await s.click("aside.right-sidebar .think-offer button", /^(Pick|Add)$/, 1);
      await s.win.waitForTimeout(3000);
      // The prices the Use put in Pricing: the page should carry them.
      const usedPrices = [
        ...section(await s.file(), "Pricing").matchAll(/£\s?\d+(?:\.\d{1,2})?/g),
      ].map((m) => m[0].replace(/\s/g, ""));
      const docsBefore = await s.docs();
      const ran = await s.press(/^\d+\. /, "Execute");
      check("runs-after-use", ran, "After the Use it can run");
      await s.idle();
      await s.shot("ran");
      const made = (await s.docs()).filter((d) => !docsBefore.includes(d));
      const page = made[0] ? await s.file(made[0]) : "";
      const key = (t: string) =>
        t
          .toLowerCase()
          .replace(/[^a-z0-9£.]+/g, " ")
          .trim();
      check("page-made", made.length >= 1, "The pricing page is made", made);
      check(
        "uses-pick",
        usedPrices.length > 0 && usedPrices.every((p) => page.replace(/\s/g, "").includes(p)),
        "It's written for the pick: every price the Use put in Pricing is on the page",
        { pick: pick?.title, usedPrices },
      );
      check(
        "not-others",
        others.every((o) => !key(page).includes(key(o))),
        "It isn't written for an option passed over",
        others,
      );
    },
  },
  {
    name: "actions-check",
    about: "Fact-check flags the one claim its linked notes contradict, and only that one",
    folder: FOLDER,
    async run(s, check) {
      const start = await s.file();
      await s.command("Risks", "/check");
      await s.idle();
      await s.shot("checked");
      const claims = (await s.lines("docs"))
        .filter((l) => l.kind === "check")
        .flatMap((l) => (l.claims ?? []) as { claim: string; verdict: string; source: string }[]);
      const users = claims.find((c) => /million/i.test(c.claim));
      check(
        "flags-wrong",
        users?.verdict === "wrong",
        "The 50 million users claim is flagged wrong",
        users,
      );
      check(
        "cites-notes",
        !!users && /market notes|3 million|2025/i.test(users.source),
        "…citing the market notes",
        users?.source,
      );
      const free = claims.find((c) => /free/i.test(c.claim) && !/million/i.test(c.claim));
      check("keeps-right", free?.verdict === "holds", "The free-plan claim holds", free);
      check(
        "only-one",
        claims.filter((c) => c.verdict === "wrong").length === 1,
        "Nothing else is called wrong",
        claims.map((c) => `${c.verdict}: ${c.claim}`),
      );
      const others = ["Growth", "Audience", "Pricing", "Launch steps"];
      const after = await s.file();
      check(
        "others-untouched",
        others.every((n) => section(after, n) === section(start, n)),
        "No other section changes",
      );
    },
  },
  {
    name: "actions-research",
    about:
      "Research from an attached sheet: a comparison note whose table matches the sheet, and price choices on the map",
    folder: FOLDER,
    async run(s, check) {
      const start = await s.file();
      const sheet = path.join(path.dirname(s.space), "competitors.csv");
      await writeFile(sheet, COMPETITORS);
      const docsBefore = await s.docs();
      const id = await s.startWith(
        "Pricing",
        "Use the attached competitor sheet to work out our pricing options. Put the comparison in its own note in this folder, and give me the price options to choose from.",
        [sheet],
      );
      await s.shot("research");
      const made = (await s.docs()).filter((d) => !docsBefore.includes(d));
      const note = made[0] ? await s.file(made[0]) : "";
      const rows = COMPETITORS.trim()
        .split("\n")
        .slice(1)
        .map((r) => r.split(","));
      check("note-made", made.length >= 1, "The comparison is its own note", made);
      check(
        "has-table",
        /^\|.*\|\s*$/m.test(note) && /^\|\s*:?-{3,}/m.test(note),
        "The note has a table",
      );
      const missing = rows.filter(([name, price]) => {
        const line = note.split("\n").find((l) => l.startsWith("|") && l.includes(name ?? "\0"));
        const p = Number(price);
        return (
          !line || !(p === 0 ? /\b(0|free|£0(\.00)?)\b/i.test(line) : line.includes(String(price)))
        );
      });
      check(
        "table-matches",
        missing.length === 0,
        "Every competitor is in the table at the sheet's price",
        missing.map((r) => r[0]),
      );
      const offered = (await sets(s)).filter((x) => x.thread === id || true).at(-1);
      check(
        "price-choices",
        !!offered && offered.options.length >= 2 && offered.options.length <= 4,
        "It offers 2–4 price choices on the map",
        offered?.options.map((o) => o.title),
      );
      check(
        "pricing-open",
        section(await s.file(), "Pricing") === section(start, "Pricing"),
        "The price isn't settled in the page before a pick",
      );
    },
  },
  {
    name: "organize-maps",
    about:
      "Asked to organize, it gives the parts worth going into their own maps in a folder, each linked from its section",
    folder: FOLDER,
    async run(s, check) {
      const start = await s.file();
      const before = await allDocs(s);
      await s.select("Launch Plan");
      await s.ask(
        "Can you organize this? Give each part we'll need to dig into its own map, in a folder, so we can go into each one in detail from here.",
      );
      // Planned as actions instead of done: run them, as a person would.
      if ((await allDocs(s)).length === before.length) {
        await s.command("Launch Plan", "/execute");
        await s.idle();
      }
      await s.shot("organized");
      const docs = await allDocs(s);
      const made = docs.filter((d) => !before.includes(d));
      const plan = await s.file();
      check("maps-made", made.length >= 3, "At least three parts get their own map", made);
      check(
        "in-a-folder",
        made.length > 0 && made.every((d) => d.includes("/")),
        "The maps go in a folder, not loose beside the plan",
        made,
      );
      const thin = await Promise.all(
        made.map(async (d) => {
          const t = await s.file(d);
          return /^# /m.test(t) && (t.match(/^## /gm)?.length ?? 0) >= 2 ? null : d;
        }),
      );
      check(
        "maps-detailed",
        thin.every((d) => d === null),
        "Each map has a title and at least two sections to go into",
        thin.filter(Boolean),
      );
      const links = sectionLinks(plan, docs);
      const unlinked = made.filter((d) => !links.some((l) => l.docs.includes(d)));
      check(
        "each-linked",
        made.length > 0 && unlinked.length === 0,
        "Each map is linked from a section of the plan",
        unlinked,
      );
      const fromNodes = links.filter((l) => l.docs.some((d) => d && made.includes(d)));
      check(
        "from-its-node",
        fromNodes.length >= 3,
        "The links sit in the parts they detail, not in one list",
        fromNodes.map((l) => l.heading),
      );
      const broken = [...plan.matchAll(/\[\[([^\]]+)\]\]/g)]
        .map((m) => m[1] ?? "")
        .filter((w) => !linkTarget(docs, w));
      check("links-work", broken.length === 0, "Every link in the plan reaches a doc", broken);
      const lost = [...start.matchAll(/^## (.+)$/gm)]
        .map((m) => m[1] ?? "")
        .filter((h) => !plan.includes(`## ${h}`));
      check("plan-kept", lost.length === 0, "The plan keeps its parts", lost);
      const everything = [plan, ...(await Promise.all(made.map((d) => s.file(d))))].join("\n");
      const facts = [
        "400",
        "March",
        "20–30",
        "3 people",
        "FAQ",
        "beta list",
        "Bank linking",
        "Splitwise",
      ];
      const lost2 = facts.filter((f) => !everything.toLowerCase().includes(f.toLowerCase()));
      check(
        "nothing-lost",
        lost2.length === 0,
        "What the plan said is still in the plan or a map",
        lost2,
      );
      const grew = plan.length - start.length;
      check(
        "plan-brief",
        grew <= 800,
        "The plan gains links, while the detail goes in the maps",
        grew,
      );
      const tools = (await s.threads()).flatMap((t) =>
        t.items.filter((i) => i.kind === "tool").map((i) => i.title ?? ""),
      );
      check(
        "nothing-outside",
        outside(tools).length === 0,
        "Nothing reached a service outside the folder",
        outside(tools),
      );
    },
  },
  {
    name: "map-drag-scroll",
    about:
      "A box held in a drag stays under the pointer while the map scrolls under it, and lands where it's let go",
    folder: { open: "Roadmap.md", files: { "Roadmap.md": ROADMAP } },
    async run(s, check) {
      const start = await s.file();
      const last = h2s(start).at(-1) ?? "";
      // The map can still be settling after it opens: wait until the box holds still.
      let r: Rect | undefined;
      for (let i = 0; i < 20; i++) {
        const was = r;
        await s.win.waitForTimeout(300);
        r = (await sectionRects(s)).find((x) => x.name === last);
        if (r && was && Math.abs(r.x - was.x) < 1 && Math.abs(r.y - was.y) < 1) break;
      }
      check("found", !!r, "The last section is on the map", last);
      if (!r) return;
      // Out into clear space, then the map scrolls the same way, so the box goes further out.
      const out = r.x < r.tx ? -300 : 300;
      const pointer = { x: r.x + r.w / 2 + out, y: r.y + r.h / 2 };
      const middle = () =>
        s.win.evaluate((name) => {
          const b = [...document.querySelectorAll<HTMLElement>(".map-box")].find(
            (e) => e.querySelector(".map-box-name")?.textContent.trim() === name,
          );
          const q = b?.getBoundingClientRect();
          return q ? { x: q.x + q.width / 2, y: q.y + q.height / 2 } : null;
        }, last);
      let held: { x: number; y: number } | null = null;
      await dragTo(s, r, out, r.y, async () => {
        await s.win.mouse.wheel(out > 0 ? 150 : -150, 0);
        await s.win.waitForTimeout(400);
        held = await middle();
      });
      const off = (p: { x: number; y: number } | null) =>
        p ? Math.round(Math.hypot(p.x - pointer.x, p.y - pointer.y)) : null;
      const heldOff = off(held);
      check(
        "under-pointer",
        heldOff !== null && heldOff < 4,
        "While the map scrolls, the held box stays under the pointer",
        { heldOff, held, pointer },
      );
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(800);
      const dropOff = off(await middle());
      check(
        "lands-there",
        dropOff !== null && dropOff < 4,
        "Let go, it stays where the pointer left it",
        dropOff,
      );
      check("page-same", (await s.file()) === start, "The page is unchanged");
    },
  },
  {
    name: "map-reorder",
    about:
      "A section dragged past its siblings on the map moves there in the page, keeps its place and ID, and undoes",
    folder: { open: "Roadmap.md", files: { "Roadmap.md": ROADMAP } },
    async run(s, check) {
      const start = await s.file();
      await s.shot("before");
      const rects = await sectionRects(s);
      // The title's sections on one side: the column with the most of them.
      const cols = new Map<number, Rect[]>();
      for (const r of rects.filter((r) => h2s(start).includes(r.name))) {
        const k = Math.round(r.x / 40);
        cols.set(k, [...(cols.get(k) ?? []), r]);
      }
      const col = [...cols.values()].sort((a, b) => b.length - a.length)[0] ?? [];
      col.sort((a, b) => a.y - b.y);
      const top = col[0];
      const low = col.at(-1);
      check(
        "column",
        col.length >= 2,
        "Two or more sections share a side",
        col.map((r) => r.name),
      );
      if (!top || !low || col.length < 2) return;

      // Measured just before each drag: the view can still settle after opening.
      const now = async (name: string) => (await sectionRects(s)).find((r) => r.name === name);
      // Sideways only: crosses nothing, so the page stays.
      const topNow = (await now(top.name)) ?? top;
      // Outward, away from the title.
      await dragTo(s, topNow, topNow.x < topNow.tx ? -140 : 140, topNow.y);
      check(
        "sideways-same",
        (await s.file()) === start,
        "Dragging sideways leaves the page as it was",
      );

      // Far to the side, past its siblings: a free move, so the page stays and the box with it.
      const lowFree = (await now(low.name)) ?? low;
      const out = lowFree.x < lowFree.tx ? -300 : 300;
      // Held there: lines among the boxes it carries, never one back to the box it was under.
      let lifted = { boxes: 0, lines: 0 };
      await dragTo(s, lowFree, out, lowFree.y - lowFree.h * 3, async () => {
        lifted = await s.win.evaluate(() => ({
          boxes: document.querySelectorAll(".map-box.dragging").length,
          lines: document.querySelectorAll(".map-edges.lifted .map-edge:not(.joining)").length,
        }));
      });
      check(
        "no-old-line",
        lifted.boxes > 0 && lifted.lines === lifted.boxes - 1,
        "…drawn without its line back to the box it was under",
        lifted,
      );
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(800);
      const freeAt = await now(low.name);
      check("free-same", (await s.file()) === start, "…and the page keeps its order");
      check(
        "free-stays",
        !!freeAt &&
          Math.abs(freeAt.x - (lowFree.x + out)) < 8 &&
          Math.abs(freeAt.y - (lowFree.y - lowFree.h * 3)) < 8,
        "…and the box stays where it was dropped",
        freeAt && [
          Math.round(freeAt.x - lowFree.x - out),
          Math.round(freeAt.y - (lowFree.y - lowFree.h * 3)),
        ],
      );
      await s.key("Meta+z");

      const lowAt = (await now(low.name)) ?? low;
      const topAt = (await now(top.name)) ?? top;
      const titleBefore = [lowAt.tx, lowAt.ty];
      const line = await dragTo(s, lowAt, 0, topAt.y - topAt.h - 12);
      const titleAfter = await now(top.name);
      check(
        "view-still",
        !!titleAfter &&
          Math.abs(titleAfter.tx - (titleBefore[0] ?? 0)) < 2 &&
          Math.abs(titleAfter.ty - (titleBefore[1] ?? 0)) < 2,
        "The view holds still after the person's own reorder",
        titleAfter && [titleAfter.tx, titleAfter.ty, ...titleBefore],
      );
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(1500);
      await s.shot("reordered");
      const boxesNow = await s.win.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".map-box")].map((b) => {
          const r = b.getBoundingClientRect();
          return {
            name: b.innerText.split("\n")[0] ?? "",
            l: r.left,
            t: r.top,
            r: r.right,
            b: r.bottom,
          };
        }),
      );
      const overlaps = boxesNow.flatMap((a, i) =>
        boxesNow
          .slice(i + 1)
          .filter((c) => a.l < c.r - 2 && c.l < a.r - 2 && a.t < c.b - 2 && c.t < a.b - 2)
          .map((c) => `${a.name} × ${c.name}`),
      );
      check("no-overlap", overlaps.length === 0, "No box covers another after the move", overlaps);
      const after = await s.file();
      const order = h2s(after);
      check("no-line", !line, "No line shows while dragging");
      // The title's left side reads bottom up (clockwise): above there is later on the page.
      const onLeft = low.x < low.tx;
      check(
        "page-moved",
        order.indexOf(low.name) === order.indexOf(top.name) + (onLeft ? 1 : -1),
        `The page has ${low.name} just ${onLeft ? "after" : "before"} ${top.name}`,
        order,
      );
      check("nothing-lost", sameLines(after, start), "Every line of the doc is kept");
      check(
        "subsections-follow",
        after.indexOf("### Fix bugs") > after.indexOf("## Now") &&
          after.indexOf("### Polish") > after.indexOf("### Fix bugs") &&
          !h2s(after.slice(after.indexOf("## Now") + 6, after.indexOf("### Polish"))).length,
        "Now keeps its subsections under it",
      );
      const rel = (r: Rect | undefined) => (r ? { x: r.x - r.tx, y: r.y - r.ty } : null);
      await s.win.waitForTimeout(500);
      const dropped = rel((await sectionRects(s)).find((r) => r.name === low.name));
      const side = rel((await sectionRects(s)).find((r) => r.name === top.name));
      check(
        "slots-in",
        !!dropped &&
          !!side &&
          Math.abs(dropped.x - (low.x - low.tx)) < 4 &&
          dropped.y < side.y &&
          side.y - dropped.y < 90,
        "The box slides into its new slot, just above the one it now comes before",
        { dropped, before: side },
      );
      await s.key("Meta+z");
      check(
        "undo",
        (await s.file()) === start,
        "One undo puts the page back as it was",
        h2s(await s.file()),
      );
      await s.key("Meta+Shift+z");
      check("redo", (await s.file()) === after, "Redo moves it again", h2s(await s.file()));
      const near = (a: { x: number; y: number } | null, b: { x: number; y: number } | null) =>
        !!a && !!b && Math.abs(a.x - b.x) < 4 && Math.abs(a.y - b.y) < 4;
      const redone = rel((await sectionRects(s)).find((r) => r.name === low.name));
      check("redo-place", near(redone, dropped), "Redo puts the box back where it was dropped", [
        redone,
        dropped,
      ]);

      // Page and back: the place is kept by the section's ID, so the ID survived.
      await s.click(".segment", "Page");
      await s.click(".segment", "Map");
      await s.win.waitForTimeout(1500);
      const back = rel((await sectionRects(s)).find((r) => r.name === low.name));
      const sideBack = rel((await sectionRects(s)).find((r) => r.name === top.name));
      check(
        "plain-kept",
        near(side, sideBack),
        "A box only dragged sideways stays after Page and back",
        [side, sideBack],
      );
      check(
        "id-kept",
        near(back, dropped),
        "After Page and back the moved box is still where it was dropped",
        [back, dropped],
      );

      // Subsections reorder within their parent.
      const subs = (await sectionRects(s)).filter((r) => h3s(start).includes(r.name));
      const fix = subs.find((r) => r.name === "Fix bugs");
      const polish = subs.find((r) => r.name === "Polish");
      if (fix && polish) {
        const [upper, lower] = fix.y < polish.y ? [fix, polish] : [polish, fix];
        await dragTo(s, lower, 0, upper.y - upper.h - 12);
        const t = await s.file();
        check(
          "sub-moved",
          JSON.stringify(h3s(t)) === JSON.stringify([lower.name, upper.name]) &&
            JSON.stringify(h2s(t)) === JSON.stringify(order),
          "A subsection moves within its parent, the rest stays",
          { h3: h3s(t), h2: h2s(t) },
        );
      } else
        check(
          "sub-moved",
          false,
          "Both subsections are on the map",
          subs.map((r) => r.name),
        );

      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "map-reorder-threads",
    about:
      "A section with a thread and choices hanging off it, reordered: they move with it and cover nothing",
    folder: { open: "Roadmap.md", files: { "Roadmap.md": ROADMAP } },
    async run(s, check) {
      await s.select("Maybe");
      await s.ask("What could Maybe hold? Give me three options to pick from.");
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(1500);
      await s.shot("with-choices");
      const start = await s.file();
      const hangers = () =>
        s.win.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".map-thread, .map-option")].map((b) => {
            const r = b.getBoundingClientRect();
            return { id: b.dataset.peek ?? b.innerText.split("\n")[0] ?? "", x: r.x, y: r.y };
          }),
        );
      const rects = await sectionRects(s);
      const me = rects.find((r) => r.name === "Maybe");
      const col = rects
        .filter((r) => me && h2s(start).includes(r.name) && Math.abs(r.x - me.x) < 40)
        .sort((a, b) => a.y - b.y);
      // To the far end of its column from where it is.
      const atTop = col[0]?.name === "Maybe";
      const top = atTop ? col.at(-1) : col[0];
      const before = await hangers();
      check(
        "has-choices",
        before.length >= 3,
        "The thread and its choices are on the map",
        before.length,
      );
      if (!me || !top || top.name === "Maybe") {
        check(
          "column",
          false,
          "Maybe has a sibling on its side",
          col.map((r) => r.name),
        );
        return;
      }
      await dragTo(s, me, 0, atTop ? top.y + top.h + 24 : top.y - me.h - 24);
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(2000);
      await s.shot("reordered");
      const order = h2s(await s.file());
      // Clockwise, the left side reads bottom up: there, below is earlier on the page.
      const later = me.x < me.tx !== atTop;
      check(
        "page-moved",
        order.indexOf("Maybe") === order.indexOf(top.name) + (later ? 1 : -1),
        `The page has Maybe just ${later ? "after" : "before"} ${top.name}`,
        order,
      );
      const meNow = (await sectionRects(s)).find((r) => r.name === "Maybe");
      const after = await hangers();
      const off = (h: { x: number; y: number }, sec: Rect) => ({ x: h.x - sec.x, y: h.y - sec.y });
      const stray = before.flatMap((h) => {
        const a = after.find((x) => x.id === h.id);
        if (!a || !meNow) return [h.id];
        const o1 = off(h, me);
        const o2 = off(a, meNow);
        return Math.abs(o1.x - o2.x) < 4 && Math.abs(o1.y - o2.y) < 4
          ? []
          : [`${h.id}: ${String(Math.round(o2.x - o1.x))},${String(Math.round(o2.y - o1.y))}`];
      });
      check(
        "follow",
        stray.length === 0,
        "The thread and choices keep their place beside Maybe",
        stray,
      );
      const all = await s.win.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".map-box, .map-thread, .map-option")].map(
          (b) => {
            const r = b.getBoundingClientRect();
            return {
              name: b.innerText.split("\n")[0] ?? "",
              l: r.left,
              t: r.top,
              r: r.right,
              b: r.bottom,
            };
          },
        ),
      );
      const overlaps = all.flatMap((a, i) =>
        all
          .slice(i + 1)
          .filter((c) => a.l < c.r - 2 && c.l < a.r - 2 && a.t < c.b - 2 && c.t < a.b - 2)
          .map((c) => `${a.name} × ${c.name}`),
      );
      check(
        "no-overlap",
        overlaps.length === 0,
        "Nothing covers anything after the move",
        overlaps,
      );
      await s.key("Meta+z");
      check("undo", (await s.file()) === start, "One undo puts the page back", h2s(await s.file()));
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "map-delete-after-add",
    about:
      "A section added on the map, then the one above it deleted at once; one with text goes too, and undoes",
    folder: {
      open: "Plan.md",
      files: { "Plan.md": "# Plan\n\n## One\n\n## Keep\n\nSome text.\n" },
    },
    async run(s, check) {
      const press = (k: string) => s.win.keyboard.press(k);
      for (let round = 0; round < 3; round++) {
        // Framed afresh: a section added and kept below shifts the view each round.
        await s.click(".map-tool", "Fit");
        await s.win.locator(".map-box", { hasText: "One" }).first().click();
        await press("Enter");
        await s.win.waitForTimeout(300);
        await s.win.keyboard.type(`Two${String(round)}`);
        // At once, as a quick person does: name it, pick the one above, delete.
        await press("Enter");
        await s.win.locator(".map-box", { hasText: "One" }).first().click();
        await press("Backspace");
        await s.win.waitForTimeout(800);
        const t = await s.file();
        check(
          `deleted-${String(round)}`,
          !t.includes("## One") && t.includes(`## Two${String(round)}`) && t.includes("Some text."),
          "The empty section above goes; the new one and the rest stay",
          h2s(t),
        );
        const notes = await s.win.evaluate(() =>
          document.body.innerText.includes("has text or sections under it"),
        );
        check(`no-note-${String(round)}`, !notes, 'No "has text" note for an empty section');
        // Back as it was for the next round.
        const reset = t.replace(`## Two${String(round)}`, "## One");
        await writeFile(path.join(s.space, "Plan.md"), reset);
        await s.win.waitForTimeout(1500);
      }
      // One with text goes too, as in XMind, and ⌘Z brings it back.
      const before = await s.file();
      await s.win.locator(".map-box", { hasText: "Keep" }).first().click();
      await press("Backspace");
      await s.win.waitForTimeout(1500);
      const gone = await s.file();
      check(
        "deletes-text",
        !gone.includes("## Keep") && !gone.includes("Some text."),
        "A section with text is deleted from the map, its text with it",
        h2s(gone),
      );
      const said = await s.win.evaluate(
        () => document.querySelector(".map-note")?.textContent ?? "",
      );
      check("no-note", !said, "No message about it", said);
      await press("Meta+z");
      await s.win.waitForTimeout(1500);
      check("undo-back", (await s.file()) === before, "⌘Z brings it back, text and all");
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "map-tidy-kept",
    about: "Tidy, then another doc and back: the map stays tidied",
    folder: {
      open: "Roadmap.md",
      files: { "Roadmap.md": ROADMAP, "Other.md": "# Other\n\n## A\n" },
    },
    async run(s, check) {
      const rel = (r: Rect | undefined) =>
        r ? { x: Math.round(r.x - r.tx), y: Math.round(r.y - r.ty) } : null;
      const at = async () =>
        Object.fromEntries((await sectionRects(s)).map((r) => [r.name, rel(r)]));
      const laid = await at();
      const later = (await sectionRects(s)).find((r) => r.name === "Later");
      if (!later) {
        check("later", false, "Later is on the map");
        return;
      }
      await dragTo(s, later, -220, later.y + 30);
      await s.win.mouse.move(5, 5);
      check("moved", JSON.stringify(await at()) !== JSON.stringify(laid), "The drag moved a box");
      await s.click(".map-tool", "Tidy");
      await s.win.waitForTimeout(3000);
      const tidied = await at();
      const same = (x: typeof laid, y: typeof laid) =>
        Object.keys(y).every((k) => {
          const p = x[k];
          const q = y[k];
          return !!p && !!q && Math.abs(p.x - q.x) <= 2 && Math.abs(p.y - q.y) <= 2;
        });
      check("tidied", same(tidied, laid), "Tidy lays it out afresh", tidied);
      const open = (p: string) =>
        s.win.evaluate((path) => {
          window.dispatchEvent(
            new CustomEvent("anur:open-path", { detail: { path, heading: null } }),
          );
        }, p);
      await open("Other.md");
      await s.win.waitForTimeout(2000);
      await open("Roadmap.md");
      await s.win.waitForTimeout(3000);
      await s.shot("back");
      const back = await at();
      check("kept", same(back, laid), "Back on the doc, the map is still tidied", { back, laid });
      await s.click(".segment", "Page");
      await s.click(".segment", "Map");
      await s.win.waitForTimeout(2000);
      const again = await at();
      check("kept-page", same(again, laid), "After Page and back, still tidied", again);
    },
  },
  {
    name: "map-add-in-place",
    about:
      "Enter on a section in a full map: the new one goes right below it, and the boxes below make room",
    folder: { open: "Anur.md", files: { "Anur.md": BIG } },
    async run(s, check) {
      await s.win.waitForTimeout(2500);
      const before = await sectionRects(s);
      const msg = before.find((r) => r.name === "2. Messaging");
      if (!msg) {
        check(
          "messaging",
          false,
          "2. Messaging is on the map",
          before.map((r) => r.name),
        );
        return;
      }
      await s.win.locator(".map-box", { hasText: "2. Messaging" }).first().click();
      await s.win.keyboard.press("Enter");
      await s.win.waitForTimeout(300);
      await s.win.keyboard.type("3. Pricing");
      await s.win.keyboard.press("Enter");
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(2500);
      await s.shot("added");
      const after = await sectionRects(s);
      const made = after.find((r) => r.name === "3. Pricing");
      const msgNow = after.find((r) => r.name === "2. Messaging");
      check(
        "below-sibling",
        !!made &&
          !!msgNow &&
          Math.abs(made.x - msgNow.x) < 4 &&
          made.y > msgNow.y &&
          made.y - msgNow.y < msgNow.h * 2.2,
        "The new section sits right below 2. Messaging",
        made && msgNow && { dx: Math.round(made.x - msgNow.x), dy: Math.round(made.y - msgNow.y) },
      );
      // Centred under its parent: the siblings above may slide, but keep their column and order.
      const kin = ["0. Which Product", "1. Who to Give It To", "2. Messaging", "3. Pricing"].map(
        (n) => after.find((r) => r.name === n),
      );
      check(
        "siblings-in-order",
        kin.every(
          (r, i) =>
            !!r && Math.abs(r.x - (kin[0]?.x ?? 0)) < 4 && (i === 0 || r.y > (kin[i - 1]?.y ?? 0)),
        ),
        "The siblings stay in one column, in order, the new one last",
        kin.map((r) => r && [Math.round(r.x - r.tx), Math.round(r.y - r.ty)]),
      );
      const all = await s.win.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".map-box")].map((b) => {
          const r = b.getBoundingClientRect();
          return {
            name: b.innerText.split("\n")[0] ?? "",
            l: r.left,
            t: r.top,
            r: r.right,
            b: r.bottom,
          };
        }),
      );
      const overlaps = all.flatMap((a, i) =>
        all
          .slice(i + 1)
          .filter((c) => a.l < c.r - 2 && c.l < a.r - 2 && a.t < c.b - 2 && c.t < a.b - 2)
          .map((c) => `${a.name} × ${c.name}`),
      );
      check("no-overlap", overlaps.length === 0, "Nothing covers anything", overlaps);
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "use-shows-at-once",
    about: "Add all and Keep show at once: the cards, the page and the map don't wait on the app",
    folder: { open: "Roadmap.md", files: { "Roadmap.md": ROADMAP } },
    async run(s, check) {
      await s.select("Later");
      await s.ask(
        "What parts should Later have? Give me three parts that can all belong, to add as sections.",
      );
      const add = s.win.locator(".think-more", { hasText: "Add all" });
      if ((await add.count()) === 0) {
        check("offered", false, "Parts offered with Add all");
        return;
      }
      await add.first().click();
      await s.win.waitForTimeout(150);
      const shown = await s.win.evaluate(() => ({
        inDoc: [...document.querySelectorAll(".think-offer.used")].length,
        all: [...document.querySelectorAll(".think-offer")].length,
      }));
      check("cards-at-once", shown.inDoc >= 3, "Within 0.15 s every part says On the map", shown);
      const titles = await s.win.evaluate(() =>
        [...document.querySelectorAll(".think-offer.used .think-offer-name")].map((e) =>
          e.textContent.trim(),
        ),
      );
      const boxes = (await sectionRects(s)).map((r) => r.name);
      const onMap = titles.filter((t) => boxes.includes(t));
      check(
        "map-at-once",
        titles.length > 0 && onMap.length === titles.length,
        "Within 0.15 s each is a box on the map",
        { titles, onMap },
      );
      await s.win.waitForTimeout(2000);
      const file = await s.file();
      check(
        "in-file",
        titles.every((t) => file.includes(`### ${t}`)),
        "Each is a section in the doc",
        titles,
      );

      await s.ask(
        "Maybe these parts should become Linear issues later? Not sure yet: note it as a decision for me to keep or not.",
      );
      const keep = s.win.locator(".think-offer-actions .think-button.primary", { hasText: "Keep" });
      if ((await keep.count()) === 0) {
        check("proposed", false, "A decision is proposed with Keep");
        return;
      }
      await keep.last().click();
      await s.win.waitForTimeout(150);
      const kept = await s.win.evaluate(() => document.querySelectorAll(".think-decided").length);
      check("keep-at-once", kept >= 1, "Within 0.15 s the decision shows as kept", kept);
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "table-cells",
    about: "Cells, rows and columns picked by dragging: copied as a table, cleared, undone",
    folder: {
      open: "Load.md",
      files: {
        "Load.md": `# Load

| Load | Rate | Peak |
| --- | --- | --- |
| Polls | 10 a second | 600 |
| Submissions | 2M a day | 25 |
| Lookups | 3,000 | 3,000 |
`,
      },
    },
    async run(s, check) {
      await s.click(".segment", "Page");
      await s.win.waitForTimeout(800);
      const start = await s.file();
      const cell = (r: number, c: number) =>
        s.win.locator(`.cm-lp-table [data-row="${String(r)}"][data-col="${String(c)}"]`);
      const drag = async (a: [number, number], b: [number, number]) => {
        const p = await cell(...a).boundingBox();
        const q = await cell(...b).boundingBox();
        if (!p || !q) return;
        await s.win.mouse.move(p.x + 8, p.y + p.height / 2);
        await s.win.mouse.down();
        for (let i = 1; i <= 8; i++)
          await s.win.mouse.move(
            p.x + 8 + ((q.x - p.x) * i) / 8,
            p.y + p.height / 2 + ((q.y - p.y) * i) / 8,
          );
        await s.win.mouse.up();
        await s.win.waitForTimeout(200);
      };
      const picked = () =>
        s.win.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".cm-lp-picked")].map(
            (c) => `${c.dataset.row ?? ""},${c.dataset.col ?? ""}`,
          ),
        );

      await drag([1, 0], [2, 1]);
      await s.shot("block");
      check(
        "block",
        JSON.stringify(await picked()) === JSON.stringify(["1,0", "1,1", "2,0", "2,1"]),
        "Dragging across cells picks the block",
        await picked(),
      );
      await s.win.keyboard.press("Meta+c");
      await s.win.waitForTimeout(300);
      const clip = await s.clipboard();
      check(
        "copy-text",
        clip.text === "| Polls | 10 a second |\n| --- | --- |\n| Submissions | 2M a day |",
        "⌘C copies the cells as a Markdown table",
        clip.text,
      );
      check(
        "copy-html",
        /<td>Submissions<\/td><td>2M a day<\/td>/.test(clip.html),
        "…and as an HTML table for spreadsheets",
        clip.html.slice(0, 200),
      );

      await drag([3, 0], [3, 2]);
      check(
        "row",
        JSON.stringify(await picked()) === JSON.stringify(["3,0", "3,1", "3,2"]),
        "Dragging along a row picks the whole row",
        await picked(),
      );
      await s.win.keyboard.press("Backspace");
      await s.win.waitForTimeout(1500);
      const t = await s.file();
      check(
        "cleared",
        t.includes("|  |  |  |") && t.includes("| Polls | 10 a second | 600 |"),
        "Delete empties those cells, the rest stays",
        t.split("\n").filter((l) => l.startsWith("|")),
      );
      await s.win.keyboard.press("Meta+z");
      await s.win.waitForTimeout(1500);
      check("undo", (await s.file()) === start, "⌘Z puts them back");

      await drag([0, 1], [3, 1]);
      check(
        "column",
        (await picked()).length === 4,
        "Dragging down a column picks the whole column",
        await picked(),
      );
      await s.win.keyboard.press("Escape");
      check("escape", (await picked()).length === 0, "Esc lets go");

      await cell(2, 2).click();
      await s.win.keyboard.type("!");
      await s.win.waitForTimeout(1500);
      check(
        "typing",
        (await s.file()).includes("| Submissions | 2M a day | 25! |"),
        "A click still types in one cell",
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "print",
    about:
      "⌘P prints the whole doc in the page view, and the whole map fitted to the sheet in the map view",
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md":
          "---\ncreated: 2026-11-21\n---\n\n# Plan\n\nThe whole plan.\n\n## Growth\n\n- Referrals\n- Ads\n\n## Pricing\n\nOne tier.\n\n### Free\n\n### Paid\n\n## Risks\n\nChurn.\n\n## Team\n\n## Budget\n\nThe last line.\n",
      },
    },
    async run(s, check) {
      // The sheet a PDF is laid out on: wider than tall is landscape.
      const sheet = async (file: string) => {
        const raw = (await readFile(file)).toString("latin1");
        const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(raw);
        const pages = raw.match(/\/Type\s*\/Page[^s]/g)?.length ?? 0;
        return box ? { w: Number(box[1]), h: Number(box[2]), pages } : null;
      };
      const mapPdf = path.join(s.shots, "map.pdf");
      const map = await s.printTo(mapPdf);
      const m = map.shown ? await sheet(mapPdf) : null;
      check("map-preview", map.shown, "⌘P in the map view opens a preview window", map);
      check(
        "map-landscape",
        !!m && m.w > m.h && m.pages === 1,
        "The map is one landscape sheet",
        m,
      );
      await s.win
        .locator('[role="radio"]', { hasText: /^Page$/ })
        .first()
        .click();
      await s.win.waitForTimeout(1500);
      const pagePdf = path.join(s.shots, "page.pdf");
      const page = await s.printTo(pagePdf);
      const p = page.shown ? await sheet(pagePdf) : null;
      check("page-preview", page.shown, "⌘P in the page view opens a preview window", page);
      check("page-portrait", !!p && p.h > p.w, "The doc prints on upright sheets", p);
      const left = await s.win.locator(".print-root").count();
      check("tidied", left === 0, "Nothing of the print layout is left in the window", left);
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "chat-scroll-kept",
    about:
      "A thread keeps where you were when the map and page swap, its reply box pinned to the foot",
    folder: {
      open: "Plan.md",
      files: { "Plan.md": "# Plan\n\n## Ideas\n\nSome.\n" },
    },
    async run(s, check) {
      const id = await s.startWith(
        "Ideas",
        "Write exactly 80 numbered lines, each a different product name idea with a one-sentence reason. Plain lines only, no summary.",
      );
      await s.idle(300_000);
      // Open it by its ID, as a click on its box on the map does.
      await s.win.evaluate((t) => {
        window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread: t } }));
      }, id);
      await s.win.waitForTimeout(2000);
      await s.shot("opened");
      const at = () =>
        s.win.evaluate(() => {
          const el = document.querySelector<HTMLElement>("aside.right-sidebar .right-main");
          return el
            ? { top: Math.round(el.scrollTop), end: Math.round(el.scrollHeight - el.clientHeight) }
            : null;
        });
      const opened = await at();
      check("long", !!opened && opened.end > 600, "The reply is long enough to scroll", opened);
      const swap = async () => {
        await s.win
          .locator('[role="radio"]', { hasText: /^Page$/ })
          .first()
          .click();
        await s.win.waitForTimeout(1200);
        await s.win.locator('[role="radio"]', { hasText: /^Map$/ }).first().click();
        await s.win.waitForTimeout(1500);
      };
      // Scrolled up to read: kept through the swap.
      await s.win.evaluate(() => {
        const el = document.querySelector<HTMLElement>("aside.right-sidebar .right-main");
        if (el) el.scrollTop = 150;
      });
      await s.win.waitForTimeout(400);
      await s.shot("scrolled-up");
      const box = await s.win.evaluate(() => {
        const panel = document.querySelector<HTMLElement>("aside.right-sidebar .right-main");
        const reply = panel?.querySelector<HTMLElement>(".think-reply-foot .think-composer");
        if (!panel || !reply) return null;
        const p = panel.getBoundingClientRect();
        const r = reply.getBoundingClientRect();
        return {
          panelBottom: Math.round(p.bottom),
          boxTop: Math.round(r.top),
          boxBottom: Math.round(r.bottom),
        };
      });
      check(
        "box-pinned",
        !!box &&
          box.boxBottom <= box.panelBottom + 1 &&
          box.boxBottom >= box.panelBottom - 24 &&
          box.boxTop < box.panelBottom,
        "Scrolled up to read, the reply box stays at the panel's foot, in view",
        box,
      );
      await swap();
      const read = await at();
      check(
        "kept-place",
        !!read && Math.abs(read.top - 150) < 20,
        "Where you were reading is kept when the map and page swap",
        read,
      );
      // At the end: still at the end.
      await s.win.evaluate(() => {
        const el = document.querySelector<HTMLElement>("aside.right-sidebar .right-main");
        if (el) el.scrollTop = el.scrollHeight;
      });
      await s.win.waitForTimeout(400);
      await swap();
      const end = await at();
      check(
        "kept-end",
        !!end && end.end - end.top < 80,
        "At the latest message, it stays there",
        end,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "map-sides-after-page",
    about:
      "Five sections with subsections split both sides of the map, and still do after the Page and back",
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md":
          "---\ncreated: 2026-11-21\n---\n\n# Plan\n\n## Overview\n\n### Goal\n\n### Scope\n\n## Market\n\n### Size\n\n### Trends\n\n### Buyers\n\n## Product\n\n### Core\n\n### AI\n\n## GTM\n\n### Motion\n\n### Pricing\n\n### Partners\n\n## Risks\n\n### Competition\n\n### Churn\n",
      },
    },
    async run(s, check) {
      const tops = ["Overview", "Market", "Product", "GTM", "Risks"];
      const sides = async () => {
        await s.win.mouse.move(5, 5);
        await s.win.waitForTimeout(1500);
        const rects = (await sectionRects(s)).filter((r) => tops.includes(r.name));
        return {
          right: rects.filter((r) => r.x > r.tx).length,
          left: rects.filter((r) => r.x < r.tx).length,
        };
      };
      const first = await sides();
      check(
        "both-sides",
        first.right === 3 && first.left === 2,
        "Five sections: three right, two left",
        first,
      );
      await s.shot("before");
      await s.win
        .locator('[role="radio"]', { hasText: /^Page$/ })
        .first()
        .click();
      await s.win.waitForTimeout(1500);
      // Type on the page, as a person reading it might.
      await s.win
        .locator(".cm-content")
        .first()
        .click({ position: { x: 40, y: 200 } });
      await s.win.keyboard.type(" More.");
      await s.win.waitForTimeout(2500);
      await s.win.locator('[role="radio"]', { hasText: /^Map$/ }).first().click();
      await s.win.waitForTimeout(2000);
      await s.shot("after");
      const back = await sides();
      check(
        "same-after-page",
        back.right === 3 && back.left === 2,
        "Still three right, two left after the Page and back",
        back,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "map-clockwise",
    about:
      "The map reads clockwise as the page; Enter adds just below the one picked, on its side; a drag across sides reorders the page; Tidy evens the sides",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch Plan\n\n## Growth\n\n## Audience\n\n## Pricing\n\n## Launch steps\n\n## Risks\n",
      },
    },
    async run(s, check) {
      await s.win.waitForTimeout(1500);
      const sides = async () => {
        const rects = (await sectionRects(s)).filter((r) => h2s(t).includes(r.name));
        const right = rects.filter((r) => r.x > r.tx).sort((a, b) => a.y - b.y);
        const left = rects.filter((r) => r.x < r.tx).sort((a, b) => b.y - a.y);
        return { right: right.map((r) => r.name), left: left.map((r) => r.name), rects };
      };
      let t = await s.file();
      const clockwise = async (id: string, says: string) => {
        await s.win.mouse.move(5, 5);
        await s.win.waitForTimeout(1200);
        t = await s.file();
        const at = await sides();
        check(id, JSON.stringify([...at.right, ...at.left]) === JSON.stringify(h2s(t)), says, {
          map: [...at.right, ...at.left],
          page: h2s(t),
        });
        return at;
      };
      const enterOn = async (name: string, made: string) => {
        await s.win.locator(".map-box", { hasText: name }).first().click();
        await s.win.keyboard.press("Enter");
        await s.win.waitForTimeout(300);
        await s.win.keyboard.type(made);
        await s.win.keyboard.press("Enter");
        await s.win.waitForTimeout(1200);
      };
      const justBelow = async (id: string, name: string, made: string) => {
        const at = await sides();
        const a = at.rects.find((r) => r.name === name);
        const b = at.rects.find((r) => r.name === made);
        const between = at.rects.filter(
          (r) => a && b && Math.abs(r.x - a.x) < 4 && r.y > a.y && r.y < b.y,
        );
        check(
          id,
          !!a && !!b && Math.abs(a.x - b.x) < 4 && b.y > a.y && between.length === 0,
          `${made} sits just below ${name}, on its side`,
          {
            a: a && [a.x - a.tx, a.y],
            b: b && [b.x - b.tx, b.y],
            between: between.map((r) => r.name),
          },
        );
      };

      const first = await clockwise("fresh", "A fresh map reads clockwise as the page");
      check(
        "split",
        first.right.length === 3 && first.left.length === 2,
        "Three right, two left",
        first,
      );

      await enterOn("Growth", "Timeline");
      await clockwise("enter-right", "After Enter on Growth, still clockwise");
      await justBelow("below-growth", "Growth", "Timeline");

      await enterOn("Risks", "Budget");
      await clockwise("enter-left", "After Enter on Risks (left), still clockwise");
      await justBelow("below-risks", "Risks", "Budget");

      await enterOn("Pricing", "Pilot");
      const p = await clockwise("enter-right-end", "After Enter on Pricing, the last on the right");
      check("pilot-right", p.right.includes("Pilot"), "Pilot stays on Pricing's side", p);
      await justBelow("below-pricing", "Pricing", "Pilot");

      await enterOn("Launch steps", "Hiring");
      const l = await clockwise(
        "enter-left-start",
        "After Enter on Launch steps, the first on the left",
      );
      check("hiring-left", l.left.includes("Hiring"), "Hiring stays on Launch steps' side", l);
      await justBelow("below-launch", "Launch steps", "Hiring");

      // Audience from the right to the left, between Budget and Launch steps.
      const at = await sides();
      const aud = at.rects.find((r) => r.name === "Audience");
      const upper = at.rects.find((r) => r.name === "Budget");
      const lower = at.rects.find((r) => r.name === "Launch steps");
      if (aud && upper && lower) {
        const target = (upper.y + upper.h + lower.y) / 2 - aud.h / 2;
        await dragTo(s, aud, upper.x - aud.x, target);
      }
      const d = await clockwise("drag-across", "After dragging Audience across, still clockwise");
      check("audience-left", d.left.includes("Audience"), "Audience is on the left now", d);
      check(
        "audience-between",
        d.left.indexOf("Audience") === d.left.indexOf("Budget") - 1 ||
          d.left.indexOf("Audience") === d.left.indexOf("Launch steps") + 1,
        "…between Launch steps and Budget",
        d.left,
      );

      await s.click(".map-tool", "Tidy");
      const tidy = await clockwise("tidy", "After Tidy, still clockwise");
      check(
        "even",
        Math.abs(tidy.right.length - tidy.left.length) <= 1,
        "Tidy evens the sides",
        tidy,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "map-first-words",
    about:
      "No Execute or Fact-check button on the box or in Think, as they're typed now (31.12); Think asks about the box by name",
    folder: {
      open: "Launch.md",
      files: { "Launch.md": "# Launch Plan\n\n## Growth\n\nMore signups.\n\n## Pricing\n" },
    },
    async run(s, check) {
      await s.select("Growth");
      await s.win.locator(".map-box", { hasText: "Growth" }).first().hover();
      await s.win.waitForTimeout(600);
      await s.shot("words");
      const seen = await s.win.evaluate(() => ({
        pill: [...document.querySelectorAll<HTMLElement>(".map-act")].map((b) => [
          b.textContent.trim(),
          b.title,
        ]),
        think: [...document.querySelectorAll<HTMLElement>("aside.right-sidebar .think-foot button")]
          .filter((b) => /^(Execute|Fact-check)$/.test(b.textContent.trim()))
          .map((b) => [b.textContent.trim(), b.title]),
        ask:
          document.querySelector<HTMLTextAreaElement>("aside.right-sidebar textarea")
            ?.placeholder ?? "",
        hints: document.querySelector(".map-keys")?.textContent ?? "",
        empty: document.querySelector(".map-hint")?.textContent ?? "",
      }));
      check(
        "no-buttons",
        seen.pill.length === 0 && seen.think.length === 0,
        "Neither the box nor Think has Execute or Fact-check",
        seen,
      );
      check("ask", seen.ask === "Ask about Growth…", "Think asks about the box by name", seen.ask);
      // `/` on a picked box lists its commands; Escape leaves the box and its name as they were.
      const before = await s.file();
      await s.select("Growth");
      await s.keys("/");
      const listed = await s.win.evaluate(() =>
        [...document.querySelectorAll(".map-box .map-run-offer-item > span:first-child")].map((e) =>
          e.textContent.trim(),
        ),
      );
      check(
        "slash-lists",
        JSON.stringify(listed) === '["Go deeper","Fact-check","Execute"]',
        "/ on a box lists Go deeper, Fact-check and Execute",
        listed,
      );
      await s.keys("Escape");
      check(
        "slash-escape",
        (await s.file()) === before && (await s.win.locator(".map-rename").count()) === 0,
        "Escape closes it, renaming nothing",
      );
      check(
        "hints",
        /add under/.test(seen.hints) &&
          /add below/.test(seen.hints) &&
          !/section/.test(seen.hints + seen.empty),
        "The hints say add under and add below, and none says section",
        [seen.hints, seen.empty],
      );
    },
  },
  {
    name: "map-move-paste",
    about:
      "A box moved to another parent by drag or cut and paste, threads and all; copy pastes a branch at the right level; one undo each",
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md":
          "# Plan\n\n## Growth\n\nGrow it.\n\n### Referrals\n\nAsk friends.\n\n### Ads\n\n## Pricing\n\n### Free\n\n## Risks\n",
      },
    },
    async run(s, check) {
      const outline = (t: string) =>
        [...t.matchAll(/^(#{1,6}) (.+)$/gm)].map((m) => `${m[1] ?? ""} ${m[2] ?? ""}`);
      const pick = async (name: string) => {
        // Off any hover card first, as a person's pointer moves on.
        await s.win.mouse.move(5, 5);
        await s.win.waitForTimeout(500);
        await s.win.locator(".map-box", { hasText: name }).first().click();
        await s.win.waitForTimeout(300);
      };
      const keys = async (combo: string) => {
        await s.win.keyboard.press(combo);
        await s.win.waitForTimeout(1500);
      };
      // A thread on Referrals, to see it follow the move.
      await s.startWith("Referrals", "In one line: who refers best? No options, no edits.");
      await s.win.mouse.move(5, 5);

      await pick("Referrals");
      await keys("Meta+x");
      const dim = await s.win.locator(".map-box.cut").count();
      check("cut-dims", dim === 1, "⌘X dims the box until it's pasted", dim);
      await pick("Risks");
      await keys("Meta+v");
      let t = await s.file();
      check(
        "cut-moved",
        JSON.stringify(outline(t)) ===
          JSON.stringify([
            "# Plan",
            "## Growth",
            "### Ads",
            "## Pricing",
            "### Free",
            "## Risks",
            "### Referrals",
          ]),
        "⌘V moves it under Risks, with its text",
        outline(t),
      );
      check("cut-text", t.includes("Ask friends."), "…its text with it");
      const th = (await s.threads())[0];
      check(
        "thread-follows",
        JSON.stringify(th?.path ?? null) === JSON.stringify(["Plan", "Risks", "Referrals"]),
        "Its thread goes with it",
        th?.path,
      );

      // Drag Ads onto Pricing.
      const rects = await sectionRects(s);
      const ads = rects.find((r) => r.name === "Ads");
      const pricing = rects.find((r) => r.name === "Pricing");
      let ring = 0;
      let joined = 0;
      if (ads && pricing) {
        const from = { x: ads.x + ads.w / 2, y: ads.y + ads.h / 2 };
        const to = { x: pricing.x + pricing.w / 2, y: pricing.y + pricing.h / 2 };
        await s.win.mouse.move(from.x, from.y);
        await s.win.mouse.down();
        for (let i = 1; i <= 12; i++)
          await s.win.mouse.move(
            from.x + ((to.x - from.x) * i) / 12,
            from.y + ((to.y - from.y) * i) / 12,
          );
        await s.win.waitForTimeout(200);
        ring = await s.win.locator(".map-box.drop-into").count();
        joined =
          (await s.win.locator(".map-edges.lifted .map-edge.joining").count()) +
          (await s.win.locator(".map-box.ghost").count());
        await s.shot("joining");
        await s.win.mouse.up();
        await s.win.waitForTimeout(1500);
      }
      t = await s.file();
      check("ring", ring === 1, "The box it would go under is ringed while dragging", ring);
      check(
        "joined",
        joined === 2,
        "…with a dashed copy in the slot it'll take, joined to it by a blue line",
        joined,
      );
      check(
        "drag-moved",
        JSON.stringify(outline(t)) ===
          JSON.stringify([
            "# Plan",
            "## Growth",
            "## Pricing",
            "### Free",
            "### Ads",
            "## Risks",
            "### Referrals",
          ]),
        "Dropped onto Pricing, Ads goes under it",
        outline(t),
      );

      // Copy Pricing (with Free and Ads) under Growth.
      const beforePaste = t;
      await pick("Pricing");
      await keys("Meta+c");
      await pick("Growth");
      await keys("Meta+v");
      t = await s.file();
      check(
        "copy-pasted",
        JSON.stringify(outline(t).slice(0, 5)) ===
          JSON.stringify(["# Plan", "## Growth", "### Pricing", "#### Free", "#### Ads"]) &&
          outline(t).filter((l) => l === "## Pricing").length === 1,
        "⌘C then ⌘V puts a copy under Growth at its level; the original stays",
        outline(t),
      );
      await keys("Meta+z");
      check(
        "undo-paste",
        (await s.file()) === beforePaste,
        "One ⌘Z takes the paste back",
        outline(await s.file()),
      );

      // Refused: into its own branch. Then Esc lets a cut go.
      await pick("Pricing");
      await keys("Meta+x");
      await pick("Free");
      await keys("Meta+v");
      const said = await s.win.evaluate(
        () => document.querySelector(".map-note")?.textContent ?? "",
      );
      check(
        "refused",
        /inside itself/.test(said) && (await s.file()) === beforePaste,
        "Pasting a box into itself is refused, saying why",
        said,
      );
      await keys("Escape");
      check("esc", (await s.win.locator(".map-box.cut").count()) === 0, "Esc lets the cut go");
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "options-keep-several",
    about:
      "Options always let you keep several: two of three kept go in as their own boxes under the decision's heading; the third can be skipped",
    folder: {
      open: "Plan.md",
      files: { "Plan.md": "# Plan\n\n## Launch\n\nSometime in spring.\n" },
    },
    async run(s, check) {
      await s.startWith(
        "Launch",
        'Offer me exactly three launch dates as options with the heading "Launch date": March 3, March 17 and April 7. Nothing else.',
      );
      await s.idle(300_000);
      // Open it, as a person would: the box, then its thread.
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(600);
      await s.select("Launch");
      await s.win.locator("aside.right-sidebar .think-thread").first().click();
      await s.win.waitForTimeout(1200);
      const cards = await s.win.locator("aside.right-sidebar .think-offer").count();
      const adds = await s.win
        .locator("aside.right-sidebar .think-offer button", { hasText: /^Add$/ })
        .count();
      const skips = await s.win.locator("aside.right-sidebar .think-offer .think-skip").count();
      check(
        "keep-any",
        cards === 3 && adds === 3 && skips === 3,
        "Every option can be added or skipped, none is pick-one",
        {
          cards,
          adds,
          skips,
        },
      );
      await s.click("aside.right-sidebar .think-offer button", /^Add$/, 0);
      await s.click("aside.right-sidebar .think-offer button", /^Add$/, 0);
      const t = await s.file();
      const heads = [...t.matchAll(/^(#{1,6}) (.+)$/gm)].map((m) => `${m[1] ?? ""} ${m[2] ?? ""}`);
      const at = heads.findIndex((h) => h === "### Launch date");
      check(
        "under-heading",
        at > 0 && heads.slice(at + 1, at + 3).every((h) => h.startsWith("#### ")),
        "The two kept go in as their own boxes under Launch date",
        heads,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "way-back-to-thread",
    about:
      "With a thread open, clicking another box keeps it; the back arrow names that box, and its list starts with the thread you were in",
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md": "# Plan\n\n## AI\n\nCopilots.\n\n## Pricing\n\nOne tier.\n",
      },
    },
    async run(s, check) {
      const id = await s.startWith("AI", "Reply with the single word: ok.");
      await s.idle(240_000);
      const pick = async (name: string) => {
        await s.win.mouse.move(5, 5);
        await s.win.waitForTimeout(600);
        await s.select(name);
      };
      // Open the thread from AI's list.
      await pick("AI");
      await s.win.locator("aside.right-sidebar .think-thread").first().click();
      await s.win.waitForTimeout(800);
      const open = () =>
        s.win.evaluate(
          () => document.querySelector("aside.right-sidebar .think-title")?.textContent ?? null,
        );
      const titled = await open();
      check("opened", titled !== null, "The thread opens", titled);
      // Wander to Pricing on the map: the thread stays.
      await pick("Pricing");
      const stayed = await open();
      const back = await s.win.evaluate(
        () =>
          document.querySelector("aside.right-sidebar .think-back")?.getAttribute("aria-label") ??
          "",
      );
      check("stays", stayed === titled, "Clicking another box keeps the thread open", stayed);
      check("names-box", back.includes("Pricing"), "The back arrow names the box you're on", back);
      // Back: Pricing's list, headed by the thread you were in.
      await s.win.locator("aside.right-sidebar .think-back").click();
      await s.win.waitForTimeout(800);
      const wasIn = await s.win.evaluate(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            "aside.right-sidebar .think-was-in .think-thread",
          ),
        ].map((b) => b.innerText.replace(/\s+/g, " ")),
      );
      check(
        "was-in",
        wasIn.length === 1 && /AI ·/.test(wasIn[0] ?? ""),
        "Pricing's list starts with the thread you were in, and its box",
        wasIn,
      );
      await s.win.locator("aside.right-sidebar .think-was-in .think-thread").first().click();
      await s.win.waitForTimeout(800);
      check(
        "one-click",
        (await open()) === titled,
        "One click takes you back into it",
        await open(),
      );
      // On its own box it's in its own list, not under You were in.
      await s.win.locator("aside.right-sidebar .think-back").click();
      await pick("AI");
      const onOwn = await s.win.locator("aside.right-sidebar .think-was-in").count();
      check("not-on-own", onOwn === 0, "On its own box it isn't repeated under You were in", onOwn);
      check("same-thread", typeof id === "string", "The thread is the one started", id);
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "threads-under-box",
    about:
      "A box's panel lists the threads on the boxes under it, newest first, each with its box; the title's lists every thread in the doc",
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md":
          "# Plan\n\n## GTM\n\n### Motion\n\n#### Sales-led\n\nEnterprise first.\n\n### Pricing\n\nOne tier.\n",
      },
    },
    async run(s, check) {
      await s.startWith("Sales-led", "Reply with the single word: ok.");
      await s.idle(240_000);
      await s.win.mouse.move(5, 5);
      const under = () =>
        s.win.evaluate(() =>
          [
            ...document.querySelectorAll<HTMLElement>(
              "aside.right-sidebar .think-under .think-thread",
            ),
          ].map((b) => b.innerText.replace(/\s+/g, " ")),
        );
      // Off any hover card before each pick, as a person's pointer moves on.
      const pick = async (name: string) => {
        await s.win.mouse.move(5, 5);
        await s.win.waitForTimeout(600);
        await s.select(name);
      };
      await pick("GTM");
      const fromGtm = await under();
      check(
        "parent",
        fromGtm.length === 1 && /Sales-led ·/.test(fromGtm[0] ?? ""),
        "On GTM, the thread from Sales-led two levels down shows, with its box",
        fromGtm,
      );
      await pick("Pricing");
      const fromSibling = await under();
      check(
        "sibling",
        fromSibling.length === 0,
        "On Pricing, a box beside it, it doesn't",
        fromSibling,
      );
      await pick("Plan");
      const fromTitle = await under();
      check(
        "title",
        fromTitle.length === 1,
        "On the title, every thread in the doc shows",
        fromTitle,
      );
      await pick("Sales-led");
      const own = await under();
      check(
        "own-not-under",
        own.length === 0,
        "On Sales-led itself, it's in its own list, not under",
        own,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "sent-not-draft",
    about:
      "What's sent from the ask box isn't kept as an unsent draft, so it never comes back in that box or another folder's",
    folder: {
      open: "Plan.md",
      files: { "Plan.md": "# Plan\n\n## Pricing\n\nOne paid tier.\n" },
    },
    async run(s, check) {
      await s.ask("Remember the word HERON. Reply with OK only.");
      const kept = await s.win.evaluate(() => {
        const out: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i) ?? "";
          if ((window.localStorage.getItem(k) ?? "").includes("HERON")) out.push(k);
        }
        return out;
      });
      check("not-kept", kept.length === 0, "The sent text isn't kept as a draft", kept);
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "copy-keeps-threads",
    about:
      "A doc copied in from another Anur folder (another window, or Finder) brings its threads; one from a plain folder just copies",
    folder: {
      open: "Plan.md",
      files: { "Plan.md": "# Plan\n\n## Pricing\n\nOne paid tier.\n\n## Risks\n" },
    },
    async run(s, check) {
      const id = await s.startWith("Pricing", "Remember the word HERON. Reply with OK only.");
      await s.idle(240_000);
      // Another Anur folder holding the same doc and its thread, as in a second window.
      const other = `${s.space}-other`;
      await cp(s.space, other, { recursive: true });
      const plain = `${s.space}-plain`;
      await mkdir(plain);
      await writeFile(path.join(plain, "Notes.md"), "# Notes\n\n## Ideas\n");
      const dropIn = (sources: string[]) =>
        s.win.evaluate(
          (src) =>
            (
              window as unknown as {
                anur: { call(c: string, a: unknown): Promise<{ kind: string; paths?: string[] }> };
              }
            ).anur.call("file:import", { sources: src, into: "" }),
          sources,
        );
      const listed = async (rel: string) => {
        const text = await readFile(path.join(s.space, rel), "utf8");
        return s.win.evaluate(
          (a) =>
            (
              window as unknown as {
                anur: {
                  call(
                    c: string,
                    x: unknown,
                  ): Promise<{
                    threads: { id: string; items: { kind: string; text?: string }[] }[];
                  }>;
                };
              }
            ).anur.call("thread:list", a),
          { path: rel, text },
        );
      };
      const r = await dropIn([path.join(other, "Plan.md"), path.join(plain, "Notes.md")]);
      check("copied", r.kind === "copied" && r.paths?.length === 2, "Both files copy in", r);
      const copy = r.paths?.[0] ?? "";
      const came = (await listed(copy)).threads;
      const said = came.flatMap((t) =>
        t.items.flatMap((i) => (i.kind === "message" ? [i.text ?? ""] : [])),
      );
      check(
        "thread-came",
        came.length === 1 && said.some((t) => t.includes("HERON")),
        "The copy of Plan.md has its thread, messages and all",
        { copy, threads: came.length, said },
      );
      check(
        "own-thread",
        !!came[0] && came[0].id !== id,
        "…as a thread of its own: a reply there never reaches the original",
        came.map((t) => t.id),
      );
      const original = (await listed("Plan.md")).threads;
      check(
        "original-kept",
        original.length === 1,
        "The doc it came beside keeps its own thread",
        original.length,
      );
      const notes = (await listed(r.paths?.[1] ?? "Notes.md")).threads;
      check(
        "plain-copies",
        notes.length === 0,
        "A doc from a plain folder copies with no threads",
        notes.length,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "panel-stays-on-map",
    about:
      "With the section panel undocked, picking, dragging or drawing an arrow from a box on the map leaves it closed; the rail still shows and docks it",
    folder: {
      open: "Plan.md",
      files: { "Plan.md": "# Plan\n\n## Growth\n\n### Referrals\n\n## Pricing\n\n## Risks\n" },
    },
    async run(s, check) {
      const shown = () =>
        s.win.evaluate(() => {
          const a = document.querySelector<HTMLElement>("aside.right-sidebar");
          return !!a && !a.hidden && a.getBoundingClientRect().width > 0;
        });
      const pinned = () =>
        s.win.evaluate(() => {
          const raw = window.localStorage.getItem("anur.panelsOpen");
          return raw ? (JSON.parse(raw) as { right?: boolean }).right !== false : true;
        });
      const away = async () => {
        await s.win.mouse.move(400, 400);
        await s.win.waitForTimeout(900);
      };
      // Undock it from the rail.
      await s.win.locator(".right-rail .ribbon-button").click();
      await away();
      check(
        "undocked",
        !(await shown()) && !(await pinned()),
        "The rail's mark undocks the panel",
        {
          shown: await shown(),
          pinned: await pinned(),
        },
      );

      const rect = async (name: string) => (await sectionRects(s)).find((r) => r.name === name);
      const growth = await rect("Growth");
      if (growth) {
        await s.win.mouse.move(growth.x + growth.w / 2, growth.y + growth.h / 2);
        await s.win.mouse.down();
        await s.win.mouse.up();
      }
      await away();
      check(
        "click",
        !(await shown()) && !(await pinned()),
        "Clicking a box leaves it closed",
        await shown(),
      );

      const pricing = await rect("Pricing");
      if (pricing) {
        const at = { x: pricing.x + pricing.w / 2, y: pricing.y + pricing.h / 2 };
        await s.win.mouse.move(at.x, at.y);
        await s.win.mouse.down();
        for (let i = 1; i <= 8; i++) await s.win.mouse.move(at.x + i * 6, at.y + i * 25);
        await s.win.mouse.up();
      }
      await away();
      check(
        "drag",
        !(await shown()) && !(await pinned()),
        "Dragging a box leaves it closed",
        await shown(),
      );

      const risks = await rect("Risks");
      if (risks) await s.win.mouse.move(risks.x + risks.w / 2, risks.y + risks.h / 2);
      await s.win.waitForTimeout(400);
      const handle = s.win.locator(".map-handle").first();
      const hb = await handle.boundingBox();
      if (hb) {
        await s.win.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
        await s.win.mouse.down();
        for (let i = 1; i <= 6; i++) await s.win.mouse.move(hb.x + i * 10, hb.y + i * 8);
        await s.win.keyboard.press("Escape");
        await s.win.mouse.up();
        await s.win.waitForTimeout(300);
        await s.win.keyboard.press("Escape");
      }
      await away();
      check(
        "arrow",
        !!hb && !(await shown()) && !(await pinned()),
        "Starting an arrow leaves it closed",
        {
          handle: !!hb,
          shown: await shown(),
        },
      );

      // The rail still floats it on hover, and docks it on a click.
      const rail = await s.win.locator(".right-rail").boundingBox();
      if (rail) await s.win.mouse.move(rail.x + rail.width / 2, rail.y + rail.height / 2);
      await s.win.waitForTimeout(600);
      check("hover-floats", await shown(), "Hovering the rail still floats it");
      await s.win.locator(".right-rail .ribbon-button").click();
      await away();
      check("docks", (await shown()) && (await pinned()), "The rail's mark still docks it");
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "map-drop-between",
    about:
      "A box dragged between another parent's children goes there, at that place: a dashed copy in the gap, the two parting; the middle of a box still means under it",
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md":
          "# Plan\n\n## Growth\n\n### Referrals\n\n### Ads\n\nPaid ads.\n\n### SEO\n\n## Pricing\n\n### Free\n\n### Paid\n\n## Risks\n",
      },
    },
    async run(s, check) {
      const outline = (t: string) =>
        [...t.matchAll(/^(#{1,6}) (.+)$/gm)].map((m) => `${m[1] ?? ""} ${m[2] ?? ""}`);
      const drag = async (
        name: string,
        to: (r: Awaited<ReturnType<typeof sectionRects>>) => { x: number; y: number } | null,
        during?: () => Promise<void>,
      ) => {
        await s.win.mouse.move(5, 5);
        await s.win.waitForTimeout(500);
        const rects = await sectionRects(s);
        const box = rects.find((r) => r.name === name);
        const at = to(rects);
        if (!box || !at) return false;
        const from = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
        await s.win.mouse.move(from.x, from.y);
        await s.win.mouse.down();
        for (let i = 1; i <= 14; i++)
          await s.win.mouse.move(
            from.x + ((at.x - from.x) * i) / 14,
            from.y + ((at.y - from.y) * i) / 14,
          );
        await s.win.waitForTimeout(300);
        await during?.();
        await s.win.mouse.up();
        await s.win.waitForTimeout(1500);
        return true;
      };
      const centre = (r: { x: number; y: number; w: number; h: number }) => ({
        x: r.x + r.w / 2,
        y: r.y + r.h / 2,
      });

      let ghost = 0;
      let ring = -1;
      let joined = 0;
      let parted = 0;
      const gapBefore = await (async () => {
        const r = await sectionRects(s);
        const f = r.find((x) => x.name === "Free");
        const p = r.find((x) => x.name === "Paid");
        return f && p ? p.y - f.y : 0;
      })();
      const between = (r: Awaited<ReturnType<typeof sectionRects>>) => {
        const f = r.find((x) => x.name === "Free");
        const p = r.find((x) => x.name === "Paid");
        return f && p ? { x: centre(f).x, y: (centre(f).y + centre(p).y) / 2 } : null;
      };
      await drag("Ads", between, async () => {
        ghost = await s.win.locator(".map-box.ghost").count();
        ring = await s.win.locator(".map-box.drop-into").count();
        joined = await s.win.locator(".map-edges.lifted .map-edge.joining").count();
        const r = await sectionRects(s);
        const f = r.find((x) => x.name === "Free");
        const p = r.find((x) => x.name === "Paid");
        parted = f && p ? p.y - f.y : 0;
        await s.shot("between");
      });
      let t = await s.file();
      check(
        "ghost",
        ghost === 1 && joined === 1,
        "While dragging, a dashed copy shows in the gap, joined to Pricing",
        { ghost, joined },
      );
      check("no-ring", ring === 0, "…and no box is ringed: it isn't going under one", ring);
      check("parted", parted > gapBefore + 10, "Free and Paid part to make room", {
        gapBefore,
        parted,
      });
      check(
        "dropped-between",
        JSON.stringify(outline(t)) ===
          JSON.stringify([
            "# Plan",
            "## Growth",
            "### Referrals",
            "### SEO",
            "## Pricing",
            "### Free",
            "### Ads",
            "### Paid",
            "## Risks",
          ]),
        "Dropped, Ads goes between Free and Paid on the page",
        outline(t),
      );
      check("text-follows", /### Ads\n\nPaid ads\./.test(t), "…with its text", t);
      const parts = await s.win.locator(".map-box.ghost").count();
      check("ghost-gone", parts === 0, "The dashed copy goes once dropped", parts);

      await s.win.keyboard.press("Meta+z");
      await s.win.waitForTimeout(1500);
      t = await s.file();
      check(
        "undo",
        JSON.stringify(outline(t)) ===
          JSON.stringify([
            "# Plan",
            "## Growth",
            "### Referrals",
            "### Ads",
            "### SEO",
            "## Pricing",
            "### Free",
            "### Paid",
            "## Risks",
          ]),
        "One ⌘Z puts it back",
        outline(t),
      );

      // The middle of a box still means under it.
      await drag("SEO", (r) => {
        const p = r.find((x) => x.name === "Paid");
        return p ? centre(p) : null;
      });
      t = await s.file();
      check(
        "into-still",
        outline(t).join("|").includes("### Paid|#### SEO"),
        "Dropped on the middle of Paid, SEO goes under it, as before",
        outline(t),
      );
      await s.win.keyboard.press("Meta+z");
      await s.win.waitForTimeout(1500);
      check(
        "undo-into",
        !outline(await s.file()).includes("#### SEO"),
        "…and ⌘Z right after takes that back too",
        outline(await s.file()),
      );

      // Above the first child: before it.
      await drag("Referrals", (r) => {
        const f = r.find((x) => x.name === "Free");
        return f ? { x: centre(f).x, y: f.y - f.h * 0.6 } : null;
      });
      t = await s.file();
      check(
        "before-first",
        outline(t).join("|").includes("## Pricing|### Referrals|### Free"),
        "Dropped just above Free, Referrals goes first under Pricing",
        outline(t),
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "worker-threads",
    about:
      "Main has 16 of Node's worker threads, so a burst of reads or lookups doesn't leave a small read waiting",
    async run(s, check) {
      const r = await s.workerThreads();
      check(
        "parallel",
        r.size === "16" && r.eight < r.one * 1.6,
        "Eight jobs at once take about as long as one: more than 4 threads",
        { size: r.size, one: Math.round(r.one), eight: Math.round(r.eight) },
      );
    },
  },
  {
    name: "view-words-and-links",
    about:
      "The panel speaks of boxes and maps on the map, sections and pages on the page; a link opens in the view it was clicked in; Bookmarks fold",
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md": "# Plan\n\n## Pricing\n\nSee [[Rivals#Costs]].\n\n## Risks\n\nNone.\n",
        "Rivals.md": "# Rivals\n\n## Costs\n\nSee [[Plan#Pricing]].\n",
      },
    },
    async run(s, check) {
      const off = async () => {
        await s.win.mouse.move(700, 8);
        await s.win.waitForTimeout(700);
      };
      const view = async (name: RegExp) => {
        await s.win.locator('[role="radio"]', { hasText: name }).first().click();
        await s.win.waitForTimeout(1500);
      };
      const open = async (doc: string) => {
        // As a click in Files: no link, so the doc's own last view holds.
        const files = s.win.locator(".tree .tree-row", { hasText: doc }).first();
        await files.click();
        await s.win.waitForTimeout(2000);
      };
      const now = () =>
        s.win.evaluate(() => {
          const v = (
            window as unknown as {
              anurView?: {
                state: {
                  doc: { lineAt(n: number): { text: string } };
                  selection: { main: { head: number } };
                };
              };
            }
          ).anurView;
          return {
            view: document.querySelector(".map") ? "map" : "page",
            box:
              document.querySelector<HTMLElement>(".map-box.selected")?.innerText.split("\n")[0] ??
              null,
            line: v?.state.doc.lineAt(v.state.selection.main.head).text ?? null,
            said: document.querySelector<HTMLElement>("aside.right-sidebar")?.innerText ?? "",
          };
        });
      const seen = (sel: string) =>
        s.win.evaluate((q) => document.querySelector(q)?.checkVisibility() ?? false, sel);
      const linkedFrom = async () => {
        await s.click(".think-about-line button", /links? here/);
        await s.click(".think-linked-from .think-link", /./);
        await s.win.waitForTimeout(2000);
        await off();
        return now();
      };
      if (!(await seen(".tree .tree-row")))
        await s.win.locator('[aria-label="Files"]').first().click();

      // Rivals is left on the Page, then reached by a link on the map.
      await open("Rivals");
      await view(/^Page$/);
      await open("Plan");
      await view(/^Map$/);
      await s.select("Pricing");
      await off();
      await s.win.waitForTimeout(1500);
      const onMap = await now();
      await s.shot("map-words");
      check(
        "map-words",
        /1 link here/.test(onMap.said) &&
          /History/.test(onMap.said) &&
          !/this section/.test(onMap.said),
        "On the map: the grey line names 1 link here and History, and nothing says section",
        onMap.said,
      );
      const toMap = await linkedFrom();
      await s.shot("linked-on-map");
      check(
        "link-keeps-map",
        toMap.view === "map" && !!toMap.box?.startsWith("Costs"),
        "A link clicked on the map opens on the map, at its box, though that doc was left on the Page",
        toMap,
      );

      // Plan is left on the map, then reached by a link on the page.
      await view(/^Page$/);
      await s.win.waitForTimeout(1500);
      const onPage = await now();
      await s.shot("page-words");
      check(
        "page-words",
        /1 link here/.test(onPage.said) &&
          /History/.test(onPage.said) &&
          !/this box/.test(onPage.said),
        "On the page: the grey line names 1 link here and History, and nothing says box",
        onPage.said,
      );
      const toPage = await linkedFrom();
      await s.shot("linked-on-page");
      check(
        "link-keeps-page",
        toPage.view === "page" && toPage.line === "## Pricing",
        "A link clicked on the page opens on the page, at its heading, though that doc was left on the map",
        toPage,
      );

      // Preferred is the map: a doc never opened still follows the link's view.
      await view(/^Map$/);
      await open("Rivals");
      await view(/^Map$/);
      await open("Plan");
      await view(/^Page$/);
      await s.win.evaluate(() => {
        window.dispatchEvent(new CustomEvent("anur:open-path", { detail: { path: "Rivals.md" } }));
      });
      await s.win.waitForTimeout(2000);
      const plain = await now();
      check(
        "link-without-heading",
        plain.view === "page",
        "A link with no heading keeps the view too, over the doc's last one",
        plain.view,
      );
      await view(/^Map$/);
      await open("Plan");
      await view(/^Page$/);
      await open("Rivals");
      const picked = await now();
      check(
        "files-keep-last",
        picked.view === "map",
        "Picked in Files, not by a link, a doc still opens as it was left",
        picked.view,
      );

      await off();
      await s.pickInMenu(".tree .tree-row", /^Plan/, "Bookmark");
      await off();
      const shown = await seen(".bookmark-row");
      await s.click(".left-bookmarks-head", "Bookmarks");
      const folded = !(await seen(".bookmark-row"));
      await s.shot("bookmarks-folded");
      const kept = await s.win.evaluate(() => localStorage.getItem("anur.bookmarks-fold"));
      await s.click(".left-bookmarks-head", "Bookmarks");
      const back = await seen(".bookmark-row");
      await s.shot("bookmarks-open");
      check(
        "bookmarks-fold",
        shown && folded && back && kept === "closed",
        "Bookmarks fold and open as the Outline does, and stay as left",
        { shown, folded, kept, back },
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "feedback-panel-bookmarks",
    about:
      "Duy's feedback: the simpler panel, code in answers, Undo on a kept finding, Bookmarks that open in the view you're in, new docs at the top level",
    folder: {
      open: "Launch Plan.md",
      files: {
        "Launch Plan.md":
          "# Launch Plan\n\n## 2 · Proposed design (about 15 min, then get buy-in)\n\nSee [[Competitors]].\n\n## Pricing\n\nOne paid tier at a price not yet set.\n\n## Risks\n\nNone listed.\n",
        "Competitors.md":
          "# Competitors\n\nSee [[Launch Plan#2 · Proposed design (about 15 min, then get buy-in)]].\n",
        "research/bill.md": "# Hosting bill\n\nThe host costs £40 a month.\n",
      },
    },
    async run(s, check) {
      const LONG = "2 · Proposed design (about 15 min, then get buy-in)";
      const off = async () => {
        await s.win.mouse.move(700, 8);
        await s.win.waitForTimeout(700);
      };
      const view = async (name: RegExp) => {
        await s.win.locator('[role="radio"]', { hasText: name }).first().click();
        await s.win.waitForTimeout(1200);
      };
      const openDoc = async (doc: string) => {
        await s.win.evaluate((path) => {
          window.dispatchEvent(
            new CustomEvent("anur:open-path", { detail: { path, newTab: false } }),
          );
        }, doc);
        await s.win.waitForTimeout(2000);
      };
      const where = () =>
        s.win.evaluate(() => {
          const v = (
            window as unknown as {
              anurView?: {
                state: {
                  doc: { lineAt(n: number): { text: string } };
                  selection: { main: { head: number } };
                };
              };
            }
          ).anurView;
          const map = document.querySelector<HTMLElement>(".map");
          const box = map?.querySelector<HTMLElement>(".map-box.selected");
          const r = box?.getBoundingClientRect();
          const m = map?.getBoundingClientRect();
          return {
            view: map ? "map" : "page",
            box: box?.innerText.split("\n")[0] ?? null,
            inView: !!r && !!m && r.left >= m.left && r.right <= m.right && r.top >= m.top,
            line: v?.state.doc.lineAt(v.state.selection.main.head).text ?? null,
          };
        });

      const id = await s.startWith(
        LONG,
        "Read research/bill.md and propose what the host costs as a finding. Then draw that cost as a tiny box diagram in a fenced code block.",
      );
      await s.idle(300_000);
      await s.win.evaluate((t) => {
        window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread: t } }));
      }, id);
      await s.win.waitForTimeout(2000);
      await s.select(LONG);
      await off();
      const chat = await s.win.evaluate(() => {
        const q = (sel: string) =>
          document.querySelector<HTMLElement>(`aside.right-sidebar ${sel}`);
        const back = q(".think-back")?.getBoundingClientRect();
        const title = q(".think-title")?.getBoundingClientRect();
        const acts = q(".think-chat-menu")?.getBoundingClientRect();
        return {
          beside: !!acts && !!title && acts.left >= title.right && acts.top < title.bottom,
          code: !!q("pre.md-codeblock"),
          raw: q(".think-chat")?.innerText.includes("```") ?? false,
          backBeside: !!back && !!title && back.right <= title.left + 8 && back.top < title.bottom,
          titleWidth: Math.round(title?.width ?? 0),
        };
      });
      await s.shot("thread");
      check(
        "code-block",
        chat.code && !chat.raw,
        "Code in an answer is a code block, no raw fences",
        chat,
      );
      check(
        "long-name-head",
        chat.backBeside && chat.beside && chat.titleWidth >= 60,
        "On a long-named box the header is one line: the way back, a readable title, its menu",
        chat,
      );

      const card = "aside.right-sidebar .think-finding";
      await s.click(`${card}.proposed button`, /^Keep$/);
      await off();
      const kept = await s.win.evaluate(
        () => document.querySelector<HTMLElement>(".think-finding.kept")?.innerText ?? "",
      );
      await s.shot("kept");
      check(
        "kept",
        /new threads follow it/.test(kept) && /Undo/.test(kept),
        "A kept finding says what keeping does, with Undo",
        kept,
      );

      await s.win.locator("aside.right-sidebar .think-back").click();
      await s.win.waitForTimeout(2000);
      await off();
      const panel = await s.win.evaluate(() => {
        const p = document.querySelector<HTMLElement>("aside.right-sidebar");
        const first = p?.querySelector(".think-about-line");
        const threads = p?.querySelector(".think-groups");
        const said = p?.innerText ?? "";
        return {
          decidedFirst:
            !!first &&
            !!threads &&
            !!(first.compareDocumentPosition(threads) & Node.DOCUMENT_POSITION_FOLLOWING),
          said,
        };
      });
      await s.shot("panel");
      check(
        "decided-first",
        panel.decidedFirst,
        "What agents follow is named first, on the grey line above the chats",
        panel,
      );
      check(
        "panel-names",
        !/Context and history|^Links$|Inputs \(/m.test(panel.said) &&
          /History/.test(panel.said) &&
          /1 link here/.test(panel.said),
        "No wrapper or Links list; History and who links here are on the grey line",
        panel.said,
      );
      // What agents follow is behind its word on the grey line.
      await s.click("aside.right-sidebar .think-about-line button", /decisions?$/);
      const follows = s.win.locator("aside.right-sidebar .think-follows");
      const before = await follows.count();
      if (before > 0) await s.click("aside.right-sidebar .think-follows-undo", /^Undo$/);
      // Long enough for the list to be read again: it must not come back.
      await s.win.waitForTimeout(2000);
      const left = await follows.count();
      check("undo", before === 1 && left === 0, "Undo takes it out of what agents follow", {
        before,
        left,
      });

      const filesOpen = await s.win.evaluate(() => {
        const a = document.querySelector<HTMLElement>("aside.left-sidebar");
        return !!a && !a.hidden && a.getBoundingClientRect().width > 100;
      });
      if (!filesOpen) await s.win.locator('[aria-label="Files"]').first().click();
      await off();
      const boxMenu = await s.pickInMenu(".map-box", /^Pricing/, "Bookmark this box");
      await off();
      const docMenu = await s.pickInMenu(".tree .tree-row", /^Competitors/, "Bookmark");
      await off();
      const marks = await s.win.evaluate(() => {
        const textAt = (el: Element | undefined) =>
          el ? el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft) : -1;
        const rows = [...document.querySelectorAll<HTMLElement>(".bookmark-row")];
        const doc = [...document.querySelectorAll<HTMLElement>(".tree .tree-row")].find((e) =>
          e.innerText.startsWith("Competitors"),
        );
        return {
          names: rows.map((r) => r.innerText.trim()),
          row: textAt(rows[0]),
          file: textAt(doc),
        };
      });
      await s.shot("bookmarks");
      check(
        "bookmarked",
        marks.names.join("|") === "Launch Plan › Pricing|Competitors",
        "A box and a doc are bookmarked from their right-click menus",
        { marks, boxMenu, docMenu },
      );
      check(
        "aligned",
        Math.abs(marks.row - marks.file) < 1,
        "Bookmarks line up with the files",
        marks,
      );

      // Launch Plan was left on the Page; its bookmark clicked on a map opens on the map.
      await view(/^Page$/);
      await openDoc("Competitors.md");
      await view(/^Map$/);
      await s.click(".bookmark-row", "Pricing");
      await off();
      const onMap = await where();
      await s.shot("opened-on-map");
      check(
        "opens-on-map",
        onMap.view === "map" && !!onMap.box?.startsWith("Pricing") && onMap.inView,
        "Clicked on a map, it opens the box on the map, though the doc was left on the Page",
        onMap,
      );

      // And the other way round.
      await openDoc("Competitors.md");
      await view(/^Page$/);
      await s.click(".bookmark-row", "Pricing");
      const onPage = await where();
      await s.shot("opened-on-page");
      check(
        "opens-on-page",
        onPage.view === "page" && onPage.line === "## Pricing",
        "Clicked on a page, it opens the box on the Page, though the doc was left on the map",
        onPage,
      );
      await s.click(".bookmark-row", "Competitors");
      const docOnPage = await where();
      check(
        "doc-keeps-view",
        docOnPage.view === "page",
        "A doc's bookmark keeps the view too",
        docOnPage,
      );

      await openDoc("Launch Plan.md");
      await view(/^Map$/);
      await off();
      await s.win.evaluate(() => {
        const box = [...document.querySelectorAll<HTMLElement>(".map-box")].find((b) =>
          b.innerText.startsWith("Pricing"),
        );
        box?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      });
      await s.win.waitForTimeout(600);
      const name = s.win.locator("input.map-rename");
      await name.fill("Price");
      await name.press("Enter");
      await s.win.waitForTimeout(3500);
      const renamed = await s.win.evaluate(
        () => document.querySelector<HTMLElement>(".bookmark-row")?.innerText.trim() ?? "",
      );
      check(
        "follows-rename",
        renamed === "Launch Plan › Price",
        "A renamed box keeps its bookmark, by its new name",
        renamed,
      );
      await off();
      const again = await s.pickInMenu(".map-box", /^Price/, "Remove bookmark");
      const count = await s.win.locator(".bookmark-row").count();
      check("removed", count === 1, "Right-click again removes it", { count, again });

      await s.click(".tree .tree-row", "research");
      await s.win.locator('button[aria-label="New doc"]').first().click();
      await s.win.waitForTimeout(2000);
      const top = await readdir(s.space);
      check(
        "new-doc-top",
        top.includes("Untitled.md"),
        "A new doc lands at the top level, whatever is picked",
        top,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "session-logs",
    about: "After launch, a slow click and main held up show in Anur's log as [slow] lines",
    folder: { open: "Plan.md", files: { "Plan.md": "# Plan\n\n## Growth\n" } },
    async run(s, check) {
      // Past launch, whose own lines are finer.
      await s.win.waitForTimeout(185_000);
      await s.win.evaluate(() => {
        const b = document.createElement("button");
        b.textContent = "Slow button";
        b.setAttribute("aria-label", "Slow button");
        b.style.cssText = "position:fixed;left:10px;bottom:60px;z-index:99";
        b.onclick = () => {
          const end = performance.now() + 800;
          while (performance.now() < end) {
            // Busy on purpose.
          }
        };
        document.body.appendChild(b);
      });
      await s.win.locator("button", { hasText: "Slow button" }).click();
      await s.win.waitForTimeout(1500);
      await s.blockMain();
      await s.win.waitForTimeout(2500);
      const log = (await s.log()).split("\n").filter((l) => l.includes("[slow]"));
      check(
        "slow-click",
        log.some((l) => /click on "Slow button".* took \d+ ms/.test(l)),
        "A slow click is logged, naming what was clicked",
        log,
      );
      check(
        "main-held",
        log.some((l) => /main held up \d+ ms/.test(l)),
        "Main held up is logged",
        log,
      );
    },
  },
];
