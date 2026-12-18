/**
 * Groups quick commands under their labels, for the quick command panel and
 * the settings list. A quick command with several labels shows in each of
 * its groups. Labels sort by name, and quick commands with no label come
 * last, under the label ''. With `labels`, only those groups are kept.
 */

export const noLabel = ''

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

export function getQuickCommandTags (commands) {
  return [...new Set(commands.flatMap(command => command.labels || []))]
}

export function hasLabels (list) {
  return list.some(qm => (qm.labels || []).some(Boolean))
}

/**
 * Trim, drop empties and dedupe a labels array, keeping order. Every
 * maintenance helper below runs its input through this, so a rename or a
 * batch add can never leave `undefined`, `''` or a duplicate behind.
 */
function normalizeLabels (labels) {
  const arr = Array.isArray(labels) ? labels : []
  return [...new Set(arr.map(l => (l == null ? '' : String(l).trim())).filter(Boolean))]
}

/**
 * Union of two labels arrays, deduped and trimmed. Used by batch "add
 * labels" and by renaming a label onto one that already exists (the two
 * merge).
 */
export function mergeLabels (labels, added) {
  return [...new Set([...normalizeLabels(labels), ...normalizeLabels(added)])]
}

/**
 * The labels minus the named ones. Used by batch "remove labels" and by
 * deleting a label outright.
 */
export function withoutLabels (labels, removed) {
  const drop = new Set(normalizeLabels(removed))
  return normalizeLabels(labels).filter(l => !drop.has(l))
}

/**
 * One quick command's labels with `oldName` replaced by `newName`. Renaming
 * onto a label the command already has merges them; an absent old name is a
 * no-op; an empty new name removes the label.
 */
export function renameLabelInLabels (labels, oldName, newName) {
  const own = normalizeLabels(labels)
  const from = oldName == null ? '' : String(oldName).trim()
  const to = normalizeLabels([newName])[0] || ''
  if (!from || !own.includes(from) || from === to) {
    return own
  }
  return mergeLabels(
    own.filter(l => l !== from),
    [to]
  )
}

/**
 * Per-label usage counts across a list, each quick command counting a label
 * once, sorted by label name. Feeds the label manager rows.
 */
export function countLabels (list) {
  const counts = new Map()
  for (const qm of list) {
    for (const label of normalizeLabels(qm.labels)) {
      counts.set(label, (counts.get(label) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => byName(a.label, b.label))
}

export function groupByLabel (list, labels = []) {
  const groups = new Map()
  const rest = []
  for (const qm of list) {
    const own = [...new Set((qm.labels || []).filter(Boolean))]
    if (!own.length) {
      rest.push(qm)
    }
    for (const label of own) {
      if (!groups.has(label)) {
        groups.set(label, [])
      }
      groups.get(label).push(qm)
    }
  }
  const out = [...groups.keys()]
    .filter(label => !labels.length || labels.includes(label))
    .sort(byName)
    .map(label => ({ label, items: groups.get(label) }))
  if (rest.length && !labels.length) {
    out.push({ label: noLabel, items: rest })
  }
  return out
}
