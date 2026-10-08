import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import academicOptions from '../../../../shared/academicOptions.json';

/* ---- Backend contract (change here if your API differs) ---- */
const API = '/api/courses';              // GET list, POST create, PUT /:courseCode, DELETE /:courseCode
const IMPORT_API = '/api/courses/import'; // Req 128: POST { courses: [...] } (not built yet; prerequisites are course codes)

const TYPES = [
  { value: 'core', label: 'Core' },
  { value: 'elective', label: 'Elective' },
  { value: 'huma', label: 'Humanities' },
];
const SEASONS = ['Winter', 'Spring', 'Summer'];
const SEMESTERS = Array.from({ length: 10 }, (_, i) => i + 1);
const EMPTY = {
  courseCode: '',
  name: '',
  creditHours: '',
  lectureHours: '0',
  tutorialHours: '0',
  labHours: '0',
  courseType: 'core',
  facultyMajor: [],
  recommendedSemester: '1',
  offeringSeason: [],
  prerequisites: [],
};
// Two contact hours make one weekly session.
const weeklySessions = (c) => ['lecture', 'tutorial', 'lab'].map((type) => `${Math.ceil(Number(c[`${type}Hours`] || 0) / 2)} ${type[0].toUpperCase()}`).join(' · ');
const TYPE_STYLE = {
  core: 'bg-[#163B32] text-white',
  elective: 'bg-[#9EC898] text-[#051F20]',
  huma: 'bg-[#DAF1DE] text-[#163B32] border border-[#9EC898]',
};
const typeLabel = (v) => TYPES.find((t) => t.value === v)?.label || v;

// GET populates prerequisites as { _id, courseCode, name }; tolerate plain ids too
const normalize = (c) => ({
  ...c,
  facultyMajor: Array.isArray(c.facultyMajor)
    ? c.facultyMajor
    : c.facultyMajor
      ? [c.facultyMajor]
      : [],
  offeringSeason: Array.isArray(c.offeringSeason)
    ? c.offeringSeason
    : c.offeringSeason
      ? [c.offeringSeason]
      : [],
  prerequisites: (c.prerequisites || []).map((p) =>
    typeof p === 'string' ? { _id: p } : p
  ),
});
const cleanCode = (s) => String(s || '').trim().replace(/\s+/g, ' ');

/* ---- CSV helpers (Req 128) ---- */
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const COLS = {
  courseCode: ['coursecode', 'code'],
  name: ['name', 'coursename', 'coursetitle', 'title'],
  creditHours: ['credithours', 'credits', 'credit'],
  courseType: ['coursetype', 'type'],
  facultyMajor: ['facultymajor', 'major', 'faculty'],
  recommendedSemester: ['recommendedsemester', 'semester'],
  offeringSeason: ['offeringseason', 'season'],
  prerequisites: ['prerequisites', 'prerequisite', 'prereqs'],
};
const REQUIRED = Object.keys(COLS).filter((k) => k !== 'prerequisites');

