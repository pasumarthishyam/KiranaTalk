/**
 * Joins class names, skipping falsy parts. There is no class merging: a `className` passed to a
 * component is appended after its own classes, so prefer adding classes over overriding them.
 */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
