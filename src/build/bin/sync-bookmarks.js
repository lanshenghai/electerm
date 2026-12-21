const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')

const usage = `Usage:
  node src/build/bin/sync-bookmarks.js --windterm user.sessions --electerm bookmarks.json [--out new-directory]

Without --out, print counts only. With --out, create an Electerm import file
and a merged WindTerm user.sessions in a new directory. Inputs stay untouched.
Supports SSH, Telnet, Serial, and local Shell bookmarks for the current OS. Existing entries take precedence.`

function readJson (filename) {
  return JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''))
}

async function main () {
  const { values } = parseArgs({
    options: {
      windterm: { type: 'string' },
      electerm: { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    }
  })
  if (values.help) {
    console.log(usage)
    return
  }
  if (!values.windterm || !values.electerm) throw new Error(usage)

  const windTermSessions = readJson(values.windterm)
  const exported = readJson(values.electerm)
  const bookmarks = Array.isArray(exported) ? exported : exported?.bookmarks
  const groups = Array.isArray(exported) ? [] : (exported?.bookmarkGroups ?? [])
  if (!Array.isArray(windTermSessions) || !Array.isArray(bookmarks) || !Array.isArray(groups)) {
    throw new Error('Expected a WindTerm session array and an Electerm bookmarks export')
  }

  const {
    buildElectermImport,
    buildWindTermSession,
    electermGroupPaths,
    electermRecord,
    newRecords,
    windTermRecord
  } = await import('../../client/common/windterm-bookmarks.mjs')
  const { bookmarkPaths, groupIdsByPath } = electermGroupPaths(groups)
  const windTermRecords = windTermSessions.map(session => windTermRecord(session, process.platform))
  const electermRecords = bookmarks.map(bookmark => electermRecord(bookmark, bookmarkPaths, process.platform))
  const toElecterm = newRecords(windTermRecords, electermRecords)
  const toWindTerm = newRecords(electermRecords, windTermRecords)

  console.log(`New Electerm bookmarks: ${toElecterm.length}`)
  console.log(`New WindTerm sessions: ${toWindTerm.length}`)
  console.log(`Unsupported or invalid entries skipped: WindTerm ${windTermRecords.filter(record => !record).length}, Electerm ${electermRecords.filter(record => !record).length}`)
  if (!values.out) return

  fs.mkdirSync(values.out)
  const write = (filename, rows) => {
    fs.writeFileSync(path.join(values.out, filename), JSON.stringify(rows, null, 2) + '\n', { flag: 'wx' })
  }
  write('electerm-import.json', await buildElectermImport(toElecterm, groupIdsByPath))
  write('user.sessions', [...windTermSessions, ...toWindTerm.map(record => buildWindTermSession(record, process.platform))])
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
