/**
 * label maintenance for the quick command settings list: rename or delete a
 * label across every quick command at once. One-click rename by design -
 * labels are edited here, not per quick command.
 */
import { useState } from 'react'
import { Modal, Button, Input, Popconfirm, Empty } from 'antd'
import {
  EditOutlined,
  DeleteOutlined,
  CheckOutlined,
  CloseOutlined
} from '@ant-design/icons'

const e = window.translate

export default function QmLabelManager ({ labels, onClose }) {
  // { label, value } of the row being renamed, null when none is
  const [editing, setEditing] = useState(null)

  function saveRename () {
    const value = (editing?.value || '').trim()
    if (!value || value === editing.label) {
      setEditing(null)
      return
    }
    window.store.renameQmLabel(editing.label, value)
    setEditing(null)
  }

  return (
    <Modal
      open
      title={e('labels')}
      onCancel={onClose}
      footer={null}
      width={420}
      className='qm-label-manager-modal'
    >
      <div className='qm-label-manager'>
        {labels.length === 0
          ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
          : labels.map(({ label, count }) => (
            <div className='qm-label-manager-row' key={label}>
              {editing?.label === label
                ? (
                  <>
                    <Input
                      autoFocus
                      className='qm-label-manager-input'
                      value={editing.value}
                      onChange={ev => setEditing({ label, value: ev.target.value })}
                      onPressEnter={saveRename}
                    />
                    <Button
                      size='small'
                      type='primary'
                      icon={<CheckOutlined />}
                      title={e('ok')}
                      disabled={!editing.value.trim()}
                      onClick={saveRename}
                    />
                    <Button
                      size='small'
                      icon={<CloseOutlined />}
                      title={e('cancel')}
                      onClick={() => setEditing(null)}
                    />
                  </>
                  )
                : (
                  <>
                    <span className='qm-label-manager-name elli' title={label}>
                      {label}
                    </span>
                    <span className='qm-label-manager-count'>{count}</span>
                    <Button
                      size='small'
                      icon={<EditOutlined />}
                      title={e('rename')}
                      onClick={() => setEditing({ label, value: label })}
                    />
                    <Popconfirm
                      title={`${e('del')}?`}
                      okText={e('del')}
                      cancelText={e('cancel')}
                      onConfirm={() => window.store.delQmLabel(label)}
                    >
                      <Button
                        size='small'
                        danger
                        icon={<DeleteOutlined />}
                        title={e('del')}
                      />
                    </Popconfirm>
                  </>
                  )}
            </div>
          ))}
      </div>
    </Modal>
  )
}
