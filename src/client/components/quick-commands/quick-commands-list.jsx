/**
 * quick command list render
 */

import ListItemActions from '../common/list-item-actions'
import List from '../setting-panel/list'
import {
  PlusOutlined,
  CopyOutlined,
  TagsOutlined,
  CheckSquareOutlined,
  EditOutlined,
  MinusOutlined,
  DeleteOutlined
} from '@ant-design/icons'
import { Select, Button, Checkbox, Popconfirm, Dropdown } from 'antd'
import classnames from 'classnames'
import highlight from '../common/highlight'
import QmTransport from './quick-command-transport'
import onDrop from './on-drop'
import { isDropAfterHalf, setDropIndicator, clearDropIndicator } from '../../common/drop-position'
import copy from 'json-deep-copy'
import uid from '../../common/uid'
import QmLabelGroup from './qm-label-group'
import QmLabelManager from './qm-label-manager'
import Modal from '../common/modal'
import { groupByLabel, hasLabels, countLabels } from '../../common/quick-command-groups'

const { Option } = Select
const e = window.translate

export default class QuickCommandsList extends List {
  del = (item, e) => {
    e.stopPropagation()
    this.props.store.delQuickCommand(item)
  }

  onClickItem = (item) => {
    this.props.onClickItem(item)
  }

  handleChangeLabel = v => {
    this.setState({
      labels: v
    })
  }

  getLabels = () => {
    return this.props.store.quickCommandTags
  }

  handleDragOver = e => {
    e.preventDefault()
    const el = e.target.closest('.item-list-unit')
    if (el) {
      setDropIndicator(el, isDropAfterHalf(e, el))
    }
  }

  handleDragStart = e => {
    const dragElement = e.target.closest('.item-list-unit')
    if (dragElement) {
      e.dataTransfer.setData('idDragged', dragElement.getAttribute('data-id'))
    }
  }

  handleDragEnter = e => {
    e.preventDefault()
    const el = e.target.closest('.item-list-unit')
    if (el) {
      setDropIndicator(el, isDropAfterHalf(e, el))
    }
  }

  handleDragLeave = e => {
    const el = e.target.closest('.item-list-unit')
    if (el) {
      clearDropIndicator(el)
    }
  }

  handleDrop = e => {
    const el = e.target.closest('.item-list-unit')
    if (el) {
      clearDropIndicator(el)
    }
    onDrop(e, '.item-list-unit')
  }

  duplicateItem = (e, item) => {
    e.stopPropagation()
    const { store } = window
    const newCommand = copy(item)
    newCommand.id = uid()
    const baseName = item.name.replace(/\(\d+\)$/, '')
    const sameNameCount = store.currentQuickCommands.filter(
      cmd => cmd.name && cmd.name.replace(/\(\d+\)$/, '').includes(baseName)
    ).length
    const duplicateIndex = sameNameCount > 0 ? sameNameCount : 1
    newCommand.name = baseName + '(' + duplicateIndex + ')'
    store.addQuickCommand(newCommand)
  }

  renderDuplicateBtn = (item) => {
    if (!item.id) {
      return null
    }
    return (
      <CopyOutlined
        title={e('duplicate')}
        onClick={(e) => this.duplicateItem(e, item)}
      />
    )
  }

  // ---- batch management ------------------------------------------------
  // Manage mode turns the list into a picker: every row gets a checkbox,
  // the toolbar becomes a batch bar (select all / add labels / remove
  // labels / delete / cancel), and label group headings offer select-all
  // within the group. Selection survives filter changes, so a selection
  // made under one search still applies after the keyword is cleared.

  handleEnterManageMode = () => {
    // the checkbox selection and the modifier-click selection are separate
    // modes: entering manage mode drops any modifier-click selection
    this.setState({
      manageMode: true,
      multiSelectIds: [],
      multiSelectAnchor: null
    })
  }

  handleExitManageMode = () => {
    this.setState({
      manageMode: false,
      selectedIds: [],
      batchLabels: []
    })
  }

