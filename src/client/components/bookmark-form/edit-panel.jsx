import { auto } from 'manate/react'
import BookmarkForm from './index'
import { settingMap } from '../../common/constants'
import './edit-panel.styl'

export default auto(function BookmarkEditPanel (props) {
  const { store, item, tabId, tabsHeight, visible } = props
  const close = () => store.hideBookmarkEditPanel(tabId)
  const formProps = {
    store,
    formData: item,
    formName: `bookmark-editor-${tabId}`,
    type: settingMap.bookmarks,
    hide: close,
    setSettingItem: item => store.openBookmarkEditPanel(item, tabId),
    onClose: close,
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
      hidden={!visible}
    >
      <BookmarkForm key={item.id} {...formProps} />
    </div>
  )
})
