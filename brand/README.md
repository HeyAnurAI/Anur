# Brand

| File                  | What it is                                                                                                               | Source                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `app-icon-1024.png`   | The app icon: a sphere of paper-white dots on a black rounded square                                                     | `sphere-icon.swift tile`, from the old app's icon        |
| `avatar-1024.png`     | The sphere on black to the edges, for avatars a site rounds itself: the HeyAnurAI GitHub org                             | `sphere-icon.swift square`                               |
| `favicon.svg`         | The browser tab icon: the sphere's 200 dots drawn bigger, paper white on the app icon's black rounded square             | `sphere-mark.mjs tile`                                   |
| `mark-1024.png`       | The sphere alone in ink (`#1F1B14`) on transparent, for light backgrounds                                                | `sphere-icon.swift dark`                                 |
| `mark-light-1024.png` | The sphere alone in paper white on transparent, for dark backgrounds                                                     | `sphere-icon.swift light`                                |
| `mark-small.svg`      | The sphere's 200 dots drawn bigger, ink on light and paper white in dark mode, for 16–24px: top bars                     | `sphere-mark.mjs`                                        |
| `sphere-icon.swift`   | Renders the 200-dot icons at any size: `swift brand/sphere-icon.swift out.png [size] [tile\|square\|light\|dark\|macos]` | The old app's `scripts/icon.swift`, recoloured           |
| `sphere-mark.mjs`     | Renders `mark-small.svg` and `favicon.svg`: `node brand/sphere-mark.mjs out.svg [dots] [dot scale] [mark\|tile]`         | The same sphere and turn as `sphere-icon.swift`          |
| `tokens.css`          | Colours, light and dark, and type for the app                                                                            | Light from the UI mocks in the vault; dark made to match |

- The icon's colours are black and `#F8F6F1` (paper white). Every icon and mark has the same 200 dots; `mark-small.svg` draws them bigger so they read at 16–24px. The app's `AnurIcon` and Anur Connect's menu bar draw the same 200, smaller, at 16–18px. The app is neutral greys around them, and only the map's canvas is warm paper (`--canvas`), with light boxes and lines (`--map-rule`, `--map-title-rule`, `--map-line`).
- The UI has one accent, `--accent`, the ink colour: the selection, links, focus and the single action on screen.
- `--blue` is kept only where blue means something: a map's choice boxes and a tab group's colour.
- Dark mode is the same idea on charcoal: neutral greys, the light ink as the accent, and the map on a dark warm paper.
- Each colour is `light-dark(light, dark)`: the theme follows the system unless the app sets `data-theme` on `<html>`.
- Text colours pass WCAG AA in both themes, checked by `packages/desktop/src/brand.test.ts`.
- Two light colours differ from the mocks so they pass AA: `--graphite` is `#656E7B` (was `#7A8494`) and `--red` is `#BE402C` (was `#C2412D`).
- `--pencil` stays below 3:1; it only decorates thread outlines whose text already identifies them.
- Type has three roles: Avenir Next for the UI, Charter for decided text, and Iowan Old Style in italic for thinking.
- `packages/desktop/build/icon.png` is the app icon on macOS's grid: `sphere-icon.swift macos`: the rounded square at 824px on a transparent 1024px canvas, so it sits level with other apps in the Dock. electron-builder makes the `.icns` from it.
