/**
 * a collapsible label heading with the quick commands under it, used by
 * the quick command panel and the settings list. In batch management the
 * heading carries a checkbox that selects every quick command under it.
 */
import { CaretRightOutlined, TagOutlined } from '@ant-design/icons'
import { Checkbox } from 'antd'
import classNames from 'classnames'

const e = window.translate

export default function QmLabelGroup (props) {
  const {
    label,
    count,
    collapsed,
    className,
    children,
    onSelectAll,
    selectedCount = 0,
    selectableCount
  } = props
  function handleToggle () {
    window.store.toggleQmLabelCollapsed(label)
  }
  // the checkbox tracks the items that can be selected; without an explicit
  // count every item in the group counts
  const selectable = selectableCount == null ? count : selectableCount
  return (
    <div className={classNames('qm-label-group', className, { collapsed })}>
      <div
        className='qm-label-head pointer'
        onClick={handleToggle}
        role='button'
        aria-expanded={!collapsed}
      >
        {/* the wrapper swallows the click, so toggling the checkbox does
            not also collapse the group */}
        {onSelectAll && (
          <span
            className='qm-label-group-check'
            onClick={ev => ev.stopPropagation()}
          >
            <Checkbox
              checked={selectable > 0 && selectedCount >= selectable}
              indeterminate={selectedCount > 0 && selectedCount < selectable}
              onChange={onSelectAll}
            />
          </span>
        )}
        <CaretRightOutlined className='qm-label-caret' />
        <TagOutlined className={classNames('qm-label-icon', { 'qm-no-label': !label })} />
        <span className='qm-label-name elli'>
          {label || e('default')}
        </span>
        <span className='qm-label-count'>{count}</span>
      </div>
      {collapsed ? null : <div className='qm-label-items'>{children}</div>}
    </div>
  )
}
