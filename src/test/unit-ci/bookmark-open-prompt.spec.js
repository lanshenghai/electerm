const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')

function makeStore (tabs) {
  class Store {
    constructor () {
      this.tabs = tabs
      this.jumped = []
      this.opened = []
    }

    onSelectBookmark (id) {
      this.opened.push(id)
      return 'new-' + id
    }

    clickTab (id, batch) {
      this.jumped.push([id, batch])
    }
  }
  return Store
}

test('opening a bookmark whose session is already open offers jump or new', async t => {
  const { default: addBookmarkMethods } = await import('../../client/store/bookmark.js')
  const existing = { id: 't1', from: 'bookmarks', srcId: 'b1', batch: 2, title: 'one' }
  const otherBookmark = { id: 't2', from: 'bookmarks', srcId: 'b2' }
  const notFromBookmark = { id: 't3', from: 'history', srcId: 'b1' }
  const Store = makeStore([existing, otherBookmark, notFromBookmark])
  addBookmarkMethods(Store)
  const store = new Store()
  global.window = { store }
  t.after(() => { delete global.window })

  const panel = { id: 'menu', type: 'addTabMenu' }
  let prompt
  store.openBookmarks(['b1'], panel, args => { prompt = args })

  // only the real duplicate: same bookmark origin and same srcId
  assert.deepEqual(prompt.tabs, [existing])

  // jump focuses the existing tab in its own batch and opens nothing
  prompt.onJump(existing)
  assert.deepEqual(store.jumped, [['t1', 2]])
  assert.deepEqual(store.opened, [])

  // open new goes through the regular open path
  prompt.onOpenNew()
  assert.deepEqual(store.opened, ['b1'])
  assert.deepEqual(store.jumped, [['t1', 2]])
})

test('a bookmark without an open session opens directly without a prompt', async t => {
  const { default: addBookmarkMethods } = await import('../../client/store/bookmark.js')
  const Store = makeStore([{ id: 't1', from: 'bookmarks', srcId: 'other' }])
  addBookmarkMethods(Store)
  const store = new Store()
  global.window = { store }
  t.after(() => { delete global.window })

  let prompted = false
  store.openBookmarks(['b1'], undefined, () => { prompted = true })
  assert.equal(prompted, false)
  assert.deepEqual(store.opened, ['b1'])
})

test('bulk opens never prompt, even when duplicates exist', async t => {
  const { default: addBookmarkMethods } = await import('../../client/store/bookmark.js')
  const Store = makeStore([
    { id: 't1', from: 'bookmarks', srcId: 'b1', batch: 0 },
    { id: 't2', from: 'bookmarks', srcId: 'b2', batch: 0 }
  ])
  addBookmarkMethods(Store)
  const store = new Store()
  global.window = { store }
  t.after(() => { delete global.window })

  let prompted = false
  store.openBookmarks(['b1', 'b2'], undefined, () => { prompted = true })
  assert.equal(prompted, false)
  assert.deepEqual(store.opened, ['b1', 'b2'])
})

test('jumping to an existing bookmark session still emits bookmarkOpen', async t => {
  const { default: addBookmarkMethods } = await import('../../client/store/bookmark.js')
  const { widgetTabChannel } = await import('../../client/common/widget-tab-events.js')
  const Store = makeStore([{ id: 't1', from: 'bookmarks', srcId: 'b1', batch: 0 }])
  addBookmarkMethods(Store)
  const store = new Store()
  global.window = { store }
  t.after(() => { delete global.window })
  const channel = widgetTabChannel()
  t.after(() => channel.dispose())
  let port
  channel.connect({ contentWindow: { postMessage: (_, origin, ports) => { port = ports[0] } } })

  const panel = { id: 'menu', type: 'addTabMenu' }
  let prompt
  store.openBookmarks(['b1'], panel, args => { prompt = args })
  prompt.onJump(store.tabs[0])
  const [event] = await once(port, 'message')
  assert.deepEqual(event, {
    event: 'bookmarkOpen',
    detail: { bookmarkId: 'b1', tabId: 't1', panel }
  })
})
