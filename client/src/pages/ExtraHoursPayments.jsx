import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import PaginatedList from '../components/PaginatedList'
import { formatDateTime, formatEGP } from '../components/extraHours/extraHoursFormat'
import '../components/extraHours/ExtraHours.css'
import api from '../api/axios'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'

const base = '/extra-hours/payments'
const money = charge => formatEGP(charge.amountMinor / 100)
const optionLabel = option => ({ wallet: 'Wallet', gateway: 'Sandbox gateway', installment: 'Next installment', 'not selected': 'Not selected' }[option] || option)
const statusLabel = status => ({ unpaid: 'Awaiting payment choice', pending: 'Gateway payment pending', paid: 'Paid', deferred: 'Deferred to next installment', failed: 'Gateway payment failed', cancelled: 'Cancelled', refunded: 'Refunded to wallet' }[status] || status)

async function downloadReceipt(receipt) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF()
  const { charge, deferred } = receipt
  const lines = [
    charge.status === 'paid' ? 'Payment receipt' : 'Deferred-payment confirmation - NOT PAID',
    `Amount: ${money(charge)}`,
    `Charge: ${charge._id}`,
    `Date: ${new Date(charge.settledAt).toLocaleString()}`,
    ...(deferred ? [`Installment: ${deferred.installment.label}`, `Due: ${new Date(deferred.installment.dueAt).toLocaleDateString()}`, 'Status: outstanding; no payment collected'] : [`Method: ${charge.method}`, `Transaction: ${charge.reference}`]),
  ]
  doc.setFontSize(12)
  doc.text(doc.splitTextToSize(lines.join('\n\n'), 180), 15, 20)
  doc.save(`${charge.status === 'paid' ? 'receipt' : 'deferred-confirmation'}-${charge._id}.pdf`)
}

function PaymentStatus({ status }) {
  const tone = ['paid', 'deferred'].includes(status) ? 'success' : ['failed', 'cancelled', 'refunded'].includes(status) ? 'danger' : 'warning'
  return <Badge tone={tone}>{statusLabel(status)}</Badge>
}

function ChargeHeader({ charge, status = charge.status }) {
  return <header className="eh-record-header">
    <div className="eh-record-heading"><span className="eh-record-icon"><Icon name="records" /></span><div>
      <h2>{charge.approval?.term?.season} {charge.approval?.term?.academicYear}</h2>
      <p className="eh-record-subtitle">{charge.approval?.hours} extra credit hours</p>
    </div></div>
    <div className="eh-record-total"><strong>{money(charge)}</strong><PaymentStatus status={status} /></div>
  </header>
}

function CourseSummary({ charge }) {
  return <section className="eh-course-summary" aria-label="Requested courses"><h3>Courses</h3><ul>
    {charge.approval?.courses?.map(course => <li key={course._id}><strong>{course.courseCode}</strong><span>{course.name}</span></li>)}
  </ul></section>
}

function PaymentMethod({ icon, title, detail, unavailable, busy, onClick }) {
  return <button type="button" className="eh-method" disabled={busy || Boolean(unavailable)} onClick={onClick}>
    <Icon name={icon} /><span><strong>{title}</strong><small className={unavailable ? 'eh-method-unavailable' : undefined}>{unavailable || detail}</small></span><Icon name="chevron-right" />
  </button>
}

function PaymentReceipt({ receipt, feedback, busy, onDownload, onClose }) {
  return <section className="eh-receipt" aria-label="Payment confirmation">
    <h3>{receipt.charge.status === 'paid' ? 'Payment receipt' : 'Deferral confirmation'}</h3>
    <dl className="eh-record-facts">
      <div><dt>Amount</dt><dd>{money(receipt.charge)}</dd></div>
      <div><dt>Confirmed</dt><dd>{formatDateTime(receipt.charge.settledAt)}</dd></div>
      <div><dt>Method</dt><dd>{optionLabel(receipt.charge.method)}</dd></div>
      {receipt.deferred && <div><dt>Installment</dt><dd>{receipt.deferred.installment.label}<br />Due {formatDateTime(receipt.deferred.installment.dueAt)}</dd></div>}
      <div className="eh-reference"><dt>Transaction reference</dt><dd>{receipt.charge.reference}</dd></div>
    </dl>
    {receipt.deferred && <p className="eh-payment-note"><Icon name="info" />Added to the next installment. This amount remains unpaid.</p>}
    {feedback && <Notice tone={feedback.tone}>{feedback.message}</Notice>}
    <div className="eh-inline-actions"><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={onDownload}><Icon name="download" />Download PDF</button><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onClose}>Close</button></div>
  </section>
}