  toggleSelect = item => {
    if (!item.id) {
      return
    }
    this.setState(({ selectedIds = [] }) => ({
      selectedIds: selectedIds.includes(item.id)
        ? selectedIds.filter(id => id !== item.id)
        : [...selectedIds, item.id]
    }))
  }

  // in manage mode a row click toggles selection; the unsaved new-item row
  // keeps its default click, there is nothing to select in it
  handleManageRowClick = item => {
    if (!item.id) {
      this.onClickItem(item)
      return
    }
    this.toggleSelect(item)
  }

  // the ids a batch action applies to: everything visible, the whole list,
  // or one label group
  toggleSelectIds = ids => {
    if (!ids.length) {
      return
    }
    this.setState(({ selectedIds = [] }) => {
      const allSelected = ids.every(id => selectedIds.includes(id))
      return {
        selectedIds: allSelected
          ? selectedIds.filter(id => !ids.includes(id))
          : [...new Set([...selectedIds, ...ids])]
      }
    })
  }

  groupsFor = list => {
    if (!this.props.groupByLabel || !hasLabels(list)) {
      return [{ label: null, items: list, collapsed: false }]
    }
    return groupByLabel(list, this.state.labels).map(group => ({
      ...group,
      collapsed: !this.state.keyword && (this.props.collapsedLabels || []).includes(group.label)
    }))
  }

  visibleRows = () => this.groupsFor(this.filter(this.props.list || []))
    .filter(group => !group.collapsed)
    .flatMap(group => group.items.filter(item => item.id).map(item => ({
      id: item.id, label: group.label
    })))

  handleBatchLabels = v => {
    this.setState({ batchLabels: v })
  }

  handleBatchAddLabels = () => {
    const { selectedIds = [], batchLabels = [] } = this.state
    window.store.addQmLabels(selectedIds, batchLabels)
  }

  handleBatchRemoveLabels = () => {
    const { selectedIds = [], batchLabels = [] } = this.state
    window.store.removeQmLabels(selectedIds, batchLabels)
  }

  handleBatchDel = () => {
    const { selectedIds = [] } = this.state
    window.store.delQuickCommandItems(selectedIds)
    this.handleExitManageMode()
  }

  // ---- multi selection and the right-click delete menu ------------------
  // Ctrl/Cmd+click toggles a row in and out of the selection, Shift+click
  // takes the visible range from the anchor row (the last ctrl-clicked or
  // right-clicked one) to the clicked row, and a plain click keeps its edit
  // behavior and drops the selection. This selection is independent of the
  // checkbox manage mode, which clears it when entered.

  clearMultiSelect = () => {
    this.setState({
      multiSelectIds: [],
      multiSelectAnchor: null
    })
  }

  handleRowClick = (ev, item, label) => {
    const { id } = item
    if (!id) {
      // the unsaved new-item row: nothing to select, keep the edit behavior
      this.clearMultiSelect()
      this.onClickItem(item)
      return
    }
    if (ev.ctrlKey || ev.metaKey) {
      this.setState(({ multiSelectIds = [] }) => ({
        multiSelectIds: multiSelectIds.includes(id)
          ? multiSelectIds.filter(i => i !== id)
          : [...multiSelectIds, id],
        multiSelectAnchor: { id, label }
      }))
      return
    }
    if (ev.shiftKey) {
      const { multiSelectAnchor = null } = this.state
      const visible = this.visibleRows()
      const start = visible.findIndex(row => row.id === multiSelectAnchor?.id && row.label === multiSelectAnchor?.label)
      const end = visible.findIndex(row => row.id === id && row.label === label)
      this.setState({
        // an anchor filtered out of view collapses the range to the row
        multiSelectIds: start === -1 || end === -1
          ? [id]
          : [...new Set(visible.slice(Math.min(start, end), Math.max(start, end) + 1).map(row => row.id))]
      })
      return
    }
    this.clearMultiSelect()
    this.onClickItem(item)
  }

