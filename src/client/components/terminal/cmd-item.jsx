import React from 'react'
import { CloseCircleOutlined } from '@ant-design/icons'
import classnames from 'classnames'
import { WHOLE_WORD_PREFIX } from '../../common/cmd-matcher'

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
  const { rank } = item
  const rankedByExecution = rank?.prefix === WHOLE_WORD_PREFIX
  const rankValue = rankedByExecution ? rank.executionOrder || '—' : rank?.score.toFixed(2)
  const rankDetails = rank
    ? `Prefix rank ${rank.prefix} · ${rankedByExecution ? 'Execution order' : 'Score'} ${rankValue} · Last used ${rank.time ? new Date(rank.time).toLocaleString() : '—'}`
    : 'No text match'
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
      {!isPassword && (
        <span className='suggestion-rank' title={rankDetails}>
          #{index + 1} · {rank ? `P${rank.prefix} / ${rankValue}` : '—'}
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
