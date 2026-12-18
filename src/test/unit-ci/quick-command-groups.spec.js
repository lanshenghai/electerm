const { describe, test } = require('node:test')
const assert = require('node:assert/strict')

const load = () => import('../../client/common/quick-command-groups.js')

const qm = (id, labels) => ({ id, name: id, labels })
const shape = groups => groups.map(g => [g.label, g.items.map(q => q.id)])

describe('group quick commands by label', () => {
  test('labels sort by name, with no label last', async () => {
    const { groupByLabel } = await load()
    const groups = groupByLabel([
      qm('a', ['moxa']),
      qm('b', []),
      qm('c', ['Cisco']),
      qm('d'),
      qm('e', ['hirschmann', 'cisco2'])
    ])
    assert.deepEqual(shape(groups), [
      ['Cisco', ['c']],
      ['cisco2', ['e']],
      ['hirschmann', ['e']],
      ['moxa', ['a']],
      ['', ['b', 'd']]
    ])
  })

  test('keeps the order of the list inside a group', async () => {
    const { groupByLabel } = await load()
    const groups = groupByLabel([qm('z', ['x']), qm('a', ['x']), qm('m', ['x'])])
    assert.deepEqual(shape(groups), [['x', ['z', 'a', 'm']]])
  })

  test('numbers in labels sort as numbers', async () => {
    const { groupByLabel } = await load()
    const groups = groupByLabel([qm('a', ['vlan10']), qm('b', ['vlan9'])])
    assert.deepEqual(groups.map(g => g.label), ['vlan9', 'vlan10'])
  })

  test('a label repeated on one quick command counts once', async () => {
    const { groupByLabel } = await load()
    const groups = groupByLabel([qm('a', ['x', 'x', ''])])
    assert.deepEqual(shape(groups), [['x', ['a']]])
  })

  test('with a label filter, only those groups show', async () => {
    const { groupByLabel } = await load()
    const list = [qm('a', ['cisco', 'recorded']), qm('b', ['moxa']), qm('c', [])]
    assert.deepEqual(shape(groupByLabel(list, ['cisco'])), [['cisco', ['a']]])
    assert.deepEqual(shape(groupByLabel(list, ['moxa', 'cisco'])), [['cisco', ['a']], ['moxa', ['b']]])
  })

  test('hasLabels is false when nothing has a label', async () => {
    const { hasLabels } = await load()
    assert.equal(hasLabels([qm('a'), qm('b', []), qm('c', [''])]), false)
    assert.equal(hasLabels([qm('a'), qm('b', ['x'])]), true)
  })
})

describe('quick command label maintenance', () => {
  test('mergeLabels unions, dedupes and trims', async () => {
    const { mergeLabels } = await load()
    assert.deepEqual(mergeLabels(['a'], ['b']), ['a', 'b'])
    assert.deepEqual(mergeLabels(['a', 'b'], ['b', 'c']), ['a', 'b', 'c'])
    assert.deepEqual(mergeLabels(['a', 'a', ''], [' b ', null]), ['a', 'b'])
    assert.deepEqual(mergeLabels(undefined, ['x']), ['x'])
    assert.deepEqual(mergeLabels(['x'], []), ['x'])
  })

  test('withoutLabels drops exactly the named labels', async () => {
    const { withoutLabels } = await load()
    assert.deepEqual(withoutLabels(['a', 'b'], ['b']), ['a'])
    assert.deepEqual(withoutLabels(['a', 'b'], ['c']), ['a', 'b'])
    assert.deepEqual(withoutLabels(['a', 'a'], ['a']), [])
    assert.deepEqual(withoutLabels(undefined, ['a']), [])
  })

  test('renameLabelInLabels replaces, merges onto an existing label, no-ops when absent', async () => {
    const { renameLabelInLabels } = await load()
    assert.deepEqual(renameLabelInLabels(['x', 'y'], 'x', 'z'), ['y', 'z'])
    // renaming onto a label the command already has merges the two
    assert.deepEqual(renameLabelInLabels(['x', 'y'], 'x', 'y'), ['y'])
    assert.deepEqual(renameLabelInLabels(['y'], 'x', 'z'), ['y'])
    // old === new normalizes instead of duplicating
    assert.deepEqual(renameLabelInLabels(['x', 'x'], 'x', 'x'), ['x'])
    assert.deepEqual(renameLabelInLabels(['x'], 'x', ' z '), ['z'])
    // an empty new name removes the label
    assert.deepEqual(renameLabelInLabels(['x'], 'x', ''), [])
  })

  test('countLabels counts each label once per quick command, sorted', async () => {
    const { countLabels } = await load()
    assert.deepEqual(
      countLabels([qm('a', ['x']), qm('b', ['x']), qm('c', ['x', 'y'])]),
      [{ label: 'x', count: 3 }, { label: 'y', count: 1 }]
    )
    assert.deepEqual(countLabels([qm('d', ['x', 'x'])]), [{ label: 'x', count: 1 }])
    assert.deepEqual(countLabels([qm('e', []), qm('f')]), [])
    assert.deepEqual(
      countLabels([qm('1', ['vlan10']), qm('2', ['vlan9'])]).map(c => c.label),
      ['vlan9', 'vlan10']
    )
  })
})
