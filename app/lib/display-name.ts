/**
 * Names of people and subjects arrive in capitals from Google accounts and the
 * MATR43 report. On screen they read better in title case, with Spanish
 * connectors in lowercase and a subject's roman numeral ("Física II") kept.
 */
const CONNECTORS = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "o", "u", "a", "al", "en", "para", "con", "por"]);
const ROMAN = /^(i{1,3}|iv|vi{0,3}|ix|x)$/;

export function displayName(name: string): string {
  if (/\p{Ll}/u.test(name) || !/\p{Lu}/u.test(name)) return name;
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((word, i) =>
      i === 0 ? capitalize(word) : CONNECTORS.has(word) ? word : ROMAN.test(word) ? word.toUpperCase() : capitalize(word),
    )
    .join(" ");
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** One or two letters for an avatar: first name and first surname (Colombian names usually have two of each). */
export function initials(name: string): string {
  const words = name
    .split("@")[0]
    .split(/\s+/)
    .filter((w) => w && !CONNECTORS.has(w.toLowerCase()));
  const picked = words.length >= 4 ? [words[0], words[2]] : words.slice(0, 2);
  return picked.map((w) => w.charAt(0).toUpperCase()).join("") || "?";
}
