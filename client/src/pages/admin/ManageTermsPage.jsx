import { notifyFeedback } from '../../utils/feedback'
import Icon from '../../components/Icon'
import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';

import academicOptions from '../../../../shared/academicOptions.json';

// Winter, Spring and the two summer rounds.
const SEASONS = academicOptions.seasons;
const EMPTY = {
  academicYear: '', season: 'Winter', termStart: '', termEnd: '',
  teachingStart: '', teachingEnd: '', advisingDeadline: '', scheduleSwapDeadline: '',
};
const DATE_FIELDS = [
  { key: 'termStart', label: 'Term start' },
  { key: 'termEnd', label: 'Term end' },
  { key: 'teachingStart', label: 'Teaching start' },
  { key: 'teachingEnd', label: 'Teaching end' },
  { key: 'advisingDeadline', label: 'Advising deadline' },
  { key: 'scheduleSwapDeadline', label: 'Schedule swap deadline' },
];

const day = (d) => (d ? String(d).split('T')[0] : '');
const ts = (d) => new Date(day(d)).getTime();
const fmt = (d) =>
  d ? new Date(day(d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

function getStatus(t) {
  const now = Date.now();
  if (now < ts(t.termStart)) return { label: 'Upcoming', cls: 'bg-warning-soft text-warning' };
  if (now > ts(t.termEnd)) return { label: 'Ended', cls: 'bg-paper text-muted' };
  return { label: 'In progress', cls: 'bg-brand text-on-brand' };
}

function validate(f) {
  const e = {};
  DATE_FIELDS.forEach(({ key, label }) => { if (!f[key]) e[key] = `${label} is required`; });
  if (!f.academicYear.trim()) e.academicYear = 'Academic year is required';
  else if (!/^\d{4}-\d{4}$/.test(f.academicYear.trim())) e.academicYear = 'Use the format 2025-2026';
  if (f.termStart && f.termEnd && ts(f.termEnd) <= ts(f.termStart)) e.termEnd = 'Must be after term start';
  if (f.teachingStart && f.termStart && ts(f.teachingStart) < ts(f.termStart)) e.teachingStart = 'Cannot be before term start';
  if (f.teachingEnd && f.teachingStart && ts(f.teachingEnd) <= ts(f.teachingStart)) e.teachingEnd = 'Must be after teaching start';
  if (f.teachingEnd && f.termEnd && ts(f.teachingEnd) > ts(f.termEnd)) e.teachingEnd = 'Cannot be after term end';
  ['advisingDeadline', 'scheduleSwapDeadline'].forEach((k) => {
    if (!f[k] || !f.termStart || !f.termEnd) return;
    if (ts(f[k]) < ts(f.termStart) || ts(f[k]) > ts(f.termEnd)) e[k] = 'Must fall within the term';
  });
  return e;
}

/* The signature element: a term drawn to scale, with teaching window and deadline pins. */
function TermTimeline({ term, animate = true }) {
  const s = ts(term.termStart), en = ts(term.termEnd);
  const ok = s && en && en > s;
  const pct = (d) => (ok && d ? Math.min(100, Math.max(0, ((ts(d) - s) / (en - s)) * 100)) : null);
  const tS = pct(term.teachingStart), tE = pct(term.teachingEnd);
  const pins = [
    { p: pct(term.advisingDeadline), label: 'Advising deadline', color: 'var(--warning)' },
    { p: pct(term.scheduleSwapDeadline), label: 'Schedule swap deadline', color: 'var(--text)' },
  ];
  return (
    <div className="pt-6 pb-1">
      <div className="relative h-3 rounded-full bg-page border border-line">
        {tS !== null && tE !== null && tE > tS && (
          <div
            className={`absolute top-0 bottom-0 rounded-full bg-brand origin-left ${animate ? 'tm-grow' : ''}`}
            style={{ left: `${tS}%`, width: `${tE - tS}%` }}
            title={`Teaching: ${fmt(term.teachingStart)} to ${fmt(term.teachingEnd)}`}
          />
        )}
        {pins.map((pin) =>
          pin.p === null ? null : (
            <div key={pin.label} className="absolute -top-1 -translate-x-1/2 group/pin" style={{ left: `${pin.p}%` }}>
              <div className={`w-2 h-5 rounded-sm border border-surface ${animate ? 'tm-drop' : ''}`} style={{ background: pin.color }} />
              <span className="pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-ink text-page text-[11px] px-2 py-1 opacity-0 group-hover/pin:opacity-100 transition-opacity">
                {pin.label}
              </span>
            </div>
          )
        )}
      </div>
      <div className="flex justify-between mt-2 text-xs text-muted">
        <span>{fmt(term.termStart)}</span>
        <span>{fmt(term.termEnd)}</span>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink">
      <span className="flex items-center gap-1.5"><i className="w-4 h-2 rounded-full bg-brand" />Teaching period</span>
      <span className="flex items-center gap-1.5"><i className="w-2 h-3.5 rounded-sm bg-warning" />Advising deadline</span>
      <span className="flex items-center gap-1.5"><i className="w-2 h-3.5 rounded-sm bg-ink" />Schedule swap deadline</span>
    </div>
  );
}

function Field({ label, error, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-ink mb-1">{label}</span>
      {children}
      {error && <span className="block text-xs text-danger mt-1">{error}</span>}
    </label>
  );
}

const inputCls = (err) =>
  `w-full px-3 py-2 rounded-lg bg-surface border text-ink transition ${
    err ? 'border-danger' : 'border-line'
  }`;

export default function ManageTermsPage() {
  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const setToast = (message) => notifyFeedback({ type: 'success', title: 'Done', message });
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('All');

  useEffect(() => { fetchTerms(); }, []);

  // The current term is the one every student's schedule and assignment uses. Only one term has it.
  const [settingCurrent, setSettingCurrent] = useState(false);
  const makeCurrent = async (term) => {
    setSettingCurrent(true);
    setError('');
    try {
      await axios.patch(`/api/terms/${term._id}/current`);
      await fetchTerms();
    } catch (err) {
      setError(err.response?.data?.message || 'The current term could not be changed. Try again.');
    } finally {
      setSettingCurrent(false);
    }
  };

  const fetchTerms = async () => {
    try {
      const res = await axios.get('/api/terms');
      setTerms(res.data);
      setError('');
    } catch {
      setError('Failed to fetch terms.');
    } finally {
      setLoading(false);
    }
  };

  const sorted = useMemo(() => {
    const list = [...terms].sort((a, b) => ts(b.termStart) - ts(a.termStart));
    return filter === 'All' ? list : list.filter((t) => t.season === filter);
  }, [terms, filter]);

  const openCreate = () => {
    setEditingId(null); setFormData(EMPTY); setErrors({}); setTouched(false); setError(''); setPanelOpen(true);
  };

  const handleEdit = (term) => {
    setEditingId(term._id);
    setFormData({
      academicYear: term.academicYear, season: term.season,
      termStart: day(term.termStart), termEnd: day(term.termEnd),
      teachingStart: day(term.teachingStart), teachingEnd: day(term.teachingEnd),
      advisingDeadline: day(term.advisingDeadline), scheduleSwapDeadline: day(term.scheduleSwapDeadline),
    });
    setErrors({}); setTouched(false); setError(''); setPanelOpen(true);
  };

  const closePanel = () => { setPanelOpen(false); setEditingId(null); };

  const setField = (key, value) => {
    const next = { ...formData, [key]: value };
    setFormData(next);
    if (touched) setErrors(validate(next));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched(true);
    const v = validate(formData);
    setErrors(v);
    if (Object.keys(v).length) return;
    setSaving(true);
    try {
      if (editingId) await axios.put(`/api/terms/${editingId}`, formData);
      else await axios.post('/api/terms', formData);
      setToast(editingId ? 'Academic term updated' : 'Academic term created');
      closePanel();
      fetchTerms();
    } catch (err) {
      setError(err.response?.data?.message || 'Operation failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <style>{`
        @keyframes tmGrow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes tmDrop { from { transform: translateY(-8px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes tmSlide { from { transform: translateX(100%); } to { transform: translateX(0); } }
        @keyframes tmFade { from { opacity: 0; } to { opacity: 1; } }
        .tm-grow { animation: tmGrow .9s cubic-bezier(.2,.8,.2,1) .15s both; }
        .tm-drop { animation: tmDrop .5s ease-out .8s both; }
        .tm-panel { animation: tmSlide .35s cubic-bezier(.2,.8,.2,1) both; }
        .tm-overlay { animation: tmFade .25s ease-out both; }
        .tm-card { animation: tmFade .4s ease-out both; }
        @media (prefers-reduced-motion: reduce) {
          .tm-grow,.tm-drop,.tm-panel,.tm-overlay,.tm-card { animation: none !important; }
        }
      `}</style>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-ink">Academic terms</h1>
          <p className="text-muted mt-1 max-w-xl">
            Define each term's teaching window and deadlines, and mark the term everyone is in now as the current term.
            Actions are blocked automatically once a deadline passes.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="px-5 py-2.5 rounded-lg bg-brand text-on-brand font-semibold shadow-md hover:bg-brand-hover transition"
        >
          New term
        </button>
      </div>

      {error && !panelOpen && (
        <div className="bg-danger-soft text-danger border border-danger p-3 mb-4 rounded-lg flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss" className="font-bold"><Icon name="close" className="size-4" /></button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex gap-2" role="tablist" aria-label="Filter by season">
          {['All', ...SEASONS].map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition ${
                filter === s
                  ? 'bg-brand text-on-brand border-brand'
                  : 'bg-surface text-ink border-line hover:bg-paper'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <Legend />
      </div>

      {/* Term list */}
      {loading ? (
        <div className="grid md:grid-cols-2 gap-5">
          {[0, 1].map((i) => <div key={i} className="h-56 rounded-xl bg-surface animate-pulse" />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="bg-surface border border-dashed border-line rounded-xl p-12 text-center">
          <p className="text-xl font-semibold text-ink">No academic terms yet</p>
          <p className="text-muted mt-1 mb-5">Create the first term to start building offerings and advising seasons.</p>
          <button onClick={openCreate} className="px-5 py-2.5 rounded-lg bg-brand text-on-brand font-semibold hover:bg-brand-hover transition">
            Create a term
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {sorted.map((term, i) => {
            const st = getStatus(term);
            return (
              <article
                key={term._id}
                className="tm-card bg-surface rounded-xl border border-line shadow-sm p-5 flex flex-col"
                style={{ animationDelay: `${i * 70}ms` }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-ink">{term.season} {term.academicYear}</h2>
                    <p className="text-sm text-muted">
                      Teaching {fmt(term.teachingStart)} to {fmt(term.teachingEnd)}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    {term.isCurrent && <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-success-soft text-success">Current term</span>}
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                  </div>
                </div>

                <TermTimeline term={term} />

                <dl className="grid grid-cols-2 gap-3 mt-4 text-sm">
                  <div className="rounded-lg bg-paper px-3 py-2">
                    <dt className="text-muted text-xs">Advising deadline</dt>
                    <dd className="font-semibold">{fmt(term.advisingDeadline)}</dd>
                  </div>
                  <div className="rounded-lg bg-paper px-3 py-2">
                    <dt className="text-muted text-xs">Schedule swap deadline</dt>
                    <dd className="font-semibold">{fmt(term.scheduleSwapDeadline)}</dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  {!term.isCurrent && (
                    <button
                      onClick={() => makeCurrent(term)}
                      disabled={settingCurrent}
                      className="px-4 py-1.5 rounded-lg border border-line text-ink text-sm font-semibold hover:bg-paper transition disabled:opacity-60"
                    >
                      Set as current term
                    </button>
                  )}
                  <button
                    onClick={() => handleEdit(term)}
                    className="px-4 py-1.5 rounded-lg border border-line text-brand text-sm font-semibold hover:bg-brand hover:text-on-brand transition"
                  >
                    Edit term
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Slide-over form (create / update) */}
      {panelOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={editingId ? 'Edit term' : 'New term'}>
          <div className="tm-overlay absolute inset-0 bg-overlay" onClick={closePanel} />
          <form
            onSubmit={handleSubmit}
            noValidate
            className="tm-panel relative w-full max-w-lg h-full bg-page shadow-2xl flex flex-col"
          >
            <div className="border-b border-line bg-paper text-ink px-6 py-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{editingId ? 'Edit academic term' : 'New academic term'}</h2>

              </div>
              <button type="button" onClick={closePanel} aria-label="Close" className="grid size-9 place-items-center rounded-md text-muted hover:bg-brand-soft hover:text-ink"><Icon name="close" className="size-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {error && <div className="bg-danger-soft text-danger border border-danger p-3 rounded-lg text-sm">{error}</div>}

              <section className="space-y-3">
                <h3 className="font-semibold text-ink">Term</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Academic year" error={errors.academicYear}>
                    <input
                      type="text" placeholder="2025-2026" value={formData.academicYear}
                      onChange={(e) => setField('academicYear', e.target.value)}
                      className={inputCls(errors.academicYear)}
                    />
                  </Field>
                  <Field label="Season">
                    <select value={formData.season} onChange={(e) => setField('season', e.target.value)} className={inputCls()}>
                      {SEASONS.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </Field>
                  {['termStart', 'termEnd'].map((k) => (
                    <Field key={k} label={DATE_FIELDS.find((d) => d.key === k).label} error={errors[k]}>
                      <input type="date" value={formData[k]} onChange={(e) => setField(k, e.target.value)} className={inputCls(errors[k])} />
                    </Field>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="font-semibold text-ink">Teaching period</h3>
                <div className="grid grid-cols-2 gap-3">
                  {['teachingStart', 'teachingEnd'].map((k) => (
                    <Field key={k} label={DATE_FIELDS.find((d) => d.key === k).label} error={errors[k]}>
                      <input type="date" value={formData[k]} onChange={(e) => setField(k, e.target.value)} className={inputCls(errors[k])} />
                    </Field>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="font-semibold text-ink">Deadlines</h3>
                <div className="grid grid-cols-2 gap-3">
                  {['advisingDeadline', 'scheduleSwapDeadline'].map((k) => (
                    <Field key={k} label={DATE_FIELDS.find((d) => d.key === k).label} error={errors[k]}>
                      <input type="date" value={formData[k]} onChange={(e) => setField(k, e.target.value)} className={inputCls(errors[k])} />
                    </Field>
                  ))}
                </div>
              </section>

              <section className="bg-surface rounded-xl border border-line p-4">
                <h3 className="font-semibold text-ink mb-1">Preview</h3>
                {formData.termStart && formData.termEnd && ts(formData.termEnd) > ts(formData.termStart) ? (
                  <TermTimeline term={formData} animate={false} />
                ) : (
                  <p className="text-sm text-muted">Pick the term start and end to see the timeline take shape.</p>
                )}
              </section>
            </div>

            <div className="px-6 py-4 border-t border-line bg-page flex gap-3">
              <button type="button" onClick={closePanel} className="px-5 py-2.5 rounded-lg border border-line text-brand font-semibold hover:bg-paper transition">
                Cancel
              </button>
              <button
                type="submit" disabled={saving}
                className="flex-1 px-5 py-2.5 rounded-lg bg-brand text-on-brand font-semibold hover:bg-brand-hover disabled:opacity-60 transition"
              >
                {saving ? 'Saving…' : editingId ? 'Update term' : 'Create term'}
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}