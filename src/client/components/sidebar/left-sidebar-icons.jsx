/**
 * renders the customizable far-left sidebar icons.
 *
 * which icons appear, and in what order, is driven by `iconIds`
 * (from config.leftSideBarIcons). The "about", "hide sidebar" and
 * "file transfer" icons are not customizable — they are rendered
 * directly by the parent (sidebar/index.jsx). History and command history
 * are always available beside Bookmarks so older configurations still have
 * their entries.
 */

import {
  AppstoreOutlined,
  BookOutlined,
  CloudSyncOutlined,
  CodeOutlined,
  HistoryOutlined,
  PictureOutlined,
  PieChartFilled,
  PlusCircleOutlined,
  SettingOutlined,
  ThunderboltOutlined
} from '@ant-design/icons'
import { Badge, Popover } from 'antd'
import { useState } from 'react'
import SideIcon from './side-icon'
import QuickConnect from '../tabs/quick-connect'
import { settingMap } from '../../common/constants'
import { normalizeLeftSideBarIcons } from '../../common/left-sidebar-icon-defs'

const e = window.translate

export default function LeftSidebarIcons (props) {
  const {
    iconIds,
    handleClickBookmark,
    handleClickHistory,
    handleClickCmdHistory,
    onNewSsh,
    openSetting,
    openSettingSync,
    openTerminalThemes,
    openWidgetsModal,
    closeBookmarks,
    bookmarksActive,
    historyActive,
    cmdHistoryActive,
    themeActive,
    settingActive,
    syncActive,
    widgetsActive,
    isSyncingSetting,
    widgetInstancesLength
  } = props

  const ids = normalizeLeftSideBarIcons(iconIds)
  const [quickConnectOpen, setQuickConnectOpen] = useState(false)

  const registry = {
    newBookmark: (
      <SideIcon
        key='newBookmark'
        title={e('newBookmark')}
      >
        <PlusCircleOutlined
          className='font22 iblock control-icon'
          onClick={onNewSsh}
        />
      </SideIcon>
    ),
    quickConnect: (
      <Popover
        key='quickConnect'
        content={<QuickConnect inputOnly />}
        trigger='click'
        placement='right'
        open={quickConnectOpen}
        onOpenChange={open => {
          if (open) closeBookmarks()
          setQuickConnectOpen(open)
        }}
      >
        <button
          type='button'
          className={`control-icon-wrap${quickConnectOpen ? ' active' : ''}`}
          title={e('quickConnect')}
          aria-label={e('quickConnect')}
          aria-expanded={quickConnectOpen}
        >
          <ThunderboltOutlined className='font20 iblock control-icon' />
        </button>
      </Popover>
    ),
    bookmarks: (
      <SideIcon
        key='bookmarks'
        title={e(settingMap.bookmarks)}
        active={bookmarksActive}
        className='sidebar-panel-toggle bookmark-sidebar-toggle'
        onClick={handleClickBookmark}
      >
        <BookOutlined
          className='font20 iblock control-icon'
        />
      </SideIcon>
    ),
    history: (
      <SideIcon
        key='history'
        title={e('history')}
        active={historyActive}
        className='sidebar-panel-toggle history-sidebar-toggle'
        onClick={handleClickHistory}
      >
        <HistoryOutlined className='font20 iblock control-icon' />
      </SideIcon>
    ),
    cmdHistory: (
      <SideIcon
        key='cmdHistory'
        title={e('cmdHistory')}
        active={cmdHistoryActive}
        className='sidebar-panel-toggle cmd-history-sidebar-toggle'
        onClick={handleClickCmdHistory}
      >
        <CodeOutlined className='font20 iblock control-icon' />
      </SideIcon>
    ),
    terminalThemes: (
      <SideIcon
        key='terminalThemes'
        title={e(settingMap.terminalThemes)}
        active={themeActive}
      >
        <PictureOutlined
          className='font20 iblock pointer control-icon'
          onClick={openTerminalThemes}
        />
      </SideIcon>
    ),
    setting: (
      <SideIcon
        key='setting'
        title={e(settingMap.setting)}
        active={settingActive}
      >
        <SettingOutlined
          className='iblock font20 control-icon'
          onClick={openSetting}
        />
      </SideIcon>
    ),
    settingSync: (
      <SideIcon
        key='settingSync'
        title={e('settingSync')}
        active={syncActive}
      >
        <Badge
          count={isSyncingSetting && <PieChartFilled spin className='font12 color-green' aria-hidden />}
          className='control-icon'
          role='button'
          tabIndex={0}
          aria-label={e('settingSync')}
          aria-busy={isSyncingSetting}
          onClick={openSettingSync}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              openSettingSync()
            }
          }}
        >
          <CloudSyncOutlined className='iblock font20' />
        </Badge>
      </SideIcon>
    ),
    widgets: (
      <SideIcon
        key='widgets'
        title={e('widgets')}
        active={widgetsActive}
      >
        <Badge
          count={widgetInstancesLength}
          size='small'
          offset={[0, 0]}
          color='green'
          overflowCount={99}
        >
          <AppstoreOutlined
            className='iblock font20 control-icon'
            onClick={openWidgetsModal}
          />
        </Badge>
      </SideIcon>
    )
  }

  // Keep history reachable with sidebar icon lists saved before it had its own panel.
  const historyIndex = ids.indexOf('bookmarks') + 1
  const visibleIds = [...ids]
  visibleIds.splice(historyIndex, 0, 'history')
  // Command history follows session history in the icon bar. Neither id is
  // part of a saved config (see left-sidebar-icon-defs.js), so this can not
  // duplicate an icon the user placed themselves.
  const cmdHistoryIndex = visibleIds.indexOf('history') + 1
  visibleIds.splice(cmdHistoryIndex, 0, 'cmdHistory')
  return visibleIds.map(id => registry[id] || null)
}
