import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Mail, RefreshCw, AlertCircle } from 'lucide-react'

const PIPELINE_NODES = [
  { key: 'schema_comprehension', label: 'Schema Comprehension',  color: '#6366F1', step: 1 },
  { key: 'analysis_planner',     label: 'Analysis Planner',      color: '#8B5CF6', step: 2 },
  { key: 'code_generator',       label: 'Code Generator',        color: '#F59E0B', step: 3 },
  { key: 'sandboxed_executor',   label: 'Sandboxed Executor',    color: '#10B981', step: 4 },
  { key: 'critic_agent',         label: 'Critic Agent',          color: '#EF4444', step: 5 },
  { key: 'narrative_generator',  label: 'Narrative Generator',   color: '#EC4899', step: 6 },
  { key: 'email_delivery',       label: 'Email Delivery',        color: '#3B82F6', step: 7 },
]

const SEVERITY_STYLES = {
  HIGH:   { bg: '#FEF2F2', color: '#DC2626' },
  MEDIUM: { bg: '#FFFBEB', color: '#D97706' },
  LOW:    { bg: '#F0FDF4', color: '#059669' },
}

// ─── Welcome message ──────────────────────────────────────────────────────────
function WelcomeCard({ content }) {
  // Bold **text** renderer (simple)
  const parts = content.split(/\*\*(.*?)\*\*/g)
  return (
    <div className="fade-in" style={{ display: 'flex', gap: 10, maxWidth: '86%' }}>
      <Avatar emoji="📊" bg="#EEF2FF" border="#C7D2FE" />
      <Bubble>
        <p style={{ fontSize: 14, color: '#374151', lineHeight: 1.65 }}>
          {parts.map((p, i) =>
            i % 2 === 1
              ? <strong key={i} style={{ color: '#111827' }}>{p}</strong>
              : p
          )}
        </p>
      </Bubble>
    </div>
  )
}

