/**
 * bookmark select
 */

import { memo, useState, lazy, Suspense } from 'react'
import BookmarkWrap from './bookmark'
import History from './history'
import { Tabs } from 'antd'
import LazyBoundary from '../common/lazy-boundary'

// the bookmark picker pulls antd Tree/Select and the group-tree formatters; it
// is only reachable from the "select bookmarks" control, so keep it out of the
// startup bundle and mount it on first open.
const MultiSelectModal = lazy(() => import('../common/multi-select-modal'))

const e = window.translate

export default memo(function SidebarPanel (props) {
  const { sidebarPanelTab } = props
  const { store } = window
  const [openSelectModal, setOpenSelectModal] = useState(false)
  const tabsProps = {
    activeKey: sidebarPanelTab,
    onChange: store.handleSidebarPanelTab,
    items: [
      {
        key: 'bookmarks',
        label: e('bookmarks'),
        children: null
      },
      {
        key: 'history',
        label: e('history'),
        children: null
      }
    ]
  }
  return (
    <div
      className='sidebar-panel bookmarks-panel animate-fast'
    >
      <div className='sidebar-panel-tabs pd1y pd2x'>
        <Tabs {...tabsProps} />
      </div>
      {
        sidebarPanelTab === 'bookmarks'
          ? <BookmarkWrap onOpenBookmarks={() => setOpenSelectModal(true)} />
          : <History store={store} />
      }
      {openSelectModal && (
        <LazyBoundary>
          <Suspense fallback={null}>
            <MultiSelectModal
              open
              onClose={() => setOpenSelectModal(false)}
            />
          </Suspense>
        </LazyBoundary>
      )}
    </div>
  )
})
