import { Button } from 'antd'
import { auto } from 'manate/react'
import BookmarkEditPanel from '../bookmark-form/edit-panel'
import { RobotOutlined } from '@ant-design/icons'
import LogoElem from '../common/logo-elem.jsx'
import HistoryPanel from '../sidebar/history'
import QuickConnect from './quick-connect'
import { isAIDisabled } from '../../common/ai-feature'
import './no-session.styl'

const e = window.translate

export default auto(function NoSessionPanel ({ height, onNewTab, onNewSsh, batch }) {
  const { store } = window
  const bookmark = batch === 0 && !store.tabs.length && store.bookmarkEditors['']
  if (bookmark) {
    return (
      <div className='no-sessions' style={{ textAlign: 'start' }}>
        <BookmarkEditPanel store={store} item={bookmark} tabId='' tabsHeight={0} visible />
      </div>
    )
  }
  const props = {
    style: {
      height: height + 'px'
    }
  }
  const handleClick = () => {
    window.openTabBatch = batch
  }

  const handleCreateAIBookmark = () => {
    window.store.onNewSshAI()
  }

  const newTabDom = window.store.hasNodePty
    ? (
      <Button
        onClick={onNewTab}
        className='add-new-tab-btn'
      >
        {e('newTab')}
      </Button>
      )
    : null
  return (
    <div className='no-sessions electerm-logo-bg' {...props}>
      <div className='no-session-btns'>
        {newTabDom}
        <Button
          onClick={onNewSsh}
        >
          {e('newBookmark')}
        </Button>
        {!isAIDisabled() && (
          <Button
            onClick={handleCreateAIBookmark}
            icon={<RobotOutlined />}
          >
            {e('createBookmarkByAI')}
          </Button>
        )}
        <QuickConnect batch={batch} />
      </div>
      <div className='no-session-logo'>
        <LogoElem />
      </div>
      <div className='no-session-history' onClick={handleClick}>
        <HistoryPanel sort />
      </div>
    </div>
  )
})
