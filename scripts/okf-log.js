/**
 * OKF log.md helpers: event parse, kablamo hold, trim to last N events.
 */

export const MAX_LOG_EVENTS = 100;
export const KABLAMO_ACTION = "kablamo";
export const CLEAR_ACTION = "clear";

/**
 * True for table data rows (ISO timestamp in first cell), not header/separator.
 * @param {string} line
 */
export function isLogEventRow(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return false;
  if (trimmed.includes(":---")) return false;
  if (/^\|\s*Timestamp\s*\|/i.test(trimmed)) return false;
  const cells = trimmed
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  return cells.length >= 5 && /^\d{4}-\d{2}-\d{2}T/.test(cells[0]);
}

/**
 * @param {string} row
 * @returns {string} Action column
 */
export function eventAction(row) {
  const cells = row
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  return cells[2] || "";
}

/**
 * Open kablamo = a kablamo row with no later clear row.
 * @param {string[]} eventRows
 */
export function hasOpenKablamo(eventRows) {
  let open = false;
  for (const row of eventRows) {
    const action = eventAction(row);
    if (action === KABLAMO_ACTION) open = true;
    else if (action === CLEAR_ACTION) open = false;
  }
  return open;
}

/**
 * @param {string} content
 * @returns {{ preamble: string[], events: string[] }}
 */
export function splitLog(content) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const preamble = [];
  const events = [];
  for (const line of lines) {
    if (isLogEventRow(line)) events.push(line.endsWith("\n") ? line.slice(0, -1) : line);
    else preamble.push(line);
  }
  // Drop trailing empty preamble lines that sat after the last event when we rejoin
  while (preamble.length > 0 && preamble[preamble.length - 1] === "" && events.length > 0) {
    // keep a single blank only if header block needs it — actually keep preamble as-is except final empties after table sep
    break;
  }
  return { preamble, events };
}

/**
 * Keep last `max` events unless an open kablamo hold is active.
 * @param {string[]} eventRows
 * @param {number} max
 * @param {{ force?: boolean }} [opts]
 */
export function trimEvents(eventRows, max = MAX_LOG_EVENTS, opts = {}) {
  if (!opts.force && hasOpenKablamo(eventRows)) return eventRows.slice();
  if (eventRows.length <= max) return eventRows.slice();
  return eventRows.slice(-max);
}

/**
 * @param {{ timestamp: string, actor: string, action: string, target: string, description: string }} entry
 */
export function formatLogEntry(entry) {
  return `| ${entry.timestamp} | ${entry.actor} | ${entry.action} | ${entry.target} | ${entry.description} |`;
}

/**
 * Append an entry, optionally clear kablamo, then trim when safe.
 * @param {string} content
 * @param {{ timestamp: string, actor: string, action: string, target: string, description: string }} entry
 * @param {{ max?: number, clearKablamo?: boolean }} [opts]
 * @returns {{ content: string, trimmed: boolean, cleared: boolean, held: boolean }}
 */
export function appendAndMaybeTrim(content, entry, opts = {}) {
  const max = opts.max ?? MAX_LOG_EVENTS;
  const { preamble, events } = splitLog(content);
  const hadKablamo = hasOpenKablamo(events);
  events.push(formatLogEntry(entry));

  let cleared = false;
  if (opts.clearKablamo && hadKablamo) {
    events.push(
      formatLogEntry({
        timestamp: entry.timestamp,
        actor: entry.actor,
        action: CLEAR_ACTION,
        target: "log",
        description: "Cleared kablamo hold after successful full build",
      }),
    );
    cleared = true;
  }

  const held = hasOpenKablamo(events);
  const before = events.length;
  const nextEvents = trimEvents(events, max);
  const trimmed = nextEvents.length < before && !held;

  // Rebuild: preamble should end with separator row; events follow
  let body = preamble.join("\n");
  if (!body.endsWith("\n")) body += "\n";
  // Avoid double blank before events
  body = body.replace(/\n+$/, "\n");
  body += nextEvents.join("\n");
  if (!body.endsWith("\n")) body += "\n";

  return { content: body, trimmed, cleared, held };
}

/**
 * Append a kablamo row without trimming (forensic hold).
 * @param {string} content
 * @param {{ timestamp: string, actor: string, description: string, target?: string }} entry
 */
export function appendKablamo(content, entry) {
  return appendAndMaybeTrim(
    content,
    {
      timestamp: entry.timestamp,
      actor: entry.actor,
      action: KABLAMO_ACTION,
      target: entry.target || "integrity",
      description: entry.description,
    },
    { clearKablamo: false },
  );
}
