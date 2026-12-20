import classNames from 'classnames'

export default function SideIcon (props) {
  const {
    show,
    className,
    title = '',
    active,
    onClick,
    children
  } = props
  if (show === false) {
    return null
  }
  const cls = classNames(className, 'control-icon-wrap', {
    active
  })
  if (onClick) {
    return (
      <button
        type='button'
        className={cls}
        title={title}
        aria-label={title}
        aria-expanded={active}
        onClick={onClick}
      >
        {children}
      </button>
    )
  }
  return (
    <div
      className={cls}
      title={title}
    >
      {children}
    </div>
  )
}
