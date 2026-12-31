/**
 * Fuzzy matching for terminal command suggestions.
 *
 * The query is matched case-insensitively as an ordered subsequence of the
 * command, with spaces ignored: "p s" matches "show platform ha-status"
 * (p -> platform, s -> status). Whole-word prefixes outrank other prefixes,
 * and prefixes outrank every subsequence
 * match; within subsequence matches, a query starting on a word or CLI-token
 * boundary (the "ha" in "ha-status") outranks one that only threads through
 * a command ("ha" inside "'/home/admin'").
 */

// Characters that begin a new word inside a command. Hyphen, underscore and
// dot join parts of one CLI token (for example "ha-status"), so they are not
// boundaries; spaces and path separators remain boundaries.
const SEPARATORS = ' /\\:,'

const isWordStart = (cmd, index) =>
  index === 0 || SEPARATORS.includes(cmd[index - 1])

// A command position where a query fragment starts on a boundary: a word
// start, or a hyphen opening a CLI token fragment, for example the "ha" in
// "ha-status". Quotes also open a token ("'/home/admin'"), so a query
// starting at the first letter inside a quoted path gets the same weight.
const isBoundaryStart = (cmd, ci) =>
  isWordStart(cmd, ci) || (ci > 0 && '-"\'`'.includes(cmd[ci - 1]))

const normalizeLiteral = query =>
  String(query || '').toLowerCase().trim().replace(/\s+/g, ' ')

/**
 * Score how well `query` matches `command`; higher is better, -1 means no
 * match.
 *
 * - An exact or prefix match always wins, whatever the query length.
 * - Very short queries (one letter once spaces are dropped) only match at
 *   word starts unless they are a prefix, so typing "s" does not surface every
 *   command that happens to contain an "s". Two-letter fragments may also
 *   match the head of a hyphenated token, such as the "ha" in "ha-status".
 * - A query that appears literally in a command ("ha" in "ha-status") is
 *   typed verbatim: it outranks scattered subsequence matches ("h"..."a") in
 *   other commands.
 * - Otherwise matches score the longest contiguous run first: typing more
 *   consecutive letters is a stronger relevance signal than scattered letters.
 *   Word starts, earlier/tighter spans and shorter commands break ties.
 */
export function scoreCommand (command, query) {
  const literal = normalizeLiteral(query)
  const cmd = String(command || '').toLowerCase()
  return scoreNormalizedCommand(cmd, literal.replace(/ /g, ''), prefixRank(cmd, literal))
}

function prefixRank (cmd, literal) {
  if (!literal || !cmd.startsWith(literal)) return 0
  if (cmd === literal) return 3
  return /\s/.test(cmd.charAt(literal.length)) ? 2 : 1
}

function scoreNormalizedCommand (cmd, q, prefix) {
  if (!cmd) return -1
  if (!q) return 1
  if (prefix === 3) return 1000000
  if (prefix) {
    return (prefix === 2 ? 950000 : 900000) - cmd.length
  }

  const wordStartOnly = q.length <= 1

  // A query that appears literally in the command ("ha" in "show platform
  // ha-status") is typed verbatim, so it outranks scattered subsequence
  // matches ("h"..."a" in "'/home/admin'") that the greedy scan below would
  // otherwise align to first-mid-word letters. Very short queries still need
  // a word or token boundary, so "s" does not surface "ls".
  const sub = cmd.indexOf(q)
  if (sub !== -1 && (!wordStartOnly || isBoundaryStart(cmd, sub))) {
    return 2000 - sub * 0.1 - cmd.length * 0.05
  }

  let score = 0
  let qi = 0
  let prev = -1
  let first = -1
  let run = 0
  let longestRun = 0
  for (let ci = 0; ci < cmd.length && qi < q.length; ci++) {
    if (cmd[ci] !== q[qi]) continue
    const boundary = isBoundaryStart(cmd, ci)
    if (wordStartOnly && !boundary) continue
    if (first === -1) first = ci
    if (boundary) score += 10
    if (ci === prev + 1) {
      run++
      score += 10
    } else {
      run = 1
    }
    longestRun = Math.max(longestRun, run)
    prev = ci
    qi++
  }
  if (qi < q.length) return -1
  return 1000 + longestRun * 100 + score - first - (prev - first) * 0.5 - cmd.length * 0.05
}

const MAX_MATCHES = 50
const RECENCY_HALF_LIFE = 7 * 24 * 60 * 60 * 1000
const MAX_RECENCY_BONUS = 30

/**
 * Rank `commands` against `query`, best match first. Commands with no match
 * are dropped and at most `limit` (default 50) are returned. Within the same
 * prefix class, the most recently used command comes first. Recent usage
 * also boosts close fuzzy matches. Ties keep the input order.
 */
export function matchCommands (commands = [], query, limit = MAX_MATCHES, lastUsed) {
  const literal = normalizeLiteral(query)
  const fuzzy = literal.replace(/ /g, '')
  const scored = []
  const now = Date.now()
  for (const command of commands) {
    if (!command) continue
    const cmd = String(command).toLowerCase()
    const prefix = prefixRank(cmd, literal)
    const score = scoreNormalizedCommand(cmd, fuzzy, prefix)
    if (score >= 0) {
      const time = lastUsed?.get(command) || 0
      const bonus = time
        ? MAX_RECENCY_BONUS * 2 ** (-Math.max(0, now - time) / RECENCY_HALF_LIFE)
        : 0
      scored.push({ command, prefix, time, score: score + bonus })
    }
  }
  scored.sort((a, b) =>
    b.prefix - a.prefix ||
    (a.prefix ? b.time - a.time : 0) ||
    b.score - a.score
  )
  return scored.slice(0, limit).map(item => item.command)
}
