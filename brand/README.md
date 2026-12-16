# Brand

| File                  | What it is                                                                                                                                | Source                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `app-icon-1024.png`   | The app icon: a sphere of paper-white dots on a black rounded square                                                                      | `sphere-icon.swift tile`, from the old app's icon        |
| `avatar-1024.png`     | The sphere on black to the edges, for avatars a site rounds itself: the HeyAnurAI GitHub org                                              | `sphere-icon.swift square`                               |
| `favicon.svg`         | The browser tab icon: the small logo, the same as `mark-small.svg`                                                                        | `sphere-mark.mjs disc`                                   |
| `mark-1024.png`       | The sphere alone in ink (`#1F1B14`) on transparent, for light backgrounds                                                                 | `sphere-icon.swift dark`                                 |
| `mark-light-1024.png` | The sphere alone in paper white on transparent, for dark backgrounds                                                                      | `sphere-icon.swift light`                                |
| `mark-small.svg`      | The small logo: 80 paper-white dots on a black disc, the same in both themes, for 16–24px: the web map's top bar and heyanur.ai's headers | `sphere-mark.mjs disc`                                   |
| `sphere-icon.swift`   | Renders the 200-dot icons at any size: `swift brand/sphere-icon.swift out.png [size] [tile\|square\|light\|dark\|macos]`                  | The old app's `scripts/icon.swift`, recoloured           |
| `sphere-mark.mjs`     | Renders `mark-small.svg` and `favicon.svg`: `node brand/sphere-mark.mjs out.svg disc`                                                     | The same sphere and turn as `sphere-icon.swift`          |
| `tokens.css`          | Colours, light and dark, and type for the app                                                                                             | Light from the UI mocks in the vault; dark made to match |

- The icon's colours are black and `#F8F6F1` (paper white). The icons and the big marks have 200 dots. The small logo is 80 paper-white dots on a black disc (`--logo-disc`, `--logo-dot` in `tokens.css`): `mark-small.svg`, the browser tab's `favicon.svg` and the app's `AnurIcon`. Anur Connect's menu bar draws the same sphere as a disc with the dots cut out, tinted by the menu bar like the system icons, and turns it once every 4 s during an update. The app is neutral greys around them, and only the map's canvas is warm paper (`--canvas`), with light boxes and lines (`--map-rule`, `--map-title-rule`, `--map-line`).
- The UI has one accent, `--accent`, the ink colour: the selection, links, focus and the single action on screen.
- `--blue` is kept only where blue means something: a map's choice boxes and a tab group's colour.
- Dark mode is the same idea on charcoal: neutral greys, the light ink as the accent, and the map on a dark warm paper.
- Each colour is `light-dark(light, dark)`: the theme follows the system unless the app sets `data-theme` on `<html>`.
- Text colours pass WCAG AA in both themes, checked by `packages/desktop/src/brand.test.ts`.
- Two light colours differ from the mocks so they pass AA: `--graphite` is `#656E7B` (was `#7A8494`) and `--red` is `#BE402C` (was `#C2412D`).
- `--pencil` stays below 3:1; it only decorates thread outlines whose text already identifies them.
- Type has three roles: Avenir Next for the UI, Charter for decided text, and Iowan Old Style in italic for thinking.
- `packages/desktop/build/icon.png` is the app icon on macOS's grid: `sphere-icon.swift macos`: the rounded square at 824px on a transparent 1024px canvas, so it sits level with other apps in the Dock. electron-builder makes the `.icns` from it.
