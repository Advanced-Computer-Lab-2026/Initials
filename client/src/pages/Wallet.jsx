import { useEffect, useState } from 'react'
import { getMyWallet } from '../api/wallet'
import Icon from '../components/Icon'
import PaginatedList from '../components/PaginatedList'
import FilterBar from '../components/FilterBar'
import './Wallet.css'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'

const TYPE_LABELS = { credit: 'Money added', debit: 'Payment' }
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
          <section className="wallet-summary" aria-label="Current balance">
            <span className="wallet-symbol"><Icon name="wallet" /></span>
            <div><span className="wallet-label">Available balance</span><p>{money.format(wallet.balance)} <small>EGP</small></p></div>
            <span className="wallet-count">{transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}</span>
          </section>

          <section aria-labelledby="wallet-history">
            <h2 className="section-title" id="wallet-history" style={{ marginBottom: 12 }}>Transactions</h2>
            {transactions.length > 0 && <FilterBar search={search} onSearch={setSearch}
              searchLabel="Search wallet transactions" placeholder="Search by reference, type or amount"
              fields={[{ key: 'type', label: 'Transaction type', value: type, all: 'All transactions', options: [
                { value: 'credit', text: 'Money added' }, { value: 'debit', text: 'Payments' },
              ] }]}
              onChange={(_, value) => setType(value)} onClear={() => { setSearch(''); setType('') }} />}
            {transactions.length === 0 ? (
              <EmptyState title="No transactions yet">Refunds and payments will be listed here as they happen.</EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState title="No transactions match">Try a different search or clear the transaction filter.</EmptyState>
            ) : (
              <PaginatedList defaultPageSize={4} showPageSize={false} noun="transactions" className="wallet-transactions" role="list">
                  {visible.map((transaction, index) => {
                    const isCredit = transaction.type === 'credit'
                    return (
                      <article className="wallet-transaction" role="listitem" key={transaction._id || index}>
                        <span className={`wallet-symbol ${isCredit ? 'is-credit' : ''}`}><Icon name={isCredit ? 'arrow-down' : 'arrow-up'} /></span>
                        <div className="wallet-transaction-title"><h3>{TYPE_LABELS[transaction.type] || transaction.type}</h3><time dateTime={transaction.createdAt}>{dateFormat.format(new Date(transaction.createdAt))}</time>
                          {transaction.relatedRef && <details className="wallet-reference"><summary>View reference</summary><p>{transaction.relatedRef}</p></details>}
                        </div>
                        <dl className="wallet-balance-after"><dt>Balance after</dt><dd>{money.format(transaction.balanceAfter)} <small>EGP</small></dd></dl>
                        <div className={`wallet-transaction-amount ${isCredit ? 'amount-in' : 'amount-out'}`}>{isCredit ? '+' : '−'}{money.format(transaction.amount)} <small>EGP</small></div>
                      </article>
                    )
                  })}
              </PaginatedList>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
