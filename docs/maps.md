# Maps

What Anur's maps draw, what each mark means, and what they deliberately leave out. Read this before changing `MapView.tsx`, `SystemMap.tsx` or their layouts. A map change keeps to these rules, and a rule changes only with a dated entry here and its why.

## The rule

A map shows three kinds of thing, one shape and one meaning each (Mock 11).

```
Section   solid box            in the doc
Choice    dashed rounded card  not in the doc yet
Work      capsule in a lane    an action under its section
Thread    italic text on a line, or 💬 N on a box
```

- Dashes mean a choice, and only a choice: never an outside service, a link or a muted box.
- Colour carries state only on work (needs you, running, done, failed). A section is just its name.
- Anything else stays off the map, in the thread panel or the page. The map is read at a glance; every extra mark costs that.

## The doc map (`renderer/src/regions/MapView.tsx`; its boxes from `layout/map-boxes.ts`)

| Piece                     | What it is                                                                                                                       | Click                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Title and sections        | The doc's headings, as a mind map branching from the title; past the sixth level, the bullets under a level-six heading          | Selects it; Think shows its threads                            |
| Choice card               | An option or proposed edit from a thread, not used yet; filled in once explored                                                  | Opens its thread at that card                                  |
| "N not picked"            | The options passed over once one was used, folded; opening it keeps the view still                                               | Opens or folds them                                            |
| Lane under a section      | The section's work: one capsule each for what's running, waiting or failed; planned and done fold into "▶ N planned", "✓ N done" | A capsule opens its thread at its card; Run, Stop, Approve act |
| Service mark on a capsule | Where the work acts (Gmail, Linear, GitHub), from its steps, or for planned work from its title                                  | —                                                              |
| Linear number on a box    | The Linear issue the box is linked to (its mark and number, such as PIC-128), after the name; its status is the issue's          | Opens the issue's card: Open in Linear, Unlink                 |
| Thread label              | Italic text on the line to a thread's choices; a choice's own name when a thread asks two                                        | Opens the thread                                               |
| 💬 N on a box             | Threads on that section with no choices or work                                                                                  | Opens the first                                                |
| → N on a box              | Links from that section to other docs                                                                                            | Lists them                                                     |
| A box from another doc    | A section another doc links to, drawn with its doc's name                                                                        | Opens that doc                                                 |