  openCtxMenu = (item, ev, label) => {
    ev.preventDefault()
    ev.stopPropagation()
    const { id } = item
    if (!id) {
      // the unsaved new-item row has nothing to delete
      return
    }
    const { multiSelectIds = [] } = this.state
    this.setState({
      // right clicking outside the selection narrows it to the clicked
      // row; right clicking inside it acts on the whole selection
      multiSelectIds: multiSelectIds.includes(id)
        ? multiSelectIds
        : [id],
      multiSelectAnchor: { id, label },
      ctxMenu: { x: ev.clientX, y: ev.clientY }
    }, this.attachCtxMenuListeners)
  }

  closeCtxMenu = () => {
    if (!this.state.ctxMenu) {
      return
    }
    this.detachCtxMenuListeners()
    this.setState({ ctxMenu: null })
  }

  handleCtxOutsideClick = (ev) => {
    // the menu lives in a portal on document.body: a click on it must not
    // close it before the item handler runs
    if (ev.target?.closest?.('.ant-dropdown')) {
      return
    }
    this.closeCtxMenu()
  }

  handleCtxEscape = (ev) => {
    if (ev.key === 'Escape') {
      this.closeCtxMenu()
    }
  }

  // Capture phase so a scroll inside the list (which does not bubble) still
  // closes the menu; removal needs the same `true` flag.
  attachCtxMenuListeners = () => {
    document.addEventListener('click', this.handleCtxOutsideClick, true)
    document.addEventListener('keydown', this.handleCtxEscape, true)
    document.addEventListener('scroll', this.closeCtxMenu, true)
  }

  detachCtxMenuListeners = () => {
    document.removeEventListener('click', this.handleCtxOutsideClick, true)
    document.removeEventListener('keydown', this.handleCtxEscape, true)
    document.removeEventListener('scroll', this.closeCtxMenu, true)
  }

  getCtxMenuItems = () => {
    const { multiSelectIds = [] } = this.state
    const n = multiSelectIds.length
    return [
      {
        key: 'del',
        icon: <DeleteOutlined />,
        danger: true,
        label: n > 1 ? `${e('del')} (${n})` : e('del')
      }
    ]
  }

  handleCtxMenuClick = ({ key }) => {
    if (key !== 'del') {
      return
    }
    const { multiSelectIds = [] } = this.state
    if (!multiSelectIds.length) {
      return
    }
    // close first: the menu's Escape listener must not fight the modal's
    // own Escape handling while the confirm is open
    this.closeCtxMenu()
    const ids = [...multiSelectIds]
    Modal.confirm({
      title: `${e('del')}?`,
      okText: e('del'),
      cancelText: e('cancel'),
      onOk: () => {
        window.store.delQuickCommandItems(ids)
        this.clearMultiSelect()
      }
    })
  }

  renderCtxMenu = () => {
    const { ctxMenu } = this.state
    if (!ctxMenu) {
      return null
    }
    return (
      // keyed by position: right-clicking a second row re-mounts the popup
      // so it re-positions instead of staying at the old coordinates
      <div
        key={ctxMenu.x + ':' + ctxMenu.y}
        className='qm-ctx-menu'
        style={{
          position: 'fixed',
          left: ctxMenu.x,
          top: ctxMenu.y,
          zIndex: 9999
        }}
      >
        <Dropdown
          menu={{
            items: this.getCtxMenuItems(),
            onClick: this.handleCtxMenuClick
          }}
          open
          placement='bottomLeft'
        >
          <div style={{ width: 1, height: 1 }} />
        </Dropdown>
      </div>
    )
  }

