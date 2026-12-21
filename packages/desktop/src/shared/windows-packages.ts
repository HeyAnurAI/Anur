/**
 * Anur in Windows' package managers. winget's manifests are in
 * microsoft/winget-pkgs under this id: each Windows release opens a pull
 * request there for its version (scripts/release-winget.mjs). Scoop's manifest
 * is in the public bucket HeyAnurAI/scoop-bucket, whose Excavator workflow
 * reads the Windows feed and moves it to each new version by itself.
 */
export const WINGET_ID = "HeyAnurAI.Anur";
export const SCOOP_BUCKET = "HeyAnurAI/scoop-bucket";

/** The installer winget points at: the versioned one, which never changes once uploaded. */
export const windowsInstallerUrl = (version: string) =>
  `https://apps.heyanur.ai/windows/Anur-Setup-${version}.exe`;

/**
 * Whether Scoop installed this Anur: its executable sits in Scoop's
 * `apps\anur\<version or current>\` folder. Scoop updates it there, so Anur
 * mustn't update itself: its installer would put a second Anur in the user's
 * Programs folder and leave Scoop's behind.
 */
export function installedByScoop(
  execPath: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  return platform === "win32" && /[\\/]apps[\\/]anur[\\/][^\\/]+[\\/]Anur\.exe$/i.test(execPath);
}