export default function ExtraHoursPayments() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [activeId, setActiveId] = useState(null)
  const [pdfFeedback, setPdfFeedback] = useState(null)
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('view') === 'history' ? 'history' : 'payments'
  const returnedCharge = searchParams.get('charge')
  async function load() {
    const response = await api.get(base)
    setData(response.data)
  }
  async function loadHistory() {
    setHistoryError('')
    try { setHistory((await api.get(`${base}/history`, { feedback: false })).data) }
    catch (err) { setHistoryError(err.response?.data?.message || err.message) }
  }
  useEffect(() => {
    let active = true
    async function refreshAfterCheckout() {
      if (returnedCharge) {
        setBusy(true)
        setActiveId(returnedCharge)
        try {
          // The return URL identifies the charge; only the server verifies payment with Stripe.
          const { data: charge } = await api.post(`${base}/${encodeURIComponent(returnedCharge)}/check`, {}, { feedback: false })
          if (!active) return
          setFeedback(charge.status === 'paid'
            ? { id: returnedCharge, tone: 'success', title: 'Payment confirmed', message: 'Your extra hours are active. You can view and download your receipt below.' }
            : { id: returnedCharge, tone: 'info', title: 'Payment not confirmed', message: charge.status === 'pending'
              ? 'Checkout has not confirmed a successful payment. Complete checkout, then check its status. Your extra hours are not active yet.'
              : 'No completed gateway payment was confirmed. Choose a payment method to continue.' })
        } catch (err) {
          if (active) setFeedback({ id: returnedCharge, tone: 'error', title: 'Payment could not be verified', message: err.response?.data?.message || 'Check the payment status again before retrying payment.' })
        } finally {
          if (active) setBusy(false)
        }
      }
      try {
        const response = await api.get(base)
        if (active) { setData(response.data); setError('') }
      } catch (err) { if (active) setError(err.message) }
    }
    refreshAfterCheckout()
    return () => { active = false }
  }, [returnedCharge])
  useEffect(() => {
    if (tab !== 'history') return
    let active = true
    api.get(`${base}/history`, { feedback: false }).then(response => { if (active) { setHistory(response.data); setHistoryError('') } })
      .catch(err => { if (active) setHistoryError(err.response?.data?.message || err.message) })
    return () => { active = false }
  }, [tab])
  function selectTab(next) {
    setConfirm(null); setReceipt(null); setPdfFeedback(null)
    setSearchParams(next === 'history' ? { view: 'history' } : {})
  }
  function moveTab(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index
    selectTab(next ? 'history' : 'payments')
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next].focus()
  }
  async function savePdf() {
    setBusy(true); setPdfFeedback(null)
    try { await downloadReceipt(receipt); setPdfFeedback({ tone: 'success', message: 'PDF downloaded.' }) }
    catch { setPdfFeedback({ tone: 'error', message: 'Could not create the PDF. Try again.' }) }
    finally { setBusy(false) }
  }
  async function act(id, action) {
    setBusy(true); setActiveId(id); setFeedback(null); setConfirm(null)
    try {
      const response = await api.post(`${base}/${id}/${action}`, {}, { feedback: false })
      if (response.data.url) { window.location.assign(response.data.url); return }
      const status = response.data.status
      const messages = {
        pending: ['info', 'Payment pending', 'Complete checkout, then check the payment status. Your extra hours have not been activated yet.'],
        unpaid: ['info', action === 'cancel' ? 'Checkout cancelled' : 'Payment not completed', 'No payment was collected. Retry checkout or choose another payment method.'],
        deferred: ['success', 'Deferral confirmed', 'Added to your next installment. No wallet deduction was made. Your extra hours are now active.'],
        paid: ['success', 'Payment confirmed', 'Your extra hours are now active. Your receipt is available below.'],
      }
      const [tone, title, message] = messages[status] || ['info', 'Status updated', 'Refresh to see the latest payment status.']
      setFeedback({ id, tone, title, message }); setHistory(null)
      setData(previous => ({ ...previous, charges: previous.charges.map(charge => charge._id === id ? { ...charge, ...response.data, approval: charge.approval } : charge) }))
      try { await load(); setError('') }
      catch { setError('Your action was processed, but the latest balances could not be loaded. Refresh the list before making another payment.') }
    } catch (err) { setFeedback({ id, tone: 'error', title: 'Payment action could not be completed', message: err.response?.data?.message || err.message }) }
    finally { setBusy(false) }
  }
  async function viewReceipt(id) {
    setBusy(true); setActiveId(id); setFeedback(null); setPdfFeedback(null)
    try { setReceipt((await api.get(`${base}/${id}/receipt`, { feedback: false })).data) }
    catch (err) { setFeedback({ id, tone: 'error', title: 'Receipt could not be loaded', message: err.response?.data?.message || err.message }) }
    finally { setBusy(false) }
  }
  const visibleCharges = data?.charges.filter(charge => ['unpaid', 'pending'].includes(charge.status) || feedback?.id === charge._id) || []
  const receiptPanel = id => receipt?.charge._id === id && <PaymentReceipt receipt={receipt} feedback={pdfFeedback} busy={busy} onDownload={savePdf} onClose={() => setReceipt(null)} />
  return <div className="page extra-hours-page">
    <PageHeader title="Extra-hours payments" actions={data && <Link className="eh-wallet" to="/wallet"><Icon name="wallet" /><span>Wallet balance<strong>{data.walletBalance.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EGP</strong></span><Icon name="chevron-right" /></Link>} />
    <div className="extra-hours-tabs" role="tablist" aria-label="Extra-hours payments">
      {[{ id: 'payments', label: 'Payments', icon: 'wallet' }, { id: 'history', label: 'Payment history', icon: 'clock' }].map((item, index) => <button type="button" role="tab" id={`extra-hours-${item.id}-tab`} aria-controls={`extra-hours-${item.id}-panel`} aria-selected={tab === item.id} tabIndex={tab === item.id ? 0 : -1} onKeyDown={event => moveTab(event, index)} onClick={() => selectTab(item.id)} key={item.id}><Icon name={item.icon} />{item.label}</button>)}
    </div>
    {error && <ErrorNotice error={error} onRetry={() => load().then(() => setError('')).catch(err => setError(err.message))} />}
    {busy && returnedCharge && !data && <Loading label="Verifying your payment..." />}
    {tab === 'payments' && <div role="tabpanel" id="extra-hours-payments-panel" aria-labelledby="extra-hours-payments-tab">
      {!data && !error && !busy && <Loading label="Loading approved payments..." />}
      {data && !visibleCharges.length && <EmptyState title="No payments due" action={<button type="button" className="btn btn-secondary" onClick={() => selectTab('history')}>View payment history</button>}>Paid receipts and confirmed deferrals are in Payment history.</EmptyState>}
      <PaginatedList defaultPageSize={4} showPageSize={false} noun="payments" className="extra-hours-list">
        {visibleCharges.map(charge => <article className="eh-record" key={charge._id}>
          <ChargeHeader charge={charge} />
          <div className={charge.status === 'unpaid' ? 'eh-payment-layout' : undefined}>
            <CourseSummary charge={charge} />
            {charge.status === 'unpaid' && <section className="eh-payment-methods" aria-label="Choose payment method"><h3>Choose how to pay</h3>
              <PaymentMethod icon="wallet" title="Pay with wallet" detail={`Balance after payment: ${(data.walletBalance - charge.amountMinor / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })} EGP`} unavailable={data.walletBalance * 100 < charge.amountMinor ? 'Insufficient wallet balance' : ''} busy={busy} onClick={() => setConfirm({ charge, action: 'wallet' })} />
              <PaymentMethod icon="records" title={charge.activeAttempt ? 'Retry gateway payment' : 'Pay with sandbox gateway'} detail="Sandbox checkout. No real card charge." unavailable={!data.gatewayAvailable ? 'Gateway payment is unavailable' : ''} busy={busy} onClick={() => act(charge._id, charge.activeAttempt ? 'retry' : 'gateway')} />
              <PaymentMethod icon="calendar" title="Add to next installment" detail={data.installment ? `Due ${formatDateTime(data.installment.dueAt)}` : ''} unavailable={!data.installment ? 'No upcoming installment is recorded' : ''} busy={busy} onClick={() => setConfirm({ charge, action: 'defer' })} />
            </section>}
          </div>
          {feedback?.id === charge._id && <div className="eh-inline-feedback"><Notice tone={feedback.tone} title={feedback.title}>{feedback.message}</Notice></div>}
          {busy && activeId === charge._id && <Loading label="Processing..." />}
          {charge.reversal?.at && <div className="eh-inline-feedback"><Notice title={charge.reversal.kind === 'refund' ? 'Payment refunded' : 'Deferral cancelled'}>The related extra hours are no longer active.</Notice></div>}
          {charge.status === 'pending' && <footer className="eh-record-footer"><span>Complete checkout, then check its status.</span><div className="eh-inline-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(charge._id, 'check')}>Check status</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(charge._id, 'gateway')}>Resume checkout</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(charge._id, 'cancel')}>Cancel checkout</button>
          </div></footer>}
          {['paid', 'deferred'].includes(charge.status) && <footer className="eh-record-footer"><span>Confirmed {formatDateTime(charge.settledAt)}</span><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => viewReceipt(charge._id)}><Icon name="records" />View {charge.status === 'paid' ? 'receipt' : 'confirmation'}</button></footer>}
          {confirm?.charge._id === charge._id && <section className="eh-confirm" aria-label="Confirm settlement"><h3>{confirm.action === 'wallet' ? 'Confirm wallet payment' : 'Confirm installment deferral'}</h3>
            <p>{confirm.action === 'wallet' ? `Pay ${money(charge)} from your wallet?` : `Add ${money(charge)} to ${data.installment.label}, due ${formatDateTime(data.installment.dueAt)}? This amount remains unpaid until the installment is paid.`}</p>
            <div className="eh-inline-actions"><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(charge._id, confirm.action)}>{confirm.action === 'wallet' ? `Pay ${money(charge)}` : 'Confirm deferral'}</button><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div>
          </section>}
          {receiptPanel(charge._id)}
        </article>)}
      </PaginatedList>
    </div>}
    {tab === 'history' && <div role="tabpanel" id="extra-hours-history-panel" aria-labelledby="extra-hours-history-tab">
      {historyError && <ErrorNotice title="Payment history could not be loaded" error={historyError} onRetry={loadHistory} />}
      {!history && !historyError && <Loading label="Loading payment history..." />}
      {history?.length === 0 && <EmptyState title="No payment history yet">Your payments and confirmed deferrals will appear here.</EmptyState>}
      <PaginatedList defaultPageSize={4} showPageSize={false} noun="payment records" className="extra-hours-list">
        {history?.map(record => <article className="eh-record" key={record.charge._id}>
          <ChargeHeader charge={record.charge} status={record.status} />
          <div className="eh-record-body"><dl className="eh-record-facts">
            <div><dt>Payment method</dt><dd>{optionLabel(record.settlementOption)}</dd></div>
            <div><dt>Date</dt><dd>{formatDateTime(record.date)}</dd></div>
            {record.deferredCharge && <div><dt>Installment</dt><dd>{record.deferredCharge.installment?.label}<br />Due {formatDateTime(record.deferredCharge.installment?.dueAt)}</dd></div>}
            <div className="eh-reference"><dt>{record.deferredCharge ? 'Deferred-charge reference' : 'Transaction reference'}</dt><dd>{record.reference || 'Not created yet'}</dd></div>
          </dl><details className="eh-disclosure"><summary><Icon name="chevron-right" />Courses and request reference</summary><CourseSummary charge={record.charge} /><dl className="eh-record-facts"><div className="eh-reference"><dt>Request reference</dt><dd>{record.charge._id}</dd></div></dl></details></div>
          {record.charge.reversal?.at && <div className="eh-inline-feedback"><Notice title={record.charge.reversal.kind === 'refund' ? 'Refunded to wallet' : 'Deferral cancelled'}>The related extra hours are no longer active.</Notice></div>}
          {feedback?.id === record.charge._id && <div className="eh-inline-feedback"><Notice tone={feedback.tone} title={feedback.title}>{feedback.message}</Notice></div>}
          {['paid', 'deferred'].includes(record.charge.status) ? <footer className="eh-record-footer"><span>{record.deferredCharge ? 'Outstanding installment. No payment collected.' : 'Payment completed'}</span><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => viewReceipt(record.charge._id)}><Icon name="records" />View {record.charge.status === 'paid' ? 'receipt' : 'confirmation'}</button></footer>
            : ['unpaid', 'pending'].includes(record.charge.status) && <footer className="eh-record-footer"><span>Payment has not been completed.</span><button type="button" className="btn btn-secondary btn-sm" onClick={() => selectTab('payments')}>View payment options</button></footer>}
          {receiptPanel(record.charge._id)}
        </article>)}
      </PaginatedList>
    </div>}
  </div>
}
