/** The doc a new, empty space opens on, as Obsidian's Welcome: each box says what to try on it. */

export const WELCOME_DOC = "Welcome.md";
export const WELCOME_DRAWING = "Welcome.excalidraw.md";

const DRAW_IT = `## Draw it

![[${WELCOME_DRAWING}]]

Type \`/draw\` on a page to start a drawing of your own. It's an Excalidraw file, so Obsidian opens it too.

`;

/** The welcome doc's text; `drawing: false` where drawings can't be kept. */
export function welcomeText({ drawing }: { drawing: boolean }): string {
  return `# Welcome to your space

Every heading in a doc is a box on its map. This doc is plain Markdown in this folder, so Obsidian, Git and your editor open it too.

## Where to go?

Type \`/deeper\` on this box. Ideas come back faint around it: keep the ones you like, drop the rest.

## Write a project brief

Type \`/plan\` on this box. Your agent writes the steps under it, and each waits for your go. Run them with Execute.

### Outline the goal ✅

### Draft the scope ◐ ⏫

### Get feedback from the team ◌

### Share the final brief ◌ 🔽

${drawing ? DRAW_IT : ""}## Bring a chat in

In your agent, type \`/anur map\`, and the chat becomes a map here.

## Done with it?

Delete this doc. Nothing else needs it.
`;
}

type Shape = {
  id: string;
  type: "rectangle" | "ellipse" | "diamond";
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  fill: string;
  hatch?: boolean;
  label: string;
};

/** The brief's flow, Idea → Draft → Review → Share, with changes looping back to Draft. */
const SHAPES: Shape[] = [
  {
    id: "idea",
    type: "ellipse",
    x: 0,
    y: 10,
    w: 120,
    h: 80,
    stroke: "#f08c00",
    fill: "#ffec99",
    label: "Idea",
  },
  {
    id: "draft",
    type: "rectangle",
    x: 180,
    y: 15,
    w: 130,
    h: 70,
    stroke: "#1971c2",
    fill: "#a5d8ff",
    hatch: true,
    label: "Draft",
  },
  {
    id: "review",
    type: "diamond",
    x: 370,
    y: 0,
    w: 140,
    h: 100,
    stroke: "#e8590c",
    fill: "#ffd8a8",
    label: "Review",
  },
  {
    id: "share",
    type: "rectangle",
    x: 570,
    y: 15,
    w: 130,
    h: 70,
    stroke: "#2f9e44",
    fill: "#b2f2bb",
    label: "Share",
  },
];

/** The welcome drawing's Excalidraw scene, as JSON. */
export function welcomeScene(): string {
  let n = 0;
  const base = (id: string, type: string, x: number, y: number, w: number, h: number) => ({
    id,
    type,
    x,
    y,
    width: w,
    height: h,
    angle: 0,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 1,
    opacity: 100,
    groupIds: [] as string[],
    frameId: null,
    roundness: type === "rectangle" ? { type: 3 } : type === "text" ? null : { type: 2 },
    seed: 2000 + ++n * 41,
    version: 1,
    versionNonce: n,
    isDeleted: false,
    boundElements: [] as { type: string; id: string }[],
    updated: 1,
    link: null,
    locked: false,
  });
  const text = (id: string, s: string, x: number, y: number, size: number, more: object) => ({
    ...base(id, "text", x, y, s.length * size * 0.55, size * 1.25),
    text: s,
    originalText: s,
    fontSize: size,
    fontFamily: 5,
    lineHeight: 1.25,
    autoResize: true,
    ...more,
  });
  const byId = new Map<string, ReturnType<typeof base>>();
  const elements: object[] = [];
  for (const s of SHAPES) {
    const shape = {
      ...base(s.id, s.type, s.x, s.y, s.w, s.h),
      strokeColor: s.stroke,
      backgroundColor: s.fill,
      fillStyle: s.hatch ? "hachure" : "solid",
    };
    byId.set(s.id, shape);
    const tw = s.label.length * 20 * 0.55;
    const label = text(`t-${s.id}`, s.label, s.x + (s.w - tw) / 2, s.y + (s.h - 25) / 2, 20, {
      textAlign: "center",
      verticalAlign: "middle",
      containerId: s.id,
    });
    shape.boundElements.push({ type: "text", id: label.id });
    elements.push(shape, label);
  }
  const arrow = (id: string, from: string, to: string, pts: [number, number][], more = {}) => {
    const [x0, y0] = pts[0] ?? [0, 0];
    const rel = pts.map(([x, y]) => [x - x0, y - y0]);
    const xs = rel.map((p) => p[0] ?? 0);
    const ys = rel.map((p) => p[1] ?? 0);
    for (const end of [from, to]) byId.get(end)?.boundElements.push({ type: "arrow", id });
    elements.push({
      ...base(
        id,
        "arrow",
        x0,
        y0,
        Math.max(...xs) - Math.min(...xs),
        Math.max(...ys) - Math.min(...ys),
      ),
      strokeColor: "#495057",
      points: rel,
      startBinding: { elementId: from, focus: 0, gap: 8 },
      endBinding: { elementId: to, focus: 0, gap: 8 },
      startArrowhead: null,
      endArrowhead: "arrow",
      lastCommittedPoint: null,
      ...more,
    });
  };
  arrow("a1", "idea", "draft", [
    [128, 50],
    [172, 50],
  ]);
  arrow("a2", "draft", "review", [
    [318, 50],
    [362, 50],
  ]);
  arrow("a3", "review", "share", [
    [518, 50],
    [562, 50],
  ]);
  arrow(
    "loop",
    "review",
    "draft",
    [
      [440, 108],
      [345, 150],
      [245, 93],
    ],
    {
      strokeColor: "#e03131",
      strokeStyle: "dashed",
    },
  );
  elements.push(
    text("t-loop", "changes", 290, 152, 18, {
      strokeColor: "#e03131",
      textAlign: "left",
      verticalAlign: "top",
      containerId: null,
      angle: -0.05,
    }),
  );
  return JSON.stringify({
    type: "excalidraw",
    version: 2,
    source: "anur",
    elements,
    appState: { viewBackgroundColor: "#ffffff" },
    files: {},
  });
}
