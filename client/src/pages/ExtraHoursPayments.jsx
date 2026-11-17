import { useEffect, useState } from 'react'
import api from '../api/axios'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'

const base = '/extra-hours/payments'
const money = charge => `${(charge.amountMinor / 100).toFixed(2)} ${charge.currency}`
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
  const [tab, setTab] = useState('payments')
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
    api.get(base).then(response => { if (active) setData(response.data) }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])
  async function act(id, action) {
    setBusy(true); setActiveId(id); setFeedback(null); setConfirm(null)
    try {
      const response = await api.post(`${base}/${id}/${action}`, {}, { feedback: false })
      if (response.data.url) { window.location.assign(response.data.url); return }
      const status = response.data.status
      const messages = {
        pending: ['info', 'Payment pending', 'Complete checkout, then check the payment status. Your extra hours have not been activated yet.'],
        unpaid: ['info', action === 'cancel' ? 'Checkout cancelled' : 'Payment not completed', 'No payment was collected. Retry checkout or choose another payment method.'],
        deferred: ['success', 'Deferral confirmed', 'This amount is outstanding with your next installment. No money was deducted. Your approved extra hours and courses are now active.'],
        paid: ['success', 'Payment confirmed', 'Your approved extra hours and courses are now active. You can view and download your receipt below.'],
      }
      const [tone, title, message] = messages[status] || ['info', 'Status updated', 'Refresh to see the latest payment status.']
      setFeedback({ id, tone, title, message })
      // Keep the confirmed outcome visible even if refreshing the balance fails.
      setData(previous => ({ ...previous, charges: previous.charges.map(charge => charge._id === id ? { ...charge, ...response.data, approval: charge.approval } : charge) }))
      try { await load(); setError('') }
      catch { setError('Your action was processed, but the latest balances could not be loaded. Refresh the list before making another payment.') }
    } catch (err) { setFeedback({ id, tone: 'error', title: 'Payment action could not be completed', message: err.response?.data?.message || err.message }) }
    finally { setBusy(false) }
  }
  async function viewReceipt(id) {
    setBusy(true); setActiveId(id); setFeedback(null); setPdfFeedback(null)
    try { setReceipt((await api.get(`${base}/${id}/receipt`, { feedback: false })).data) }
    catch (err) { setFeedback({ id, tone: 'error', title: 'Receipt could not be loaded', message: err.message }) }
    finally { setBusy(false) }
  }
  return <div className="page page-narrow stack">
    <PageHeader title="Extra-hours payments" description="Settle approved extra hours now or confirm payment with your next installment." />
    <div className="page-header-actions" role="tablist" aria-label="Extra-hours payment pages">
      <button type="button" className={`btn ${tab === 'payments' ? 'btn-primary' : 'btn-secondary'}`} role="tab" aria-selected={tab === 'payments'} onClick={() => setTab('payments')}>Payment choices</button>
      <button type="button" className={`btn ${tab === 'history' ? 'btn-primary' : 'btn-secondary'}`} role="tab" aria-selected={tab === 'history'} onClick={() => { setTab('history'); if (!history) loadHistory() }}>Payment history</button>
    </div>
    {error && <ErrorNotice error={error} onRetry={() => load().then(() => setError('')).catch(err => setError(err.message))} />}
    {tab === 'payments' && !data && !error && <Loading label="Loading approved charges…" />}
    {tab === 'payments' && data && <>
      <Notice title={`Wallet balance: ${data.walletBalance.toFixed(2)} EGP`}>Sandbox gateway payments do not move real money. Approved hours and courses activate only after successful payment or confirmed deferral.</Notice>
      {data.charges.length === 0 && <EmptyState title="No approved charges">Charges appear here after your extra-hours request is approved.</EmptyState>}
      {data.charges.map(charge => <section className="panel stack" style={{ padding: 20 }} key={charge._id}>
        <h2 className="section-title">{charge.approval?.hours} extra hours · {money(charge)}</h2>
        <p>{charge.approval?.term?.season} {charge.approval?.term?.academicYear}</p>
        <ul>{charge.approval?.courses?.map(course => <li key={course._id}>{course.courseCode} — {course.name}</li>)}</ul>
        <p>Status: <strong>{statusLabel(charge.status)}</strong></p>
        {charge.reversal?.at && <Notice tone="info" title={charge.reversal.kind === 'refund' ? 'Payment refunded' : 'Deferred charge cancelled'}>{charge.reversal.kind === 'refund' ? 'The amount was returned to your wallet.' : 'This amount was removed from your next installment.'} Your related extra-hours entitlement has been revoked.</Notice>}
        {feedback?.id === charge._id && <Notice tone={feedback.tone} title={feedback.title}>{feedback.message}</Notice>}
        {busy && activeId === charge._id && <Loading label="Processing your request…" />}
        <div className="page-header-actions">
          {charge.status === 'unpaid' && <>
            <button className="btn btn-primary" disabled={busy || data.walletBalance * 100 < charge.amountMinor} onClick={() => setConfirm({ charge, action: 'wallet' })}>Pay with wallet</button>
            <button className="btn btn-secondary" disabled={busy || !data.gatewayAvailable} onClick={() => act(charge._id, charge.activeAttempt ? 'retry' : 'gateway')}>{charge.activeAttempt ? 'Retry gateway payment' : 'Pay with sandbox gateway'}</button>
            <button className="btn btn-secondary" disabled={busy || !data.installment} onClick={() => setConfirm({ charge, action: 'defer' })}>Next installment</button>
          </>}
          {charge.status === 'pending' && <>
            <button className="btn btn-primary" disabled={busy} onClick={() => act(charge._id, 'check')}>Check payment status</button>
            <button className="btn btn-secondary" disabled={busy} onClick={() => act(charge._id, 'gateway')}>Resume checkout</button>
            <button className="btn btn-secondary" disabled={busy} onClick={() => act(charge._id, 'cancel')}>Cancel checkout</button>
          </>}
          {['paid', 'deferred'].includes(charge.status) && <button className="btn btn-primary" disabled={busy} onClick={() => viewReceipt(charge._id)}>View {charge.status === 'paid' ? 'receipt' : 'deferred confirmation'}</button>}
        </div>
        {charge.status === 'unpaid' && <p className="muted">{data.walletBalance * 100 < charge.amountMinor && 'Insufficient wallet balance. '}{!data.gatewayAvailable && 'Gateway is not configured. '}{!data.installment && 'No upcoming installment is recorded.'}</p>}
    {confirm?.charge._id === charge._id && <section className="panel stack" style={{ padding: 20 }} aria-label="Confirm settlement">
      <h2>Confirm {confirm.action === 'wallet' ? 'wallet payment' : 'deferral'}</h2>
      <p>{confirm.action === 'wallet' ? `Deduct ${money(confirm.charge)} from your wallet?` : `Add ${money(confirm.charge)} to ${data.installment.label}, due ${new Date(data.installment.dueAt).toLocaleDateString()}? This remains outstanding and is not a paid receipt.`}</p>
      <button className="btn btn-primary" disabled={busy} onClick={() => act(confirm.charge._id, confirm.action)}>Confirm</button>
      <button className="btn btn-secondary" onClick={() => setConfirm(null)}>Back</button>
    </section>}
    {receipt?.charge._id === charge._id && <section className="panel stack" style={{ padding: 20 }}>
      {pdfFeedback && <Notice tone={pdfFeedback.tone}>{pdfFeedback.message}</Notice>}
      <h2>{receipt.title}</h2><p>{money(receipt.charge)}</p>
      <p>Confirmed: {new Date(receipt.charge.settledAt).toLocaleString()}</p>
      {receipt.deferred ? <p>Installment: {receipt.deferred.installment.label} · Due {new Date(receipt.deferred.installment.dueAt).toLocaleDateString()} · Outstanding</p> : <p>Method: {receipt.charge.method} · Transaction: {receipt.charge.reference}</p>}
      <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); setActiveId(charge._id); setPdfFeedback(null); try { await downloadReceipt(receipt); setPdfFeedback({ tone: 'success', message: 'Your PDF is ready. Check your browser downloads.' }) } catch { setPdfFeedback({ tone: 'error', message: 'Could not create the PDF. Please try downloading again.' }) } finally { setBusy(false) } }}>Download PDF</button>
      <button className="btn btn-secondary" onClick={() => setReceipt(null)}>Close</button>
    </section>}
      </section>)}
    </>}
    {tab === 'history' && <>
      {historyError && <ErrorNotice title="Payment history could not be loaded" error={historyError} onRetry={loadHistory} />}
      {!history && !historyError && <Loading label="Loading payment history…" />}
      {history?.length === 0 && <EmptyState title="No extra-hours financial records">Your payment and deferred-charge records will appear here.</EmptyState>}
      {history?.map(record => <section className="panel stack" style={{ padding: 20 }} key={record.charge._id}>
        <h2 className="section-title">{record.charge.approval?.hours} extra hours · {money(record.charge)}</h2>
        <p>{record.charge.approval?.term?.season} {record.charge.approval?.term?.academicYear}</p>
        <p>Request: <strong>{record.charge._id}</strong></p>
        <p>Settlement option: <strong>{optionLabel(record.settlementOption)}</strong></p>
        <p>Status: <strong>{statusLabel(record.status)}</strong></p>
        <p>{record.deferredCharge ? `Deferred-charge reference: ${record.reference}` : record.reference ? `Transaction reference: ${record.reference}` : 'No transaction reference has been created.'}</p>
        <p>Date: {new Date(record.date).toLocaleString()}</p>
        {record.deferredCharge && <p>Installment: {record.deferredCharge.installment?.label} · Amount due: {money(record.charge)} · {record.deferredCharge.status}</p>}
        {record.charge.reversal?.at && <Notice tone="info" title={record.charge.reversal.kind === 'refund' ? 'Payment refunded' : 'Deferred charge cancelled'}>{record.charge.reversal.kind === 'refund' ? 'The amount was returned to your wallet.' : 'This amount was removed from your next installment.'} Your related extra-hours entitlement has been revoked.</Notice>}
        {['paid', 'deferred'].includes(record.charge.status) && <button className="btn btn-primary" disabled={busy} onClick={() => viewReceipt(record.charge._id)}>View {record.charge.status === 'paid' ? 'receipt' : 'deferred confirmation'}</button>}
        {receipt?.charge._id === record.charge._id && <section className="panel stack" style={{ padding: 20 }} aria-label="Payment confirmation">
          {pdfFeedback && <Notice tone={pdfFeedback.tone}>{pdfFeedback.message}</Notice>}
          <h3>{receipt.title}</h3>
          <p>Amount: {money(receipt.charge)}</p>
          <p>Confirmed: {new Date(receipt.charge.settledAt).toLocaleString()}</p>
          {receipt.deferred
            ? <p>Installment: {receipt.deferred.installment.label} · Due {new Date(receipt.deferred.installment.dueAt).toLocaleDateString()} · Outstanding — no payment was collected.</p>
            : <p>Method: {receipt.charge.method} · Transaction: {receipt.charge.reference}</p>}
          <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); setActiveId(record.charge._id); setPdfFeedback(null); try { await downloadReceipt(receipt); setPdfFeedback({ tone: 'success', message: 'Your PDF is ready. Check your browser downloads.' }) } catch { setPdfFeedback({ tone: 'error', message: 'Could not create the PDF. Please try downloading again.' }) } finally { setBusy(false) } }}>Download PDF</button>
          <button className="btn btn-secondary" onClick={() => setReceipt(null)}>Close</button>
        </section>}
      </section>)}
    </>}

  </div>
}
