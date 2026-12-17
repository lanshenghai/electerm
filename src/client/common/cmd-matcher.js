/**
 * Fuzzy matching for terminal command suggestions.
 *
 * The query is matched case-insensitively as an ordered subsequence of the
 * command, with spaces ignored: "p s" matches "show platform ha-status"
 * (p -> platform, s -> status). Prefix matches outrank every subsequence
 * match, and within subsequence matches, letters landing on a word start or
 * running consecutively outrank mid-word letters.
 */

// Characters that begin a new word inside a command
const SEPARATORS = ' -_/.:,;=|'

const isWordStart = (cmd, index) =>
  index === 0 || SEPARATORS.includes(cmd[index - 1])

const normalizeQuery = query =>
  String(query || '').toLowerCase().replace(/\s+/g, '')

/**
 * Score how well `query` matches `command`; higher is better, -1 means no
 * match.
 *
 * - An exact or prefix match always wins, whatever the query length.
 * - Short queries (1-2 letters once spaces are dropped) only match at word
 *   starts unless they are a prefix, so typing "s" does not surface every
 *   command that happens to contain an "s".
 * - Subsequence matches score word starts (+10) and consecutive letters
 *   (+6), and prefer earlier, tighter, shorter commands.
 */
export function scoreCommand (command, query) {
  const cmd = String(command || '').toLowerCase()
  if (!cmd) return -1
  const q = normalizeQuery(query)
  if (!q) return 1
  if (cmd === q) return 1000000
  if (cmd.startsWith(q)) return 900000 - cmd.length

  const wordStartOnly = q.length <= 2
  let score = 0
  let qi = 0
  let prev = -1
  let first = -1
  for (let ci = 0; ci < cmd.length && qi < q.length; ci++) {
    if (cmd[ci] !== q[qi]) continue
    if (wordStartOnly && !isWordStart(cmd, ci)) continue
    if (first === -1) first = ci
    if (isWordStart(cmd, ci)) score += 10
    if (ci === prev + 1) score += 6
    prev = ci
    qi++
  }
  if (qi < q.length) return -1
  return 1000 + score - first - (prev - first) * 0.5 - cmd.length * 0.05
}

const MAX_MATCHES = 50

/**
 * Rank `commands` against `query`, best match first. Commands with no match
 * are dropped and at most `limit` (default 50) are returned. Ties keep the
 * input order, so history stays oldest-first among equal scores.
 */
export function matchCommands (commands = [], query, limit = MAX_MATCHES) {
  const scored = []
  for (const command of commands) {
    if (!command) continue
    const score = scoreCommand(command, query)
    if (score >= 0) {
      scored.push({ command, score })
    }
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map(item => item.command)
}