function validateImport(text, existing) {
  const rows = parseCSV(text);
  if (rows.length < 2) return { fatal: 'The file has no data rows.' };
  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const idx = {};
  Object.entries(COLS).forEach(([k, aliases]) => { idx[k] = headers.findIndex((h) => aliases.includes(h)); });
  const missing = REQUIRED.filter((k) => idx[k] === -1);
  if (missing.length) return { missing };

  const known = new Map(existing.map((c) => [c.courseCode.toLowerCase(), c.courseCode]));
  const fileCodes = new Set(rows.slice(1).map((r) => cleanCode(r[idx.courseCode]).toLowerCase()));
  const seen = new Set(); const courses = []; const errors = [];

  rows.slice(1).forEach((r, i) => {
    const line = i + 2; const errs = [];
    const get = (k) => (idx[k] === -1 ? '' : (r[idx[k]] || '').trim());
    const code = cleanCode(get('courseCode'));
    const type = get('courseType').toLowerCase();
    const facultyMajors = [...new Set(
      get('facultyMajor')
        .split(/[;|]/)
        .map((m) => m.trim())
        .filter(Boolean)
    )];
    const rawSeasons = [...new Set(
      get('offeringSeason')
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean)
    )];
    const seasons = rawSeasons
      .map((value) => SEASONS.find((s) => s.toLowerCase() === value.toLowerCase()))
      .filter(Boolean);
    const credits = Number(get('creditHours'));
    const sem = Number(get('recommendedSemester'));
    const prereqs = get('prerequisites').split(/[;|]/).map(cleanCode).filter(Boolean);

    if (!code) errs.push('Course code is required');
    else if (seen.has(code.toLowerCase())) errs.push(`Duplicate course code "${code}" in the file`);
    seen.add(code.toLowerCase());
    if (!get('name')) errs.push('Name is required');
    if (!(credits > 0 && credits <= 12)) errs.push('Credit hours must be a number between 1 and 12');
    if (!TYPES.some((t) => t.value === type)) errs.push('Course type must be core, elective or huma');
    if (!facultyMajors.length) errs.push('At least one faculty/major is required');
    if (!Number.isInteger(sem) || sem < 1 || sem > 10) errs.push('Recommended semester must be 1 to 10');
    if (!rawSeasons.length) errs.push('At least one offering season is required');
    else if (seasons.length !== rawSeasons.length) errs.push('Offering seasons must be Winter, Spring or Summer');
    prereqs.forEach((p) => {
      if (p.toLowerCase() === code.toLowerCase()) errs.push('A course cannot be its own prerequisite');
      else if (!known.has(p.toLowerCase()) && !fileCodes.has(p.toLowerCase())) errs.push(`Unknown prerequisite "${p}"`);
    });

    if (errs.length) errs.forEach((m) => errors.push({ line, code, message: m }));
    else courses.push({
      courseCode: code,
      name: get('name'),
      creditHours: credits,
      courseType: type,
      facultyMajor: facultyMajors,
      recommendedSemester: sem,
      offeringSeason: seasons,
      prerequisites: prereqs,
    });
  });

  const updates = courses.filter((c) => known.has(c.courseCode.toLowerCase())).length;
  return { total: rows.length - 1, courses, errors, updates, creates: courses.length - updates };
}

const TEMPLATE =
  'courseCode,name,creditHours,courseType,facultyMajor,recommendedSemester,offeringSeason,prerequisites\n' +
  'CSEN 102,Introduction to Computer Science,6,core,CS;DMET,1,Winter;Spring,\n' +
  'CSEN 202,Introduction to Computer Programming,6,core,CS,2,Spring,CSEN 102\n';

/* ---- UI bits ---- */
const inputCls = (err) =>
  `w-full px-3 py-2 rounded-lg bg-white border text-[#051F20] focus:outline-none focus:ring-2 focus:ring-[#236347] transition ${err ? 'border-red-500' : 'border-[#9EC898]'}`;

const Field = ({ label, error, children }) => (
  <label className="block">
    <span className="block text-sm font-medium text-[#163B32] mb-1">{label}</span>
    {children}
    {error && <span className="block text-xs text-red-700 mt-1">{error}</span>}
  </label>
);

function Overlay({ onClose, side, children, label }) {
  return (
    <div className={`fixed inset-0 z-50 flex ${side ? 'justify-end' : 'items-center justify-center p-4'}`} role="dialog" aria-modal="true" aria-label={label}>
      <div className="cm-fade absolute inset-0 bg-[#051F20]/60" onClick={onClose} />
      {children}
    </div>
  );
}

