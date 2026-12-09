/**
 * The new tab's backdrop: a map at work, drawn with the map's own boxes, marks,
 * tools and spinner, faded back behind the box. Sections, ideas waiting to be
 * kept, and tasks waiting, running and done in the apps they run in.
 */
import type { CSSProperties } from "react";
import type { SectionStatus } from "@anur/core";
import { tintStyle } from "../layout/box-tint.ts";
import { StatusIcon } from "../layout/marks.tsx";
import { ServiceIcon, taskService } from "../icons/services/index.tsx";

type Box = {
  /** Its parent's edge, where its line starts. */
  from: [number, number];
  /** The box's centre, and its width. */
  x: number;
  y: number;
  w: number;
  c: "blue" | "green" | "yellow" | "purple" | "orange";
  name: string;
  /** A task's state; none for a section. */
  status?: SectionStatus;
  /** A running task: the map's spinner. */
  running?: boolean;
  /** An idea a chat proposed, not kept yet. */
  idea?: boolean;
  /** Its bar of actions, shown as when it is picked. */
  acts?: "keep" | "execute";
};

const BOXES: Box[] = [
  { from: [680, 350], x: 850, y: 150, w: 120, c: "blue", name: "Channels" },
  {
    from: [910, 150],
    x: 1065,
    y: 80,
    w: 230,
    c: "blue",
    name: "Email the waitlist",
    status: "in_progress",
    running: true,
  },
  {
    from: [910, 150],
    x: 1065,
    y: 140,
    w: 230,
    c: "blue",
    name: "File launch tickets in Jira",
    status: "done",
  },
  {
    from: [910, 150],
    x: 1065,
    y: 200,
    w: 230,
    c: "blue",
    name: "Post in Slack",
    status: "pending",
  },
  { from: [680, 350], x: 925, y: 360, w: 120, c: "green", name: "Message" },
  {
    from: [985, 360],
    x: 1090,
    y: 340,
    w: 150,
    c: "green",
    name: "Ship weekly",
    idea: true,
    acts: "keep",
  },
  { from: [985, 360], x: 1090, y: 400, w: 150, c: "green", name: "One-line pitch", idea: true },
  { from: [680, 350], x: 850, y: 560, w: 110, c: "yellow", name: "Budget" },
  {
    from: [905, 560],
    x: 1065,
    y: 515,
    w: 230,
    c: "yellow",
    name: "Book the venue on Calendar",
    status: "done",
  },
  {
    from: [905, 560],
    x: 1065,
    y: 615,
    w: 230,
    c: "yellow",
    name: "Pay the deposit",
    status: "pending",
    acts: "execute",
  },
  { from: [520, 350], x: 340, y: 210, w: 120, c: "purple", name: "Audience" },
  { from: [280, 210], x: 150, y: 175, w: 150, c: "purple", name: "Early adopters" },
  { from: [280, 210], x: 160, y: 240, w: 130, c: "purple", name: "Agencies", idea: true },
  { from: [520, 350], x: 340, y: 500, w: 100, c: "orange", name: "Risks" },
  {
    from: [290, 500],
    x: 140,
    y: 470,
    w: 230,
    c: "orange",
    name: "Check the pricing page",
    status: "in_progress",
    running: true,
  },
  { from: [290, 500], x: 150, y: 530, w: 170, c: "orange", name: "Legal review", status: "done" },
];

/** Its place on the backdrop, as the map sets a box's. */
const at = (b: { x: number; y: number; w: number }): CSSProperties => ({
  position: "absolute",
  left: b.x - b.w / 2,
  top: b.y,
  width: b.w,
  transform: "translateY(-50%)",
});

export function NewTabBackdrop() {
  return (
    // A map of its own, in the pills it draws by default, so its boxes look as they do there.
    <div className="map new-tab-backdrop" data-shape="pills" aria-hidden="true" inert>
      <div className="new-tab-backdrop-stage">
        <svg className="new-tab-backdrop-lines" viewBox="0 0 1200 700" width="1200" height="700">
          {BOXES.map((b) => {
            const left = b.x < b.from[0];
            const x2 = left ? b.x + b.w / 2 : b.x - b.w / 2;
            const [x1, y1] = b.from;
            const mx = (x1 + x2) / 2;
            return (
              <path
                key={b.name}
                d={`M${String(x1)} ${String(y1)} C${String(mx)} ${String(y1)} ${String(mx)} ${String(b.y)} ${String(x2)} ${String(b.y)}`}
                fill="none"
                stroke={`var(--tint-${b.c}-line)`}
                strokeWidth="2"
                strokeDasharray={b.idea ? "5 5" : undefined}
              />
            );
          })}
        </svg>
        <div className="map-box title pill" style={at({ x: 600, y: 350, w: 160 })}>
          <div className="map-box-head">
            <span className="map-box-name">Launch plan</span>
          </div>
        </div>
        {BOXES.map((b) => {
          const tool = b.status ? taskService(b.name) : null;
          if (b.idea)
            return (
              <div
                key={b.name}
                className={`map-option pill${b.x < 600 ? " left" : ""}${b.acts ? " selected" : ""}`}
                style={{ ...at(b), ...(tintStyle(b.c) as CSSProperties) }}
              >
                {b.acts ? (
                  <div className="map-acts new-tab-backdrop-tools">
                    <span className="map-act primary">Keep</span>
                    <span className="map-act">Drop</span>
                  </div>
                ) : null}
                <div className="map-box-head">
                  <span className="map-box-name">{b.name}</span>
                </div>
              </div>
            );
          return (
            <div
              key={b.name}
              className={`map-box pill has-branch tinted${b.x < 600 ? " left" : ""}${b.status ? ` status-${b.status}` : ""}${b.status === "done" ? " is-done" : ""}${b.acts ? " has-tools tools-on" : ""}`}
              style={{ ...at(b), ...(tintStyle(b.c) as CSSProperties) }}
            >
              <div className="map-box-head">
                {b.status ? (
                  <span className="map-mark status">
                    <StatusIcon status={b.status} />
                  </span>
                ) : null}
                <span className="map-box-name">{b.name}</span>
                {b.running ? <span className="map-option-spin" role="status" /> : null}
                {tool ? (
                  <span className="map-task-tool">
                    <ServiceIcon service={tool} />
                  </span>
                ) : null}
              </div>
              {b.acts ? (
                <div className="map-box-tools new-tab-backdrop-tools">
                  <span className="map-act primary">Execute</span>
                  <span className="map-act">Done</span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
