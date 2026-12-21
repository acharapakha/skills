// Verbatim citations: one Markdown file per day, each message a `### U-YYYYMMDD-NN`
// heading followed by the message as a block quote. Pure functions; the CLI does I/O.
import type { Result } from "./ledger.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function newCitationFile(date: string): string {
  return `# User citations: ${date}\n\nMessages copied **verbatim**. Never edit a quote; record interpretations in the ledger.\n\n---\n`;
}

/** Appends `message` exactly as given. Only line endings are normalised. */
export function addCitation(
  fileText: string,
  date: string,
  message: string,
  context?: string,
): Result<{ text: string; id: string }> {
  if (!DATE.test(date)) return { ok: false, error: `date must be YYYY-MM-DD, got "${date}"` };
  const body = message.replace(/\r\n/g, "\n").replace(/\n$/, "");
  if (!body.trim()) return { ok: false, error: "message is empty" };

  const stamp = date.replaceAll("-", "");
  const heading = new RegExp(`^### U-${stamp}-(\\d+)$`, "gm");
  let max = 0;
  for (const m of fileText.matchAll(heading)) max = Math.max(max, Number(m[1]));
  const id = `U-${stamp}-${String(max + 1).padStart(2, "0")}`;

  const quoted = body
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join("\n");
  const note = context?.trim() ? `\n\n(Context: ${context.trim()})` : "";
  const sep = fileText.endsWith("\n") ? "\n" : "\n\n";
  return { ok: true, value: { text: `${fileText}${sep}### ${id}\n${quoted}${note}\n`, id } };
}

/** The quoted message for `id`, without the `> ` markers, or undefined. */
export function getCitation(fileText: string, id: string): string | undefined {
  const lines = fileText.split("\n");
  const start = lines.indexOf(`### ${id}`);
  if (start < 0) return undefined;
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line === ">") out.push("");
    else if (line.startsWith("> ")) out.push(line.slice(2));
    else break;
  }
  return out.join("\n");
}
