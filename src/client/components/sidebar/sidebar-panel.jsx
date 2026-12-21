/**
 * bookmark select
 */

import { memo, useState, lazy, Suspense } from 'react'
import BookmarkWrap from './bookmark'
import LazyBoundary from '../common/lazy-boundary'

// the bookmark picker pulls antd Tree/Select and the group-tree formatters; it
// is only reachable from the "select bookmarks" control, so keep it out of the
// startup bundle and mount it on first open.
const MultiSelectModal = lazy(() => import('../common/multi-select-modal'))

const e = window.translate

export default memo(function SidebarPanel () {
  const [openSelectModal, setOpenSelectModal] = useState(false)
  return (
    <div
      className='sidebar-panel bookmarks-panel animate-fast'
    >
      <h2 className='sidebar-panel-heading pd2'>{e('bookmarks')}</h2>
      <BookmarkWrap onOpenBookmarks={() => setOpenSelectModal(true)} />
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
