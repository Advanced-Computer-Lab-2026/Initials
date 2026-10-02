import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';

const SEASONS = ['Winter', 'Spring', 'Summer'];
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
  if (now < ts(t.termStart)) return { label: 'Upcoming', cls: 'bg-[#DAF1DE] text-[#163B32]' };
  if (now > ts(t.termEnd)) return { label: 'Ended', cls: 'bg-gray-200 text-gray-600' };
  return { label: 'In progress', cls: 'bg-[#236347] text-white' };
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
    { p: pct(term.advisingDeadline), label: 'Advising deadline', color: '#9EC898' },
    { p: pct(term.scheduleSwapDeadline), label: 'Schedule swap deadline', color: '#051F20' },
  ];
  return (
    <div className="pt-6 pb-1">
      <div className="relative h-3 rounded-full bg-[#DAF1DE] border border-[#9EC898]/60">
        {tS !== null && tE !== null && tE > tS && (
          <div
            className={`absolute top-0 bottom-0 rounded-full bg-[#236347] origin-left ${animate ? 'tm-grow' : ''}`}
            style={{ left: `${tS}%`, width: `${tE - tS}%` }}
            title={`Teaching: ${fmt(term.teachingStart)} to ${fmt(term.teachingEnd)}`}
          />
        )}
        {pins.map((pin) =>
          pin.p === null ? null : (
            <div key={pin.label} className="absolute -top-1 -translate-x-1/2 group/pin" style={{ left: `${pin.p}%` }}>
              <div className={`w-2 h-5 rounded-sm border border-white ${animate ? 'tm-drop' : ''}`} style={{ background: pin.color }} />
              <span className="pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[#051F20] text-[#DAF1DE] text-[11px] px-2 py-1 opacity-0 group-hover/pin:opacity-100 transition-opacity">
                {pin.label}
              </span>
            </div>
          )
        )}
      </div>
      <div className="flex justify-between mt-2 text-xs text-[#163B32]/80">
        <span>{fmt(term.termStart)}</span>
        <span>{fmt(term.termEnd)}</span>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#163B32]">
      <span className="flex items-center gap-1.5"><i className="w-4 h-2 rounded-full bg-[#236347]" />Teaching period</span>
      <span className="flex items-center gap-1.5"><i className="w-2 h-3.5 rounded-sm bg-[#9EC898]" />Advising deadline</span>
      <span className="flex items-center gap-1.5"><i className="w-2 h-3.5 rounded-sm bg-[#051F20]" />Schedule swap deadline</span>
    </div>
  );
}

