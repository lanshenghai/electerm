import { auto } from 'manate/react'
import BookmarkForm from './index'
import { settingMap } from '../../common/constants'
import './edit-panel.styl'

export default auto(function BookmarkEditPanel ({ tab, tabsHeight }) {
  const { store } = window
  const tabId = tab.id
  const item = store.bookmarkEditors[tabId]
  if (!item) {
    return null
  }
  const close = () => store.delTab(tabId)
  const formProps = {
    store,
    formData: item,
    formName: `bookmark-editor-${tabId}`,
    type: settingMap.bookmarks,
    hide: close,
    setSettingItem: item => {
      if (store.bookmarkEditors[tabId]) store.bookmarkEditors[tabId] = item
    },
    inTab: true,
    onDirtyChange: dirty => store.updateTab(tabId, { isBookmarkDirty: dirty }),
    config: store.config,
    bookmarkGroups: store.bookmarkGroups,
    bookmarks: store.bookmarks,
    widgetInstancesLength: store.widgetInstances.length,
    serials: store.serials,
    loaddingSerials: store.loaddingSerials
  }

  return (
    <div
      className='bookmark-edit-panel'
      style={{ top: tabsHeight }}
    >
      <BookmarkForm key={item.id} {...formProps} />
    </div>
  )
})
