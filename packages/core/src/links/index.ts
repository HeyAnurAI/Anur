export {
  dirOf,
  headingKey,
  nameOf,
  resolveHref,
  resolveWiki,
  stripMd,
  type LinkTarget,
} from "./resolve.ts";
export { docsBefore, rewriteLinks, type Move } from "./rewrite.ts";
export { cleanAddress, linkMarkdown, opensOutside, webLinks, type WebLink } from "./web.ts";
