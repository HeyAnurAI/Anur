/** A linked task's number on the web map: Linear as the Mac knows it, read-only, with no sign-in here. */
export function webTrackerView(urls: readonly string[]) {
  const linear = [...new Set(urls)].filter((u) => u.startsWith("https://linear.app/"));
  if (!linear.length) return { trackers: [], links: [] };
  return {
    trackers: [
      {
        plugin: "linear",
        name: "Linear",
        icon: "linear",
        place: "team",
        ready: false,
        connected: false,
        places: [],
        home: null,
        linked: linear.length,
        search: false,
      },
    ],
    links: linear.map((url) => ({ url, plugin: "linear", read: false, issue: null })),
  };
}
