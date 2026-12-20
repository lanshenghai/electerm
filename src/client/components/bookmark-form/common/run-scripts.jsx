import {
  Form,
  InputNumber,
  Select,
  Space,
  Button,
  Popover,
  Input,
  theme
} from 'antd'
import { ArrowDownOutlined, ArrowUpOutlined, ClockCircleOutlined, EditOutlined, MinusCircleOutlined, PlusOutlined } from '@ant-design/icons'
import { useState } from 'react'
import { formItemLayout } from '../../../common/form-layout'
import { createExpectMatcher } from '../../terminal/expect-matcher.js'

const FormItem = Form.Item
const FormList = Form.List
const e = window.translate

const stepTypes = [
  { value: 'command', label: 'Command' },
  { value: 'expect', label: 'Expect' }
]

function MatchToggle ({ value, onChange, label, children }) {
  return (
    <Button
      size='small'
      type={value ? 'primary' : 'text'}
      aria-label={label}
      aria-pressed={!!value}
      title={label}
      onMouseDown={event => event.preventDefault()}
      onClick={() => onChange(!value)}
    >
      {children}
    </Button>
  )
}

function ScriptEditor ({ value, onChange, id }) {
  const [open, setOpen] = useState(false)
  const label = e('loginScript')
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger='click'
      content={(
        <Input.TextArea
          id={id ? `${id}_editor` : undefined}
          aria-label={label}
          value={value}
          onChange={onChange}
          autoSize={{ minRows: 3, maxRows: 10 }}
          style={{ width: 'min(420px, 70vw)' }}
        />
      )}
    >
      <Button
        id={id}
        className='run-script-preview'
        aria-label={label}
        aria-expanded={open}
        icon={<EditOutlined />}
        iconPosition='end'
      >
        <span>{value || label}</span>
      </Button>
    </Popover>
  )
}

function NextPromptField ({ field, waiting, regexRule, regexPath }) {
  const { token } = theme.useToken()
  return (
    <FormItem
      name={[field.name, 'nextPrompt']}
      dependencies={[regexPath, ['runScripts', field.name, 'waitForNextPrompt']]}
      rules={waiting
        ? [
            { pattern: /^[^\p{Cc}]{1,1024}$/u, whitespace: true, message: 'Enter the next prompt on one line.' },
            regexRule
          ]
        : []}
      noStyle
    >
      <Input
        aria-label='Next prompt'
        placeholder={waiting ? 'Auto' : 'Off'}
        maxLength={1024}
        readOnly={!waiting}
        styles={{ input: waiting ? undefined : { color: token.colorTextDisabled } }}
        suffix={(
          <FormItem
            name={[field.name, 'waitForNextPrompt']}
            getValueProps={value => ({ value: value !== false })}
            noStyle
          >
            <MatchToggle label='Wait before next command'><ClockCircleOutlined /></MatchToggle>
          </FormItem>
        )}
      />
    </FormItem>
  )
}

function renderExpectFields (field, waitForNextPrompt) {
  const regexPath = ['runScripts', field.name, 'regex']
  const regexRule = ({ getFieldValue }) => ({
    async validator (_, value) {
      if (!value || !getFieldValue(regexPath)) return
      try {
        createExpectMatcher({ prompt: value, regex: true })
      } catch {
        throw new Error('Invalid regular expression.')
      }
    }
  })
  return (
    <>
      <FormItem
        name={[field.name, 'prompt']}
        dependencies={[regexPath]}
        rules={[
          { required: true, pattern: /^[^\p{Cc}]{1,1024}$/u, whitespace: true, message: 'Enter the prompt on one line.' },
          regexRule
        ]}
        noStyle
      >
        <Input
          aria-label='Prompt'
          placeholder='Text to match'
          maxLength={1024}
          suffix={(
            <>
              <FormItem
                name={[field.name, 'caseSensitive']}
                getValueProps={value => ({ value: value !== false })}
                noStyle
              >
                <MatchToggle label='Case sensitive'>Aa</MatchToggle>
              </FormItem>
              <FormItem name={[field.name, 'regex']} noStyle>
                <MatchToggle label='Regex'>.*</MatchToggle>
              </FormItem>
            </>
          )}
        />
      </FormItem>
      <NextPromptField field={field} waiting={waitForNextPrompt !== false} regexRule={regexRule} regexPath={regexPath} />
      <FormItem
        name={[field.name, 'response']}
        rules={[{ required: true, pattern: /^[^\p{Cc}]+$/u, message: 'Enter the response on one line.' }]}
        noStyle
      >
        <Input
          aria-label='Response'
          placeholder='Response'
          autoComplete='off'
        />
      </FormItem>
    </>
  )
}

