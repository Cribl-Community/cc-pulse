/** Spec 058 D3: the one recipients parser, shared by the Add channel modal and the Alerts Email row. Pure. */

/** `local@domain.tld`: something before the @, a domain with at least one dot, no spaces or second @. */
const ADDRESS = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** Splits on commas, semicolons and whitespace, trims, drops case-insensitive duplicates (the first spelling stays)
 *  and puts anything that is not `local@domain.tld` in `bad`. The stored value is `list.join(', ')`. */
export function parseRecipients(raw: string): { list: string[]; bad: string[] } {
  const seen = new Set<string>();
  const list: string[] = [];
  const bad: string[] = [];
  for (const part of (raw ?? '').split(/[\s,;]+/)) {
    const a = part.trim();
    if (!a || seen.has(a.toLowerCase())) continue;
    seen.add(a.toLowerCase());
    (ADDRESS.test(a) ? list : bad).push(a);
  }
  return { list, bad };
}

/** The helper text under a recipients field: the parse error, or undefined when every address is valid. */
export function recipientsError(raw: string): string | undefined {
  const { bad } = parseRecipients(raw);
  if (!bad.length) return undefined;
  return `Not an email address: ${bad.join(', ')} (use name@domain.com)`;
}
