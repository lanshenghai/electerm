import {
  BgColorsOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  RightSquareOutlined
} from '@ant-design/icons'
import {
  Button,
  Dropdown,
  Popconfirm
} from 'antd'
import { useState } from 'react'
import CopyBookmark from '../bookmark-form/copy-bookmark'
import Modal from '../common/modal'
import {
  defaultBookmarkGroupId
} from '../../common/constants'

const e = window.translate

const groupDeletionLabels = {
  zh_cn: {
    question: '是否同时删除这个分类中的书签和子分类？下方数量只包含将被删除的子项。',
    keep: '仅删除分类',
    all: '删除分类及子项'
  },
  zh_tw: {
    question: '是否同時刪除這個分類中的書籤和子分類？下方數量只包含將被刪除的子項。',
    keep: '僅刪除分類',
    all: '刪除分類及子項'
  },
  en_us: {
    question: 'Also delete the bookmarks and categories inside this category? Only items that would be deleted are counted below.',
    keep: 'Delete category only',
    all: 'Delete category and contents'
  }
}

export default function TreeItemOp (props) {
  const [pendingDeleteItem, setPendingDeleteItem] = useState(null)
  const {
    item,
    isGroup,
    staticList,
    del,
    openAll,
    openMoveModal,
    editItem,
    addSubCat,
    duplicateItem
  } = props

  if (!item) {
    return null
  }

  const isDefaultGroup = item.id === defaultBookmarkGroupId
  const canShowSharedOps = !staticList && !isDefaultGroup

  const handleDel = (event) => {
    del(pendingDeleteItem || item, event)
    setPendingDeleteItem(null)
  }

  const handleDeleteOpenChange = (open) => {
    setPendingDeleteItem(open ? item : null)
  }

  const handleOpenMoveModal = (event) => {
    openMoveModal(event, item, isGroup)
  }

  const handleEditItem = (event) => {
    editItem(event, item, isGroup)
  }

  const handleAddSubCat = (event) => {
    addSubCat(event, item)
  }

  const handleDuplicateItem = (event) => {
    duplicateItem(event, item)
  }

  const handleOpenAll = () => {
    openAll(item)
  }

  const handleDeleteGroup = ({ domEvent }) => {
    domEvent.stopPropagation()
    const { store } = window
    const { groupIds, bookmarkIds } = store.getBookmarkGroupDeletion(item.id)
    const hasContents = item.bookmarkIds?.length || item.bookmarkGroupIds?.length
    const lang = store.config.language
    const labels = groupDeletionLabels[lang] || groupDeletionLabels.en_us
    const summary = `${e('bookmarkCategory')}: ${groupIds.length - 1} ? ${e('bookmarks')}: ${bookmarkIds.length}`
    const dialog = Modal.confirm({
      title: `${e('del')} ?${item.title}??`,
      okText: hasContents ? labels.keep : e('del'),
      cancelText: e('cancel'),
      onOk: () => store.delBookmarkGroup(item),
      content: hasContents
        ? (
          <div className='bookmark-group-delete-summary'>
            <p>{labels.question}</p>
            <p>{summary}</p>
            <Button
              danger
              onClick={() => {
                store.delBookmarkGroup(item, true)
                dialog.destroy()
              }}
            >
              {labels.all}
            </Button>
          </div>
          )
        : undefined
    })
  }

  const buttons = []

  if (!isGroup && item.id) {
    buttons.push(
      <CopyBookmark key='share-bookmark' getValues={() => item} />
    )
  }

  if (isGroup && !staticList) {
    buttons.push(
      <FolderAddOutlined
        key='new-tree'
        title={`${e('new')} ${e('bookmarkCategory')}`}
        onClick={handleAddSubCat}
      />
    )
  }

  if (isGroup && staticList) {
    buttons.push(
      <Dropdown
        key='group-menu'
        trigger={['click']}
        placement='bottomRight'
        menu={{
          items: [{
            key: 'open-all-tree',
            icon: <FolderOpenOutlined />,
            label: e('openAll'),
            onClick: handleOpenAll
          }, {
            key: 'rename-tree',
            icon: <EditOutlined />,
            label: e('rename'),
            onClick: ({ domEvent }) => handleEditItem(domEvent)
          }, {
            key: 'edit-appearance-tree',
            icon: <BgColorsOutlined />,
            label: `${e('edit')} ${e('icon')} / ${e('color')}`,
            onClick: ({ domEvent }) => editItem(domEvent, item, isGroup, true)
          }, !isDefaultGroup && {
            key: 'delete-group',
            icon: <DeleteOutlined />,
            label: e('del'),
            danger: true,
            onClick: handleDeleteGroup
          }].filter(Boolean)
        }}
      >
        <Button
          type='text'
          icon={<EllipsisOutlined />}
          aria-label={e('menu')}
          aria-haspopup='menu'
        />
      </Dropdown>
    )
  }

  if (!isGroup && item.id) {
    // Plain e('duplicate') reads "复制" in zh, the same tooltip the info-copy
    // dropdown above carries, so the two are indistinguishable; naming the
    // object makes the label unique in every locale.
    const duplicateTitle = `${e('duplicate')} ${e('bookmarks')}`
    buttons.push(
      <CopyOutlined
        key='duplicate-tree'
        title={duplicateTitle}
        aria-label={duplicateTitle}
        onClick={handleDuplicateItem}
      />
    )
  }

  if (canShowSharedOps) {
    buttons.push(
      <RightSquareOutlined
        key='move-tree'
        onClick={handleOpenMoveModal}
      />
    )
  }

  if (!isDefaultGroup && !staticList) {
    buttons.push(
      <Popconfirm
        key='delete-tree'
        title={e('del') + '?'}
        onConfirm={handleDel}
        onCancel={() => setPendingDeleteItem(null)}
        onOpenChange={handleDeleteOpenChange}
        okText={e('del')}
        cancelText={e('cancel')}
        placement='top'
      >
        <CloseOutlined title={e('del')} />
      </Popconfirm>
    )
  }

  const shouldShowEdit = !((staticList && isGroup) || (!staticList && !isGroup))
  if (shouldShowEdit) {
    buttons.push(
      <EditOutlined
        title={e('edit')}
        key='edit-tree'
        onClick={handleEditItem}
        className='edit-icon'
      />
    )
  }

  if (!buttons.length) {
    return null
  }

  return (
    <div
      className={`tree-item-op-wrap${pendingDeleteItem ? ' is-active' : ''}`}
    >
      {buttons}
    </div>
  )
}
