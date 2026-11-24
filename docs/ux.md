# UX

How Anur should feel to use. Read this before mocking or changing anything a person sees.

- Never make the experience worse than what people already use: a doc editor like Google Docs or Quip, or an agent like Claude Code. Anur works behind the scenes; the page reads and types as people expect.
- Not supporting something yet is fine. Removing or blocking something those tools already let people do is not.
- Get the core working and strong before adding features. Prefer fixing what exists to adding a new button, mark or panel.
- It should feel intuitive at first use. Mock a screen before building it, and drop anything a person would have to learn.
- No words explaining what people already know from those tools: no caption on a queued message, no banner saying what just happened, no mark saying a thing is done. If Claude Code or Google Docs shows it without words, so does Anur. Check every mock for such text before showing it.
- Anything offered in the corner goes through `Offers` (`packages/desktop/src/renderer/src/regions/Offers.tsx`): one card at a time, in its priority order, never in a window's first seconds or while a thread runs. An update is a pill in the status bar, never a card.
- People see "chat", never "thread": New chat, Reply in this chat, Chats on a box, 2 chats. The code and the agent's instructions keep "thread".
- The map reads like Miro's mind map: the title and its first-level sections are boxes, deeper headings are text on their line, and options are blue text on a dashed line, their reason on hover. Every branch, and a thread's options, folds (− at its end, the count of what it hides when folded), and Collapse all sits beside Fit and Tidy. Folds are a view, never written to the doc. Text headings and folds never move a branch to the other side: sides are worked out on the whole map at box size.
- Nothing opens over a section on the map: a picked box's text is in the panel on the right, under its name, where it is read and typed in, so resting the pointer on a box never covers the boxes beside it. A choice or a step still shows its text in a card on hover, opening toward the middle of the map. A section's box carries no buttons on the map: its Do it and Fact-check are in its chat.
- A drag on empty map picks the sections it touches, to move or delete together, as on Living Map and Miro; it doesn't move the map, which the trackpad and Space with a drag do.
- A section dragged on the map shows where it will land before it moves: it stays put, outlined, while a green marker shows the landing, and let go anywhere else it goes back, as on Living Map. The rules are in `docs/maps.md`.
- On the map, Tab adds a child and Enter a sibling. The new box is picked, not opened: Enter or Tab again adds the next, and the first key typed starts its name in place of the one it came with, as in XMind. While a name is being typed, Enter keeps the name and does nothing more; Tab keeps it and goes straight on to a child. A box that already has its own name is renamed by a double-click or ⌘↵, never by typing.