- Each choice hangs off the subsection of its name when the doc has one, else under a label of its name.
- A choice raised by a running action hangs under its own label, never loose round the section.
- Fit frames the sections and the choices waiting at the top level, never below 60% (`FIT_MIN`), centred on what it frames (30.27). Opening a map centres on the title at 75% or more (`READABLE`), once its threads and proposals are in, so nothing shifts it after. A map returned to, from another tab or the Page, is where it was left: zoom, pan, folds and sides (2026-11-22; it used to frame itself again on each return, and shift as its options loaded).
- The canvas carries Fit, Tidy and zoom (30.44). Legend, Sketch and Draw live in the doc's ⋯ menu while the map shows; the map's keys are listed in Help ▸ Map Shortcuts, and in a strip at the map's top left, always in full: Tab, Enter, ⌘S for status, ⌘A for owner and ⌘-click for a box's chats (⋯ → Show Shortcuts turns the strip off, beside Show Legend; on by default). A legend turned on shows each mark with its name. A section that links to other docs always shows its count, a muted ↗ 1 with no chip around it, beside its name; a click lists the links, and a link opens its doc in a new tab, the map staying as it was.
- A new box appears from Tab, Enter, or dragging a box's handle onto empty space. A double-click on empty space adds nothing (2026-11-25, Duy: its name field opened far from any box, and the box then went under whichever was nearest).
- A section's box, clicked without a drag, shows Execute and Fact-check in a bar centred above it, `10px` clear of its top edge. Hover shows nothing; the bar goes at a click on empty map or another box, at Escape, while the box is named or dragged, when another section is picked, and once one of its buttons is pressed. Not on a doc Anur can't write to, nor on the whole space's map (2026-11-24).
- `/` typed while naming a box opens a list under the box with Execute and Fact-check, the first picked: the arrows move through it, Enter, Tab or a click finishes one, Escape closes the list alone, and `/execute` or `/fact-check` typed in full needs no pick (`layout/name-command.ts`). Either way the command leaves the name and shows as a pill beside it. Enter or Tab then names the box and runs it, as its chat's Execute or Fact-check does, adding no next box; Backspace at the name's end, or a click on the pill, takes it off. Not on the title, whose name is the file's, nor where a box's chat has neither (2026-11-24).
- Dragging a section near another moves it in the doc, as Living Map's mind map does it (`layout/map-landing.ts`): the dragged box moves live with all under it and its lines; near another box, that box gets a thin blue ring and a dashed blue place shows where it lands. Let go in clear space and it stays where it was dropped, the doc unchanged (a place, as before 2026-11-24); let go on or against a box it's already under, or overlapping any box, and it goes back where it was. Escape puts it back; ⌘Z takes either back.
- A drag on empty map draws a selection box, and every section it touches is picked with the others, as on Living Map (`layout/map-group.ts`); never the title, a chat or a choice. Dragging one of them moves them all to the one landing, in the page's order, each with all under it; Backspace takes them all; either is one step for ⌘Z. A click on empty map, a click on a box, or Escape lets go of them. The map itself moves with the trackpad, with a drag on the title, with a drag while Space is held, or with a drag of the right button from anywhere on it, a box included; the right button let go without a drag opens the menu of what was under it; while the right button is held the pointer is a closed hand, over a box or its + too.
- After a delete, the box beside the deleted one is picked: the next below it, else the one above, else the box it was under (`pickAfter` in `layout/map-group.ts`). So Backspace again and again works down a list, as deleting lines in a doc does. The map holds still through the person's own delete, undo and redo: the boxes beside the change close up or open out, and nothing else moves.
- Undo and redo sit in the middle under the map, as on Living Map: the two arrows alone, their keys said on hover.
- ⌘Z on the map and on the page take back the same last step: typed text, a box's rename or move, a status or owner, in the order they were done (one history, `docs/patterns.md`).
- A heading's status is one of the statuses Linear and most trackers use: Pending, In progress and Done, then Blocked and Cancelled under a line; keys 1 to 5 while the list is open, ⌘S opens it, ⌘. marks Done; ⌘A opens the owner list. Both work while a name is being typed too: the name is kept and the list opens. Claude and the marks file use `pending`, `in_progress`, `done`, `blocked` and `cancelled`; `quarter` and `three_quarters`, set while status was progress in steps, are read as `in_progress` (`mergeMarks` in core), so the map, Claude and anything reading `.anur` see the five. A heading's priority (One thing, High, Medium, Low) is set from Priority… in its menu and shows as a flag in its colour; a heading's marks all sit left of its name, owner, then status, then priority, as EdrawMind sets them, and a click on one opens its list, kept with status and owner in `.anur/docs/<doc>/marks/`.
- On the map, the right-hand panel has two tabs while Settings → Appearance → Style tab is on (it is unless turned off): Claude (the box's text, its chats and the composer) and Style, as Living Map's Design panel, with the box's person, status and priority, for the picked box or every box picked together as one step for ⌘Z. A choice they all share shows pressed and a click on it takes it off. Person is the owner, with Add someone by name and an icon as the owner picker has it (`regions/StylePanel.tsx`). The same marks stay in the box's menu either way. Beside the page there are no tabs.
- An agent in the person's own terminal sets the same three marks with `anur_set_mark`, every box it's marking in one call, and a map it makes with `anur_create_doc` can arrive with them already on its boxes; `anur_outline` lists them. Someone it names who isn't in the folder is added by that name, with the icon Anur gives. Agents in Anur's own threads don't set marks; an Execute sets its own box's status.
- Zoom, on the doc map and the system map (`layout/map-zoom.ts`): a pinch follows the fingers; ⌘ with a mouse wheel goes one step of ten points a notch, however fast the wheel is spun, as on EdrawMind; a trackpad sliding with ⌘ held gets a share of a step. Always around the pointer, between 20% and 250%.
- Settings → Appearance → Map background picks Dots (the default) or None, for the doc map and the system map alike; kept on this Mac (`regions/map-background-pref.ts`).
- The dots are part of the map: they move as it is panned and grow as it is zoomed, on the doc map and the system map (`layout/map-dots.ts`).
- A branch's fold circle always shows: − while open, and filled with a count when folded: how many sit right under it, not all below those. It sits on its box's own line, nearest the box, with the box's + just past it; the lines to what is under it run level past both and part there, however far up or down they go (`sideways` in `layout/map-lines.ts`).
- Resting the pointer on a box for 0.7 seconds (`HOVER_MS`) opens its text in a card beside the box, on the Mac and the web; a click opens nothing, closes a card hovering opened, and none opens until the pointer moves to another box, as on a choice or a step; it goes when the pointer leaves. ⌘-click a box to open its chats in the right panel (the card where there's no panel). ⌘I or Description in the box's menu opens the card to stay, until Escape or a click elsewhere. The right panel shows the picked box's name, marks and chats, not its text, which is in the card and on the page.
- Nothing on the map covers anything else (`layout/map-room.ts`). When choices or work arrive on a section, the sections in their way slide apart just enough, with their own cards, in a short glide; the one that got them stays put. When cards go (a Use, a fold), nothing moves and the gap stays until Tidy.
- The map holds still under the pointer (30.40): while the pointer is on the map, nothing refits, zooms or pans it; when the layout shifts, as when an edit lands, the selected box keeps its place on screen and the map moves around it. With the pointer elsewhere, a map the person hasn't moved refits to show new boxes, as before.

## What the doc map leaves out

- **Links within the doc.** A `[[#Heading]]` in a section's text is not drawn as an arrow, and dragging a handle onto another box no longer writes one. Removed 2026-11-19: the arrows ran across the mind map, ended short of their boxes, and their labels ("section 1") said nothing. The link still works on the page; the map shows structure, choices and work.
- Another thread's chat, history or decisions. Decisions show as counts in the panel, not on the map.

## The system map (`renderer/src/regions/SystemMap.tsx`, `layout/system-map.ts`)

| Piece             | What it is                                                                     |
| ----------------- | ------------------------------------------------------------------------------ |
| Repo, group, part | Solid boxes from the code; a repo opens in place to its parts                  |
| Resource          | A table, queue or bucket a part uses, with its icon                            |
| Outside service   | Grey and solid, never dashed                                                   |
| Line              | Calls or links found in the code, labelled "N calls"; a guessed one is lighter |
| N decided         | Decisions on that box or line; amber when two disagree                         |

- By default the system map shows only what's true: the code and its decisions. Choices, threads and work belong to a task or project. They live in the panel, and a Work lens to show them on the map is designed (App 6, "Workflow" frames) but not built.
- The three kinds on the system map are on the branch `task/system-map-three-kinds`, not merged, pending that lens.

## How to check a change

- `pnpm check`, then package Anur Dev and open a real map: `anur-scenarios/churn-winback` has every kind of piece; `webhook-retries` has choices raised by an action.
- Click each kind of piece in the table above and check it does what its row says.
- A map change that adds a mark adds its row here, or it doesn't ship.

## History

- 2026-11-24: an agent marks many boxes in one call, sets priority, and can make a map that arrives marked. Duy, asking how an agent adds the Style tab's icons and people: `anur_set_mark` took one box a call, so 20 boxes were 20 calls, and priority couldn't be set or read back. As Living Map takes everything for one request in one call.
- 2026-11-24: a heading's marks all moved left of its name (owner, status, priority). Duy, beside EdrawMind: all icons on the left; earlier that day the flag and dot had moved right beside the status, which he then reversed.
- 2026-11-24: a box's lone text child sits level with it. Duy: the line from Daily to Duy bent down. A box's line leaves its middle and a text heading's meets its underline, half its height lower, but children were stacked by their middles. They are now stacked by where their lines meet them (`line` on `MapNode`), so the line runs straight. The links badge is white with a darker edge, as it was hard to see on the paper.
- 2026-11-24: a section's link count shows without hover. Duy: the link to another doc didn't appear until he passed over the box. It had been hover-only since 30.44.
- 2026-11-24: status became progress, and a heading got a priority. Duy, showing EdrawMind's progress icons: Start, 25%, 50%, 75% and Done, with Blocked and Cancelled kept; ⌘S opens it, since S alone now types the box's name. A Style tab like Living Map's Design panel was built the same day; Duy first had it taken out, then kept behind a switch in Settings, on by default: person, status and priority, no flag. Status and owner stay in the box's menu too, priority joins them.
- 2026-11-24: boxes sit closer, and the card's text has room. Duy, beside EdrawMind: a decent amount of space in between. Rows went from 44 to 34 apart (`GAP_STACK` 18 to 8) and a box's children from 72 to 52 out (`GAP_DEPTH`), still past the fold circle and the +. The card's text field opens a few lines tall, takes a click anywhere and drags taller, where it was one line.
- 2026-11-24: the map's keys moved to Help ▸ Map Shortcuts. Duy: the strip of keys on the map shouldn't be there; it belongs in the menu bar. Each key shows on the right of its item, and a click does what the key does.
- 2026-11-25: the strip of keys is back on the map, Harshit's call, always in full rather than in full only the first time; ⋯ → Show Shortcuts turns it off. The legend, turned on, shows its marks' names without a hover. Later that day the strip lost Double-click, ⌫ and the arrows for ⌘S (status) and ⌘A (owner), which Harshit found dead once typing on a picked box named it: inside a name they went to the text.
- 2026-11-25: hover opens a section's card in the app again, Harshit's call. It had opened only on ⌘-click or ⌘I since the box's text moved into the panel (#441). With the card back, the box's text left the right panel, and a box's links open in a new tab.
- 2026-11-25: a box's link count is a bare, muted ↗ 1, Harshit's pick: the white chip with a dark edge drew the eye more than the box's name.
- 2026-11-25: a finished Fact-check no longer puts ! on its box, Harshit's call: it stayed for good, with no way to clear it. What it found is in its chat; only a run waiting on the person shows a mark.
- 2026-11-28: a box can be linked to a Linear issue, Duy's call from a mockup. Create Linear issue in the box's menu, or ⌘L, makes the issue from the box's name and puts its number after the name; a click on the number opens its card. The box's status follows the issue's, read on open, every five minutes and when the window comes forward, and a status set on the map is sent to Linear. No search for an existing issue: Duy said it wasn't needed. The link is a mark (`linear`, the issue's address) kept with the box's other marks, so ⌘Z takes it back like a status. Linear is a switch in Settings → Core plugins, off until turned on, with Connect, Disconnect and the team ⌘L uses under it; off, the map shows nothing of Linear and keeps the links. Connect Linear… in a box's menu only connects: an issue is made only from Create Linear issue. Anur's Linear app is private to the anur-linear workspace for now, so only its members can connect.
- 2026-11-25: ⌘-click on a box opens its chats in the right panel, not its card, Harshit's call: the card is on hover now. It lands on that box's own chats, closing any chat left open from another box.
- 2026-11-25: "You were in" is gone from the right panel, Harshit's call. It listed chats opened on other boxes at the head of every box's list (#390), a way back once a click on a box swapped the panel away; ⌘-click on that box is the way back now.
- 2026-11-25: a box dropped away from every box stays where it was let go again, and the drop onto a box is drawn quietly in blue: a thin ring, a dashed place, a faded source. Harshit missed placing boxes, and found the green markers loud.
- 2026-11-25: the map's own undo stack is gone; marks and box places go into the page's history. Harshit asked whether undo followed standard practice: the map kept its own list, so an edit typed in the panel or hover card after a map change was taken back in the wrong order, and each new map action had to remember to add itself.
- 2026-11-25: status is back to the statuses Linear uses (Pending, In progress, Done, Blocked, Cancelled), from the progress rings of the day before; Harshit's call. Priority stays.
- 2026-11-24: ⌘ with the wheel zooms ten points a notch. Duy: zooming was too fast, and he wanted EdrawMind's. The map followed the distance the wheel reported, which a Mac multiplies on a fast spin, so a single fast event of 120 pixels more than tripled the zoom. Measured on EdrawMind that day: each wheel event with ⌘ moved its zoom ten points (70, 80, 90), a single slow notch and a fast five-notch flick alike. A pinch is unchanged.
- 2026-11-24: the right button drags the map, and the map holds still on a delete. Duy: with the box beside it picked after a delete, the whole map moved to keep that box in place, which felt wrong; and he reached for the right button to move the map, as on Living Map. Then: the pointer should be a hand while he does, so it is one from the press.
- 2026-11-24: a delete picks the box beside the deleted one, where it picked the box above it in the tree, and Undo and Redo are buttons under the map. Duy: deleting several in a row meant picking each again; Living Map shows undo.
- 2026-11-24: the map goes deeper than six levels. Tab on a level-six section stopped with "A map goes six levels deep at most", since Markdown has six heading levels; Duy, pressing Tab down a branch as on Living Map, which has no limit. Past the sixth, each box is a bullet under the level-six heading (decisions.md, "Deeper than six levels").
- 2026-11-24: the fold circle sits where its lines part, and a folded one counts the next level only. The circle sat at the average height of its lines, so with two children far above and one below it floated off the box, up the lines; a folded section with 12 under it and 7 under those said 19. Duy, on a real map.
- 2026-11-24: a drag on empty map picks several sections, where it used to move the map. Duy: "i need to be click and drag and select many items". The map still moves with the trackpad, the title, or Space held.
- 2026-11-24: no card over a section in the app. Duy: the card covered the boxes he was reaching for; its text moved to the panel on the right.
- 2026-11-24: dragging a section works as on Living Map. Duy, comparing the two: a section dropped on empty space stayed there, off its branch, its line run across other boxes; one moved between its own siblings or to the other side showed no landing until it was let go; a drop had to put the box's middle exactly on another's. A section can no longer be left anywhere by a drag: let go away from every box, it goes back. The dots, which stood still while the map moved under them, now move and zoom with it, and are as strong as Living Map's; the fold circle no longer hides until the pointer is on the map.

- 2026-11-20: a lane appearing under a section makes room too. A section's size counted its boxes and its overall height, so a lane under a section whose cards already stood taller beside it went unseen, and the box below was covered.
- 2026-11-20: a part can be explored, as a choice can: Add · Explore this on its card, Skip as the × on hover. Narrower parts hang under it, and Add on one puts it under the part, which comes with it if new. Found by the app eval's `map-brainstorm`: brainstorm ideas come back as parts, which couldn't be explored.
- 2026-11-20: parts asked again, as a rethink, replace the earlier parts with the same name; parts with different names stay side by side. Found by the app eval's `map-brainstorm`: "None of these" left ten cards on the map.
- 2026-11-20: a box's handles are 8px and sit on the line a person sees: on a selected title box, its blue ring outside the border, not the border its fill hides. Checked by the app eval's `handles-on-line`.
- 2026-11-20: neighbours make room. Found by the app eval: a section kept in place had its choices drawn over the next section's choices.

- 2026-11-20 (30.44): a simpler canvas. Found comparing Anur with Living Map on the same brainstorm: the keys strip, legend, rarely used tools (Tidy stayed, as people reach for it) and a link count on every box read as noise.

- 2026-11-20 (30.40): the map holds still when edits land. Found replaying a brainstorm: an edit landed as the person clicked ▶ Run, the map re-laid out and zoomed from 89% to 76%, and the click hit empty space.

- 2026-11-19: links within a doc no longer drawn; Fit frames what matters at a readable zoom (30.27); dashes kept for choices only.
- 2026-11-19: three kinds on the doc map (Mock 11), choices you can switch or add beside (Anur PR 248).
