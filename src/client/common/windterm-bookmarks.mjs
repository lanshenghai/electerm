const windTermHomeDirectory = '$' + '{HomeDir}'

const defaultPorts = new Map([
  ['ssh', 22],
  ['telnet', 23]
])

const shellFields = new Map([
  ['win32', ['execWindows', 'execWindowsArgs']],
  ['darwin', ['execMac', 'execMacArgs']],
  ['linux', ['execLinux', 'execLinuxArgs']]
])

const serialParities = new Set(['none', 'even', 'odd', 'mark', 'space'])

function serialRecord (device, baud, bits, stop, parity, flow, title, groups) {
  const portPath = asText(device)
  const baudRate = Number(baud ?? 9600)
  const dataBits = Number(bits ?? 8)
  const stopBits = Number(stop ?? 1)
  parity = asText(parity).toLowerCase() || 'none'
  flow = asText(flow).toLowerCase()
  if (!portPath || !Number.isInteger(baudRate) || baudRate <= 0 ||
    ![5, 6, 7, 8].includes(dataBits) || ![1, 1.5, 2].includes(stopBits) ||
    !serialParities.has(parity) || !['', 'none', 'rts/cts', 'xon/xoff'].includes(flow)) return null
  const software = flow === 'xon/xoff'
  return {
    type: 'serial',
    path: portPath,
    baudRate,
    dataBits,
    stopBits,
    parity,
    rtscts: flow === 'rts/cts',
    xon: software,
    xoff: software,
    title: asText(title),
    groups
  }
}

// Split arguments as data. Windows preserves path backslashes and uses
// backslash runs before double quotes. POSIX also accepts single quotes.
function splitShellArguments (value, windows) {
  if (Array.isArray(value)) return value.every(arg => typeof arg === 'string') ? value : null
  const text = typeof value === 'string' ? value : ''
  const args = []
  let current = ''
  let quoted = ''
  let started = false

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '\\' && quoted !== "'") {
      if (windows) {
        let end = i
        while (text[end] === '\\') end++
        const count = end - i
        if (text[end] === '"') {
          current += '\\'.repeat(Math.floor(count / 2))
          if (count % 2) current += '"'
          else quoted = quoted ? '' : '"'
          i = end
        } else {
          current += '\\'.repeat(count)
          i = end - 1
        }
      } else if (i + 1 < text.length) {
        if (quoted !== '"' || /["\\$`\n]/.test(text[i + 1])) current += text[++i]
        else current += char
      } else {
        return null
      }
    } else if (char === '"' || (!windows && char === "'")) {
      if (!quoted || quoted === char) quoted = quoted ? '' : char
      else current += char
    } else if (!quoted && /\s/.test(char)) {
      if (started) args.push(current)
      started = false
      current = ''
      continue
    } else {
      current += char
    }
    started = true
  }
  if (quoted) return null
  if (started) args.push(current)
  return args
}