function Field({ label, error, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-[#163B32] mb-1">{label}</span>
      {children}
      {error && <span className="block text-xs text-red-700 mt-1">{error}</span>}
    </label>
  );
}

const inputCls = (err) =>
  `w-full px-3 py-2 rounded-lg bg-white border text-[#051F20] focus:outline-none focus:ring-2 focus:ring-[#236347] transition ${
    err ? 'border-red-500' : 'border-[#9EC898]'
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
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('All');

  useEffect(() => { fetchTerms(); }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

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
    <div className="max-w-6xl mx-auto text-[#051F20]">
      <style>{`
        @keyframes tmGrow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes tmDrop { from { transform: translateY(-8px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes tmSlide { from { transform: translateX(100%); } to { transform: translateX(0); } }
        @keyframes tmFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes tmToast { from { transform: translateY(16px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        .tm-grow { animation: tmGrow .9s cubic-bezier(.2,.8,.2,1) .15s both; }
        .tm-drop { animation: tmDrop .5s ease-out .8s both; }
        .tm-panel { animation: tmSlide .35s cubic-bezier(.2,.8,.2,1) both; }
        .tm-overlay { animation: tmFade .25s ease-out both; }
        .tm-toast { animation: tmToast .3s ease-out both; }
        .tm-card { animation: tmFade .4s ease-out both; }
        @media (prefers-reduced-motion: reduce) {
          .tm-grow,.tm-drop,.tm-panel,.tm-overlay,.tm-toast,.tm-card { animation: none !important; }
        }
      `}</style>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-[#163B32]">Academic Terms</h1>
          <p className="text-[#163B32]/80 mt-1 max-w-xl">
            Define each term's teaching window and the deadlines that lock advising and schedule swaps.
            Actions are blocked automatically once a deadline passes.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="px-5 py-2.5 rounded-lg bg-[#163B32] text-white font-semibold shadow-md hover:bg-[#236347] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#236347] focus:ring-offset-[#DAF1DE] transition"
        >
          + New term
        </button>
      </div>

      {error && !panelOpen && (
        <div className="bg-red-100 text-red-800 border border-red-300 p-3 mb-4 rounded-lg flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss" className="font-bold">×</button>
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
                  ? 'bg-[#163B32] text-white border-[#163B32]'
                  : 'bg-white/60 text-[#163B32] border-[#9EC898] hover:bg-white'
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
          {[0, 1].map((i) => <div key={i} className="h-56 rounded-xl bg-white/60 animate-pulse" />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="bg-white/70 border border-dashed border-[#236347] rounded-xl p-12 text-center">
          <p className="text-xl font-semibold text-[#163B32]">No academic terms yet</p>
          <p className="text-[#163B32]/80 mt-1 mb-5">Create the first term to start building offerings and advising seasons.</p>
          <button onClick={openCreate} className="px-5 py-2.5 rounded-lg bg-[#236347] text-white font-semibold hover:bg-[#163B32] transition">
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
                className="tm-card bg-white rounded-xl border border-[#9EC898] shadow-sm p-5 flex flex-col"
                style={{ animationDelay: `${i * 70}ms` }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-[#163B32]">{term.season} {term.academicYear}</h2>
                    <p className="text-sm text-[#163B32]/70">
                      Teaching {fmt(term.teachingStart)} to {fmt(term.teachingEnd)}
                    </p>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                </div>

                <TermTimeline term={term} />

                <dl className="grid grid-cols-2 gap-3 mt-4 text-sm">
                  <div className="rounded-lg bg-[#DAF1DE]/60 px-3 py-2">
                    <dt className="text-[#163B32]/70 text-xs">Advising deadline</dt>
                    <dd className="font-semibold">{fmt(term.advisingDeadline)}</dd>
                  </div>
                  <div className="rounded-lg bg-[#DAF1DE]/60 px-3 py-2">
                    <dt className="text-[#163B32]/70 text-xs">Schedule swap deadline</dt>
                    <dd className="font-semibold">{fmt(term.scheduleSwapDeadline)}</dd>
                  </div>
                </dl>

                <div className="mt-4 flex justify-end">
                  <button
                    onClick={() => handleEdit(term)}
                    className="px-4 py-1.5 rounded-lg border border-[#236347] text-[#236347] text-sm font-semibold hover:bg-[#236347] hover:text-white transition"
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
          <div className="tm-overlay absolute inset-0 bg-[#051F20]/60" onClick={closePanel} />
          <form
            onSubmit={handleSubmit}
            noValidate
            className="tm-panel relative w-full max-w-lg h-full bg-[#DAF1DE] shadow-2xl flex flex-col"
          >
            <div className="bg-[#163B32] text-white px-6 py-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{editingId ? 'Edit academic term' : 'New academic term'}</h2>
                <p className="text-sm text-[#9EC898]">Req {editingId ? '17' : '16'}</p>
              </div>
              <button type="button" onClick={closePanel} aria-label="Close" className="text-2xl leading-none text-[#9EC898] hover:text-white">×</button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {error && <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">{error}</div>}

              <section className="space-y-3">
                <h3 className="font-semibold text-[#163B32]">Term</h3>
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
                <h3 className="font-semibold text-[#163B32]">Teaching period</h3>
                <div className="grid grid-cols-2 gap-3">
                  {['teachingStart', 'teachingEnd'].map((k) => (
                    <Field key={k} label={DATE_FIELDS.find((d) => d.key === k).label} error={errors[k]}>
                      <input type="date" value={formData[k]} onChange={(e) => setField(k, e.target.value)} className={inputCls(errors[k])} />
                    </Field>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="font-semibold text-[#163B32]">Deadlines</h3>
                <div className="grid grid-cols-2 gap-3">
                  {['advisingDeadline', 'scheduleSwapDeadline'].map((k) => (
                    <Field key={k} label={DATE_FIELDS.find((d) => d.key === k).label} error={errors[k]}>
                      <input type="date" value={formData[k]} onChange={(e) => setField(k, e.target.value)} className={inputCls(errors[k])} />
                    </Field>
                  ))}
                </div>
              </section>

              <section className="bg-white rounded-xl border border-[#9EC898] p-4">
                <h3 className="font-semibold text-[#163B32] mb-1">Preview</h3>
                {formData.termStart && formData.termEnd && ts(formData.termEnd) > ts(formData.termStart) ? (
                  <TermTimeline term={formData} animate={false} />
                ) : (
                  <p className="text-sm text-[#163B32]/70">Pick the term start and end to see the timeline take shape.</p>
                )}
              </section>
            </div>

            <div className="px-6 py-4 border-t border-[#9EC898] bg-[#DAF1DE] flex gap-3">
              <button type="button" onClick={closePanel} className="px-5 py-2.5 rounded-lg border border-[#236347] text-[#236347] font-semibold hover:bg-white transition">
                Cancel
              </button>
              <button
                type="submit" disabled={saving}
                className="flex-1 px-5 py-2.5 rounded-lg bg-[#163B32] text-white font-semibold hover:bg-[#236347] disabled:opacity-60 transition"
              >
                {saving ? 'Saving…' : editingId ? 'Update term' : 'Create term'}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className="tm-toast fixed bottom-6 right-6 z-[60] bg-[#051F20] text-[#DAF1DE] px-5 py-3 rounded-lg shadow-xl border border-[#236347]" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}