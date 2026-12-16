/**
 * Anur's Homebrew cask, `Casks/anur.rb` in the public tap HeyAnurAI/homebrew-tap:
 * `brew install heyanurai/tap/anur`. The release writes the whole file each time
 * (scripts/release-brew.mjs), so this is the only copy of what it says.
 */
export const TAP = "HeyAnurAI/homebrew-tap";
export const CASK_PATH = "Casks/anur.rb";

const VERSION = /^\d+\.\d+\.\d+$/;
const SHA256 = /^[0-9a-f]{64}$/;

export function caskFile(version: string, sha256: string): string {
  if (!VERSION.test(version)) throw new Error(`Not a version: ${version}`);
  if (!SHA256.test(sha256)) throw new Error(`Not a SHA-256: ${sha256}`);
  // The versioned DMG, never mac/Anur.dmg: that one changes each release and
  // would stop matching the sha256. The bucket keeps the newest 5 versions.
  return `cask "anur" do
  version "${version}"
  sha256 "${sha256}"

  url "https://apps.heyanur.ai/Anur-#{version}-arm64.dmg"
  name "Anur"
  desc "Map you think and get work done on with your own coding agent"
  homepage "https://heyanur.ai/"

  livecheck do
    url "https://apps.heyanur.ai/latest-mac.yml"
    strategy :electron_builder
  end

  # Anur updates itself; brew upgrade leaves it alone unless given --greedy.
  auto_updates true
  depends_on arch: :arm64
  depends_on macos: :ventura

  app "Anur.app"

  zap trash: [
    "~/Library/Application Support/Anur Desktop",
    "~/Library/Caches/@anurdesktop-updater",
    "~/Library/Caches/ai.heyanur.anur-desktop",
    "~/Library/Caches/ai.heyanur.anur-desktop.helper",
    "~/Library/Caches/ai.heyanur.anur-desktop.ShipIt",
    "~/Library/HTTPStorages/ai.heyanur.anur-desktop",
    "~/Library/Logs/Anur",
    "~/Library/Preferences/ai.heyanur.anur-desktop.plist",
    "~/Library/Saved Application State/ai.heyanur.anur-desktop.savedState",
  ]
end
`;
}