  renderBatchBar = () => {
    const { selectedIds = [], batchLabels = [] } = this.state
    const visible = [...new Set(this.visibleRows().map(row => row.id))]
    const allChecked = visible.length > 0 &&
      visible.every(id => selectedIds.includes(id))
    const someChecked = !allChecked && visible.some(id => selectedIds.includes(id))
    const hasSelection = selectedIds.length > 0
    const hasLabelInput = batchLabels.length > 0
    return (
      <div className='pd1b qm-batch-bar'>
        <Checkbox
          checked={allChecked}
          indeterminate={someChecked}
          title={e('selectAll')}
          onChange={() => this.toggleSelectIds(visible)}
        />
        <span className='qm-batch-count' title={e('selected')}>
          {selectedIds.length} {e('selected')}
        </span>
        <Select
          mode='tags'
          placeholder={e('labels')}
          value={batchLabels}
          onChange={this.handleBatchLabels}
          className='qm-batch-label-select'
        >
          {
            this.getLabels().map(b => {
              return (
                <Option
                  key={'qbl-' + b}
                  value={b}
                >
                  {b}
                </Option>
              )
            })
          }
        </Select>
        <Button
          size='small'
          icon={<PlusOutlined />}
          title={`${e('labels')} +`}
          disabled={!hasSelection || !hasLabelInput}
          onClick={this.handleBatchAddLabels}
          className='qm-batch-add-btn'
        />
        <Button
          size='small'
          icon={<MinusOutlined />}
          title={`${e('labels')} -`}
          disabled={!hasSelection || !hasLabelInput}
          onClick={this.handleBatchRemoveLabels}
          className='qm-batch-remove-btn'
        />
        <Popconfirm
          title={`${e('del')}?`}
          okText={e('del')}
          cancelText={e('cancel')}
          onConfirm={this.handleBatchDel}
        >
          <Button
            size='small'
            danger
            icon={<DeleteOutlined />}
            disabled={!hasSelection}
            className='qm-batch-del-btn'
          >
            {e('delSelected')}
          </Button>
        </Popconfirm>
        <Button
          size='small'
          onClick={this.handleExitManageMode}
          className='qm-batch-cancel-btn'
        >
          {e('cancel')}
        </Button>
      </div>
    )
  }

  renderLabelManager = () => {
    const { showLabelManager = false } = this.state
    if (!showLabelManager) {
      return null
    }
    return (
      <QmLabelManager
        labels={countLabels(this.props.list || [])}
        onClose={() => this.setState({ showLabelManager: false })}
      />
    )
  }

  renderItem = (item, label = null) => {
    if (!item) {
      return null
    }
    const { activeItemId } = this.props
    const {
      manageMode = false,
      selectedIds = [],
      multiSelectIds = []
    } = this.state
    const { name, id } = item
    const cls = classnames(
      'item-list-unit',
      {
        active: activeItemId === id,
        'multi-selected': !manageMode && !!id && multiSelectIds.includes(id)
      }
    )
    let title = name
    title = highlight(
      title,
      this.state.keyword
    )
    if (manageMode) {
      // picking rows instead of editing them: no drag, no row actions. The
      // unsaved new-item row keeps its default click - there is nothing to
      // select in it.
      return (
        <div
          key={id}
          className={cls}
          onClick={() => this.handleManageRowClick(item)}
          data-id={id}
        >
          {
            id
              ? (
                <span
                  className='qm-item-check mg1r'
                  onClick={ev => ev.stopPropagation()}
                >
                  <Checkbox
                    checked={selectedIds.includes(id)}
                    onChange={() => this.toggleSelect(item)}
                  />
                </span>
                )
              : <PlusOutlined className='mg1r' />
          }
          <div className='elli pd1y pd2x list-item-title' title={name}>
            {title}
          </div>
        </div>
      )
    }
    return (
      <div
        key={id}
        className={cls}
        onClick={ev => this.handleRowClick(ev, item, label)}
        onContextMenu={ev => this.openCtxMenu(item, ev, label)}
        data-id={id}
        // grouped, a drop only reorders the flat list, which does not show
        draggable={!this.props.groupByLabel}
        onDragOver={this.handleDragOver}
        onDragStart={this.handleDragStart}
        onDrop={this.handleDrop}
        onDragEnter={this.handleDragEnter}
        onDragLeave={this.handleDragLeave}
      >
        <div className='elli pd1y pd2x list-item-title' title={name}>
          {
            !id
              ? <PlusOutlined className='mg1r' />
              : null
          }
          {title}
        </div>
        <ListItemActions>
          {this.renderDuplicateBtn(item)}
          {this.renderDelBtn(item)}
        </ListItemActions>
      </div>
    )
  }

