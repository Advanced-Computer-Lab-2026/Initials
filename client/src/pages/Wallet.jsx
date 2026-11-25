import { useEffect, useState } from 'react'
import { getMyWallet } from '../api/wallet'
import DataTable from '../components/DataTable'
import FilterBar from '../components/FilterBar'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'

const TYPE_LABELS = { credit: 'Refund', debit: 'Payment' }
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const money = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function Wallet() {
  const [wallet, setWallet] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')

  useEffect(() => {
    let cancelled = false
    getMyWallet()
      .then((data) => { if (!cancelled) { setWallet(data.wallet); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [reload])

  const transactions = wallet?.transactions || []
  const visible = transactions.filter(transaction =>
    (!type || transaction.type === type) &&
    (!search.trim() || [transaction.relatedRef, TYPE_LABELS[transaction.type], transaction.amount]
      .some(value => String(value ?? '').toLowerCase().includes(search.trim().toLowerCase())))
  )

  return (
    <div className="page wallet-page">
      <PageHeader title="Wallet" />

      {loading && <Loading label="Loading your wallet…" />}
      {error && <ErrorNotice error={error} title="Your wallet could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />}

      {wallet && !error && (
        <div className="stack">
          <section className="panel balance" aria-label="Current balance">
            <div>
              <p className="section-note" style={{ margin: 0 }}>Current balance</p>
              <p className="balance-amount" style={{ margin: 0 }}>{money.format(wallet.balance)} <small>EGP</small></p>
            </div>
            <p className="muted" style={{ margin: 0 }}>{transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}</p>
          </section>

          <section aria-labelledby="wallet-history">
            <h2 className="section-title" id="wallet-history" style={{ marginBottom: 12 }}>Transactions</h2>
            {transactions.length > 0 && <FilterBar search={search} onSearch={setSearch}
              searchLabel="Search wallet transactions" placeholder="Search by reference, type or amount"
              fields={[{ key: 'type', label: 'Transaction type', value: type, all: 'All transactions', options: [
                { value: 'credit', text: 'Refunds' }, { value: 'debit', text: 'Payments' },
              ] }]}
              onChange={(_, value) => setType(value)} onClear={() => { setSearch(''); setType('') }} />}
            {transactions.length === 0 ? (
              <EmptyState title="No transactions yet">Refunds and payments will be listed here as they happen.</EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState title="No transactions match">Try a different search or clear the transaction filter.</EmptyState>
            ) : (
              <DataTable layout="list">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Type</th>
                    <th scope="col">Reference</th>
                    <th scope="col" className="num">Amount (EGP)</th>
                    <th scope="col" className="num">Balance after (EGP)</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((transaction, index) => {
                    const isCredit = transaction.type === 'credit'
                    return (
                      <tr key={transaction._id || index}>
                        <td>{dateFormat.format(new Date(transaction.createdAt))}</td>
                        <td>{TYPE_LABELS[transaction.type] || transaction.type}</td>
                        <td>{transaction.relatedRef || '—'}</td>
                        <td className={'num ' + (isCredit ? 'amount-in' : 'amount-out')}>{isCredit ? '+' : '−'}{money.format(transaction.amount)}</td>
                        <td className="num">{money.format(transaction.balanceAfter)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </DataTable>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
