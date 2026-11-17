export default function DataTable({ children, flush = false }) {
  return (
    <div className={'table-wrap' + (flush ? ' is-flush' : '')}>
      <table className="data-table">{children}</table>
    </div>
  )
}
