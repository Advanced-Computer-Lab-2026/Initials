import { Children, useState } from 'react'
import Pagination from './Pagination'

export default function PaginatedList({ children, noun = 'requests', defaultPageSize = 10, pageSizes = [10, 20, 50], className = 'stack', role, showPageSize = true }) {
  const records = Children.toArray(children)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(defaultPageSize)
  const keys = records.map(record => record.key).join('|')
  const [previousKeys, setPreviousKeys] = useState(keys)
  if (keys !== previousKeys) {
    setPreviousKeys(keys)
    setPage(1)
  }
  const currentPage = Math.min(page, Math.max(1, Math.ceil(records.length / pageSize)))

  return <>
    <div className={className} role={role}>{records.slice((currentPage - 1) * pageSize, currentPage * pageSize)}</div>
    <Pagination page={currentPage} pageSize={pageSize} pageSizes={pageSizes} totalItems={records.length} noun={noun}
      onPageChange={setPage} onPageSizeChange={showPageSize ? size => { setPageSize(size); setPage(1) } : undefined} />
  </>
}
