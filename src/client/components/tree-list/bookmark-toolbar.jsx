import {
  BookOutlined,
  FolderOutlined,
  ImportOutlined,
  ExportOutlined,
  CodeOutlined,
  MenuOutlined,
  EditOutlined,
  ArrowsAltOutlined,
  ShrinkOutlined,
  SelectOutlined
} from '@ant-design/icons'
import { Button, Space, Dropdown, Flex } from 'antd'
import copy from 'json-deep-copy'
import time from '../../common/time'
import download from '../../common/download'
import Upload, { openFileSelect } from '../common/upload'
import { beforeBookmarkUpload, bookmarkUpload } from './bookmark-upload'

const e = window.translate

export default function BookmarkToolbar (props) {
  const {
    onNewBookmark,
    onNewBookmarkGroup,
    onBulkEdit,
    onOpenBookmarks,
    compact,
    onSshConfigs,
    bookmarkGroups,
    bookmarks
  } = props
  const beforeUpload = beforeBookmarkUpload

  const handleDownload = () => {
    const txt = JSON.stringify({
      bookmarkGroups: copy(bookmarkGroups || []),
      bookmarks: copy(bookmarks || [])
    }, null, 2)
    const stamp = time(undefined, 'YYYY-MM-DD-HH-mm-ss')
    download('bookmarks-' + stamp + '.json', txt)
  }
  const handleToggleEdit = onBulkEdit || (() => {
    window.store.bookmarkSelectMode = true
  })
  const handleImport = async (overwrite = false) => {
    const file = await openFileSelect()
    if (file) await bookmarkUpload(file, { overwrite })
  }
  const titleNew = `${e('new')} ${e('bookmarks')}`
  const titleEdit = `${e('new')} ${e('bookmarkCategory')}`
  const items = [
    {
      label: titleNew,
      onClick: onNewBookmark,
      icon: <BookOutlined />
    },
    {
      label: titleEdit,
      onClick: onNewBookmarkGroup,
      icon: <FolderOutlined />
    },
    {
      label: e('edit'),
      onClick: handleToggleEdit,
      icon: <EditOutlined />
    },
    {
      label: e('import'),
      onClick: () => handleImport(),
      icon: <ImportOutlined />
    },
    {
      label: 'Import and replace bookmarks with matching IDs',
      onClick: () => handleImport(true),
      icon: <ImportOutlined />
    },
    {
      label: e('export'),
      onClick: handleDownload,
      icon: <ExportOutlined />
    },
    {
      label: e('loadSshConfigs'),
      onClick: onSshConfigs,
      icon: <CodeOutlined />
    }
  ]

  const ddProps = {
    menu: {
      items
    }
  }

  return (

    <div className='bookmark-toolbar pd1b pd1r'>
      <Flex wrap gap={4} justify='space-between' align='center'>
        <div>
          <Space.Compact size={compact ? 'small' : 'middle'}>
            <Button onClick={onNewBookmark} title={titleNew} icon={<BookOutlined className='with-plus' />} />
            <Button onClick={onNewBookmarkGroup} title={titleEdit} icon={<FolderOutlined className='with-plus' />} />
            <Button
              icon={<EditOutlined />}
              onClick={handleToggleEdit}
              title={e('edit')}
            />
            <Button
              icon={<ExportOutlined />}
              onClick={handleDownload}
              title={e('export')}
              className='download-bookmark-icon'
            />
            <Upload
              beforeUpload={beforeUpload}
              fileList={[]}
              className='upload-bookmark-icon'
            >
              <Button
                icon={<ImportOutlined />}
                title={e('importFromFile')}
              />
            </Upload>
            <Button onClick={onSshConfigs} title={e('loadSshConfigs')} icon={<CodeOutlined />} />
          </Space.Compact>
        </div>
        {onOpenBookmarks && (
          <Space.Compact size='small'>
            <Button
              icon={<ArrowsAltOutlined />}
              title={e('expandAll')}
              onClick={() => window.store.expandBookmarks()}
            />
            <Button
              icon={<ShrinkOutlined />}
              title={e('collapseAll')}
              onClick={() => window.store.collapseBookmarks()}
            />
            <Button
              icon={<SelectOutlined />}
              title={e('open') + ' ' + e('bookmarks')}
              onClick={onOpenBookmarks}
            />
          </Space.Compact>
        )}
        <div>
          <Dropdown {...ddProps}>
            <MenuOutlined />
          </Dropdown>
        </div>
      </Flex>
    </div>
  )
}
