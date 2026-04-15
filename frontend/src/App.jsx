import { useState, useRef } from 'react'
import Header from './components/Header'
import UploadScreen from './components/UploadScreen'
import ChatPanel from './components/ChatPanel'

const BLANK_PIPELINE = {
  schema_comprehension: 'idle',
  analysis_planner:     'idle',
  code_generator:       'idle',
  sandboxed_executor:   'idle',
  critic_agent:         'idle',
  narrative_generator:  'idle',
  email_delivery:       'idle',
}

export default function App() {
  const [phase,    setPhase]   = useState('upload')  // 'upload' | 'chat'
  const [csvFile,  setCsvFile] = useState(null)
  const [email,    setEmail]   = useState('')
  const [messages, setMessages] = useState([])
  const esRef = useRef(null)

  // ─── helpers ───────────────────────────────────────────────────────────────
  const setField = (id, field, value) =>
    setMessages(prev => prev.map(m => m.id === id ? { ...m, [field]: value } : m))

  const setPipelineNode = (id, node, status) =>
    setMessages(prev => prev.map(m =>
      m.id === id ? { ...m, pipeline: { ...m.pipeline, [node]: status } } : m
    ))

  const setPipelineMeta = (id, node, meta) =>
    setMessages(prev => prev.map(m =>
      m.id === id ? { ...m, pipelineMeta: { ...m.pipelineMeta, [node]: meta } } : m
    ))

  // ─── upload → enter chat ───────────────────────────────────────────────────
  function handleUpload({ file, email: em }) {
    setCsvFile(file)
    setEmail(em)
    setMessages([{
      id: 'welcome',
      role: 'assistant',
      type: 'welcome',
      content: `Dataset loaded: **${file.name}** (${(file.size / 1024).toFixed(1)} KB). Ask me any question about your data — I'll run a full AI analysis and send the report to **${em}**.`,
    }])
    setPhase('chat')
  }

  // ─── ask question → run pipeline ──────────────────────────────────────────
  async function handleAsk(question) {
    const ts    = Date.now().toString()
    const uId   = ts + '-u'
    const aId   = ts + '-a'

    // Append user + placeholder assistant message
    setMessages(prev => [
      ...prev,
      { id: uId, role: 'user', content: question },
      {
        id: aId, role: 'assistant', type: 'analysis',
        status: 'running',
        pipeline:     { ...BLANK_PIPELINE },
        pipelineMeta: {},
        schema: null, plan: null,
        narrative: '', charts: [], emailInfo: null,
        retryCount: 0, jobId: null, error: null,
        criticResult: null,
      },
    ])

    // POST /analyze
    const fd = new FormData()
    fd.append('file',  csvFile)
    fd.append('email', email)
    fd.append('query', question)

    let res
    try {
      res = await fetch('/api/analyze', { method: 'POST', body: fd })
    } catch {
      setField(aId, 'status', 'error')
      setField(aId, 'error',  'Cannot reach backend. Is the server running on port 8003?')
      return
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => '')
      setField(aId, 'status', 'error')
      setField(aId, 'error',  `Backend error ${res.status}: ${txt}`)
      return
    }

    const { job_id } = await res.json()

    // Open SSE stream
    if (esRef.current) esRef.current.close()
    const es = new EventSource(`/api/stream/${job_id}`)
    esRef.current = es

    es.onmessage = (e) => {
      let msg
      try { msg = JSON.parse(e.data) } catch { return }

      switch (msg.type) {
        case 'node_start':
          setPipelineNode(aId, msg.node, 'running')
          if (msg.node === 'code_generator' && (msg.attempt || 1) > 1)
            setField(aId, 'retryCount', (msg.attempt || 1) - 1)
          break

        case 'node_done':
          setPipelineNode(aId, msg.node, 'done')
          if (msg.meta) setPipelineMeta(aId, msg.node, msg.meta)
          break

        case 'node_error':
          setPipelineNode(aId, msg.node, 'error')
          if (msg.meta) setPipelineMeta(aId, msg.node, msg.meta)
          break

        case 'schema_done':
          setField(aId, 'schema', {
            dataset_description:  msg.dataset_description || msg.description || '',
            metric_columns:       msg.metric_columns      || [],
            categorical_columns:  msg.categorical_columns || [],
            time_column:          msg.time_column         || null,
            text_columns:         msg.text_columns        || [],
            columns:              msg.columns             || [],
            issues:               msg.issues              || [],
          })
          break

        case 'plan_done':
          setField(aId, 'plan', {
            title:    msg.title || '',
            analyses: (msg.analyses || []).map(a =>
              typeof a === 'string' ? { title: a } : a
            ),
          })
          break

        case 'execution_success':
          if (msg.charts) setField(aId, 'charts', msg.charts)
          setField(aId, 'jobId', job_id)
          break

        case 'execution_failure':
          setField(aId, 'retryCount', msg.retry_count || msg.attempt || 0)
          break

        case 'critic_done':
          setField(aId, 'criticResult', {
            confidence_score: msg.confidence_score,
            severity_level:   msg.severity_level,
            insights_count:   msg.insights_count,
            top_insight:      msg.top_insight,
          })
          break

        case 'narrative_done':
          setField(aId, 'narrative', msg.narrative || '')
          break

        case 'email_sent':
          setField(aId, 'emailInfo', { to: msg.to, mock: msg.mock, mock_path: msg.mock_path })
          break

        case 'pipeline_done':
          setField(aId, 'status', 'done')
          es.close()
          break

        case 'error':
          setField(aId, 'status', 'error')
          setField(aId, 'error',  msg.message || 'Pipeline error')
          es.close()
          break
      }
    }

    es.onerror = () => {
      setField(aId, 'status', 'error')
      setField(aId, 'error',  'Connection lost. The analysis may still be running — check your email.')
      es.close()
    }
  }

  // ─── reset to upload ───────────────────────────────────────────────────────
  function handleReset() {
    if (esRef.current) esRef.current.close()
    setCsvFile(null)
    setEmail('')
    setMessages([])
    setPhase('upload')
  }

  const isRunning = messages.some(m => m.role === 'assistant' && m.status === 'running')

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#F9FAFB' }}>
      <Header csvFile={csvFile} phase={phase} onReset={handleReset} />
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {phase === 'upload'
          ? <UploadScreen onSubmit={handleUpload} />
          : <ChatPanel
              messages={messages}
              onAsk={handleAsk}
              isRunning={isRunning}
              csvFile={csvFile}
            />
        }
      </div>
    </div>
  )
}
