const { describe, test } = require('node:test')
const assert = require('node:assert/strict')

// cmd-matcher.js is pure logic, no DOM or store needed.
const loadMatcher = () => import('../../client/common/cmd-matcher.js')

describe('command fuzzy matcher', () => {
  test('a query without spaces matches letters in order and ignores case', async () => {
    const { matchCommands, scoreCommand } = await loadMatcher()
    const history = [
      'ls',
      'cd /tmp',
      'show version',
      'show platform ha-status',
      'ping 10.0.0.1'
    ]
    const res = matchCommands(history, 'ps')
    assert.deepEqual(res, ['show platform ha-status'])
    assert.deepEqual(matchCommands(history, 'PS'), res)
    assert.ok(scoreCommand('show platform ha-status', 'ps') > 0)
  })

  test('the first space requires an exact command prefix including the space', async () => {
    const { matchCommands, scoreCommand } = await loadMatcher()
    const commands = ['show', 'showcase route', 'ip show route', 'Show route', 'show route', 'show platform ha-status']
    assert.deepEqual(matchCommands(commands, 'show '), ['show route', 'show platform ha-status'])
    assert.deepEqual(matchCommands(commands, 'show ro'), ['show route'])
    assert.deepEqual(matchCommands(commands, 'sho '), [])
    assert.equal(scoreCommand('showcase route', 'show '), -1)
  })

  test('fragments inside hyphenated commands keep consecutive-letter scores', async () => {
    const { matchCommands, scoreCommand } = await loadMatcher()
    const history = [
      'cd -- \'/home/admin\'',
      'show platform ha-status'
    ]

    // The hyphen joins "ha" and "status" into one CLI token, so this is a
    // strong consecutive match rather than two separate mid-word letters.
    assert.ok(
      scoreCommand('show platform ha-status', 'ha') >
        scoreCommand('cd -- \'/home/admin\'', 'ha')
    )
    assert.deepEqual(
      matchCommands(history, 'ha'),
      ['show platform ha-status', 'cd -- \'/home/admin\'']
    )
  })

  test('prefix matches outrank every subsequence match', async () => {
    const { matchCommands, scoreCommand } = await loadMatcher()
    // 'zshow' only matches as an ordered subsequence of "sho"
    assert.ok(scoreCommand('zshow', 'sho') > 0)
    assert.ok(scoreCommand('show platform', 'sho') > scoreCommand('zshow', 'sho'))
    assert.deepEqual(
      matchCommands(['zshow', 'show platform'], 'sho'),
      ['show platform', 'zshow']
    )
    // Exact match beats prefix, prefix beats shorter... exact always wins
    assert.ok(scoreCommand('ls', 'ls') > scoreCommand('ls-only', 'ls'))
    assert.deepEqual(
      matchCommands(['ls-only', 'ls', 'lsof'], 'ls'),
      ['ls', 'lsof', 'ls-only']
    )
  })

  test('subsequence matches rank by longest consecutive run first', async () => {
    const { matchCommands, scoreCommand } = await loadMatcher()
    const twoConsecutive = 'show ab config c'
    const scattered = 'show a config b config c'

    assert.ok(
      scoreCommand(twoConsecutive, 'abc') > scoreCommand(scattered, 'abc')
    )
    assert.deepEqual(
      matchCommands([scattered, twoConsecutive], 'abc'),
      [twoConsecutive, scattered]
    )
  })

  test('a complete command word outranks longer command names with the same prefix', async () => {
    const { matchCommands } = await loadMatcher()
    assert.deepEqual(
      matchCommands(['vim', 'view', 'echo vi', 'vi long-file.txt', 'vi'], 'vi'),
      ['vi', 'vi long-file.txt', 'vim', 'view', 'echo vi']
    )
    assert.equal(matchCommands(['vi custom-file.txt', 'vi config'], 'vi  co')[0], 'vi config')
  })

  test('short queries only match word starts, keeping noise out', async () => {
    const { matchCommands } = await loadMatcher()
    // "s" must not surface "ls": its "s" sits mid-word
    assert.deepEqual(matchCommands(['ls', 'show version'], 's'), ['show version'])
    // ...but a two-letter query may still land on word starts
    assert.deepEqual(
      matchCommands(['show platform ha-status', 'help'], 'p'),
      ['show platform ha-status']
    )
    // Longer queries may match mid-word
    assert.deepEqual(
      matchCommands(['show platform ha-status'], 'wps'),
      ['show platform ha-status']
    )
  })

  test('drops commands with no match, empty queries and empty commands', async () => {
    const { matchCommands, scoreCommand } = await loadMatcher()
    assert.deepEqual(matchCommands(['ls', 'cd'], 'xyz'), [])
    assert.equal(scoreCommand('', 'l'), -1)
    assert.equal(scoreCommand(null, 'l'), -1)
    assert.deepEqual(matchCommands([null, '', 'ls'], 'l'), ['ls'])
    // An empty query matches everything, input order kept
    assert.deepEqual(matchCommands(['b', 'a'], ''), ['b', 'a'])
  })

  test('ties keep input order and the result is capped', async () => {
    const { matchCommands } = await loadMatcher()
    // Equal scores: stable sort keeps the history order (oldest first)
    assert.deepEqual(matchCommands(['shell', 'shout'], 'sh'), ['shell', 'shout'])
    const many = Array.from({ length: 60 }, (_, i) => `cmd-${i}`)
    assert.equal(matchCommands(many, 'cmd').length, 50, 'default cap is 50')
    assert.equal(matchCommands(many, 'cmd', 10).length, 10)
    assert.deepEqual(matchCommands(many, 'cmd', 2), ['cmd-0', 'cmd-1'])
  })

  test('recent usage boosts close matches before the result is capped', async () => {
    const { matchCommands } = await loadMatcher()
    const now = Date.now()
    const lastUsed = new Map([
      ['git status', now - 30 * 24 * 60 * 60 * 1000],
      ['git switch main', now],
      ['echo git', now],
      ['ls', now]
    ])
    const commands = ['git status', 'git switch main', 'echo git', 'git', 'ls']
    assert.deepEqual(
      matchCommands(commands, 'git', 2, lastUsed),
      ['git', 'git switch main']
    )
    assert.deepEqual(
      matchCommands(commands, 'git', undefined, lastUsed),
      ['git', 'git switch main', 'git status', 'echo git']
    )
  })

  test('the latest whole-word prefix can outrank a shorter recent command', async () => {
    const { matchCommands } = await loadMatcher()
    const now = Date.now()
    const lastUsed = new Map([
      ['show route', now],
      ['show platform ha-status', now]
    ])
    assert.deepEqual(
      matchCommands(['show a-long-option', 'show a', 'show route', 'show platform ha-status'], 'show', undefined, lastUsed),
      ['show platform ha-status', 'show route', 'show a-long-option', 'show a']
    )
  })
})
