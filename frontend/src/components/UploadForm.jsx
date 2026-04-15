import { useState, useRef } from 'react'
import { Upload, Mail, Search, FileText, X } from 'lucide-react'

export default function UploadForm({ onSubmit, disabled }) {
  const [file,    setFile]    = useState(null)
  const [email,   setEmail]   = useState('')
  const [query,   setQuery]   = useState('')
  const [dragOver,setDragOver]= useState(false)
  const fileRef = useRef()

  const canSubmit = file && email.includes('@') && !disabled

  const handleFile = (f) => {
    if (f && f.name.toLowerCase().endsWith('.csv')) setFile(f)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!canSubmit) return
    const fd = new FormData()
    fd.append('file', file)
    fd.append('email', email.trim())
    fd.append('query', query.trim())
    onSubmit(fd)
  }

  return (
    <form onSubmit={handleSubmit} style={{ width: '100%', maxWidth: 600, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>

      {/* CSV drop zone */}
      <div
        className={dragOver ? 'drop-active' : ''}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files[0]) }}
        onClick={() => fileRef.current?.click()}
        style={{
          border: `2px dashed ${file ? '#06b6d4' : '#1a2035'}`,
          borderRadius: 12, padding: '2rem', cursor: 'pointer',
          textAlign: 'center', transition: 'all 0.2s',
          background: file ? 'rgba(6,182,212,0.04)' : 'transparent',
        }}
      >
        <input ref={fileRef} type="file" accept=".csv" style={{ display: 'none' }}
          onChange={e => handleFile(e.target.files[0])} />
        {file ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
            <FileText size={18} color="#06b6d4" />
            <span style={{ fontSize: '0.85rem', color: '#06b6d4', fontWeight: 600 }}>{file.name}</span>
            <span style={{ fontSize: '0.75rem', color: '#4b5680' }}>({(file.size / 1024).toFixed(1)} KB)</span>
            <button type="button" onClick={e => { e.stopPropagation(); setFile(null) }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#4b5680', padding: 2 }}>
              <X size={14} />
            </button>
          </div>
        ) : (
          <>
            <Upload size={28} color="#4b5680" style={{ margin: '0 auto 0.5rem' }} />
            <div style={{ fontSize: '0.85rem', color: '#6b7490', fontWeight: 500 }}>Drop your CSV file here</div>
            <div style={{ fontSize: '0.73rem', color: '#3a4060', marginTop: '0.25rem' }}>or click to browse</div>
          </>
        )}
      </div>

      {/* Email */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '0.5rem',
        background: '#0d1117', border: '1px solid #1a2035', borderRadius: 9, padding: '0.5rem 0.8rem',
      }}>
        <Mail size={14} color="#4b5680" style={{ flexShrink: 0 }} />
        <input
          type="email" value={email} onChange={e => setEmail(e.target.value)}
          placeholder="your@email.com — results will be delivered here"
          disabled={disabled}
          style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: '#d4dae8', fontSize: '0.85rem' }}
        />
      </div>

      {/* Optional query */}
      <div style={{
        background: '#0d1117', border: '1px solid #1a2035', borderRadius: 9, padding: '0.5rem 0.8rem',
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
          <Search size={14} color="#4b5680" style={{ flexShrink: 0, marginTop: 3 }} />
          <textarea
            value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Optional: What question do you want answered? Leave blank for exploratory analysis."
            rows={2} disabled={disabled}
            style={{
              flex: 1, background: 'transparent', border: 'none', outline: 'none',
              color: '#d4dae8', fontSize: '0.85rem', resize: 'none', lineHeight: 1.5,
            }}
          />
        </div>
      </div>

      {/* Submit */}
      <button type="submit" disabled={!canSubmit} style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem',
        background: canSubmit ? 'linear-gradient(135deg, #0891b2, #06b6d4)' : '#1a2035',
        color: canSubmit ? '#fff' : '#3a4060',
        border: 'none', borderRadius: 10, padding: '0.65rem 1.5rem',
        fontSize: '0.85rem', fontWeight: 600, cursor: canSubmit ? 'pointer' : 'not-allowed',
        transition: 'all 0.15s',
      }}>
        {disabled ? (
          <>
            <span className="spin" style={{ display: 'inline-block', width: 14, height: 14, border: '2px solid #7dd3fc', borderTopColor: 'transparent', borderRadius: '50%' }} />
            Analysing…
          </>
        ) : (
          <><Upload size={14} /> Analyse my data</>
        )}
      </button>

      <p style={{ fontSize: '0.72rem', color: '#3a4060', textAlign: 'center', lineHeight: 1.5 }}>
        Your file is analysed locally. Results are emailed — you don't need to stay on this page.
      </p>
    </form>
  )
}
