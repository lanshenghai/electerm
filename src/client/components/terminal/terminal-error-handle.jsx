import { memo } from 'react'
import {
  Button,
  Alert
} from 'antd'

const e = window.translate

export default memo(function TerminalErrorHandle ({
  errorMessage,
  showEditBookmarkButton,
  onEditBookmark
}) {
  if (!errorMessage) {
    return null
  }

  // MobaXterm/WindTerm style: one compact line. The edit-bookmark button
  // used to ride on the Alert `description`, which made antd add its
  // `-with-description` layout: a heading-sized (24px) icon and a second
  // row, turning the marker into a banner that covered the pane and its
  // history. Keeping everything in `title` leaves the small banner icon,
  // and .ant-alert-title survives as the e2e locator (0101).
  const title = (
    <span className='terminal-error-title'>
      <span className='terminal-error-message' title={errorMessage}>{errorMessage}</span>
      {showEditBookmarkButton && (
        <Button
          size='small'
          className='terminal-error-edit-btn'
          onClick={onEditBookmark}
        >
          {e('edit')} {e('bookmarks')}
        </Button>
      )}
    </span>
  )

  return (
    <Alert
      className='terminal-error-handle'
      title={title}
      type='error'
      showIcon
      banner
    />
  )
})
