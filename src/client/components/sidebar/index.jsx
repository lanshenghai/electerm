import { useEffect } from 'react'
import {
  InfoCircleOutlined,
  UpCircleOutlined,
  AimOutlined,
  MenuFoldOutlined
} from '@ant-design/icons'
import { Tooltip } from 'antd'
import SideBarPanel from './sidebar-panel'
import MenuBtn from '../sys-menu/menu-btn'
import {
  settingMap,
  modals
} from '../../common/constants'
import SideIcon from './side-icon'
import SidePanel from './side-panel'
import LeftSidebarIcons from './left-sidebar-icons'
import HistoryPanel from './history'
import CmdHistory from '../footer/cmd-history'
import TransferList from './transfer-list'
import hasActiveInput from '../../common/has-active-input'
import './sidebar.styl'

const e = window.translate

export default function Sidebar (props) {
  const {
    upgradeInfo,
    settingTab,
    settingItem,
    isSyncingSetting,
    // expandable bookmarks/history panel
    leftSidePanelWidth,
    // far-left icon bar (43px; 0 when hidden)
    leftSideBarWidth,
    openedSideBar,
    showModal,
    showInfoModal,
    openWidgetsModal,
    zoom,
    leftSideBarIcons,
    widgetInstancesLength,
    isMobile
  } = props

  const { store } = window

  const handleClickOutside = (event) => {
    const { store } = window
    // Desktop panels stay open. The mobile drawer can dismiss on outside clicks.
    if (!store.isMobile || !store.openedSideBar || hasActiveInput()) {
      return
    }
    const target = event.target
    // Never treat the panel itself or the bookmark toggle button as "outside".
    // The very click that toggles the panel open lands on that button, so this
    // guard makes the toggle immune to event-ordering races — and, in dev hot
    // reloads, to stale listeners left behind by an older build.
    if (target.closest && (
      target.closest('.sidebar-panel') ||
      target.closest('.sidebar-panel-toggle')
    )) {
      return
    }
    store.setOpenedSideBar('')
  }

  useEffect(() => {
    document.addEventListener('click', handleClickOutside)
    return () => {
      document.removeEventListener('click', handleClickOutside)
    }
  }, [])

  const togglePanel = (panel) => {
    if (showModal) {
      store.showModal = 0
    }
    store.openLeftSidePanel(panel)
  }

  const handleClickBookmark = () => togglePanel('bookmarks')
  const handleClickHistory = () => togglePanel('history')
  const handleClickCmdHistory = () => togglePanel('cmdHistory')

  const handleShowUpgrade = () => {
    window.store.upgradeInfo.showUpgradeModal = true
  }

  const handleZoomReset = () => {
    store.onZoomReset()
  }

  const handleToggleSidebar = () => {
    store.toggleLeftSideBar()
  }

  const {
    onNewSsh,
    openSetting,
    openAbout,
    openSettingSync,
    openTerminalThemes,
    setLeftSidePanelWidth
  } = store
  const {
    showUpgradeModal,
    upgradePercent,
    checkingRemoteVersion,
    shouldUpgrade
  } = upgradeInfo
  const showSetting = showModal === modals.setting
  const settingActive = showSetting && settingTab === settingMap.setting && settingItem.id === 'setting-common'
  const syncActive = showSetting && settingTab === settingMap.setting && settingItem.id === 'setting-sync'
  const themeActive = showSetting && settingTab === settingMap.terminalThemes
  const bookmarksActive = openedSideBar === 'bookmarks'
  const historyActive = openedSideBar === 'history'
  const cmdHistoryActive = openedSideBar === 'cmdHistory'
  const widgetsActive = showSetting && settingTab === settingMap.widgets
  const closeBookmarks = () => {
    if (store.openedSideBar) store.handleCloseSidebar()
  }
  const openTool = action => () => {
    closeBookmarks()
    action()
  }
  const sideProps = openedSideBar
    ? {
        className: 'sidebar-list',
        style: {
          width: `${leftSidePanelWidth}px`
        }
      }
    : {
        className: 'sidebar-list'
      }
  const sidebarProps = {
    className: `sidebar type-${openedSideBar}${leftSideBarWidth === 0 ? ' collapsed' : ''}`,
    style: {
      width: leftSideBarWidth
    }
  }
  return (
    <div {...sidebarProps}>
      <div className='sidebar-bar btns'>
        <div className='control-icon-wrap'>
          <MenuBtn store={store} config={store.config} />
        </div>
        <LeftSidebarIcons
          iconIds={leftSideBarIcons}
          handleClickBookmark={handleClickBookmark}
          handleClickHistory={handleClickHistory}
          handleClickCmdHistory={handleClickCmdHistory}
          onNewSsh={openTool(onNewSsh)}
          openSetting={openTool(openSetting)}
          openSettingSync={openTool(openSettingSync)}
          openTerminalThemes={openTool(openTerminalThemes)}
          openWidgetsModal={openTool(widgetsActive ? store.hideSettingModal : openWidgetsModal)}
          closeBookmarks={closeBookmarks}
          bookmarksActive={bookmarksActive}
          historyActive={historyActive}
          cmdHistoryActive={cmdHistoryActive}
          themeActive={themeActive}
          settingActive={settingActive}
          syncActive={syncActive}
          widgetsActive={widgetsActive}
          isSyncingSetting={isSyncingSetting}
          widgetInstancesLength={widgetInstancesLength}
        />
        <TransferList onOpen={closeBookmarks} />
        {
          Math.round((zoom ?? 1) * 100) !== 100
            ? (
              <SideIcon
                title={e('resetzoom')}
              >
                <AimOutlined
                  className='iblock font16 control-icon zoom-reset-icon'
                  onClick={handleZoomReset}
                />
              </SideIcon>
              )
            : null
        }
        {
          !checkingRemoteVersion && !showUpgradeModal && shouldUpgrade
            ? (
              <Tooltip
                title={`${e('upgrading')} ${upgradePercent || 0}%`}
                placement='right'
              >
                <div
                  className='control-icon-wrap'
                >
                  <UpCircleOutlined
                    className='iblock font18 control-icon upgrade-icon'
                    onClick={handleShowUpgrade}
                  />
                </div>
              </Tooltip>
              )
            : null
        }
        <div className='sidebar-bar-utilities'>
          <SideIcon
            title={e('about')}
          >
            <InfoCircleOutlined
              className='iblock font16 control-icon open-about-icon'
              onClick={openTool(() => {
                if (showInfoModal) store.showInfoModal = false
                else openAbout()
              })}
            />
          </SideIcon>
          <SideIcon
            title={e('hide')}
          >
            <MenuFoldOutlined
              className='iblock font16 control-icon hide-sidebar-icon'
              onClick={handleToggleSidebar}
            />
          </SideIcon>
        </div>
      </div>
      <SidePanel
        sideProps={sideProps}
        setLeftSidePanelWidth={setLeftSidePanelWidth}
        leftSidePanelWidth={leftSidePanelWidth}
        leftSideBarWidth={leftSideBarWidth}
        isMobile={isMobile}
      >
        {cmdHistoryActive
          ? (
            <div className='sidebar-panel cmd-history-panel animate-fast'>
              <h2 className='sidebar-panel-heading pd2'>{e('cmdHistory')}</h2>
              <CmdHistory store={store} sidebar />
            </div>
            )
          : historyActive
            ? (
              <div className='sidebar-panel history-panel animate-fast'>
                <h2 className='sidebar-panel-heading pd2'>{e('history')}</h2>
                <HistoryPanel />
              </div>
              )
            : <SideBarPanel />}
      </SidePanel>
    </div>
  )
}