function joinShellArguments (args, windows) {
  return args.map(arg => {
    if (arg && !/[\s"'\\]/.test(arg)) return arg
    if (!windows) return '"' + arg.replace(/(["\\])/g, '\\$1') + '"'
    return '"' + arg.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, '$&$&') + '"'
  }).join(' ')
}

function shellRecord (target, args, directory, title, groups, platform) {
  const executable = asText(target)
  const fields = shellFields.get(platform)
  const argv = splitShellArguments(args, platform === 'win32')
  if (!fields || !executable || /[\0\r\n]/.test(executable) || !argv) return null
  const cwd = asText(directory)
  return {
    type: 'local',
    [fields[0]]: executable,
    [fields[1]]: argv,
    startDirectoryLocal: cwd === windTermHomeDirectory || cwd === '$(HomeDir)' ? '' : cwd,
    title: asText(title),
    groups
  }
}

async function stableId (kind, value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  return `windterm-${kind}-${hex}`
}

function asText (value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeHost (host) {
  return asText(host).replace(/^\[([^\]]+)\]$/, '$1').toLowerCase()
}

function normalizeRecord (type, host, port, username, title, groups) {
  host = normalizeHost(host)
  port = port == null || port === '' ? defaultPorts.get(type) : Number(port)
  if (!host || /[@\s/\\]/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return null
  }
  return { type, host, port, username: asText(username), title: asText(title), groups }
}

export function windTermRecord (session, platform) {
  if (!session) return null
  const type = asText(session['session.protocol']).toLowerCase()
  const target = asText(session['session.target'])
  const title = session['session.label']
  const groups = asText(session['session.group']).split('>').map(asText).filter(Boolean)
  if (type === 'serial') {
    return serialRecord(target || session['serial.target'], session['serial.baudRate'],
      session['serial.dataBits'], session['serial.stopBits'], session['serial.parity'],
      session['serial.flowControl'], title, groups)
  }
  if (type === 'shell') {
    return shellRecord(target, session['process.arguments'], session['process.workingDirectory'], title, groups, platform)
  }
  if (!defaultPorts.has(type)) return null
  const separator = target.lastIndexOf('@')
  const username = separator < 0 ? '' : target.slice(0, separator)
  const host = target.slice(separator + 1)
  return normalizeRecord(type, host, session['session.port'], username, title, groups)
}

export function electermGroupPaths (groups) {
  const byId = new Map(groups.map(group => [group.id, group]))
  const childIds = new Set(groups.flatMap(group => group.bookmarkGroupIds || []))
  const groupIdsByPath = new Map()
  const bookmarkPaths = new Map()
  const visited = new Set()

  function visit (group, parent = []) {
    if (!group || visited.has(group.id)) return
    visited.add(group.id)
    const title = asText(group.title)
    const parts = group.id === 'default' || !title ? parent : [...parent, title]
    const key = JSON.stringify(parts)
    if (!groupIdsByPath.has(key)) groupIdsByPath.set(key, { id: group.id, title: group.title })
    for (const id of group.bookmarkIds || []) {
      if (!bookmarkPaths.has(id)) bookmarkPaths.set(id, parts)
    }
    for (const id of group.bookmarkGroupIds || []) visit(byId.get(id), parts)
  }

  visit(byId.get('default'))
  for (const group of groups) {
    if (!childIds.has(group.id)) visit(group)
  }
  for (const group of groups) visit(group)
  return { bookmarkPaths, groupIdsByPath }
}

export function electermRecord (bookmark, bookmarkPaths, platform) {
  const type = asText(bookmark?.type).toLowerCase() || 'ssh'
  const groups = bookmarkPaths.get(bookmark?.id) || []
  if (groups.some(group => group.includes('>'))) return null
  if (type === 'serial') {
    const flow = bookmark.rtscts ? 'rts/cts' : bookmark.xon || bookmark.xoff ? 'xon/xoff' : 'none'
    return serialRecord(bookmark.path, bookmark.baudRate, bookmark.dataBits, bookmark.stopBits,
      bookmark.parity, flow, bookmark.title, groups)
  }
  if (type === 'local') {
    const fields = shellFields.get(platform)
    if (!fields) return null
    return shellRecord(bookmark[fields[0]], bookmark[fields[1]], bookmark.startDirectoryLocal,
      bookmark.title, groups, platform)
  }
  if (!defaultPorts.has(type)) return null
  return normalizeRecord(type, bookmark?.host, bookmark?.port, bookmark?.username, bookmark?.title, groups)
}

export function newRecords (source, destination) {
  const known = new Set(destination.filter(Boolean).map(record => JSON.stringify(record)))
  return source.filter(record => {
    if (!record) return false
    const key = JSON.stringify(record)
    if (known.has(key)) return false
    known.add(key)
    return true
  })
}

export async function buildElectermImport (records, groupIdsByPath) {
  const bookmarkGroups = new Map()
  const bookmarks = []
  async function ensureGroup (parts) {
    const key = JSON.stringify(parts)
    const existing = groupIdsByPath.get(key)
    const id = existing?.id ?? (parts.length ? await stableId('group', parts) : 'default')
    let group = bookmarkGroups.get(id)
    if (!group) {
      group = { id, title: existing?.title || parts.at(-1) || 'default', bookmarkIds: [], bookmarkGroupIds: [] }
      bookmarkGroups.set(id, group)
      if (parts.length > 1) {
        const parent = await ensureGroup(parts.slice(0, -1))
        parent.bookmarkGroupIds.push(id)
      }
    }
    return group
  }

  for (const record of records) {
    const { type, ...fields } = record
    const { groups, ...bookmark } = fields
    // Preserve IDs generated by earlier versions of the importer.
    const id = await stableId('bookmark', type === 'ssh' ? fields : record)
    bookmarks.push({ id, type, ...bookmark })
    const group = await ensureGroup(groups)
    group.bookmarkIds.push(id)
  }
  return { bookmarks, bookmarkGroups: Array.from(bookmarkGroups.values()) }
}

export function buildWindTermSession (record, platform) {
  const { type, host, port, username, title, groups } = record
  const base = {
    'session.group': groups.join('>'),
    'session.label': title,
    'session.uuid': globalThis.crypto.randomUUID()
  }
  if (type === 'serial') {
    return {
      ...base,
      'session.protocol': 'Serial',
      'session.target': record.path,
      'serial.baudRate': record.baudRate,
      'serial.dataBits': record.dataBits,
      'serial.stopBits': record.stopBits,
      'serial.parity': record.parity[0].toUpperCase() + record.parity.slice(1),
      'serial.flowControl': record.rtscts ? 'RTS/CTS' : record.xon ? 'XON/XOFF' : 'None'
    }
  }
  if (type === 'local') {
    const [exec, args] = shellFields.get(platform)
    return {
      ...base,
      'session.protocol': 'Shell',
      'session.target': record[exec],
      'process.arguments': joinShellArguments(record[args], platform === 'win32'),
      'process.workingDirectory': record.startDirectoryLocal || windTermHomeDirectory
    }
  }
  return {
    ...base,
    'session.port': port,
    'session.protocol': type === 'telnet' ? 'Telnet' : 'SSH',
    'session.target': username ? `${username}@${host}` : host
  }
}
