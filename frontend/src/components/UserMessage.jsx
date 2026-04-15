export default function UserMessage({ content }) {
  return (
    <div className="fade-in" style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <div style={{
        maxWidth: '72%',
        background: '#EEF2FF',
        border: '1px solid #C7D2FE',
        borderRadius: '16px 16px 4px 16px',
        padding: '10px 16px',
        fontSize: 14,
        color: '#1E1B4B',
        lineHeight: 1.55,
        fontWeight: 400,
      }}>
        {content}
      </div>
    </div>
  )
}
