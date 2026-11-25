import { Children, cloneElement, isValidElement, useState } from 'react'
import Pagination from './Pagination'
import './RecordList.css'

function labelText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return Children.toArray(isValidElement(node) ? node.props.children : node).map(labelText).join(' ')
}

export default function DataTable({ children, flush = false, layout = 'table', paginate = layout === 'list', defaultPageSize = 10, pageSizes = [10, 20, 50], noun = 'items', headerContent }) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(defaultPageSize)
  const sections = Children.toArray(children)
  const body = sections.find(section => section.type === 'tbody')
  const rows = Children.toArray(body?.props.children)
  const rowKeys = rows.map(row => row.key).join('|')
  const [previousKeys, setPreviousKeys] = useState(rowKeys)
  if (rowKeys !== previousKeys) {
    setPreviousKeys(rowKeys)
    setPage(1)
  }
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)))
  const header = sections.find(section => section.type === 'thead')
  const headings = Children.toArray(Children.toArray(header?.props.children)[0]?.props.children)
  const labels = Object.fromEntries(headings.map((heading, index) => [`--record-label-${index + 1}`, JSON.stringify(labelText(heading))]))
  const content = paginate ? sections.map(section => section === body
    ? cloneElement(body, {}, rows.slice((currentPage - 1) * pageSize, currentPage * pageSize))
    : section) : children

  const pager = paginate && <Pagination page={currentPage} pageSize={pageSize} pageSizes={pageSizes} noun={noun} totalItems={rows.length} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />

  return (
    <>
      {headerContent && <header className="pending-group-heading">{headerContent}{pager}</header>}
      <div className={'table-wrap' + (flush ? ' is-flush' : '') + (layout === 'list' ? ' record-list' : '')}>
        <table role="table" className="data-table" style={layout === 'list' ? labels : undefined}>{content}</table>
      </div>
      {!headerContent && pager}
    </>
  )
}
