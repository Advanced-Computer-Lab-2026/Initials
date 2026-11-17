import Icon from './Icon'

export default function Pagination({ page, pageSize = 10, totalItems, onPageChange, noun = 'items' }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  if (totalItems <= pageSize) return <p className="count-note" role="status">Showing all {totalItems} {noun}</p>
  const start = (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, totalItems)
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1)
    .filter(value => value === 1 || value === totalPages || Math.abs(value - page) <= 1)

  return <nav className="pagination" aria-label={`${noun} pagination`}>
    <p className="count-note" role="status">Showing {start}–{end} of {totalItems} {noun}</p>
    <div className="pagination-controls">
      <button type="button" className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => onPageChange(page - 1)}><Icon name="arrow-left" />Previous</button>
      {pages.map((value, index) => <span key={value} className="pagination-page-set">
        {index > 0 && value - pages[index - 1] > 1 && <span className="pagination-gap" aria-hidden="true">…</span>}
        <button type="button" className={`pagination-page${value === page ? ' is-current' : ''}`} aria-current={value === page ? 'page' : undefined} onClick={() => onPageChange(value)}>{value}</button>
      </span>)}
      <button type="button" className="btn btn-secondary btn-sm" disabled={page === totalPages} onClick={() => onPageChange(page + 1)}>Next<Icon name="chevron-right" /></button>
    </div>
  </nav>
}