export default function renderRunScripts (allowExpect) {
  function renderItem (field, { remove, move }, count, form) {
    const rowPath = ['runScripts', field.name]
    const { type, waitForNextPrompt } = form?.getFieldValue(rowPath) || {}
    const changeType = value => {
      const from = value === 'expect' ? 'script' : 'response'
      const to = value === 'expect' ? 'response' : 'script'
      const text = form.getFieldValue([...rowPath, from])
      form.setFieldValue([...rowPath, to], text ?? '')
      if (value === 'command') {
        for (const name of ['prompt', 'response', 'regex', 'caseSensitive', 'waitForNextPrompt', 'nextPrompt']) {
          form.setFieldValue([...rowPath, name], undefined)
        }
      }
    }
    const typeSelect = allowExpect && (
      <FormItem
        name={[field.name, 'type']}
        getValueProps={value => ({ value: value === 'expect' ? 'expect' : 'command' })}
        noStyle
      >
        <Select aria-label='Type' options={stepTypes} onChange={changeType} />
      </FormItem>
    )
    const removeButton = (
      <Button
        aria-label={e('delete')}
        icon={<MinusCircleOutlined />}
        onClick={() => remove(field.name)}
      />
    )
    const moveButtons = [
      <Button
        key='up'
        aria-label='Move up'
        title='Move up'
        icon={<ArrowUpOutlined />}
        disabled={field.name === 0}
        onClick={() => move(field.name, field.name - 1)}
      />,
      <Button
        key='down'
        aria-label='Move down'
        title='Move down'
        icon={<ArrowDownOutlined />}
        disabled={field.name === count - 1}
        onClick={() => move(field.name, field.name + 1)}
      />
    ]
    const actions = (
      <Space.Compact>
        {moveButtons}
        {removeButton}
      </Space.Compact>
    )
    if (type === 'expect') {
      return (
        <div className='run-script-row' key={field.key}>
          {typeSelect}
          {renderExpectFields(field, waitForNextPrompt)}
          {actions}
        </div>
      )
    }
    return (
      <div className={`run-script-row run-script-command${allowExpect ? '' : ' run-script-no-type'}`} key={field.key}>
        {typeSelect}
        <FormItem
          label=''
          name={[field.name, 'delay']}
          required
          noStyle
        >
          <InputNumber
            min={1}
            step={1}
            aria-label={e('loginScriptDelay')}
            title={e('loginScriptDelay')}
            suffix='ms'
            max={65535}
            rules={[{ required: true, message: e('loginScriptDelay') + ' required' }]}
          />
        </FormItem>
        <div className='run-script-command-editor'>
          <FormItem
            label=''
            name={[field.name, 'script']}
            required
            noStyle
          >
            <ScriptEditor />
          </FormItem>
        </div>
        {actions}
      </div>
    )
  }

  function renderField (field, operations, count) {
    if (!allowExpect) return renderItem(field, operations, count)
    return (
      <FormItem
        key={field.key}
        noStyle
        shouldUpdate={(prev, next) => {
          const before = prev.runScripts?.[field.name]
          const after = next.runScripts?.[field.name]
          return before?.type !== after?.type || before?.waitForNextPrompt !== after?.waitForNextPrompt
        }}
      >
        {form => renderItem(field, operations, count, form)}
      </FormItem>
    )
  }

  return [
    <FormItem {...formItemLayout} key='runScripts' label={e('loginScript')}>
      <FormList
        name='runScripts'
      >
        {
          (fields, operations) => {
            return (
              <>
                <div className='run-script-list'>
                  {fields.map(field => renderField(field, operations, fields.length))}
                </div>
                <FormItem>
                  <Button
                    type='dashed'
                    onClick={() => operations.add({
                      delay: 500,
                      script: ''
                    })}
                    block
                    icon={<PlusOutlined />}
                  >
                    {e('loginScript')}
                  </Button>
                </FormItem>
              </>
            )
          }
        }
      </FormList>
    </FormItem>
  ]
}
