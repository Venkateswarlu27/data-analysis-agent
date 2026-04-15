import { Check, RefreshCw } from 'lucide-react'

const NODE_META = {
  schema_comprehension: { label: 'Schema Comprehension',  color: '#06b6d4', step: 1 },
  analysis_planner:     { label: 'Analysis Planner',      color: '#8b5cf6', step: 2 },
  code_generator:       { label: 'Code Generator',        color: '#f59e0b', step: 3 },
  sandboxed_executor:   { label: 'Sandboxed Executor',    color: '#10b981', step: 4 },
  narrative_generator:  { label: 'Narrative Generator',   color: '#ec4899', step: 5 },
  email_delivery:       { label: 'Email Delivery',        color: '#3b82f6', step: 6 },
}

export default function NodeCard({ node, status, meta, retry }) {
  const m = NODE_META[node] || { label: node, color: '#6b7280', step: 0 }

  return (
    <div className={status !== 'idle' ? 'fade-in' : ''} style={{
      display: 'flex', alignItems: 'center', gap: '0.6rem',
      padding: '0.45rem 0.75rem',
      background: status === 'running' ? `rgba(${hexRgb(m.color)},0.07)` : 'transparent',
      border: `1px solid ${status === 'running' ? `rgba(${hexRgb(m.color)},0.3)` : status === 'done' ? '#131a28' : '#0f1520'}`,
      borderRadius: 8,
      opacity: status === 'idle' ? 0.38 : 1,
      transition: 'all 0.2s',
    }}>
      {/* Step badge */}
      <div style={{
        width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
        background: status === 'idle' ? '#131a28' : `rgba(${hexRgb(m.color)},0.2)`,
        border: `1px solid ${status === 'idle' ? '#1a2035' : `rgba(${hexRgb(m.color)},0.5)`}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '0.6rem', fontWeight: 700, color: status === 'idle' ? '#2a3050' : m.color,
      }}>
        {m.step}
      </div>

      {/* Label */}
      <span style={{ flex: 1, fontSize: '0.8rem', fontWeight: 500, color: status === 'idle' ? '#2a3050' : m.color }}>
        {m.label}
        {retry > 0 && <span style={{ fontSize: '0.65rem', color: '#f59e0b', marginLeft: 4 }}>↺{retry}</span>}
      </span>

      {/* Meta */}
      {meta && status !== 'idle' && (
        <span style={{ fontSize: '0.68rem', color: '#4b5680' }}>{meta}</span>
      )}

      {/* Status indicator */}
      {status === 'running' && (
        <span className="spin" style={{ display: 'inline-block', width: 13, height: 13, border: `2px solid ${m.color}`, borderTopColor: 'transparent', borderRadius: '50%', flexShrink: 0 }} />
      )}
      {status === 'done' && <Check size={13} color="#10b981" style={{ flexShrink: 0 }} />}
      {status === 'error' && <span style={{ fontSize: '0.7rem', color: '#ef4444', flexShrink: 0 }}>✗</span>}
    </div>
  )
}

function hexRgb(hex) {
  try {
    const h = hex.replace('#', '')
    return `${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)}`
  } catch { return '100,100,100' }
}
