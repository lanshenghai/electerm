const { test } = require('node:test')
const assert = require('node:assert/strict')

test('policy buttons localize without server translations and reject only changed keys', async t => {
  const { hostKeyActions, hostKeyPolicyField, hostKeyText, normalizeHostKeyPolicy } = await import('../../client/common/host-key-policy.js')
  assert.equal(normalizeHostKeyPolicy('trust'), 'update')
  const previous = global.window
  t.after(() => { global.window = previous })
  for (const language of ['zh_cn', 'en_us']) {
    global.window = { initLanguage: language, getLang: () => ({}) }
    const first = hostKeyActions('not-found')
    assert.deepEqual(first.map(a => a.policy), ['ask', 'update', 'reject'])
    const changed = hostKeyActions('mismatch')
    assert.deepEqual(first.map(a => a.policy).sort(), hostKeyPolicyField.options.map(o => o.value).sort())
    assert.equal(first.some(a => a.reject), false)
    assert.deepEqual(changed.filter(a => a.reject).map(a => a.policy), ['reject'])
    const labels = [...first, ...changed, ...hostKeyPolicyField.options].map(a => a.label)
    labels.push(hostKeyPolicyField.label(), hostKeyText('hostKeyPolicyTip'), hostKeyText('hostKeyCancel'))
    for (const label of labels) {
      assert.ok(label && !/hostKey|undefined/i.test(label))
      assert.equal(/\p{Script=Han}/u.test(label), language === 'zh_cn')
    }
  }
})

test('host key prompt edits only the original bookmark and its live tab', async () => {
  const { policyBookmark, saveHostKeyPolicy } = await import('../../client/common/host-key-policy.js')
  const target = { host: 'example.test', port: 22 }
  const tab = { id: 'tab', from: 'bookmarks', srcId: 'ssh', host: target.host }
  const item = { id: 'ssh', host: target.host }
  const store = {
    tabs: [tab],
    bookmarks: [item],
    editItem (id, patch, type) {
      assert.equal(type, 'bookmarks')
      assert.equal(id, item.id)
      Object.assign(item, patch)
    },
    updateTab (id, patch) {
      assert.equal(id, tab.id)
      Object.assign(tab, patch)
    }
  }
  const save = () => saveHostKeyPolicy(tab.id, target, store, { id: item.id, policy: 'ask' }, 'update')
  assert.equal(policyBookmark(tab, undefined, store), undefined)
  assert.equal(policyBookmark({ ...tab, from: 'history' }, target, store), undefined)
  assert.equal(policyBookmark({ ...tab, shareFrom: 'other' }, target, store), undefined)
  item.port = 2222
  assert.equal(save(), false)
  item.port = 22
  item.hostKeyPolicy = 'reject'
  assert.equal(save(), false)
  delete item.hostKeyPolicy
  assert.equal(save(), true)
  assert.equal(item.hostKeyPolicy, 'update')
  assert.equal(tab.hostKeyPolicy, 'update')
})
