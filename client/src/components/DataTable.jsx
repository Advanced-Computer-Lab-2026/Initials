// A real table: pass <thead>, <tbody> and optionally <caption> or <tfoot> as children.
// It scrolls sideways on narrow screens instead of squeezing its columns.
export default function DataTable({ children, flush = false }) {
  return (
    <div className={'table-wrap' + (flush ? ' is-flush' : '')}>
      <table className="data-table">{children}</table>
    </div>
  )
}
