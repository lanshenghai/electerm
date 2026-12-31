/**
 * terminal interactive UI - renders a single interactive event modal
 */

import { useState } from 'react'
import { Form, Button, Checkbox, Tooltip } from 'antd'
import message from '../common/message'
import { hostKeyActions, hostKeyText, normalizeHostKeyPolicy, policyBookmark, saveHostKeyPolicy } from '../../common/host-key-policy.js'
import { getBookmarkPasswordRequest } from '../../common/bookmark-password.js'
import createTitle from '../../common/create-title.jsx'
import Modal from '../common/modal'
import InputAutoFocus from '../common/input-auto-focus'

const e = window.translate
const FormItem = Form.Item

export default function TermInteractiveUI ({
  opts,
  tab,
  onSend,
  onClose
}) {
  const [form] = Form.useForm()
  const [savePassword, setSavePassword] = useState(false)
  const bookmark = getBookmarkPasswordRequest(opts.options.bookmarkPasswordRequest)
  const target = opts.options.hostKeyTarget
  const [source] = useState(() => {
    const item = policyBookmark(tab, target, window.store)
    return item && { id: item.id, title: item.title || item.host, policy: normalizeHostKeyPolicy(item.hostKeyPolicy) }
  })

  function onCancel () {
    onSend({
      id: opts.id,
      results: []
    })
    onClose()
  }
  function onOk () {
    form.submit()
  }
  function onPolicy ({ policy, reject }) {
    if (policy !== source.policy && !saveHostKeyPolicy(opts.tabId, target, window.store, source, policy)) {
      message.warning(hostKeyText('hostKeyPolicyConflict'))
      return onCancel()
    }
    return reject ? onCancel() : onConfirm()
  }
  function onConfirm () {
    onSend({
      id: opts.id,
      results: [opts.options.confirmResult || 'yes']
    })
    onClose()
  }
  function onIgnore () {
    onSend({
      id: opts.id,
      results: Object.keys(opts.options.prompts).map(() => '')
    })
    onClose()
  }
  function onFinish (res) {
    if (savePassword && bookmark && res.item0) {
      const login = { username: opts.options.bookmarkUsername, password: res.item0 }
      if (opts.options.discoverSshKeysWithPassword) login.discoverSshKeysWithPassword = true
      bookmark.answers.set(opts.id, login)
    }
    onSend({
      id: opts.id,
      results: Object.values(res)
    })
    onClose()
  }
  function renderFormItem (pro, i) {
    const {
      prompt,
      echo
    } = pro
    const note = (opts.options.instructions || [])[i]
    const type = echo
      ? 'input'
      : 'password'
    return (
      <FormItem
        key={prompt + i}
        label={prompt}
        rules={[{
          required: true, message: 'required'
        }]}
      >
        <div>
          <pre>{note}</pre>
        </div>
        <FormItem noStyle name={'item' + i}>
          <InputAutoFocus
            type={type}
            placeholder={note}
          />
        </FormItem>
      </FormItem>
    )
  }
  function renderConfirmBody () {
    const instructions = opts.options.instructions || []
    return (
      <div>
        {
          instructions.map((note, index) => {
            return <pre key={note + index}>{note}</pre>
          })
        }
        {source
          ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ width: '100%', overflowWrap: 'anywhere' }}>
                <strong>{source.title}</strong> · {hostKeyText(target.status === 'mismatch' ? 'hostKeyPolicy' : 'hostKeyAccept')}
              </div>
              {hostKeyActions(target.status).map(action => (
                <Tooltip
                  key={action.policy}
                  title={action.policy === 'update' ? hostKeyText('hostKeyPolicyTip') : null}
                >
                  <Button
                    type={action.policy === source.policy ? 'primary' : 'default'}
                    danger={action.reject}
                    style={{ paddingInline: 10 }}
                    onClick={() => onPolicy(action)}
                  >
                    {action.label}
                  </Button>
                </Tooltip>
              ))}
              <Button type='text' style={{ paddingInline: 10 }} onClick={onCancel}>{hostKeyText('hostKeyCancel')}</Button>
            </div>
            )
          : (
            <FormItem>
              <Button type='primary' onClick={onConfirm}>
                {opts.options.submitText || e('save')}
              </Button>
              <Button className='mg1l' onClick={onCancel}>
                {opts.options.cancelText || e('cancel')}
              </Button>
            </FormItem>
            )}
      </div>
    )
  }
  const props = {
    width: source ? 'min(620px, 96vw)' : undefined,
    maskClosable: false,
    okText: e('submit'),
    onCancel,
    onOk,
    closable: false,
    open: true,
    title: opts.options?.name || '?',
    footer: null
  }
  return (
    <Modal
      {...props}
    >
      {tab && (
        <Button
          type='link'
          className='pd0 mg1b'
          style={{ maxWidth: '100%', height: 'auto', whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'left' }}
          onClick={() => window.store.clickTab(tab.id, tab.batch)}
        >
          {createTitle(tab, true, { ...window.store.config, onlyShowTitleInTab: false })}
        </Button>
      )}
      {
        opts.options?.mode === 'confirm'
          ? renderConfirmBody()
          : (
            <Form
              form={form}
              layout='vertical'
              onFinish={onFinish}
            >
              {
                opts.options.prompts.map(renderFormItem)
              }
              {bookmark && (
                <FormItem>
                  <Checkbox checked={savePassword} onChange={event => setSavePassword(event.target.checked)}>
                    {bookmark.username
                      ? e('savePassword')
                      : `${e('save')} ${e('username')} (${opts.options.bookmarkUsername}) + ${e('password')}`}
                    {' '}({e('bookmarks')} / {bookmark.title})
                  </Checkbox>
                </FormItem>
              )}
              <FormItem>
                <Button
                  type='primary'
                  htmlType='submit'
                >
                  {e('submit')}
                </Button>
                <Button
                  type='dashed'
                  className='mg1l'
                  onClick={onIgnore}
                >
                  {e('ignore')}
                </Button>
                <Button
                  className='mg1l'
                  onClick={onCancel}
                >
                  {e('cancel')}
                </Button>
              </FormItem>
            </Form>
            )
      }
    </Modal>
  )
}
