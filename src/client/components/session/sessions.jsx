import { Component } from 'manate/react/class-components'
import Session from './session.jsx'
import BookmarkEditPanel from '../bookmark-form/edit-panel'

import { pick } from 'lodash-es'
import classNames from 'classnames'
import {
  termControlHeight,
  splitConfig
} from '../../common/constants.js'
import pixed from '../layout/pixed'

export default class Sessions extends Component {
  // Function to reload a tab using store.reloadTab
  reloadTab = (tab) => {
    window.store.updateTab(tab.id, tab)
    window.store.reloadTab(tab.id)
  }

  // Function to delete tab using store.delTab
  delTab = (id) => {
    window.store.delTab(id)
  }

  // Function to edit tab properties using store.editItem
  editTab = (id, update) => {
    window.store.updateTab(id, update)
  }

  computeHeight = (height) => {
    const {
      tabsHeight
    } = this.props
    return height -
      tabsHeight -
      termControlHeight
  }

  computeSessionStyle = (batch) => {
    const style = this.props.styles[batch] || this.props.styles[0] || {}
    return pixed(style)
  }

  renderSessions () {
    const {
      config,
      tabs,
      activeTabId,
      sizes
    } = this.props
    const fallbackSize = sizes[0] || { height: 0, width: 0 }
    return tabs.map((tab) => {
      const { id, batch } = tab
      // MCP/AI-created tabs may carry an out-of-range or missing batch.
      // Never crash the whole UI on bad data — fall back to batch 0 size.
      const { height, width } = sizes[batch] || fallbackSize
      const currentBatchTabId = this.props['activeTabId' + batch]
      const cls = classNames(
        `session-wrap session-${id}`,
        {
          'session-current': id === activeTabId,
          'session-batch-active': id === currentBatchTabId
        }
      )
      const sessionWrapProps = {
        style: this.computeSessionStyle(batch),
        className: cls
      }
      const store = window.store
      const bookmark = store.bookmarkEditors[id]
      const editingBookmark = !!bookmark && id === activeTabId
      const sessProps = {
        editingBookmark,
        activeTabId,
        layout: this.props.layout,
        tab,
        width,
        height,
        ...pick(this.props, [
          'resolutions',
          'fileOperation',
          'pinnedQuickCommandBar',
          'tabsHeight',
          'appPath',
          'leftSidePanelWidth',
          'pinned',
          'openedSideBar',
          'fullscreen'
        ]),
        config,
        ...pick(this, [
          'reloadTab',
          'computeHeight',
          'delTab',
          'editTab'
        ]),
        currentBatchTabId
      }
      return (
        <div {...sessionWrapProps} key={id}>
          <Session
            {...sessProps}
          />
          {bookmark && (
            <BookmarkEditPanel
              store={store}
              item={bookmark}
              tabId={id}
              tabsHeight={this.props.tabsHeight}
              visible={editingBookmark}
            />
          )}
        </div>
      )
    })
  }

  render () {
    const { layoutStyle, tabs, layout } = this.props
    if (!tabs || !tabs.length) {
      return null
    }
    const sessProps = {
      style: layoutStyle,
      className: 'sessions' + (splitConfig[layout]?.handle ? ' sessions-split' : '')
    }
    return (
      <div
        {...sessProps}
      >
        {this.renderSessions()}
      </div>
    )
  }
}
