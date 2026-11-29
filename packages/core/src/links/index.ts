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
export {
  cleanAddress,
  linkMarkdown,
  linkRemoval,
  opensOutside,
  webLinks,
  type WebLink,
} from "./web.ts";
