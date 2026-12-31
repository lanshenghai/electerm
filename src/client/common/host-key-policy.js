import getSourceBookmark from './get-source-bookmark.js'
import english from './locales/en_us.js'
import chinese from './locales/zh_cn.js'

export function hostKeyText (key) {
  const language = window.store?.config?.language || window.initLanguage || 'en_us'
  const fallback = language.startsWith('zh') ? chinese : english
  return window.getLang?.()?.[key] || fallback[key]
}

export function normalizeHostKeyPolicy (policy) {
  if (policy === 'trust') return 'update'
  return policy === 'update' || policy === 'reject' ? policy : 'ask'
}

export function hostKeyActions (status) {
  if (status !== 'mismatch') {
    return hostKeyPolicyField.options.map(({ value, label }) => ({ policy: value, label }))
  }
  return [
    { policy: 'ask', label: hostKeyText('hostKeyAskNext') },
    { policy: 'update', label: hostKeyText('hostKeyUpdateNext') },
    { policy: 'reject', reject: true, label: hostKeyText('hostKeyRejectAlways') }
  ]
}

export const hostKeyPolicyField = {
  type: 'select',
  name: 'hostKeyPolicy',
  label: () => hostKeyText('hostKeyPolicy'),
  get options () {
    return [
      { value: 'ask', label: hostKeyText('hostKeyPolicyAsk') },
      { value: 'update', label: hostKeyText('hostKeyPolicyUpdate') },
      { value: 'reject', label: hostKeyText('hostKeyPolicyReject') }
    ]
  }
}

export function policyBookmark (tab, target, store) {
  if (!target || !tab || tab.shareFrom) return
  const bookmark = getSourceBookmark(tab, { bookmarks: store.bookmarks })
  if (!bookmark || (bookmark.type && !['ssh', 'remote'].includes(bookmark.type))) return
  if ([tab, bookmark].every(item => item.host === target.host &&
    Number(item.port || 22) === Number(target.port || 22))) return bookmark
}

export function saveHostKeyPolicy (tabId, target, store, source, policy) {
  const current = store.tabs.find(item => item.id === tabId)
  const bookmark = policyBookmark(current, target, store)
  if (!bookmark || bookmark.id !== source.id || normalizeHostKeyPolicy(bookmark.hostKeyPolicy) !== source.policy) return false
  store.editItem(bookmark.id, { hostKeyPolicy: policy }, 'bookmarks')
  store.updateTab(tabId, { hostKeyPolicy: policy })
  return true
}
