// Loads the version list and one data version's files.
// data/latest.json names the newest version; each version folder is frozen.

const BASE = "data/";

async function getJson(path, init) {
  const res = await fetch(BASE + path, init);
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
  return res.json();
}

// The version list, newest first. Not cached, so a refresh shows up at once.
export async function versions() {
  const pointer = await getJson("latest.json", { cache: "no-cache" });
  return pointer.versions || [];
}

export const CONDITIONS_FILES = ["manifest", "rates", "target", "sloos", "chgdel", "ppi", "loans"];

// Load the named files of version v, as {name: json}.
export async function load(v, names = CONDITIONS_FILES) {
  const parts = await Promise.all(names.map((n) => getJson(`v/${v}/${n}.json`)));
  return Object.fromEntries(names.map((n, i) => [n, parts[i]]));
}