export default function ManageCatalogPage() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [expanded, setExpanded] = useState(null);

  const [form, setForm] = useState(null);       // null = closed
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [prereqPick, setPrereqPick] = useState('');
  const [majorInput, setMajorInput] = useState('');
  const [toDelete, setToDelete] = useState(null);

  const [imp, setImp] = useState(null);          // import dialog state
  const [impBusy, setImpBusy] = useState(false);
  const [impError, setImpError] = useState('');

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const load = async () => {
    try {
      const res = await axios.get(API);
      setCourses(res.data.map(normalize));
      setError('');
    } catch { setError('Failed to fetch the course catalogue.'); }
    finally { setLoading(false); }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...courses]
      .filter((c) => typeFilter === 'all' || c.courseType === typeFilter)
      .filter((c) => !q || c.courseCode.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      .sort((a, b) => a.recommendedSemester - b.recommendedSemester || a.courseCode.localeCompare(b.courseCode));
  }, [courses, search, typeFilter]);

  const majors = academicOptions.majors;

  const byId = useMemo(() => new Map(courses.map((c) => [c._id, c])), [courses]);
  const codeOf = (p) => p.courseCode || byId.get(p._id)?.courseCode || String(p._id);

  /* ---- create / update ---- */
  const openForm = (c) => {
    setEditingId(c?.courseCode || null);
    setForm(
      c
        ? {
            ...c,
            creditHours: String(c.creditHours),
            lectureHours: String(c.lectureHours ?? 0),
            tutorialHours: String(c.tutorialHours ?? 0),
            labHours: String(c.labHours ?? 0),
            recommendedSemester: String(c.recommendedSemester),
            facultyMajor: Array.isArray(c.facultyMajor)
              ? [...c.facultyMajor]
              : c.facultyMajor
                ? [c.facultyMajor]
                : [],
            offeringSeason: Array.isArray(c.offeringSeason)
              ? [...c.offeringSeason]
              : c.offeringSeason
                ? [c.offeringSeason]
                : [],
            prerequisites: c.prerequisites.map((p) => p._id),
          }
        : { ...EMPTY, facultyMajor: [], offeringSeason: [], prerequisites: [] }
    );
    setErrors({});
    setFormError('');
    setPrereqPick('');
    setMajorInput('');
  };
  const closeForm = () => { setForm(null); setEditingId(null); };

  const check = (f) => {
    const e = {};
    if (!f.courseCode.trim()) e.courseCode = 'Course code is required';
    else if (courses.some((c) => c.courseCode !== editingId && c.courseCode.toLowerCase() === cleanCode(f.courseCode).toLowerCase())) e.courseCode = 'This course code already exists';
    if (!f.name.trim()) e.name = 'Name is required';
    const ch = Number(f.creditHours);
    if (!(ch > 0 && ch <= 12)) e.creditHours = 'Enter a number between 1 and 12';
    if ([f.lectureHours, f.tutorialHours, f.labHours].some((value) => !(Number(value) >= 0 && Number(value) <= 12))) e.weeklyHours = 'Enter hours between 0 and 12';
    if (!Array.isArray(f.facultyMajor) || f.facultyMajor.length === 0) {
      e.facultyMajor = 'Add at least one faculty/major';
    }
    if (!Array.isArray(f.offeringSeason) || f.offeringSeason.length === 0) {
      e.offeringSeason = 'Select at least one offering season';
    }
    return e;
  };

  const setField = (k, v) => {
    const next = { ...form, [k]: v };
    setForm(next);
    if (Object.keys(errors).length) setErrors(check(next));
  };

  const addMajor = () => {
    const major = majorInput.trim();
    if (!major) return;

    const exists = form.facultyMajor.some(
      (m) => m.toLowerCase() === major.toLowerCase()
    );

    if (!exists) {
      setField('facultyMajor', [...form.facultyMajor, major]);
    }

    setMajorInput('');
  };

  const toggleSeason = (season) => {
    const selected = form.offeringSeason.includes(season);
    setField(
      'offeringSeason',
      selected
        ? form.offeringSeason.filter((s) => s !== season)
        : [...form.offeringSeason, season]
    );
  };

  const submit = async (e) => {
    e.preventDefault();
    const v = check(form);
    setErrors(v);
    if (Object.keys(v).length) return;
    setSaving(true);
    const payload = {
      courseCode: cleanCode(form.courseCode),
      name: form.name.trim(),
      facultyMajor: form.facultyMajor,
      creditHours: Number(form.creditHours),
      lectureHours: Number(form.lectureHours),
      tutorialHours: Number(form.tutorialHours),
      labHours: Number(form.labHours),
      courseType: form.courseType,
      recommendedSemester: Number(form.recommendedSemester),
      offeringSeason: form.offeringSeason,
      prerequisites: form.prerequisites, // ObjectIds
    };
    try {
      if (editingId) {
        delete payload.courseCode; // the code identifies the course and is not changed here
        await axios.put(`${API}/${encodeURIComponent(editingId)}`, payload);
      } else await axios.post(API, payload);
      setToast(editingId ? 'Course updated' : 'Course created');
      closeForm(); load();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Operation failed.');
    } finally { setSaving(false); }
  };

  /* ---- delete (Req 21) ---- */
  const confirmDelete = async () => {
    try {
      await axios.delete(`${API}/${encodeURIComponent(toDelete.courseCode)}`);
      setToast(`${toDelete.courseCode} deleted`);
      setToDelete(null); load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete the course.');
      setToDelete(null);
    }
  };

  /* ---- CSV import (Req 128) ---- */
  const onFile = async (file) => {
    if (!file) return;
    setImpError('');
    if (!file.name.toLowerCase().endsWith('.csv')) { setImp({ fileName: file.name, fatal: 'Please choose a .csv file.' }); return; }
    const text = await file.text();
    setImp({ fileName: file.name, ...validateImport(text, courses) });
  };

  const runImport = async () => {
    setImpBusy(true); setImpError('');
    try {
      const res = await axios.post(IMPORT_API, { courses: imp.courses });
      setToast(res.data?.message || `Imported ${imp.courses.length} courses`);
      setImp(null); load();
    } catch (err) {
      const s = err.response?.status;
      const serverErrors = err.response?.data?.errors;
      if (s === 400 && Array.isArray(serverErrors)) {
        // The server found problems the browser check missed: show them in the same table
        setImp((prev) => ({ ...prev, errors: serverErrors.map((e) => ({ line: e.row, code: e.courseCode, message: e.message })) }));
      }
      setImpError(s === 404 || s === 405
        ? 'The import endpoint is not available on the server yet. Your file is valid and ready once it is.'
        : err.response?.data?.message || 'Import failed. No courses were changed.');
    } finally { setImpBusy(false); }
  };

  const downloadTemplate = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    a.download = 'course_catalogue_template.csv';
    a.click(); URL.revokeObjectURL(a.href);
  };

  const prereqOptions = form ? courses.filter((c) => c.courseCode !== editingId && !form.prerequisites.includes(c._id)) : [];
  const btn = 'px-5 py-2.5 rounded-lg font-semibold transition';

  return (
    <div className="max-w-6xl mx-auto text-[#051F20]">
      <style>{`
        @keyframes cmFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes cmRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        @keyframes cmSlide { from { transform: translateX(100%); } to { transform: none; } }
        @keyframes cmPop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: none; } }
        .cm-fade { animation: cmFade .25s ease-out both; }
        .cm-row { animation: cmRise .35s ease-out both; }
        .cm-slide { animation: cmSlide .35s cubic-bezier(.2,.8,.2,1) both; }
        .cm-pop { animation: cmPop .25s ease-out both; }
        @media (prefers-reduced-motion: reduce) { .cm-fade,.cm-row,.cm-slide,.cm-pop { animation: none !important; } }
      `}</style>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-[#163B32]">Course Catalogue</h1>
          <p className="text-[#163B32]/80 mt-1">{courses.length} course{courses.length === 1 ? '' : 's'} in the catalogue</p>
        </div>
        <div className="flex gap-3">
          <button onClick={() => { setImp({}); setImpError(''); }} className={`${btn} border border-[#236347] text-[#236347] hover:bg-white`}>Import CSV</button>
          <button onClick={() => openForm(null)} className={`${btn} bg-[#163B32] text-white shadow-md hover:bg-[#236347]`}>+ New course</button>
        </div>
      </div>

      {error && (
        <div className="bg-red-100 text-red-800 border border-red-300 p-3 mb-4 rounded-lg flex justify-between">
          <span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss" className="font-bold">×</button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <input
          value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by code or name"
          className="w-full sm:w-72 px-4 py-2 rounded-full bg-white border border-[#9EC898] focus:outline-none focus:ring-2 focus:ring-[#236347]"
        />
        <div className="flex gap-2">
          {[{ value: 'all', label: 'All' }, ...TYPES].map((t) => (
            <button key={t.value} onClick={() => setTypeFilter(t.value)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition ${typeFilter === t.value ? 'bg-[#163B32] text-white border-[#163B32]' : 'bg-white/60 text-[#163B32] border-[#9EC898] hover:bg-white'}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-14 rounded-lg bg-white/60 animate-pulse" />)}</div>
      ) : visible.length === 0 ? (
        <div className="bg-white/70 border border-dashed border-[#236347] rounded-xl p-12 text-center">
          <p className="text-xl font-semibold text-[#163B32]">{courses.length ? 'No courses match your search' : 'The catalogue is empty'}</p>
          <p className="text-[#163B32]/80 mt-1 mb-5">{courses.length ? 'Try a different search or filter.' : 'Add a course or import many at once from a CSV file.'}</p>
          {!courses.length && <button onClick={() => openForm(null)} className={`${btn} bg-[#236347] text-white hover:bg-[#163B32]`}>Add a course</button>}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-[#9EC898] shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#163B32] text-white">
              <tr>{['Code', 'Name', 'Type', 'Credits', 'Per week', 'Major', 'Sem.', 'Season', ''].map((h) => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody>
              {visible.map((c, i) => (
                <React.Fragment key={c._id}>
                  <tr
                    onClick={() => setExpanded(expanded === c._id ? null : c._id)}
                    style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}
                    className="cm-row border-t border-[#DAF1DE] hover:bg-[#DAF1DE]/50 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-semibold text-[#163B32] whitespace-nowrap">{c.courseCode}</td>
                    <td className="px-4 py-3">{c.name}</td>
                    <td className="px-4 py-3"><span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${TYPE_STYLE[c.courseType]}`}>{typeLabel(c.courseType)}</span></td>
                    <td className="px-4 py-3">{c.creditHours}</td>
                    <td className="px-4 py-3 whitespace-nowrap" title="Lectures, tutorials and labs per week">{weeklySessions(c)}</td>
                    <td className="px-4 py-3">
                      {c.facultyMajor?.length ? c.facultyMajor.join(', ') : '—'}
                    </td>
                    <td className="px-4 py-3">{c.recommendedSemester}</td>
                    <td className="px-4 py-3">
                      {c.offeringSeason?.length ? c.offeringSeason.join(', ') : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => openForm(c)} className="px-3 py-1 rounded-lg border border-[#236347] text-[#236347] font-semibold hover:bg-[#236347] hover:text-white transition mr-2">Edit</button>
                      <button onClick={() => setToDelete(c)} className="px-3 py-1 rounded-lg border border-red-700 text-red-700 font-semibold hover:bg-red-700 hover:text-white transition">Delete</button>
                    </td>
                  </tr>
                  {expanded === c._id && (
                    <tr className="bg-[#DAF1DE]/40">
                      <td colSpan={9} className="cm-pop px-4 py-4">
                        <p className="text-xs uppercase tracking-wide text-[#163B32]/70 mb-2">Prerequisites</p>
                        {c.prerequisites.length ? (
                          <div className="flex flex-wrap gap-2">
                            {c.prerequisites.map((p) => <span key={p._id} className="px-3 py-1 rounded-full bg-white border border-[#9EC898] text-[#163B32] text-sm">{codeOf(p)}</span>)}
                          </div>
                        ) : <p className="text-[#163B32]/70 text-sm">None</p>}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / edit slide-over */}
      {form && (
        <Overlay side onClose={closeForm} label={editingId ? 'Edit course' : 'New course'}>
          <form onSubmit={submit} noValidate className="cm-slide relative w-full max-w-lg h-full bg-[#DAF1DE] shadow-2xl flex flex-col">
            <div className="bg-[#163B32] text-white px-6 py-5 flex justify-between items-start">
              <h2 className="text-xl font-bold">{editingId ? `Edit ${form.courseCode}` : 'New course'}</h2>
              <button type="button" onClick={closeForm} aria-label="Close" className="text-2xl leading-none text-[#9EC898] hover:text-white">×</button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              {formError && <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">{formError}</div>}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Course code" error={errors.courseCode}>
                  <input value={form.courseCode} disabled={!!editingId} placeholder="CSEN 102" onChange={(e) => setField('courseCode', e.target.value)} className={`${inputCls(errors.courseCode)} disabled:bg-[#DAF1DE] disabled:cursor-not-allowed`} />
                </Field>
                <Field label="Credit hours" error={errors.creditHours}>
                  <input type="number" min="1" max="12" value={form.creditHours} onChange={(e) => setField('creditHours', e.target.value)} className={inputCls(errors.creditHours)} />
                </Field>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[['lectureHours', 'Lecture hours'], ['tutorialHours', 'Tutorial hours'], ['labHours', 'Lab hours']].map(([key, label]) => (
                  <Field key={key} label={label} error={errors.weeklyHours}>
                    <input type="number" min="0" max="12" value={form[key]} onChange={(e) => setField(key, e.target.value)} className={inputCls(errors.weeklyHours)} />
                  </Field>
                ))}
              </div>
              <p className="text-xs text-[#163B32]/70">Weekly hours. Two hours make one session, so 4 lecture hours means 2 lectures every week: {weeklySessions(form)}.</p>
              <Field label="Course name" error={errors.name}>
                <input value={form.name} onChange={(e) => setField('name', e.target.value)} className={inputCls(errors.name)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Course type">
                  <select value={form.courseType} onChange={(e) => setField('courseType', e.target.value)} className={inputCls()}>
                    {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label="Faculty / majors" error={errors.facultyMajor}>
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <select value={majorInput} onChange={(event) => setMajorInput(event.target.value)} className={inputCls(errors.facultyMajor)} aria-label="Faculty or major">
                        <option value="">Choose a major</option>
                        {majors.filter((major) => !form.facultyMajor.includes(major)).map((major) => <option key={major} value={major}>{major}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={addMajor}
                        className="px-4 rounded-lg bg-[#236347] text-white font-semibold hover:bg-[#163B32] transition"
                      >
                        Add
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {form.facultyMajor.length === 0 && (
                        <span className="text-sm text-[#163B32]/70">No majors selected</span>
                      )}
                      {form.facultyMajor.map((major) => (
                        <span
                          key={major}
                          className="cm-pop inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-white border border-[#9EC898] text-sm text-[#163B32]"
                        >
                          {major}
                          <button
                            type="button"
                            aria-label={`Remove ${major}`}
                            onClick={() =>
                              setField(
                                'facultyMajor',
                                form.facultyMajor.filter((m) => m !== major)
                              )
                            }
                            className="text-[#163B32]/60 hover:text-red-700 text-lg leading-none"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                </Field>

                <Field label="Recommended semester">
                  <select value={form.recommendedSemester} onChange={(e) => setField('recommendedSemester', e.target.value)} className={inputCls()}>
                    {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
                  </select>
                </Field>

                <Field label="Offering seasons" error={errors.offeringSeason}>
                  <div className="rounded-lg border border-[#9EC898] bg-white px-3 py-2 space-y-2">
                    {SEASONS.map((season) => (
                      <label key={season} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.offeringSeason.includes(season)}
                          onChange={() => toggleSeason(season)}
                          className="accent-[#236347]"
                        />
                        <span className="text-sm text-[#051F20]">{season}</span>
                      </label>
                    ))}
                  </div>
                </Field>
              </div>

              <div>
                <span className="block text-sm font-medium text-[#163B32] mb-1">Prerequisites</span>
                <div className="flex gap-2">
                  <select value={prereqPick} onChange={(e) => setPrereqPick(e.target.value)} className={inputCls()}>
                    <option value="">Select a course…</option>
                    {prereqOptions.map((c) => <option key={c._id} value={c._id}>{c.courseCode} – {c.name}</option>)}
                  </select>
                  <button type="button" disabled={!prereqPick}
                    onClick={() => { setField('prerequisites', [...form.prerequisites, prereqPick]); setPrereqPick(''); }}
                    className="px-4 rounded-lg bg-[#236347] text-white font-semibold disabled:opacity-40 hover:bg-[#163B32] transition">Add</button>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  {form.prerequisites.length === 0 && <span className="text-sm text-[#163B32]/70">No prerequisites</span>}
                  {form.prerequisites.map((p) => (
                    <span key={p} className="cm-pop inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-white border border-[#9EC898] text-sm text-[#163B32]">
                      {byId.get(p)?.courseCode || p}
                      <button type="button" aria-label="Remove prerequisite" onClick={() => setField('prerequisites', form.prerequisites.filter((x) => x !== p))} className="text-[#163B32]/60 hover:text-red-700 text-lg leading-none">×</button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#9EC898] flex gap-3">
              <button type="button" onClick={closeForm} className={`${btn} border border-[#236347] text-[#236347] hover:bg-white`}>Cancel</button>
              <button type="submit" disabled={saving} className={`${btn} flex-1 bg-[#163B32] text-white hover:bg-[#236347] disabled:opacity-60`}>
                {saving ? 'Saving…' : editingId ? 'Update course' : 'Create course'}
              </button>
            </div>
          </form>
        </Overlay>
      )}

      {/* Delete confirm */}
      {toDelete && (
        <Overlay onClose={() => setToDelete(null)} label="Confirm delete">
          <div className="cm-pop relative bg-white rounded-2xl shadow-2xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-[#163B32]">Delete {toDelete.courseCode}?</h2>
            <p className="text-[#163B32]/80 mt-2">"{toDelete.name}" will be removed from the catalogue. This cannot be undone.</p>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setToDelete(null)} className={`${btn} border border-[#236347] text-[#236347] hover:bg-[#DAF1DE]`}>Cancel</button>
              <button onClick={confirmDelete} className={`${btn} bg-red-700 text-white hover:bg-red-800`}>Delete course</button>
            </div>
          </div>
        </Overlay>
      )}

      {/* CSV import */}
      {imp && (
        <Overlay onClose={() => !impBusy && setImp(null)} label="Import courses from CSV">
          <div className="cm-pop relative bg-[#DAF1DE] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-[#163B32] text-white px-6 py-5 flex justify-between items-start">
              <div>
                <h2 className="text-xl font-bold">Import courses from CSV</h2>
                <p className="text-sm text-[#9EC898]">New codes are created, existing codes are updated.</p>
              </div>
              <button onClick={() => setImp(null)} aria-label="Close" className="text-2xl leading-none text-[#9EC898] hover:text-white">×</button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}
                className="block border-2 border-dashed border-[#236347] rounded-xl bg-white/70 p-6 text-center cursor-pointer hover:bg-white transition"
              >
                <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { onFile(e.target.files[0]); e.target.value = ''; }} />
                <p className="font-semibold text-[#163B32]">{imp.fileName || 'Drop a CSV file here or click to browse'}</p>
                <p className="text-sm text-[#163B32]/70 mt-1">Columns: courseCode, name, creditHours, courseType, facultyMajor, recommendedSemester, offeringSeason, prerequisites</p>
                <p className="text-xs text-[#163B32]/70 mt-1">Use ; between multiple majors, seasons, or prerequisites. Example: CS;DMET and Winter;Spring.</p>
              </label>
              <button onClick={downloadTemplate} className="text-sm font-semibold text-[#236347] underline hover:text-[#163B32]">Download a template</button>

              {imp.fatal && <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">{imp.fatal}</div>}
              {imp.missing && (
                <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">
                  Missing required column{imp.missing.length > 1 ? 's' : ''}: <strong>{imp.missing.join(', ')}</strong>
                </div>
              )}

              {imp.courses && (
                <>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    {[['Rows', imp.total], ['New', imp.creates], ['Updates', imp.updates]].map(([l, n]) => (
                      <div key={l} className="bg-white rounded-xl border border-[#9EC898] py-3">
                        <div className="text-2xl font-bold text-[#163B32]">{imp.errors.length ? (l === 'Rows' ? n : '–') : n}</div>
                        <div className="text-xs text-[#163B32]/70">{l}</div>
                      </div>
                    ))}
                  </div>
                  {imp.errors.length > 0 ? (
                    <div className="bg-white rounded-xl border border-red-300 overflow-hidden">
                      <p className="px-4 py-2 bg-red-100 text-red-800 text-sm font-semibold">
                        {imp.errors.length} error{imp.errors.length > 1 ? 's' : ''} found. Nothing will be imported until the file is corrected.
                      </p>
                      <div className="max-h-56 overflow-y-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="text-[#163B32]/70 text-xs"><tr><th className="px-4 py-2">Row</th><th className="px-4 py-2">Code</th><th className="px-4 py-2">Problem</th></tr></thead>
                          <tbody>
                            {imp.errors.map((er, i) => (
                              <tr key={i} className="border-t border-red-100"><td className="px-4 py-1.5">{er.line}</td><td className="px-4 py-1.5">{er.code || '–'}</td><td className="px-4 py-1.5">{er.message}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-[#236347] text-[#163B32] p-3 rounded-lg text-sm">All {imp.total} rows are valid and ready to import.</div>
                  )}
                </>
              )}
              {impError && <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">{impError}</div>}
            </div>

            <div className="px-6 py-4 border-t border-[#9EC898] flex gap-3">
              <button onClick={() => setImp(null)} className={`${btn} border border-[#236347] text-[#236347] hover:bg-white`}>Cancel</button>
              <button onClick={runImport} disabled={!imp.courses || imp.errors.length > 0 || impBusy}
                className={`${btn} flex-1 bg-[#163B32] text-white hover:bg-[#236347] disabled:opacity-40 disabled:cursor-not-allowed`}>
                {impBusy ? 'Importing…' : imp.courses && !imp.errors.length ? `Import ${imp.courses.length} courses` : 'Import'}
              </button>
            </div>
          </div>
        </Overlay>
      )}

      {toast && (
        <div className="cm-pop fixed bottom-6 right-6 z-[60] bg-[#051F20] text-[#DAF1DE] px-5 py-3 rounded-lg shadow-xl border border-[#236347]" role="status">{toast}</div>
      )}
    </div>
  );
}