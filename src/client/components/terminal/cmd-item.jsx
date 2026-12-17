import React from 'react'
import { CloseCircleOutlined } from '@ant-design/icons'
import classnames from 'classnames'

const SuggestionItem = ({ item, index, selected, onSelect, onHover, onDelete }) => {
  const handleClick = () => {
    onSelect(item)
  }

  const handleMouseEnter = () => {
    onHover?.(index)
  }

  const handleDelete = (e) => {
    e.stopPropagation()
    onDelete(item)
  }

  const isPassword = item.type === 'PW'
  const displayText = isPassword
    ? '••••••••'
    : item.command

  return (
    <div
      className={classnames('suggestion-item', { selected })}
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
    >
      <span className='suggestion-command'>
        {displayText}
      </span>
      {item.hint && (
        <span className='suggestion-hint'>
          {item.hint}
        </span>
      )}
      <span className='suggestion-type'>
        {item.type}
      </span>
      {item.type === 'H' && (
        <CloseCircleOutlined
          className='suggestion-delete'
          onClick={handleDelete}
        />
      )}
    </div>
  )
}

export default SuggestionItem
