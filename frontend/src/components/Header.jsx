import { BarChart2, FileText, RotateCcw } from 'lucide-react'

export default function Header({ csvFile, phase, onReset }) {
  return (
    <header style={{
      background: '#FFFFFF',
      borderBottom: '1px solid #E5E7EB',
      height: 52,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 24px',
      flexShrink: 0,
      zIndex: 10,
    }}>
      {/* Logo */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          width: 30, height: 30, borderRadius: 8,
          background: '#EEF2FF', border: '1px solid #C7D2FE',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <BarChart2 size={15} color="#6366F1" />
        </div>
        <span style={{ fontSize: 14, fontWeight: 700, color: '#111827', letterSpacing: '-0.01em' }}>
          Data Analysis Platform
        </span>
        <span style={{
          fontSize: 10, fontWeight: 600, color: '#6366F1',
          background: '#EEF2FF', border: '1px solid #C7D2FE',
          borderRadius: 999, padding: '1px 8px', letterSpacing: '0.04em',
        }}>
          AI
        </span>
      </div>

      {/* Right */}
      {phase === 'chat' && csvFile ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6,
            background: '#F9FAFB', border: '1px solid #E5E7EB',
            borderRadius: 8, padding: '4px 12px',
          }}>
            <FileText size={12} color="#6B7280" />
            <span style={{ fontSize: 12, color: '#374151', fontWeight: 500 }}>{csvFile.name}</span>
            <span style={{ fontSize: 11, color: '#9CA3AF' }}>
              · {(csvFile.size / 1024).toFixed(1)} KB
            </span>
          </div>
          <button onClick={onReset} style={{
            display: 'flex', alignItems: 'center', gap: 5,
            fontSize: 12, color: '#6B7280', cursor: 'pointer',
            background: '#FFFFFF', border: '1px solid #E5E7EB',
            borderRadius: 7, padding: '4px 10px', transition: 'all 0.15s',
            fontFamily: 'inherit',
          }}>
            <RotateCcw size={11} />
            New file
          </button>
        </div>
      ) : (
        <div style={{ fontSize: 11, color: '#9CA3AF', fontFamily: 'monospace', letterSpacing: '0.02em' }}>
          LangGraph · GPT-4o · Matplotlib · SMTP
        </div>
      )}
    </header>
  )
}