  // under label headings, unless turned off or nothing has a label. A
  // search opens every heading so no match is hidden. In manage mode each
  // heading also offers select-all within the group.
  renderList = list => {
    const groups = this.groupsFor(list)
    const { manageMode = false, selectedIds = [] } = this.state
    if (groups[0]?.label === null) {
      return list.map(item => this.renderItem(item))
    }
    return groups.map(g => {
      const groupIds = g.items.filter(item => item.id).map(item => item.id)
      const selectedCount = groupIds.filter(id => selectedIds.includes(id)).length
      return (
        <QmLabelGroup
          key={'qmg-' + g.label}
          label={g.label}
          count={g.items.length}
          collapsed={g.collapsed}
          className='qm-label-group-list'
          onSelectAll={manageMode ? () => this.toggleSelectIds(groupIds) : undefined}
          selectedCount={manageMode ? selectedCount : undefined}
          selectableCount={manageMode ? groupIds.length : undefined}
        >
          {g.items.map(item => this.renderItem(item, g.label))}
        </QmLabelGroup>
      )
    })
  }

  renderTransport = () => {
    return (
      <QmTransport
        store={this.props.store}
      />
    )
  }

  renderLabels = () => {
    const { manageMode = false } = this.state
    if (manageMode) {
      return this.renderBatchBar()
    }
    const arr = this.getLabels()
    const props = {
      placeholder: e('labels'),
      mode: 'multiple',
      value: this.state.labels,
      onChange: this.handleChangeLabel,
      className: 'qm-list-label-select'
    }
    const { groupByLabel: grouped } = this.props
    return (
      <>
        <div className='pd1b qm-list-labels'>
          <Button
            type={grouped ? 'primary' : 'default'}
            icon={<TagsOutlined />}
            title={e('group')}
            onClick={() => window.store.setQmGroupByLabel(!grouped)}
            className='qm-group-btn'
          />
          <Select
            {...props}
          >
            {
              arr.map(b => {
                return (
                  <Option
                    key={'qml-' + b}
                    value={b}
                  >
                    {b}
                  </Option>
                )
              })
            }
          </Select>
          <Button
            icon={<CheckSquareOutlined />}
            title={e('batchOperation')}
            onClick={this.handleEnterManageMode}
            className='qm-batch-btn'
          />
          <Button
            icon={<EditOutlined />}
            title={`${e('edit')} ${e('labels')}`}
            onClick={() => this.setState({ showLabelManager: true })}
            className='qm-label-manage-btn'
          />
        </div>
        {this.renderLabelManager()}
      </>
    )
  }

  filter = list => {
    const { keyword, labels } = this.state
    const f = keyword
      ? list.filter((item) => {
        const n = (item.name || '').toLowerCase()
        const k = keyword.toLowerCase()

        // Check if item has commands array
        if (item.commands && Array.isArray(item.commands)) {
          // Search in each command in the commands array
          return n.includes(k) || item.commands.some(cmd =>
            (cmd.command || cmd.key || cmd.text || '').toLowerCase().includes(k) ||
            (cmd.name || '').toLowerCase().includes(k)
          )
        } else {
          // Fallback to the old behavior for backward compatibility
          const c = (item.command || '').toLowerCase()
          return n.includes(k) || c.includes(k)
        }
      })
      : list
    return labels.length
      ? f.filter(d => {
        return labels.some(label => {
          return (d.labels || []).includes(label)
        })
      })
      : f
  }

  componentWillUnmount () {
    this.detachCtxMenuListeners()
    super.componentWillUnmount?.()
  }

  render () {
    return (
      <>
        {super.render()}
        {this.renderCtxMenu()}
      </>
    )
  }
}
