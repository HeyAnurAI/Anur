/**
 * The computer's system as a bug report names it: "macOS 26.2" or "Windows 10.0.26100".
 * `version` is Electron's `process.getSystemVersion()`; Windows 11 still reports 10.0.
 */
export function systemName(platform: string, version: string): string {
  const name = platform === "darwin" ? "macOS" : platform === "win32" ? "Windows" : platform;
  return version ? `${name} ${version}` : name;
}
