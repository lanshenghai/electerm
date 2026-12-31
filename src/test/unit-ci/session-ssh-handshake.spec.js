process.env.NODE_ENV = 'development'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const { handshake } = require('../../app/server/session-ssh/handshake')
const { InteractivePrompts, credentialPrompt } = require('../../app/server/session-ssh/prompts')
const { utils } = require('@electerm/ssh2')

// Drive ssh2's event order directly: a real TCP connection cannot guarantee
// that the close falls between a known_hosts read and the ensuing prompt.
function startHandshake (ask, hostKeyPolicy, knownHostsPath, bookmarkEndpoint = true) {
  const aborted = []
  const session = {
    initOptions: { hostKeyPolicy },
    prompts: { ask, abort: conn => aborted.push(conn) }
  }
  const conn = new EventEmitter()
  let options
  conn.connect = opts => { options = opts }
  const ready = handshake(session, conn, {}, { host: 'fixture.invalid', knownHostsPath }, { bookmarkEndpoint })
  return { aborted, conn, options, ready }
}

test('host key policies apply only to the bookmark and preserve revocations', async t => {
  const { join } = require('node:path')
  const dir = await fs.promises.mkdtemp(join(require('node:os').tmpdir(), 'ssh-policy-'))
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'known_hosts')
  const makeKey = () => utils.parseKey(utils.generateKeyPairSync('ed25519').private).getPublicSSH()
  const first = makeKey()
  const changed = makeKey()
  const revoked = makeKey()
  await fs.promises.writeFile(file, '@revoked fixture.invalid ssh-ed25519 ' + revoked.toString('base64') + '\n')
  async function check (policy, key, expected, prompts, endpoint = true) {
    const ask = t.mock.fn(async () => expected ? ['trust'] : [])
    const { conn, options, ready } = startHandshake(ask, policy, file, endpoint)
    const result = await new Promise(resolve => options.hostVerifier(key, resolve))
    conn.emit('close')
    await assert.rejects(ready)
    assert.equal(result, expected, policy)
    assert.equal(ask.mock.callCount(), prompts, policy)
    if (prompts) {
      const target = ask.mock.calls[0].arguments[0].hostKeyTarget
      assert.deepEqual(target, endpoint
        ? { host: 'fixture.invalid', port: 22, status: key === changed ? 'mismatch' : 'not-found' }
        : undefined)
    }
  }
  await check('update', first, true, 0)
  await check(undefined, changed, false, 1)
  await check('ask', changed, false, 1)
  await check('reject', changed, false, 0)
  await check('trust', changed, false, 1, false)
  await check('update', changed, true, 0)
  await check('ask', changed, true, 0)
  await check('trust', revoked, false, 0)
  await fs.promises.writeFile(file, '')
  await check('update', first, false, 1)
  await check('reject', first, false, 1)
  await check('ask', first, false, 1)
  await check('trust', first, true, 1)
  await check('trust', changed, true, 0)
})

test('a clean close before ready rejects even when no prompt is outstanding', async () => {
  const { conn, ready, aborted } = startHandshake(assert.fail)
  conn.emit('close')
  await assert.rejects(ready, /closed before it was ready/)
  assert.deepEqual(aborted, [conn])
})

test('a host-key lookup finishing after close cannot open a stale trust prompt', async t => {
  t.mock.method(fs.promises, 'readFile', async () => '')
  const ask = t.mock.fn(async () => [])
  const { conn, options, ready } = startHandshake(ask)
  const key = utils.parseKey(utils.generateKeyPairSync('ed25519').private).getPublicSSH()
  const verified = new Promise(resolve => options.hostVerifier(key, resolve))
  conn.emit('close')
  await assert.rejects(ready, /closed before it was ready/)
  assert.equal(await verified, false)
  assert.equal(ask.mock.callCount(), 0)
})

test('a late keyboard-interactive reply cannot answer on a closed transport', async t => {
  let answer
  const { conn, ready } = startHandshake(() => new Promise(resolve => { answer = resolve }))
  const finish = t.mock.fn()
  conn.emit('keyboard-interactive', 'MFA', '', '', [{ prompt: 'OTP:', echo: false }], finish)
  conn.emit('close')
  answer(['123456'])
  await assert.rejects(ready, /closed before it was ready/)
  assert.equal(finish.mock.callCount(), 0)
})

test('only closing the connection that owns an open prompt stops further retries', async t => {
  const ws = { s: t.mock.fn(), once: () => {} }
  const session = { initOptions: {}, ws }
  session.prompts = new InteractivePrompts(session)
  const upstream = new EventEmitter()
  upstream.connect = () => {}
  const ready = handshake(session, upstream, {}, { host: 'jump.invalid' }, {})
  upstream.emit('ready')
  await ready

  const answer = session.prompts.ask(credentialPrompt('destination password', 'password'), null, upstream)
  session.prompts.abort(new EventEmitter(), new Error('previous attempt closed'))
  assert.equal(session.prompts.aborted, false)
  assert.equal(ws.s.mock.callCount(), 1)

  upstream.emit('close')
  await assert.rejects(answer, { message: 'SSH connection closed' })
  assert.equal(session.prompts.aborted, true)
  assert.equal(ws.s.mock.calls[1].arguments[0].action, 'session-interactive-close')
})
