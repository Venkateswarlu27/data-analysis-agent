import NodeCard from './NodeCard'

const NODES = [
  'schema_comprehension',
  'analysis_planner',
  'code_generator',
  'sandboxed_executor',
  'critic_agent',
  'narrative_generator',
  'email_delivery',
]

const SEVERITY_STYLES = {
  HIGH:   { bg: '#fee2e2', color: '#ef4444', label: 'HIGH' },
  MEDIUM: { bg: '#fef3c7', color: '#f59e0b', label: 'MEDIUM' },
  LOW:    { bg: '#d1fae5', color: '#10b981', label: 'LOW' },
}

export default function PipelineStatus({ nodeStatuses, nodeMeta, retryCount, schema, plan, criticResult }) {
  const sev = criticResult ? (SEVERITY_STYLES[criticResult.severity_level] || SEVERITY_STYLES.MEDIUM) : null

  return (
    <div style={{ width: '100%', maxWidth: 600 }}>

      {/* Pipeline nodes */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        {NODES.map(node => (
          <NodeCard
            key={node}
            node={node}
            status={nodeStatuses[node] || 'idle'}
            meta={nodeMeta[node]}
            retry={node === 'code_generator' ? retryCount : 0}
          />
        ))}
      </div>

      {/* Critic result panel */}
      {criticResult && (
        <div style={{
          marginTop: '1rem', background: '#0d1117', border: '1px solid #1a2035',
          borderRadius: 10, padding: '0.75rem 1rem',
        }}>
          <div style={{ fontSize: '0.72rem', color: '#4b5680', fontWeight: 600, marginBottom: '0.5rem', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Critic Validation
          </div>
          {/* Confidence bar */}
          <div style={{ marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
              <span style={{ fontSize: '0.7rem', color: '#8b9cc0' }}>Confidence</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.72rem', color: '#06b6d4', fontWeight: 700 }}>
                  {criticResult.confidence_score?.toFixed(0)}%
                </span>
                {sev && (
                  <span style={{
                    fontSize: '0.65rem', fontWeight: 700,
                    background: sev.bg, color: sev.color,
                    padding: '1px 8px', borderRadius: 8,
                    border: `1px solid ${sev.color}`,
                  }}>
                    {sev.label}
                  </span>
                )}
              </div>
            </div>
            <div style={{ background: '#1a2035', borderRadius: 4, height: 6 }}>
              <div style={{
                background: '#06b6d4', width: `${criticResult.confidence_score || 0}%`,
                height: 6, borderRadius: 4, transition: 'width 0.6s ease',
              }} />
            </div>
          </div>
          {/* Insights count */}
          <div style={{ fontSize: '0.72rem', color: '#6b7490' }}>
            {criticResult.insights_count} ranked insight{criticResult.insights_count !== 1 ? 's' : ''} validated
          </div>
          {/* Top insight */}
          {criticResult.top_insight && (
            <div style={{
              marginTop: '0.4rem', fontSize: '0.72rem', color: '#8b9cc0',
              borderLeft: '2px solid #06b6d4', paddingLeft: '0.5rem',
              lineHeight: 1.5,
            }}>
              {criticResult.top_insight}
            </div>
          )}
        </div>
      )}

      {/* Schema info panel */}
      {schema && (
        <div style={{
          marginTop: '0.6rem', background: '#0d1117', border: '1px solid #1a2035',
          borderRadius: 10, padding: '0.75rem 1rem',
        }}>
          <div style={{ fontSize: '0.72rem', color: '#4b5680', fontWeight: 600, marginBottom: '0.4rem', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Dataset Profile
          </div>
          <div style={{ fontSize: '0.8rem', color: '#8b9cc0', lineHeight: 1.6 }}>
            {schema.dataset_description}
          </div>
          {(schema.metric_columns?.length > 0 || schema.categorical_columns?.length > 0 || schema.text_columns?.length > 0) && (
            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
              {schema.metric_columns?.length > 0 && (
                <div>
                  <span style={{ fontSize: '0.68rem', color: '#4b5680' }}>Metrics: </span>
                  <span style={{ fontSize: '0.68rem', color: '#06b6d4' }}>{schema.metric_columns.join(', ')}</span>
                </div>
              )}
              {schema.categorical_columns?.length > 0 && (
                <div>
                  <span style={{ fontSize: '0.68rem', color: '#4b5680' }}>Categories: </span>
                  <span style={{ fontSize: '0.68rem', color: '#8b5cf6' }}>{schema.categorical_columns.join(', ')}</span>
                </div>
              )}
              {schema.time_column && (
                <div>
                  <span style={{ fontSize: '0.68rem', color: '#4b5680' }}>Time: </span>
                  <span style={{ fontSize: '0.68rem', color: '#10b981' }}>{schema.time_column}</span>
                </div>
              )}
              {schema.text_columns?.length > 0 && (
                <div>
                  <span style={{ fontSize: '0.68rem', color: '#4b5680' }}>Text: </span>
                  <span style={{ fontSize: '0.68rem', color: '#f59e0b' }}>{schema.text_columns.join(', ')}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Analysis plan preview */}
      {plan?.analyses?.length > 0 && (
        <div style={{
          marginTop: '0.6rem', background: '#0d1117', border: '1px solid #1a2035',
          borderRadius: 10, padding: '0.75rem 1rem',
        }}>
          <div style={{ fontSize: '0.72rem', color: '#4b5680', fontWeight: 600, marginBottom: '0.4rem', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Analysis Plan · {plan.analyses.length} analyses
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {plan.analyses.map((a, i) => (
              <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'baseline' }}>
                <span style={{ fontSize: '0.65rem', color: '#2a3050', fontWeight: 700, flexShrink: 0 }}>{i + 1}</span>
                <span style={{ fontSize: '0.75rem', color: '#6b7490' }}>{a.title || a.type || JSON.stringify(a)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
