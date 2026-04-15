import { useState, useRef, useEffect } from 'react'
import { Send, BarChart2 } from 'lucide-react'
import UserMessage from './UserMessage'
import AssistantMessage from './AssistantMessage'

export default function ChatPanel({ messages, onAsk, isRunning, csvFile }) {
  const [input,   setInput]   = useState('')
  const bottomRef = useRef()
  const inputRef  = useRef()
  const textaRef  = useRef()

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const submit = async () => {
    const q = input.trim()
    if (!q || isRunning) return
    setInput('')
    if (textaRef.current) textaRef.current.style.height = 'auto'
    await onAsk(q)
    inputRef.current?.focus()
  }

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
  }

  const onInput = (e) => {
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 130) + 'px'
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>

      {/* ── Messages scroll area ────────────────────────────────────────── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '28px 0 16px' }}>
        <div style={{ maxWidth: 740, margin: '0 auto', padding: '0 24px', display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* Empty state (should never show — welcome msg is always first) */}
          {messages.length === 0 && (
            <div style={{ textAlign: 'center', paddingTop: 80 }} className="fade-in">
              <div style={{
                width: 48, height: 48, borderRadius: 14, background: '#EEF2FF',
                border: '1px solid #C7D2FE', display: 'flex', alignItems: 'center',
                justifyContent: 'center', margin: '0 auto 14px',
              }}>
                <BarChart2 size={22} color="#6366F1" />
              </div>
              <p style={{ fontSize: 15, fontWeight: 600, color: '#111827', marginBottom: 4 }}>
                Ask about your data
              </p>
              <p style={{ fontSize: 13, color: '#6B7280' }}>
                Type a question and the AI pipeline will analyse your CSV
              </p>
            </div>
          )}

          {/* Render all messages */}
          {messages.map(msg =>
            msg.role === 'user'
              ? <UserMessage key={msg.id} content={msg.content} />
              : <AssistantMessage key={msg.id} message={msg} />
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* ── Input bar ───────────────────────────────────────────────────── */}
      <div style={{
        background: '#FFFFFF', borderTop: '1px solid #E5E7EB',
        padding: '14px 24px 18px', flexShrink: 0,
      }}>
        <div style={{ maxWidth: 740, margin: '0 auto' }}>
          <div style={{
            display: 'flex', gap: 10, alignItems: 'flex-end',
            background: '#F9FAFB', border: `1px solid ${input.trim() ? '#A5B4FC' : '#E5E7EB'}`,
            borderRadius: 14, padding: '10px 10px 10px 14px',
            transition: 'border-color 0.15s',
          }}>
            <textarea
              ref={el => { inputRef.current = el; textaRef.current = el }}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={onKey}
              onInput={onInput}
              placeholder={isRunning ? 'Analysis running…' : 'Ask a question about your data… (Enter to send)'}
              disabled={isRunning}
              rows={1}
              style={{
                flex: 1, background: 'transparent', border: 'none', outline: 'none',
                color: '#111827', fontSize: 14, fontFamily: 'inherit',
                resize: 'none', lineHeight: 1.55, maxHeight: 130,
                opacity: isRunning ? 0.45 : 1,
              }}
            />
            <button
              onClick={submit}
              disabled={!input.trim() || isRunning}
              style={{
                width: 34, height: 34, borderRadius: 10, flexShrink: 0,
                background: input.trim() && !isRunning ? '#6366F1' : '#E5E7EB',
                border: 'none',
                cursor: input.trim() && !isRunning ? 'pointer' : 'not-allowed',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.15s',
              }}
            >
              <Send size={13} color={input.trim() && !isRunning ? '#FFFFFF' : '#9CA3AF'} />
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, padding: '0 2px' }}>
            <span style={{ fontSize: 11, color: '#9CA3AF' }}>
              {csvFile?.name}
            </span>
            <span style={{ fontSize: 11, color: '#9CA3AF' }}>
              {isRunning
                ? <span className="pulse-anim">Analysis in progress…</span>
                : 'Shift + Enter for new line'
              }
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
