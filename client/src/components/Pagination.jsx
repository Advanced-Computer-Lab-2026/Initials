import Icon from './Icon'

export default function Pagination({ page, pageSize = 10, pageSizes = [10, 20, 50], totalItems, onPageChange, onPageSizeChange, noun = 'items' }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  const pages = [...new Set([1, page - 1, page, page + 1, totalPages])]
    .filter(value => value >= 1 && value <= totalPages).sort((a, b) => a - b)

  if (totalPages === 1 && (!onPageSizeChange || totalItems <= Math.min(...pageSizes))) return null

  return <nav className={`pagination${!onPageSizeChange ? ' pagination--navigation-only' : ''}`} aria-label={`${noun} pagination`}>
    {onPageSizeChange && <label className="record-page-size">Per page<select value={pageSize} onChange={event => onPageSizeChange(Number(event.target.value))}>
      {pageSizes.map(size => <option key={size} value={size}>{size}</option>)}
    </select></label>}
    {totalPages > 1 && <div className="pagination-controls">
      <button type="button" className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => onPageChange(page - 1)}><Icon name="arrow-left" />Previous</button>
      {pages.map((value, index) => <span key={value} className="pagination-page-set">
        {index > 0 && value - pages[index - 1] > 1 && <span className="pagination-gap" aria-hidden="true">…</span>}
        <button type="button" className={`pagination-page${value === page ? ' is-current' : ''}`} aria-label={`Page ${value}`} aria-current={value === page ? 'page' : undefined} onClick={() => onPageChange(value)}>{value}</button>
      </span>)}
      <button type="button" className="btn btn-secondary btn-sm" disabled={page === totalPages} onClick={() => onPageChange(page + 1)}>Next<Icon name="chevron-right" /></button>
    </div>}
  </nav>
}
