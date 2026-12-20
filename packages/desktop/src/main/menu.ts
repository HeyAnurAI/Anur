import { Menu, app, shell, type MenuItemConstructorOptions } from "electron";
import { REPO_URL } from "../shared/github.ts";
import { INSERT_ITEMS, type InsertId } from "../shared/insert-items.ts";

type MapKey =
  "map-add-under" | "map-add-below" | "map-rename" | "map-delete" | "map-focus" | "map-focus-up";

/**
 * The map's keys, listed in Help rather than drawn on the map. The map handles
 * the keys itself, so they are shown, not registered; a click does the same.
 */
const MAP_KEYS: readonly { id: MapKey; label: string; accelerator: string }[] = [
  { id: "map-add-under", label: "Add Under", accelerator: "Tab" },
  { id: "map-add-below", label: "Add Below", accelerator: "Enter" },
  { id: "map-rename", label: "Rename", accelerator: "CmdOrCtrl+Enter" },
  { id: "map-delete", label: "Delete", accelerator: "Backspace" },
  { id: "map-focus", label: "Focus on This Branch", accelerator: "Alt+CmdOrCtrl+Down" },
  { id: "map-focus-up", label: "Up One Level", accelerator: "Alt+CmdOrCtrl+Up" },
];

/**
 * The application menu. Electron's own Edit roles are kept so copy, paste
 * and undo keep working in every text field.
 */
export function buildMenu(actions: {
  openFolder: () => void;
  newFolder: () => void;
  checkUpdates: () => void;
  newWindow: () => void;
  insert: (id: InsertId) => void;
  command: (
    c:
      | "tab-new"
      | "tab-close"
      | "tab-reopen"
      | "back"
      | "forward"
      | "tab-next"
      | "tab-prev"
      | "updates"
      | "print"
      | "report-bug"
      | MapKey,
  ) => void;
  /** The spaces opened lately, the latest first, for Open Recent. */
  recent: readonly { label: string; path: string }[];
  openRecent: (path: string) => void;
  isDev: boolean;
}): Menu {
  const mac = process.platform === "darwin";
  const template: MenuItemConstructorOptions[] = [
    // The app menu as macOS draws it, with Check for Updates under About.
    ...(mac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" as const },
              { label: "Check for Updates…", click: actions.checkUpdates },
              { type: "separator" as const },
              { role: "services" as const },
              { type: "separator" as const },
              { role: "hide" as const },
              { role: "hideOthers" as const },
              { role: "unhide" as const },
              { type: "separator" as const },
              { role: "quit" as const },
            ],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [
        {
          id: "tab-new",
          label: "New Tab",
          accelerator: "CmdOrCtrl+T",
          click: () => {
            actions.command("tab-new");
          },
        },
        { label: "New Window", accelerator: "CmdOrCtrl+Shift+N", click: actions.newWindow },
        { label: "New Folder…", click: actions.newFolder },
        { label: "Open Folder…", accelerator: "CmdOrCtrl+O", click: actions.openFolder },
        {
          label: "Open Recent",
          enabled: actions.recent.length > 0,
          submenu: actions.recent.map((r) => ({
            label: r.label,
            click: () => {
              actions.openRecent(r.path);
            },
          })),
        },
        { type: "separator" },
        {
          id: "tab-close",
          label: "Close Tab",
          accelerator: "CmdOrCtrl+W",
          click: () => {
            actions.command("tab-close");
          },
        },
        {
          id: "tab-reopen",
          label: "Reopen Closed Tab",
          accelerator: "CmdOrCtrl+Shift+T",
          click: () => {
            actions.command("tab-reopen");
          },
        },
        mac
          ? { role: "close", label: "Close Window", accelerator: "CmdOrCtrl+Shift+W" }
          : { role: "quit" },
        { type: "separator" },
        {
          label: "Print…",
          accelerator: "CmdOrCtrl+P",
          click: () => {
            actions.command("print");
          },
        },
      ],
    },
    { role: "editMenu" },
    {
      // Each block with its "/" command beneath it and its shortcut beside it.
      // The page handles the shortcuts itself, so they are shown, not registered.
      label: "Insert",
      submenu: INSERT_ITEMS.map((item) => ({
        id: `insert-${item.id}`,
        label: item.label,
        sublabel: item.slash,
        ...("accelerator" in item
          ? { accelerator: item.accelerator, registerAccelerator: false }
          : {}),
        click: () => {
          actions.insert(item.id);
        },
      })),
    },
    {
      label: "View",
      submenu: [
        ...(actions.isDev
          ? [
              { role: "reload" as const },
              { role: "toggleDevTools" as const },
              { type: "separator" as const },
            ]
          : []),
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Go",
      submenu: [
        // ⌘[ and ⌘], as in Chrome, Safari and Finder; ⌘⌥← and ⌘⌥→ still work, unlisted.
        {
          id: "go-back",
          label: "Back",
          accelerator: "CmdOrCtrl+[",
          click: () => {
            actions.command("back");
          },
        },
        {
          id: "go-forward",
          label: "Forward",
          accelerator: "CmdOrCtrl+]",
          click: () => {
            actions.command("forward");
          },
        },
        {
          label: "Back",
          accelerator: "CmdOrCtrl+Alt+Left",
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: () => {
            actions.command("back");
          },
        },
        {
          label: "Forward",
          accelerator: "CmdOrCtrl+Alt+Right",
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: () => {
            actions.command("forward");
          },
        },
        { type: "separator" },
        {
          id: "tab-next",
          label: "Next Tab",
          accelerator: "Ctrl+Tab",
          click: () => {
            actions.command("tab-next");
          },
        },
        {
          id: "tab-prev",
          label: "Previous Tab",
          accelerator: "Ctrl+Shift+Tab",
          click: () => {
            actions.command("tab-prev");
          },
        },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        {
          label: "Map Shortcuts",
          submenu: [
            ...MAP_KEYS.map((k) => ({
              label: k.label,
              accelerator: k.accelerator,
              registerAccelerator: false,
              click: () => {
                actions.command(k.id);
              },
            })),
            { type: "separator" as const },
            // Not a key a menu can show: what it does, beside what does it.
            { label: "Move Between Boxes", sublabel: "Arrow keys", enabled: false },
          ],
        },
        { type: "separator" },
        {
          label: "Anur on GitHub",
          click: () => {
            void shell.openExternal(REPO_URL);
          },
        },
        {
          label: "Report a Bug…",
          accelerator: "Alt+CmdOrCtrl+B",
          click: () => {
            actions.command("report-bug");
          },
        },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}
