import download from '../../common/download'
import time from '../../common/time'
import Modal from '../common/modal'
import { openFileSelect } from '../common/upload'
import {
  buildWindTermSession,
  electermGroupPaths,
  electermRecord,
  newRecords,
  windTermRecord
} from '../../common/windterm-bookmarks.mjs'

const e = window.translate

const labels = {
  zh_cn: {
    title: 'WindTerm 合并摘要',
    invalid: '请选择有效的 WindTerm user.sessions 文件。',
    existing: '保留的 WindTerm 会话',
    added: '新增会话',
    duplicate: '跳过的重复书签',
    unsupported: '跳过的无效或不支持的书签',
    total: '合并后会话总数',
    output: '确认后将另存合并文件，原文件保持不变。'
  },
  zh_tw: {
    title: 'WindTerm 合併摘要',
    invalid: '請選擇有效的 WindTerm user.sessions 檔案。',
    existing: '保留的 WindTerm 工作階段',
    added: '新增工作階段',
    duplicate: '略過的重複書籤',
    unsupported: '略過的無效或不支援的書籤',
    total: '合併後工作階段總數',
    output: '確認後會另存合併檔案，原始檔案保持不變。'
  },
  en_us: {
    title: 'WindTerm merge summary',
    invalid: 'Choose a valid WindTerm user.sessions file.',
    existing: 'Existing WindTerm sessions kept',
    added: 'New sessions',
    duplicate: 'Duplicate bookmarks skipped',
    unsupported: 'Invalid or unsupported bookmarks skipped',
    total: 'Total sessions after merging',
    output: 'Confirm to save a merged copy. The original file stays in place.'
  }
}

export default async function exportWindTerm (bookmarks = [], bookmarkGroups = [], platform) {
  const { store } = window
  const label = labels[store.config.language] || labels.en_us
  try {
    const file = await openFileSelect()
    if (!file) return
    const text = file.fileContent ?? await window.fs.readFile(file.filePath)
    let sessions
    try {
      sessions = JSON.parse(String(text).replace(/^\uFEFF/, ''))
      if (!Array.isArray(sessions) || !sessions.every(row => typeof row?.['session.protocol'] === 'string')) {
        throw new Error(label.invalid)
      }
    } catch {
      throw new Error(label.invalid)
    }

    const { bookmarkPaths } = electermGroupPaths(bookmarkGroups)
    const records = bookmarks.map(bookmark => electermRecord(bookmark, bookmarkPaths, platform)).filter(Boolean)
    const additions = newRecords(records, sessions.map(session => windTermRecord(session, platform)))
    const counts = [
      [label.existing, sessions.length],
      [label.added, additions.length],
      [label.duplicate, records.length - additions.length],
      [label.unsupported, bookmarks.length - records.length],
      [label.total, sessions.length + additions.length]
    ]
    const content = (
      <div className='windterm-merge-summary'>
        <ul>
          {counts.map(([name, count]) => <li key={name}>{name}: {count}</li>)}
        </ul>
        {additions.length > 0 && (
          <>
            <ul style={{ maxHeight: 216, overflowY: 'auto', overflowWrap: 'anywhere' }}>
              {additions.map((record, index) => (
                <li key={index}>
                  {record.type.toUpperCase()} ? {[...record.groups, record.title || record.host || record.path || record.execWindows || record.execMac || record.execLinux].join(' / ')}
                </li>
              ))}
            </ul>
            <p>{label.output}</p>
          </>
        )}
      </div>
    )
    if (!additions.length) {
      Modal.info({ title: label.title, content })
      return
    }

    Modal.confirm({
      title: label.title,
      content,
      okText: e('save'),
      cancelText: e('cancel'),
      onOk: async () => {
        try {
          const merged = [...sessions, ...additions.map(record => buildWindTermSession(record, platform))]
          const stamp = time(undefined, 'YYYY-MM-DD-HH-mm-ss-SSS')
          await download(`windterm-merged-${stamp}.sessions`, JSON.stringify(merged, null, 2) + '\n')
        } catch (error) {
          store.onError(error)
        }
      }
    })
  } catch (error) {
    store.onError(error)
  }
}
