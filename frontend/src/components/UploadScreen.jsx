import { useState, useRef } from 'react'
import { Upload, Mail, FileText, X, BarChart2, Zap } from 'lucide-react'

const FEATURES = [
  { icon: '🔍', label: 'Schema Analysis',    desc: 'Auto-detects columns, types, and patterns' },
  { icon: '📊', label: 'Chart Generation',   desc: 'Creates matplotlib visualisations' },
  { icon: '📝', label: 'Narrative Report',   desc: 'Business-language insights from GPT-4o' },
  { icon: '✉️',  label: 'Email Delivery',    desc: 'Full HTML report sent to your inbox' },
]

export default function UploadScreen({ onSubmit }) {
  const [file,     setFile]     = useState(null)
  const [email,    setEmail]    = useState('')
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef()

  const canSubmit = file && email.includes('@')

  const handleFile = (f) => {
    if (f && f.name.toLowerCase().endsWith('.csv')) setFile(f)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (canSubmit) onSubmit({ file, email: email.trim() })
  }

  return (
    <div style={{
      height: '100%', overflowY: 'auto',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
      padding: '40px 20px 60px',
    }}>
      <div style={{ width: '100%', maxWidth: 960, display: 'flex', gap: 40, alignItems: 'flex-start' }}>

        {/* Left: hero + features */}
        <div style={{ flex: 1, paddingTop: 12 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: '#EEF2FF', border: '1px solid #C7D2FE',
            borderRadius: 999, padding: '4px 12px', marginBottom: 20,
          }}>
            <Zap size={11} color="#6366F1" />
            <span style={{ fontSize: 11, fontWeight: 600, color: '#6366F1', letterSpacing: '0.04em' }}>
              AGENTIC AI PIPELINE
            </span>
          </div>

          <h1 style={{
            fontSize: 36, fontWeight: 800, color: '#111827',
            letterSpacing: '-0.03em', lineHeight: 1.18, marginBottom: 14,
          }}>
            Upload your CSV.<br />
            <span style={{ color: '#6366F1' }}>Get full AI analysis.</span>
          </h1>

          <p style={{ fontSize: 15, color: '#6B7280', lineHeight: 1.65, marginBottom: 36, maxWidth: 400 }}>
            A 6-stage LangGraph pipeline profiles your data, writes and runs analysis code,
            generates a narrative report, and emails the results — all automatically.
          </p>

          {/* Feature list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {FEATURES.map(f => (
              <div key={f.label} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 9, flexShrink: 0,
                  background: '#F9FAFB', border: '1px solid #E5E7EB',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 16,
                }}>
                  {f.icon}
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', marginBottom: 2 }}>
                    {f.label}
                  </div>
                  <div style={{ fontSize: 12, color: '#9CA3AF' }}>{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: upload card */}
        <div style={{ width: 400, flexShrink: 0 }}>
          <div style={{
            background: '#FFFFFF', border: '1px solid #E5E7EB',
            borderRadius: 16, padding: 28,
            boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
          }}>
            <div style={{ marginBottom: 22 }}>
              <h2 style={{ fontSize: 17, fontWeight: 700, color: '#111827' }}>Get started</h2>
              <p style={{ fontSize: 12, color: '#9CA3AF', marginTop: 3 }}>
                Upload your CSV and enter your email to begin
              </p>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* Drop zone */}
              <div
                className={dragOver ? 'drop-active' : ''}
                onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files[0]) }}
                onClick={() => fileRef.current?.click()}
                style={{
                  border: `2px dashed ${file ? '#6366F1' : '#D1D5DB'}`,
                  borderRadius: 12, padding: '26px 20px', cursor: 'pointer',
                  textAlign: 'center', transition: 'all 0.2s',
                  background: file ? '#EEF2FF' : '#FAFAFA',
                }}
              >
                <input ref={fileRef} type="file" accept=".csv" style={{ display: 'none' }}
                  onChange={e => handleFile(e.target.files[0])} />

                {file ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <FileText size={17} color="#6366F1" />
                    <span style={{ fontSize: 13, color: '#4F46E5', fontWeight: 600, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {file.name}
                    </span>
                    <span style={{ fontSize: 11, color: '#9CA3AF', flexShrink: 0 }}>
                      {(file.size / 1024).toFixed(1)} KB
                    </span>
                    <button type="button"
                      onClick={e => { e.stopPropagation(); setFile(null) }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', padding: 2, display: 'flex', flexShrink: 0 }}>
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <>
                    <Upload size={24} color="#9CA3AF" style={{ margin: '0 auto 10px' }} />
                    <div style={{ fontSize: 13, color: '#374151', fontWeight: 500 }}>Drop your CSV file here</div>
                    <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 4 }}>or click to browse · .csv only</div>
                  </>
                )}
              </div>

              {/* Email */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 9,
                padding: '9px 12px', transition: 'border-color 0.15s',
              }}>
                <Mail size={13} color="#9CA3AF" style={{ flexShrink: 0 }} />
                <input
                  type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  style={{
                    flex: 1, background: 'transparent', border: 'none', outline: 'none',
                    color: '#111827', fontSize: 13, fontFamily: 'inherit',
                  }}
                />
              </div>

              {/* Submit */}
              <button type="submit" disabled={!canSubmit} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                background: canSubmit ? '#6366F1' : '#F3F4F6',
                color: canSubmit ? '#FFFFFF' : '#9CA3AF',
                border: 'none', borderRadius: 10, padding: '11px 20px',
                fontSize: 14, fontWeight: 600, cursor: canSubmit ? 'pointer' : 'not-allowed',
                transition: 'all 0.15s', fontFamily: 'inherit',
              }}>
                <BarChart2 size={14} />
                Start Analysis Chat
              </button>

              <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', lineHeight: 1.5 }}>
                Your file is processed locally. Results are emailed — no need to stay on the page.
              </p>
            </form>
          </div>

          {/* Quick test hint */}
          <div style={{
            marginTop: 14, padding: '12px 16px',
            background: '#FFFBEB', border: '1px solid #FDE68A',
            borderRadius: 10,
          }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: '#92400E', marginBottom: 4 }}>
              No CSV? Quick test:
            </div>
            <code style={{ fontSize: 10, color: '#78350F', lineHeight: 1.6, display: 'block', whiteSpace: 'pre-wrap' }}>
              {`echo "month,product,revenue
Jan,Widget A,12000
Feb,Widget B,9500
Mar,Widget A,14200" > test.csv`}
            </code>
          </div>
        </div>

      </div>
    </div>
  )
}