// ─── Main assistant message ───────────────────────────────────────────────────
export default function AssistantMessage({ message }) {
  const [showTrace, setShowTrace] = useState(false)

  if (message.type === 'welcome') return <WelcomeCard content={message.content} />

  const {
    status, pipeline = {}, pipelineMeta = {},
    schema, plan, narrative, charts = [], emailInfo,
    retryCount = 0, jobId, error, criticResult,
  } = message

  const isRunning = status === 'running'
  const isDone    = status === 'done'
  const isError   = status === 'error'

  const doneCount = Object.values(pipeline).filter(s => s === 'done').length

  // Avatar style based on status
  const avatarBg     = isRunning ? '#EEF2FF' : isDone ? '#ECFDF5' : isError ? '#FEF2F2' : '#F9FAFB'
  const avatarBorder = isRunning ? '#C7D2FE' : isDone ? '#A7F3D0' : isError ? '#FECACA' : '#E5E7EB'
  const avatarEmoji  = isRunning ? '⚙️' : isDone ? '✅' : isError ? '❌' : '📊'

  return (
    <div className="fade-in" style={{ display: 'flex', gap: 10, maxWidth: '92%' }}>
      <Avatar emoji={avatarEmoji} bg={avatarBg} border={avatarBorder} />

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>

        {/* ── RUNNING: live pipeline progress ── */}
        {isRunning && (
          <Bubble noPad>
            {/* Header row */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '14px 18px', borderBottom: '1px solid #F3F4F6',
            }}>
              <span className="spin" style={{
                display: 'inline-block', width: 13, height: 13,
                border: '2px solid #6366F1', borderTopColor: 'transparent', borderRadius: '50%',
              }} />
              <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>
                Analysing your data…
              </span>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: '#9CA3AF' }}>
                {doneCount} / {PIPELINE_NODES.length} steps
              </span>
            </div>

            {/* Pipeline steps */}
            <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 5 }}>
              {PIPELINE_NODES.map(n => (
                <StepRow key={n.key}
                  node={n}
                  status={pipeline[n.key] || 'idle'}
                  meta={pipelineMeta[n.key]}
                  retryCount={n.key === 'code_generator' ? retryCount : 0}
                />
              ))}
            </div>

            {/* Live schema preview */}
            {schema && (
              <div style={{ margin: '0 18px 14px', padding: '10px 14px', background: '#F9FAFB', borderRadius: 8, border: '1px solid #E5E7EB' }}>
                <Label>Dataset</Label>
                <p style={{ fontSize: 12, color: '#374151', lineHeight: 1.6, marginTop: 4 }}>
                  {schema.dataset_description}
                </p>
                <ColumnPills schema={schema} />
              </div>
            )}

            {/* Live plan preview */}
            {plan?.analyses?.length > 0 && (
              <div style={{ margin: '0 18px 14px', padding: '10px 14px', background: '#F9FAFB', borderRadius: 8, border: '1px solid #E5E7EB' }}>
                <Label>Analysis Plan · {plan.analyses.length} analyses</Label>
                <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {plan.analyses.map((a, i) => (
                    <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'baseline' }}>
                      <span style={{ fontSize: 10, color: '#9CA3AF', fontWeight: 700, flexShrink: 0, width: 14 }}>{i + 1}.</span>
                      <span style={{ fontSize: 12, color: '#6B7280' }}>{a.title || a.type || JSON.stringify(a)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Bubble>
        )}

        {/* ── DONE: full results ── */}
        {isDone && (
          <Bubble noPad>
            {/* Done header */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '12px 18px', background: '#F9FAFB', borderBottom: '1px solid #E5E7EB',
            }}>
              <div style={{
                width: 18, height: 18, borderRadius: '50%', background: '#ECFDF5',
                border: '1px solid #A7F3D0', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Check size={10} color="#10B981" />
              </div>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>Analysis complete</span>
              <button onClick={() => setShowTrace(s => !s)} style={{
                marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4,
                fontSize: 11, color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer',
                padding: '2px 6px',
              }}>
                {showTrace ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                {PIPELINE_NODES.length} steps
              </button>
            </div>

            {/* Critic confidence badge */}
            {criticResult && (() => {
              const sev = SEVERITY_STYLES[criticResult.severity_level] || SEVERITY_STYLES.MEDIUM
              return (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 18px', background: '#FAFAFA', borderBottom: '1px solid #F3F4F6',
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 11, color: '#6B7280' }}>AI Confidence</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#111827' }}>
                        {criticResult.confidence_score?.toFixed(0)}%
                      </span>
                      <span style={{
                        fontSize: 10, fontWeight: 700,
                        background: sev.bg, color: sev.color,
                        padding: '1px 8px', borderRadius: 8,
                        border: `1px solid ${sev.color}44`,
                      }}>
                        {criticResult.severity_level}
                      </span>
                      <span style={{ fontSize: 11, color: '#9CA3AF' }}>
                        {criticResult.insights_count} ranked insights
                      </span>
                    </div>
                    <div style={{ background: '#E5E7EB', borderRadius: 3, height: 5 }}>
                      <div style={{
                        background: '#6366F1', width: `${criticResult.confidence_score || 0}%`,
                        height: 5, borderRadius: 3, transition: 'width 0.6s ease',
                      }} />
                    </div>
                  </div>
                </div>
              )
            })()}

            {/* Expandable pipeline trace */}
            {showTrace && (
              <div style={{ padding: '12px 18px', background: '#FAFAFA', borderBottom: '1px solid #F3F4F6' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {PIPELINE_NODES.map(n => (
                    <StepRow key={n.key}
                      node={n}
                      status={pipeline[n.key] || 'idle'}
                      meta={pipelineMeta[n.key]}
                      retryCount={n.key === 'code_generator' ? retryCount : 0}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Dataset profile */}
            {schema && (
              <div style={{ padding: '16px 18px', borderBottom: '1px solid #F3F4F6' }}>
                <Label>Dataset Profile</Label>
                <p style={{ fontSize: 13, color: '#374151', lineHeight: 1.65, marginTop: 6, marginBottom: 8 }}>
                  {schema.dataset_description}
                </p>
                <ColumnPills schema={schema} />
              </div>
            )}

            {/* Analysis plan (collapsed) */}
            {plan?.analyses?.length > 0 && (
              <div style={{ padding: '12px 18px', borderBottom: '1px solid #F3F4F6', background: '#FAFAFA' }}>
                <Label>Analysis Plan · {plan.analyses.length} analyses</Label>
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {plan.analyses.map((a, i) => (
                    <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                      <span style={{
                        fontSize: 10, color: '#FFFFFF', background: '#6366F1',
                        borderRadius: 4, padding: '1px 5px', fontWeight: 700, flexShrink: 0,
                      }}>
                        {i + 1}
                      </span>
                      <span style={{ fontSize: 12, color: '#6B7280' }}>{a.title || a.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Narrative report */}
            {narrative && (
              <div style={{ padding: '18px 18px', borderBottom: (charts.length > 0 || emailInfo) ? '1px solid #F3F4F6' : 'none' }}>
                <Label>Analysis Report</Label>
                <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.8, marginTop: 8, whiteSpace: 'pre-wrap' }}>
                  {narrative}
                </div>
              </div>
            )}

            {/* Charts */}
            {charts.length > 0 && (
              <div style={{ padding: '14px 18px', borderBottom: emailInfo ? '1px solid #F3F4F6' : 'none' }}>
                <Label>Charts · {charts.length}</Label>
                <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {charts.map((url, i) => (
                    <img key={i}
                      src={`/api/chart/${jobId}/${url.split('/').pop()}`}
                      alt={`Chart ${i + 1}`}
                      style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid #E5E7EB' }}
                      onError={e => { e.target.style.display = 'none' }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Email banner */}
            {emailInfo && (
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                padding: '12px 18px', background: '#F0FDF4', borderRadius: '0 0 14px 14px',
              }}>
                <Mail size={13} color="#10B981" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <p style={{ fontSize: 12, fontWeight: 600, color: '#065F46' }}>
                    {emailInfo.mock ? 'Report saved (SMTP mock mode)' : `Report sent to ${emailInfo.to}`}
                  </p>
                  {emailInfo.mock && emailInfo.mock_path && (
                    <p style={{ fontSize: 11, color: '#6EE7B7', marginTop: 2, fontFamily: 'monospace' }}>
                      {emailInfo.mock_path}
                    </p>
                  )}
                </div>
              </div>
            )}
          </Bubble>
        )}

        {/* ── ERROR ── */}
        {isError && (
          <Bubble>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={15} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <p style={{ fontSize: 13, fontWeight: 600, color: '#DC2626', marginBottom: 4 }}>
                  Pipeline error
                </p>
                <p style={{ fontSize: 13, color: '#6B7280', lineHeight: 1.6 }}>{error}</p>
              </div>
            </div>
          </Bubble>
        )}
      </div>
    </div>
  )
}

// ─── Pipeline step row ────────────────────────────────────────────────────────
function StepRow({ node, status, meta, retryCount }) {
  const isIdle    = status === 'idle'
  const isRunning = status === 'running'
  const isDone    = status === 'done'
  const isError   = status === 'error'

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px',
      borderRadius: 7,
      background:  isRunning ? `${node.color}0D` : 'transparent',
      border:      `1px solid ${isRunning ? `${node.color}35` : 'transparent'}`,
      opacity:     isIdle ? 0.38 : 1,
      transition:  'all 0.2s',
    }}>
      {/* Circle badge */}
      <div style={{
        width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: isDone ? '#ECFDF5' : isRunning ? `${node.color}20` : '#F3F4F6',
        border: `1px solid ${isDone ? '#A7F3D0' : isRunning ? `${node.color}50` : '#E5E7EB'}`,
        fontSize: 9, fontWeight: 700,
        color: isDone ? '#10B981' : isRunning ? node.color : '#9CA3AF',
      }}>
        {isDone
          ? <Check size={9} color="#10B981" />
          : isError
          ? <span style={{ color: '#EF4444', fontSize: 9 }}>✗</span>
          : node.step
        }
      </div>

      {/* Label */}
      <span style={{
        flex: 1, fontSize: 12, fontWeight: 500,
        color: isDone ? '#374151' : isRunning ? node.color : '#9CA3AF',
      }}>
        {node.label}
        {retryCount > 0 && (
          <span style={{ fontSize: 10, color: '#F59E0B', marginLeft: 6 }}>
            <RefreshCw size={9} style={{ display: 'inline', marginRight: 2 }} />
            {retryCount}
          </span>
        )}
      </span>

      {/* Meta text */}
      {meta && !isIdle && (
        <span style={{ fontSize: 11, color: '#9CA3AF' }}>{meta}</span>
      )}

      {/* Spinner */}
      {isRunning && (
        <span className="spin" style={{
          display: 'inline-block', width: 12, height: 12, flexShrink: 0,
          border: `2px solid ${node.color}`, borderTopColor: 'transparent', borderRadius: '50%',
        }} />
      )}
    </div>
  )
}

// ─── Schema column pills ──────────────────────────────────────────────────────
function ColumnPills({ schema }) {
  if (!schema) return null
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
      {schema.metric_columns?.length > 0 && (
        <div style={{ fontSize: 11 }}>
          <span style={{ color: '#9CA3AF' }}>Metrics: </span>
          <span style={{ color: '#6366F1', fontWeight: 500 }}>{schema.metric_columns.join(', ')}</span>
        </div>
      )}
      {schema.categorical_columns?.length > 0 && (
        <div style={{ fontSize: 11 }}>
          <span style={{ color: '#9CA3AF' }}>Categories: </span>
          <span style={{ color: '#8B5CF6', fontWeight: 500 }}>{schema.categorical_columns.join(', ')}</span>
        </div>
      )}
      {schema.time_column && (
        <div style={{ fontSize: 11 }}>
          <span style={{ color: '#9CA3AF' }}>Time: </span>
          <span style={{ color: '#10B981', fontWeight: 500 }}>{schema.time_column}</span>
        </div>
      )}
      {schema.text_columns?.length > 0 && (
        <div style={{ fontSize: 11 }}>
          <span style={{ color: '#9CA3AF' }}>Text: </span>
          <span style={{ color: '#F59E0B', fontWeight: 500 }}>{schema.text_columns.join(', ')}</span>
        </div>
      )}
    </div>
  )
}

// ─── Small shared components ──────────────────────────────────────────────────
function Avatar({ emoji, bg, border }) {
  return (
    <div style={{
      width: 32, height: 32, borderRadius: 9, flexShrink: 0, marginTop: 2,
      background: bg, border: `1px solid ${border}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15,
    }}>
      {emoji}
    </div>
  )
}

function Bubble({ children, noPad }) {
  return (
    <div style={{
      background: '#FFFFFF', border: '1px solid #E5E7EB',
      borderRadius: '4px 14px 14px 14px',
      overflow: 'hidden',
      boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
      ...(noPad ? {} : { padding: '14px 18px' }),
    }}>
      {children}
    </div>
  )
}

function Label({ children }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, color: '#9CA3AF',
      textTransform: 'uppercase', letterSpacing: '0.07em',
    }}>
      {children}
    </div>
  )
}
