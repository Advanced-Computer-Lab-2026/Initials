import DataTable from '../../components/DataTable'
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { notifyFeedback } from '../../utils/feedback'
import Icon from '../../components/Icon'
import axios from 'axios';
import academicOptions from '../../../../shared/academicOptions.json';
import './DuplicateOfferings.css';
const MAJORS = academicOptions.majors;

const API = '/api/offerings';
const TERMS_API = '/api/terms';
const COURSES_API = '/api/courses';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const SEMESTERS = Array.from({ length: 10 }, (_, i) => i + 1);

const EMPTY_OFFERING = {
  course: '',
  term: '',
  instructors: [],
  eligibleGroups: [],
};

const EMPTY_SLOT = {
  type: 'lecture',
  groupNumber: '1',
  day: 'Saturday',
  startTime: '08:00',
  endTime: '10:00',
  room: '',
  capacity: '30',
  instructor: '',
};

const inputCls = (err) =>
  `w-full px-3 py-2 rounded-lg bg-surface border text-ink transition ${
    err ? 'border-danger' : 'border-line'
  }`;

function Field({ label, error, children, hint }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-ink mb-1">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-muted mt-1">{hint}</span>}
      {error && <span className="block text-xs text-danger mt-1">{error}</span>}
    </label>
  );
}

function Overlay({ onClose, children, label, side = false }) {
  return (
    <div
      className={`fixed inset-0 z-50 flex ${side ? 'justify-end' : 'items-center justify-center p-4'}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div className="of-fade absolute inset-0 bg-overlay" onClick={onClose} />
      {children}
    </div>
  );
}

const courseLabel = (course) => {
  if (!course) return 'Unknown course';
  if (typeof course === 'string') return course;
  return `${course.courseCode || 'Course'}${course.name ? ` – ${course.name}` : ''}`;
};

const termLabel = (term) => {
  if (!term) return 'Unknown term';
  if (typeof term === 'string') return term;
  return `${term.season || ''} ${term.academicYear || ''}`.trim() || term._id;
};

const staffTypeForSlot = (slotType) => (slotType === 'lecture' ? 'dr' : 'ta');
const STAFF_LABEL = { dr: 'Instructor', ta: 'Teaching assistant' };
const teachesMajor = (person, major) => !person?.majors?.length || person.majors.includes(major);

const instructorLabel = (instructor) => {
  if (!instructor) return 'Unassigned';
  if (typeof instructor === 'string') return instructor;
  return instructor.fullName || instructor.name || instructor.email || instructor.gucEmail || instructor._id;
};

const getId = (value) => (typeof value === 'string' ? value : value?._id || '');

const TUTORIALS_PER_GROUP = 10;
const STUDENTS_PER_SECTION = 30;
const lectureGroupOf = (sectionNumber) => Math.ceil(Number(sectionNumber) / TUTORIALS_PER_GROUP);

const NO_SESSIONS = { lecture: 0, tutorial: 0, lab: 0 };
const perWeekOf = (course) => (course && typeof course === 'object'
  ? { lecture: Math.ceil((course.lectureHours || 0) / 2), tutorial: Math.ceil((course.tutorialHours || 0) / 2), lab: Math.ceil((course.labHours || 0) / 2) }
  : NO_SESSIONS);
const hasWeeklyHours = (perWeek) => perWeek.lecture + perWeek.tutorial + perWeek.lab > 0;
const typesFor = (perWeek) => (hasWeeklyHours(perWeek) ? SLOT_TYPES.filter((type) => perWeek[type] > 0) : SLOT_TYPES);
const newSession = () => ({ day: 'Saturday', startTime: '08:00', endTime: '10:00', room: '' });
const sessionsFor = (perWeek, type) => Array.from({ length: perWeek[type] || 1 }, newSession);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const capacityByGroup = (slots, type) => {
  const capacities = new Map();
  for (const slot of slots) {
    if (slot.type === type && !capacities.has(slot.groupNumber)) capacities.set(slot.groupNumber, Number(slot.capacity || 0));
  }
  return capacities;
};

function sectionPlan(slots, perWeek) {
  const sectionTypes = typesFor(perWeek).filter((type) => type !== 'lecture');
  return [...capacityByGroup(slots, 'lecture').entries()]
    .sort((first, second) => first[0] - second[0])
    .map(([group, students]) => ({
      group,
      students,
      sections: sectionTypes.map((type) => {
        const own = [...capacityByGroup(slots, type).entries()].filter(([number]) => lectureGroupOf(number) === group);
        const seats = own.reduce((sum, [, capacity]) => sum + capacity, 0);
        const left = Math.max(students - seats, 0);
        return {
          type,
          created: own.length,
          seats,
          left,
          recommended: Math.ceil(students / STUDENTS_PER_SECTION),
          toAdd: Math.ceil(left / STUDENTS_PER_SECTION),
        };
      }),
    }));
}

const badgeForType = (type) => {
  const styles = {
    lecture: 'bg-brand text-on-brand',
    tutorial: 'bg-brand-soft text-ink',
    lab: 'bg-page text-ink border border-line',
  };
  return styles[type] || 'bg-paper text-muted';
};

export default function ManageOfferingsPage() {
  const [offerings, setOfferings] = useState([]);
  const [terms, setTerms] = useState([]);
  const [courses, setCourses] = useState([]);
  const [instructors, setInstructors] = useState([]);
  const [rooms, setRooms] = useState([]);
  const displayInstructor = (value) => instructorLabel(instructors.find((item) => item._id === getId(value)) || value);
  const [loading, setLoading] = useState(true);
  const [publishingId, setPublishingId] = useState(null);
  const [publicationError, setPublicationError] = useState(null);
  const publicationInFlight = useRef(false);
  const [error, setError] = useState('');
  const setToast = (message) => notifyFeedback({ type: 'success', title: 'Done', message });

  const [termFilter, setTermFilter] = useState('all');
  const [publicationFilter, setPublicationFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(null);

  const [offeringPanel, setOfferingPanel] = useState(null);
  const [editingOfferingId, setEditingOfferingId] = useState(null);
  const [offeringErrors, setOfferingErrors] = useState({});
  const [offeringError, setOfferingError] = useState('');
  const [savingOffering, setSavingOffering] = useState(false);
  const [instructorInput, setInstructorInput] = useState('');

  const [slotPanel, setSlotPanel] = useState(null);
  const [slotOfferingId, setSlotOfferingId] = useState(null);
  const [editingSlotId, setEditingSlotId] = useState(null);
  const [slotErrors, setSlotErrors] = useState({});
  const [slotError, setSlotError] = useState('');
  const [savingSlot, setSavingSlot] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicateForm, setDuplicateForm] = useState({ sourceSeason: '', sourceYear: '', targetTermId: '' });
  const sourceTermId = terms.find(term => termLabel(term) === `${duplicateForm.sourceSeason} ${duplicateForm.sourceYear}`)?._id || '';
  const sourceSeasons = [...new Set(terms.map(term => term.season).filter(Boolean))];
  const sourceYears = [...new Set(terms.filter(term => !duplicateForm.sourceSeason || term.season === duplicateForm.sourceSeason).map(term => term.academicYear).filter(Boolean))].sort().reverse();
  const [duplicateResult, setDuplicateResult] = useState(null);
  const [duplicateError, setDuplicateError] = useState('');
  const [duplicating, setDuplicating] = useState(false);

  const duplicatePanel = useRef(null);
  const duplicateTrigger = useRef(null);
  const offeringTrigger = useRef(null);

  function closeDuplicate() {
    setDuplicateOpen(false);
    duplicateTrigger.current?.focus();
  }

  useEffect(() => {
    if (!duplicateOpen || duplicating) return;
    function dismiss(event) {
      if (event.type === 'keydown') {
        if (event.key === 'Escape') closeDuplicate();
      } else if (!duplicatePanel.current?.contains(event.target) && !duplicateTrigger.current?.contains(event.target)) {
        setDuplicateOpen(false);
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [duplicateOpen, duplicating]);

  useEffect(() => {
    loadAll();
  }, []);


  const loadAll = async () => {
    setLoading(true);
    try {
      const [offeringRes, termRes, courseRes, instructorRes, roomRes] = await Promise.all([
        axios.get(API),
        axios.get(TERMS_API),
        axios.get(COURSES_API),
        axios.get('/api/instructors'),
        axios.get('/api/rooms', { params: { inventory: 'physical' } }),
      ]);
      setOfferings(offeringRes.data || []);
      setTerms(termRes.data || []);
      setCourses(courseRes.data || []);
      setInstructors(instructorRes.data || []);
      setRooms(roomRes.data.rooms || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load course offerings.');
    } finally {
      setLoading(false);
    }
  };

  const refreshOfferings = async () => {
    try {
      const res = await axios.get(API);
      setOfferings(res.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to refresh course offerings.');
    }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...offerings]
      .filter((o) => termFilter === 'all' || getId(o.term) === termFilter)
      .filter((o) => {
        if (publicationFilter === 'published') return o.isPublished;
        if (publicationFilter === 'draft') return !o.isPublished;
        return true;
      })
      .filter((o) => {
        if (!q) return true;
        const code = typeof o.course === 'object' ? o.course?.courseCode || '' : '';
        const name = typeof o.course === 'object' ? o.course?.name || '' : '';
        return code.toLowerCase().includes(q) || name.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const ac = typeof a.course === 'object' ? a.course?.courseCode || '' : '';
        const bc = typeof b.course === 'object' ? b.course?.courseCode || '' : '';
        return ac.localeCompare(bc);
      });
  }, [offerings, termFilter, publicationFilter, search]);

  const selectedTerm = termFilter === 'all' ? null : terms.find((t) => t._id === termFilter);

  const openCreateOffering = () => {
    offeringTrigger.current = document.activeElement;
    setDuplicateOpen(false);
    setEditingOfferingId(null);
    setOfferingPanel({ ...EMPTY_OFFERING, term: termFilter === 'all' ? '' : termFilter });
    setOfferingErrors({});
    setOfferingError('');
    setInstructorInput('');
  };

  const openEditOffering = (offering) => {
    offeringTrigger.current = document.activeElement;
    setDuplicateOpen(false);
    setEditingOfferingId(offering._id);
    setOfferingPanel({
      course: getId(offering.course),
      term: getId(offering.term),
      instructors: (offering.instructors || []).map(getId),
      eligibleGroups: (offering.eligibleGroups || []).map((g) => ({ major: g.major, semester: g.semester })),
    });
    setOfferingErrors({});
    setOfferingError('');
    setInstructorInput('');
  };

  const closeOfferingPanel = () => {
    offeringTrigger.current?.focus();
    setOfferingPanel(null);
    setEditingOfferingId(null);
    setOfferingErrors({});
    setOfferingError('');
  };

  const selectedInstructorIds = [...(offeringPanel?.instructors || []), ...(instructorInput ? [instructorInput] : [])];
  const selectedMajors = [...new Set((offeringPanel?.eligibleGroups || []).map((group) => group.major))];
  const availableMajors = MAJORS.filter((major) => selectedInstructorIds.every((id) =>
    teachesMajor(instructors.find((instructor) => instructor._id === id), major)
  ));
  const availableInstructors = instructors.filter((instructor) =>
    !offeringPanel?.instructors.includes(instructor._id) && selectedMajors.every((major) => teachesMajor(instructor, major))
  );

  const validateOffering = (form) => {
    const errors = {};
    if (!editingOfferingId && !form.course) errors.course = 'Choose a course.';
    if (!editingOfferingId && !form.term) errors.term = 'Choose an academic term.';
    if (!form.instructors.length) errors.instructors = 'Add at least one instructor or teaching assistant.';
    if (!form.eligibleGroups.length) errors.eligibleGroups = 'Add at least one eligible major/semester group.';
    if (form.instructors.some((id) => form.eligibleGroups.some((group) =>
      !teachesMajor(instructors.find((instructor) => instructor._id === id), group.major)
    ))) errors.instructors = 'Everyone on the teaching team must teach all the selected majors. Remove the person or the major group that does not fit.';
    return errors;
  };

  const addInstructor = () => {
    const id = instructorInput.trim();
    if (!availableInstructors.some((instructor) => instructor._id === id)) return;
    if (!offeringPanel.instructors.includes(id)) {
      setOfferingPanel((prev) => ({ ...prev, instructors: [...prev.instructors, id] }));
    }
    setInstructorInput('');
  };

  const submitOffering = async (e) => {
    e.preventDefault();
    const errors = validateOffering(offeringPanel);
    setOfferingErrors(errors);
    if (Object.keys(errors).length) return;

    setSavingOffering(true);
    setOfferingError('');
    try {
      if (editingOfferingId) {
        await axios.put(`${API}/${editingOfferingId}`, {
          instructors: offeringPanel.instructors,
          eligibleGroups: offeringPanel.eligibleGroups,
        });
        setToast('Course offering updated');
      } else {
        await axios.post(API, {
          course: offeringPanel.course,
          term: offeringPanel.term,
          instructors: offeringPanel.instructors,
          eligibleGroups: offeringPanel.eligibleGroups,
        });
        setToast('Course offering created as an unpublished draft');
      }
      closeOfferingPanel();
      refreshOfferings();
    } catch (err) {
      setOfferingError(err.response?.data?.message || 'Operation failed.');
    } finally {
      setSavingOffering(false);
    }
  };

  const openCreateSlot = (offering) => {
    setSlotOfferingId(offering._id);
    setEditingSlotId(null);
    const perWeek = perWeekOf(offering.course);
    const type = typesFor(perWeek)[0];
    setSlotPanel({ ...EMPTY_SLOT, type, sessions: sessionsFor(perWeek, type) });
    setSlotErrors({});
    setSlotError('');
  };

  const openEditSlot = (offering, slot) => {
    setSlotOfferingId(offering._id);
    setEditingSlotId(slot._id);
    setSlotPanel({
      type: slot.type,
      groupNumber: String(slot.groupNumber),
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: physicalRoomCode(slot) || '',
      capacity: String(slot.capacity),
      instructor: getId(slot.instructor),
    });
    setSlotErrors({});
    setSlotError('');
  };

  const closeSlotPanel = () => {
    setSlotPanel(null);
    setSlotOfferingId(null);
    setEditingSlotId(null);
    setSlotErrors({});
    setSlotError('');
  };

  const validateSlot = (form) => {
    const errors = {};
    const rows = form.sessions || [form];
    if (rows.some(row => !roomValue(row.room))) errors.room = 'Select a compatible physical room with enough seats.';
    if (!Number.isInteger(Number(form.groupNumber)) || Number(form.groupNumber) < 1) {
      errors.groupNumber = 'Enter a positive whole number.';
    }
    if (!Number.isInteger(Number(form.capacity)) || Number(form.capacity) < 1) {
      errors.capacity = 'Enter a positive whole number.';
    }
    if (rows.some((row) => !row.startTime || !row.endTime)) errors.time = 'Start and end times are required.';
    else if (rows.some((row) => row.endTime <= row.startTime)) errors.time = 'End time must be after start time.';
    return errors;
  };

  const submitSlot = async (e) => {
    e.preventDefault();
    const errors = validateSlot(slotPanel);
    setSlotErrors(errors);
    if (Object.keys(errors).length) return;

    setSavingSlot(true);
    setSlotError('');
    const shared = {
      type: slotPanel.type,
      groupNumber: Number(slotPanel.groupNumber),
      capacity: Number(slotPanel.capacity),
      instructor: slotPanel.instructor || null,
    };
    const payload = editingSlotId
      ? { ...shared, day: slotPanel.day, startTime: slotPanel.startTime, endTime: slotPanel.endTime, room: slotPanel.room.trim() }
      : { ...shared, sessions: slotPanel.sessions.map((row) => ({ ...row, room: row.room.trim() })) };

    try {
      if (editingSlotId) {
        await axios.put(`${API}/${slotOfferingId}/slots/${editingSlotId}`, payload);
        setToast('Slot updated');
      } else {
        await axios.post(`${API}/${slotOfferingId}/slots`, payload);
        setToast(`${slotPanel.type[0].toUpperCase() + slotPanel.type.slice(1)} group ${slotPanel.groupNumber} created`);
      }
      closeSlotPanel();
      refreshOfferings();
    } catch (err) {
      setSlotError(err.response?.data?.message || 'Failed to save slot.');
    } finally {
      setSavingSlot(false);
    }
  };

  const togglePublication = async (offering) => {
    if (publicationInFlight.current) return;
    publicationInFlight.current = true;
    setPublishingId(offering._id);
    setPublicationError(null);
    try {
      await axios.patch(`${API}/publish`, {
        offeringIds: [offering._id],
        isPublished: !offering.isPublished,
      }, { feedback: false });
      setToast(offering.isPublished ? 'Offering unpublished' : 'Offering published');
      setOfferings(current => current.map(item => item._id === offering._id
        ? { ...item, isPublished: !offering.isPublished } : item));
    } catch (err) {
      const conflicts = err.response?.data?.conflicts;
      const message = conflicts?.length
        ? 'Cannot publish. Resolve the timetable conflicts shown below.'
        : (err.response?.data?.message || 'Publication status could not be changed. Try again.');
      setPublicationError({ offeringId: offering._id, message });
      setExpanded(offering._id);
      if (conflicts?.length) {
        setOfferings(current => current.map(item => item._id === offering._id
          ? { ...item, conflicts } : item));
      }
    } finally {
      publicationInFlight.current = false;
      setPublishingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'slot') {
        await axios.delete(`${API}/${deleteTarget.offeringId}/slots/${deleteTarget.slot._id}`);
        setToast('Slot deleted');
      } else {
        await axios.delete(`${API}/${deleteTarget.offering._id}`);
        setToast('Course offering deleted');
      }
      setDeleteTarget(null);
      refreshOfferings();
    } catch (err) {
      setError(err.response?.data?.message || 'Delete failed.');
      setDeleteTarget(null);
    }
  };

  const runDuplicate = async (e) => {
    e.preventDefault();
    if (duplicating) return;
    if (!sourceTermId || !duplicateForm.targetTermId) {
      setDuplicateError('Choose a source season, year and destination term.');
      return;
    }
    if (sourceTermId === duplicateForm.targetTermId) {
      setDuplicateError('Choose a different destination term.');
      return;
    }
    setDuplicating(true);
    setDuplicateError('');
    setDuplicateResult(null);
    try {
      const res = await axios.post(`${API}/duplicate`, { sourceTermId, targetTermId: duplicateForm.targetTermId }, { feedback: false });
      setDuplicateResult(res.data);
      refreshOfferings();
    } catch (err) {
      setDuplicateError(err.response?.data?.message || 'Duplication failed.');
    } finally {
      setDuplicating(false);
    }
  };

  const roomKinds = { lecture: 'Lecture Hall', tutorial: 'Tutorial Room', lab: 'Lab Room' };
  const matchingRooms = rooms.filter(room => room.roomType === roomKinds[slotPanel?.type] &&
    Number.isFinite(room.capacity) && room.capacity >= Number(slotPanel?.capacity || 0));
  const normalizeRoom = code => String(code ?? '').normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
  const physicalRoomCode = slot => rooms.find(room => (slot.roomId
    ? room.id === getId(slot.roomId) : normalizeRoom(room.code) === normalizeRoom(slot.room)))?.code;
  const roomOptions = <>
    <option value="">{matchingRooms.length ? 'Select a physical room' : 'No rooms match this session and capacity'}</option>
    {matchingRooms.map(room => <option key={room.id} value={room.code}>{room.code} · {room.capacity} seats</option>)}
  </>;
  const roomValue = code => matchingRooms.some(room => room.code === code) ? code : '';

  const currentSlotOffering = offerings.find((o) => o._id === slotOfferingId);
  const slotStaffType = staffTypeForSlot(slotPanel?.type);
  const staffTypeOf = (value) => instructors.find((item) => item._id === getId(value))?.staffType || 'dr';
  const slotTeamIds = (currentSlotOffering?.instructors || []).map(getId);
  const slotCourseName = String(currentSlotOffering?.course?.name || '').trim().toLowerCase();
  const teachesSlotCourse = (person) => slotTeamIds.includes(person._id)
    || (slotCourseName !== '' && (person.courseNames || []).some((name) => String(name).trim().toLowerCase() === slotCourseName));
  const currentInstructors = instructors.filter((person) => (person.staffType || 'dr') === slotStaffType && teachesSlotCourse(person));

  const panelOffering = offerings.find((offering) => offering._id === slotOfferingId);
  const panelPerWeek = perWeekOf(panelOffering?.course);
  const panelGroup = slotPanel && Number(slotPanel.groupNumber) >= 1 ? lectureGroupOf(slotPanel.groupNumber) : null;
  const panelSection = slotPanel && panelGroup
    ? sectionPlan(panelOffering?.slots || [], panelPerWeek).find((item) => item.group === panelGroup)?.sections.find((item) => item.type === slotPanel.type)
    : null;

  return (
    <div className="page">
      <style>{`
        @keyframes ofFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes ofRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        @keyframes ofSlide { from { transform: translateX(100%); } to { transform: none; } }
        @keyframes ofPop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: none; } }
        .of-fade { animation: ofFade .25s ease-out both; }
        .of-row { animation: ofRise .35s ease-out both; }
        .of-slide { animation: ofSlide .35s cubic-bezier(.2,.8,.2,1) both; }
        .of-pop { animation: ofPop .25s ease-out both; }
        @media (prefers-reduced-motion: reduce) { .of-fade,.of-row,.of-slide,.of-pop { animation: none !important; } }
      `}</style>

      <div className="page-header">
        <div>
          <h1>Course offerings</h1>
          <p>
            Add sessions to a course, then publish it for scheduling.
          </p>
        </div>
        <div className="relative flex gap-3">
          <button
            ref={duplicateTrigger}
            aria-expanded={duplicateOpen}
            aria-controls="duplicate-term-panel"
            disabled={duplicating}
            onClick={() => {
              setDuplicateOpen(!duplicateOpen);
              setDuplicateResult(null);
              setDuplicateError('');
            }}
            className="btn btn-secondary"
          >
            Duplicate term
          </button>
          <button
            onClick={openCreateOffering}
            className="btn btn-primary"
          >
            New offering
          </button>
        </div>
      </div>


      {error && (
        <div className="bg-danger-soft text-danger border border-danger p-3 mb-4 rounded-lg flex justify-between gap-3">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss" className="font-bold"><Icon name="close" className="size-4" /></button>
        </div>
      )}

      <div className="flex flex-wrap gap-3 items-center mb-5">
        <div className="flex flex-wrap sm:flex-nowrap gap-3 items-center flex-1 min-w-0">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            type="search" aria-label="Search course offerings" placeholder="Search by course code or name"
            className="w-full sm:flex-1 sm:min-w-0"
          />
          <select
            aria-label="Filter offerings by term" value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="px-4 py-2 rounded-full bg-surface border border-line text-ink sm:!w-64 sm:shrink-0"
          >
            <option value="all">All terms</option>
            {terms.map((t) => (
              <option key={t._id} value={t._id}>{termLabel(t)}</option>
            ))}
          </select>
        </div>

        <div className="flex gap-2 shrink-0">
          {[
            ['all', 'All'],
            ['published', 'Published'],
            ['draft', 'Drafts'],
          ].map(([value, label]) => (
            <button
              key={value}
              aria-pressed={publicationFilter === value} onClick={() => setPublicationFilter(value)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition ${
                publicationFilter === value
                  ? 'bg-brand text-on-brand border-brand'
                  : 'bg-surface text-ink border-line hover:bg-paper'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {selectedTerm && (
        <div className="mb-4 rounded-xl border border-line bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-ink">Viewing {termLabel(selectedTerm)}</span>
          <span className="text-muted">{visible.length} offering{visible.length === 1 ? '' : 's'}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 bg-surface rounded-xl animate-pulse" />)}
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-surface border border-dashed border-line rounded-xl p-12 text-center">
          <p className="text-xl font-semibold text-ink">No course offerings found</p>
          <p className="text-muted mt-1 mb-5">
            {offerings.length ? 'Try another filter or create an offering for this term.' : 'Create the first course offering to start assigning slots.'}
          </p>
          <button onClick={openCreateOffering} className="btn btn-primary">
            Create an offering
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((offering, i) => {
            const isOpen = expanded === offering._id;
            const slots = offering.slots || [];
            const totalCapacity = slots.reduce((sum, s) => sum + Number(s.capacity || 0), 0);
            const assigned = slots.reduce((sum, s) => sum + Number(s.assignedCount || 0), 0);

            return (
              <article
                key={offering._id}
                className="of-row bg-surface rounded-xl border border-line shadow-sm overflow-hidden transition-colors hover:border-brand hover:bg-brand-soft focus-within:border-brand"
                style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <button
                      onClick={() => setExpanded(isOpen ? null : offering._id)}
                      className="offering-summary-toggle text-left flex-1 min-w-[240px]"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h2 className="text-xl font-bold text-ink">{courseLabel(offering.course)}</h2>
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                          offering.isPublished
                            ? 'bg-brand text-on-brand'
                            : 'bg-page text-ink border border-line'
                        }`}>
                          {offering.isPublished ? 'Published' : 'Draft'}
                        </span>
                        {offering.conflicts?.length > 0 && <span className="font-semibold text-sm text-red-700">{offering.conflicts.length} timetable {offering.conflicts.length === 1 ? 'conflict' : 'conflicts'}</span>}
                      </div>
                      <p className="text-sm text-muted">{termLabel(offering.term)}</p>
                    </button>

                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => togglePublication(offering)}
                        disabled={publishingId !== null}
                        aria-busy={publishingId === offering._id}
                        className="btn btn-secondary btn-sm"
                      >
                        {publishingId === offering._id
                          ? (offering.isPublished ? 'Unpublishing...' : 'Publishing...')
                          : (offering.isPublished ? 'Unpublish' : 'Publish')}
                      </button>
                      <button
                        onClick={() => openEditOffering(offering)}
                        className="btn btn-secondary btn-sm"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => setDeleteTarget({ kind: 'offering', offering })}
                        className="btn btn-danger btn-sm"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 text-sm">
                    <div className="rounded-lg bg-paper px-3 py-2">
                      <div className="text-xs text-muted">Teaching team</div>
                      <div className="font-semibold">{offering.instructors?.length || 0}</div>
                    </div>
                    <div className="rounded-lg bg-paper px-3 py-2">
                      <div className="text-xs text-muted">Eligible groups</div>
                      <div className="font-semibold">{offering.eligibleGroups?.length || 0}</div>
                    </div>
                    <div className="rounded-lg bg-paper px-3 py-2">
                      <div className="text-xs text-muted">Slots</div>
                      <div className="font-semibold">{slots.length}</div>
                    </div>
                    <div className="rounded-lg bg-paper px-3 py-2">
                      <div className="text-xs text-muted">Assigned / capacity</div>
                      <div className="font-semibold">{assigned} / {totalCapacity}</div>
                    </div>
                  </div>
                </div>

                {publicationError?.offeringId === offering._id && !offering.conflicts?.length && (
                  <div role="alert" className="mx-5 mb-4 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                    <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
                    <p>{publicationError.message}</p>
                  </div>
                )}

                {isOpen && (
                  <div className="of-pop border-t border-line bg-paper p-5 space-y-5">
                    {offering.conflicts?.length > 0 && <section aria-label="Timetable conflicts">
                      <div className="mb-3 flex flex-wrap items-center gap-2">
                        <Icon name="alert" className="size-4 text-brand" />
                        <h3 className="font-semibold text-ink">Resolve before publishing</h3>
                        <span className="rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 text-sm font-semibold text-brand">{offering.conflicts.length} {offering.conflicts.length === 1 ? 'conflict' : 'conflicts'}</span>
                      </div>
                      <div className="grid items-start gap-3 xl:grid-cols-2">
                        {offering.conflicts.map((conflict, index) => (
                          <article key={conflict.id || index} className="overflow-hidden rounded-lg border border-brand/40 border-l-4 border-l-brand bg-surface text-sm">
                            {conflict.sessions ? <>
                              <header className="border-b border-brand/20 bg-brand-soft px-4 py-2">
                                <h4 className="font-bold text-ink">{conflict.resources.join(' and ')}</h4>
                              </header>
                              <ul className="divide-y divide-line px-4">
                                {conflict.sessions.map(session => (
                                  <li key={session.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                                    <p><strong>{session.courseCode}</strong> <span className="capitalize">{session.type} {session.groupNumber}</span></p>
                                    <p className="font-medium text-ink tabular-nums">{session.day} {session.startTime}&ndash;{session.endTime}</p>
                                  </li>
                                ))}
                              </ul>
                            </> : <p className="px-4 py-3">{conflict.message}</p>}
                          </article>
                        ))}
                      </div>
                    </section>}
                    <div className="grid md:grid-cols-2 gap-5">
                      <section>
                        <h3 className="font-semibold text-ink mb-2">Teaching team</h3>
                        <div className="flex flex-wrap gap-2">
                          {(offering.instructors || []).length ? offering.instructors.map((ins) => (
                            <span key={getId(ins)} className="px-3 py-1 rounded-full bg-surface border border-line text-sm text-ink">
                              {displayInstructor(ins)}
                            </span>
                          )) : <span className="text-sm text-muted">None</span>}
                        </div>
                      </section>

                      <section>
                        <h3 className="font-semibold text-ink mb-2">Eligible groups</h3>
                        <div className="flex flex-wrap gap-2">
                          {(offering.eligibleGroups || []).length ? [...new Set(offering.eligibleGroups.map(group => group.major))].map(major => (
                            <span key={major} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 rounded-xl bg-surface border border-line text-sm text-ink">
                              <strong>{major}</strong><span className="text-muted">Semesters {[...new Set(offering.eligibleGroups.filter(group => group.major === major).map(group => group.semester))].sort((a, b) => a - b).join(', ')}</span>
                            </span>
                          )) : <span className="text-sm text-muted">None</span>}
                        </div>
                      </section>
                    </div>

                    <section>
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div>
                          <h3 className="font-semibold text-ink">Lecture, tutorial & lab groups</h3>
                          <p className="text-xs text-muted">
                            {hasWeeklyHours(perWeekOf(offering.course))
                              ? `Each group attends ${typesFor(perWeekOf(offering.course)).map((type) => plural(perWeekOf(offering.course)[type], type)).join(', ')} per week. `
                              : ''}
                            Remaining capacity drops as students are assigned to schedule groups.
                          </p>
                        </div>
                        <button
                          onClick={() => openCreateSlot(offering)}
                          className="btn btn-primary btn-sm"
                        >
                          Add slot
                        </button>
                      </div>

                      {sectionPlan(slots, perWeekOf(offering.course)).filter((plan) => plan.sections.length > 0).map((plan) => (
                        <div key={plan.group} className="mb-3 rounded-xl border border-line bg-surface p-4 text-sm text-ink">
                          <p className="font-semibold">Lecture group {plan.group}: {plural(plan.students, 'student')}</p>
                          <ul className="mt-1 space-y-1">
                            {plan.sections.map((section) => (
                              <li key={section.type}>
                                {section.type[0].toUpperCase() + section.type.slice(1)}s: {section.recommended} recommended ({STUDENTS_PER_SECTION} students each), {section.created} created seating {section.seats}.{' '}
                                {section.left > 0
                                  ? <strong>{plural(section.left, 'student')} still unseated: add {plural(section.toAdd, 'more group')}.</strong>
                                  : <span className="text-brand font-semibold">Every student has a seat.</span>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}

                      {slots.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
                          No slots yet. Add at least one before publishing this offering.
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                          <DataTable flush>
                            <thead className="bg-paper text-muted">
                              <tr>
                                {['Type', 'No.', 'Day', 'Time', 'Room', 'Taught by', 'Capacity', 'Remaining', ''].map((h) => (
                                  <th key={h} className="px-3 py-3 font-semibold whitespace-nowrap">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {slots.map((slot) => (
                                <tr key={slot._id} className="border-t border-line hover:bg-paper">
                                  <td className="px-3 py-3">
                                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${badgeForType(slot.type)}`}>
                                      {slot.type}
                                    </span>
                                  </td>
                                  <td className="px-3 py-3 font-semibold">{slot.groupNumber}</td>
                                  <td className="px-3 py-3">{slot.day}</td>
                                  <td className="px-3 py-3 whitespace-nowrap">{slot.startTime} – {slot.endTime}</td>
                                  <td className="px-3 py-3">{physicalRoomCode(slot) || <span className="text-muted">Unresolved room</span>}</td>
                                  <td className="px-3 py-3">{displayInstructor(slot.instructor)}</td>
                                  <td className="px-3 py-3">{slot.capacity}</td>
                                  <td className="px-3 py-3 font-semibold text-brand">
                                    {slot.remainingCapacity ?? Number(slot.capacity || 0) - Number(slot.assignedCount || 0)}
                                  </td>
                                  <td className="px-3 py-3 text-right whitespace-nowrap">
                                    <button
                                      onClick={() => openEditSlot(offering, slot)}
                                      className="btn btn-secondary mr-2 btn-sm"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => setDeleteTarget({ kind: 'slot', offeringId: offering._id, slot })}
                                      className="btn btn-danger btn-sm"
                                    >
                                      Delete
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </DataTable>
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {duplicateOpen && (
        <aside id="duplicate-term-panel" ref={duplicatePanel} aria-labelledby="duplicate-offerings-title" className="offering-duplicate-panel">
          <form onSubmit={runDuplicate}>
            <div className="offering-duplicate-header">
              <div>
                <h2 id="duplicate-offerings-title">Duplicate offerings</h2>
              </div>
              <button type="button" disabled={duplicating} onClick={closeDuplicate} className="grid size-9 place-items-center rounded-md text-muted hover:bg-brand-soft hover:text-ink" aria-label="Close"><Icon name="close" className="size-4" /></button>
            </div>

            <div className="offering-duplicate-body">
              <fieldset disabled={duplicating} className="offering-duplicate-terms"><legend className="sr-only">Terms to copy between</legend>
              <fieldset className="offering-duplicate-source">
                <legend>From</legend>
              <Field label="Season">
                <select
                  autoFocus
                  value={duplicateForm.sourceSeason}
                  onChange={(e) => { setDuplicateForm({ ...duplicateForm, sourceSeason: e.target.value, sourceYear: '' }); setDuplicateError(''); setDuplicateResult(null); }}
                  className={inputCls()}
                >
                  <option value="">Select season</option>
                  {sourceSeasons.map(season => <option key={season} value={season}>{season}</option>)}
                </select>
              </Field>
              <Field label="Year">
                <select
                  value={duplicateForm.sourceYear}
                  disabled={!duplicateForm.sourceSeason}
                  onChange={(e) => { setDuplicateForm({ ...duplicateForm, sourceYear: e.target.value }); setDuplicateError(''); setDuplicateResult(null); }}
                  className={inputCls()}
                >
                  <option value="">Select year</option>
                  {sourceYears.map(year => <option key={year} value={year}>{year}</option>)}
                </select>
              </Field>
              </fieldset>

              <Field label="To">
                <select
                  value={duplicateForm.targetTermId}
                  onChange={(e) => { setDuplicateForm({ ...duplicateForm, targetTermId: e.target.value }); setDuplicateError(''); setDuplicateResult(null); }}
                  className={inputCls()}
                >
                  <option value="">Destination term</option>
                  {terms.map((t) => <option key={t._id} value={t._id} disabled={t._id === sourceTermId}>{termLabel(t)}</option>)}
                </select>
              </Field>
              </fieldset>
              <p className="offering-duplicate-hint">Draft copies · No students · Existing offerings skipped</p>
              {duplicateError && <div className="offering-duplicate-error" role="alert"><Icon name="alert" />{duplicateError}</div>}

              {duplicateResult && (
                <div className="offering-duplicate-result" role="status">
                  <h3>Duplication complete</h3>
                  <dl className="offering-duplicate-counts">
                    {[
                      ['Copied', duplicateResult.copiedCount ?? 0],
                      ['Skipped', duplicateResult.skippedCount ?? 0],
                      ['Conflicts', duplicateResult.conflictCount ?? 0],
                    ].map(([label, value]) => (
                      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                    ))}
                  </dl>

                  {(duplicateResult.conflicts || []).length > 0 && (
                    <div className="offering-duplicate-conflicts">
                      <h4>Conflicts</h4><ul>
                      {duplicateResult.conflicts.map((c, i) => (
                        <li key={i}>{c.course} · {c.type} {c.groupNumber}: {c.conflict}</li>
                      ))}</ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="offering-duplicate-footer">
              <button type="button" disabled={duplicating} onClick={closeDuplicate} className="btn btn-secondary">Close</button>
              <button type="submit" disabled={duplicating} className="btn btn-primary">
                {duplicating ? 'Duplicating…' : 'Duplicate offerings'}
              </button>
            </div>
          </form>
        </aside>
      )}

      {offeringPanel && (
        <aside onKeyDown={event => { if (event.key === 'Escape' && !savingOffering) closeOfferingPanel(); }} className="of-slide fixed inset-y-0 right-0 z-50 w-full max-w-lg" aria-label={editingOfferingId ? 'Edit course offering' : 'New course offering'}>
          <form onSubmit={submitOffering} noValidate className="relative h-full w-full overflow-hidden border-l border-line bg-page shadow-xl flex flex-col">
            <div className="border-b border-line bg-paper text-ink shrink-0 px-6 py-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{editingOfferingId ? 'Edit course offering' : 'New course offering'}</h2>
                {editingOfferingId && (
                  <p className="mt-1 text-sm text-muted">
                    {courseLabel(courses.find(course => course._id === offeringPanel.course))}
                    {' \u00b7 '}
                    {termLabel(terms.find(term => term._id === offeringPanel.term))}
                  </p>
                )}
              </div>
              <button type="button" autoFocus onClick={closeOfferingPanel} className="grid size-9 place-items-center rounded-md text-muted hover:bg-brand-soft hover:text-ink" aria-label="Close"><Icon name="close" className="size-4" /></button>
            </div>

            <div className="min-h-0 overflow-y-auto px-6 py-5 space-y-4">
              {offeringError && <div className="bg-danger-soft text-danger border border-danger p-3 rounded-lg text-sm">{offeringError}</div>}

              {!editingOfferingId && (
                <section className="grid gap-3 sm:grid-cols-2">
                  <Field label="Course" error={offeringErrors.course}>
                    <select
                      value={offeringPanel.course}
                      onChange={(e) => setOfferingPanel({ ...offeringPanel, course: e.target.value })}
                      className={inputCls(offeringErrors.course)}
                    >
                      <option value="">Choose course…</option>
                      {courses.map((c) => (
                        <option key={c._id} value={c._id}>{courseLabel(c)}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Academic term" error={offeringErrors.term}>
                    <select
                      value={offeringPanel.term}
                      onChange={(e) => setOfferingPanel({ ...offeringPanel, term: e.target.value })}
                      className={inputCls(offeringErrors.term)}
                    >
                      <option value="">Choose term…</option>
                      {terms.map((t) => (
                        <option key={t._id} value={t._id}>{termLabel(t)}</option>
                      ))}
                    </select>
                  </Field>
                </section>
              )}

              <section>
                <h3 className="font-semibold text-ink mb-2">Teaching team</h3>
                <Field
                  label="Add an instructor or teaching assistant"
                  error={offeringErrors.instructors}
                >
                  <div className="flex gap-2">
                    <select value={instructorInput} onChange={(event) => setInstructorInput(event.target.value)} className={inputCls(offeringErrors.instructors)} aria-label="Add an instructor or teaching assistant">
                      <option value="">Choose a person</option>
                      {['dr', 'ta'].map((type) => (
                        <optgroup key={type} label={type === 'dr' ? 'Instructors' : 'Teaching assistants'}>
                          {availableInstructors.filter((person) => (person.staffType || 'dr') === type).map((person) => (
                            <option key={person._id} value={person._id}>{person.fullName}{person.majors?.length ? ` (${person.majors.join(' / ')})` : ''}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <button type="button" onClick={addInstructor} className="btn btn-primary">
                      Add
                    </button>
                  </div>
                </Field>

                <div className="flex flex-wrap gap-2 mt-3">
                  {offeringPanel.instructors.map((id) => (
                    <span key={id} className="of-pop inline-flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-paper border border-line text-sm text-ink max-w-full">
                      <span className="truncate max-w-[280px]">{displayInstructor(id)}</span>
                      <button
                        type="button"
                        onClick={() => setOfferingPanel((prev) => ({ ...prev, instructors: prev.instructors.filter((x) => x !== id) }))}
                        className="text-lg leading-none hover:text-danger"
                        aria-label="Remove instructor"
                      ><Icon name="close" className="size-4" /></button>
                    </span>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="font-semibold text-ink mb-2">Eligible groups</h3>
                {offeringErrors.eligibleGroups && <p className="text-xs text-danger mb-2">{offeringErrors.eligibleGroups}</p>}
                <div className="divide-y divide-line rounded-lg border border-line bg-surface">
                  {MAJORS.map(major => {
                    const selected = offeringPanel.eligibleGroups
                      .filter(group => group.major === major)
                      .map(group => Number(group.semester))
                      .sort((a, b) => a - b);
                    const allowed = availableMajors.includes(major);
                    function setSemesters(semesters) {
                      setOfferingPanel(prev => ({
                        ...prev,
                        eligibleGroups: [
                          ...prev.eligibleGroups.filter(group => group.major !== major),
                          ...semesters.map(semester => ({ major, semester })),
                        ],
                      }));
                    }
                    return (
                      <div key={major}>
                        <div className="flex items-center gap-3 px-4 py-3 text-sm">
                          <strong className="w-12">{major}</strong>
                          <span className="flex-1 text-muted">{selected.length ? `Semesters ${selected.join(', ')}` : 'Choose semesters'}</span>
                        </div>
                        <fieldset className="mx-4 mb-3 border-t border-line pt-2">
                          <legend className="sr-only">Eligible semesters for {major}</legend>
                          <div className="flex items-center justify-between text-sm">
                            <span>Semester</span>
                            <button type="button" className="font-semibold text-brand" disabled={!allowed && selected.length === 0}
                              onClick={() => setSemesters(selected.length === SEMESTERS.length || !allowed ? [] : SEMESTERS)}>
                              {selected.length === SEMESTERS.length || !allowed ? 'Clear all' : 'Select all'}
                            </button>
                          </div>
                          <div className="mt-2 grid grid-cols-5 gap-1">
                            {SEMESTERS.map(semester => (
                              <label key={semester} className="flex items-center gap-1.5 py-2 text-sm">
                                <input type="checkbox" checked={selected.includes(semester)}
                                  aria-label={`${major}, semester ${semester}`}
                                  disabled={!allowed && !selected.includes(semester)}
                                  onChange={event => setSemesters(event.target.checked ? [...selected, semester] : selected.filter(value => value !== semester))} />
                                {semester}
                              </label>
                            ))}
                          </div>
                          {!allowed && <p className="text-xs text-muted">Unavailable for the selected teaching team.</p>}
                        </fieldset>
                      </div>
                    );
                  })}
                </div>
              </section>

            </div>

            <div className="shrink-0 px-6 py-4 border-t border-line flex gap-3">
              <button type="button" onClick={closeOfferingPanel} className="btn btn-secondary">Cancel</button>
              <button type="submit" disabled={savingOffering} className="btn btn-primary flex-1">
                {savingOffering ? 'Saving…' : editingOfferingId ? 'Update offering' : 'Create offering'}
              </button>
            </div>
          </form>
        </aside>
      )}

      {slotPanel && (
        <Overlay onClose={closeSlotPanel} label={editingSlotId ? 'Edit slot' : 'Add slot'}>
          <form onSubmit={submitSlot} noValidate className="relative w-full max-w-lg max-h-full overflow-hidden rounded-xl border border-line bg-page shadow-xl flex flex-col">
            <div className="border-b border-line bg-surface text-ink px-6 py-4 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{editingSlotId ? 'Edit slot' : 'Add slot'}</h2>
              </div>
              <button type="button" onClick={closeSlotPanel} className="grid size-9 place-items-center rounded-md text-muted hover:bg-brand-soft hover:text-ink" aria-label="Close"><Icon name="close" className="size-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              {slotError && <div className="bg-danger-soft text-danger border border-danger p-3 rounded-lg text-sm">{slotError}</div>}

              <div className="grid grid-cols-2 gap-3">
                <Field label="Type">
                  <select
                    value={slotPanel.type}
                    disabled={Boolean(editingSlotId)}
                    onChange={(e) => setSlotPanel({
                      ...slotPanel,
                      type: e.target.value,
                      sessions: sessionsFor(panelPerWeek, e.target.value),
                      instructor: staffTypeOf(slotPanel.instructor) === staffTypeForSlot(e.target.value) ? slotPanel.instructor : '',
                    })}
                    className={`${inputCls()} disabled:bg-page disabled:text-muted`}
                  >
                    {(editingSlotId ? SLOT_TYPES : typesFor(panelPerWeek)).map((type) => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
                  </select>
                </Field>

                <Field label="Group number" error={slotErrors.groupNumber}>
                  <input
                    type="number"
                    min="1"
                    disabled={Boolean(editingSlotId)}
                    value={slotPanel.groupNumber}
                    onChange={(e) => setSlotPanel({ ...slotPanel, groupNumber: e.target.value })}
                    className={`${inputCls(slotErrors.groupNumber)} disabled:bg-page disabled:text-muted`}
                  />
                </Field>
              </div>

              {!editingSlotId && slotPanel.type !== 'lecture' && panelGroup && <p role="status" className="flex items-start gap-2 border-l-2 border-brand pl-2 text-sm font-semibold text-ink"><Icon name="info" className="size-4 shrink-0 mt-0.5 text-brand" /><span>{panelSection ? <>Group {panelGroup}: {panelSection.seats} of {panelSection.students} seats covered; {plural(panelSection.toAdd, `more ${slotPanel.type} group`)} recommended.</> : <>Add a lecture for group {panelGroup} to see how many {slotPanel.type} groups are needed.</>}</span></p>}

              {editingSlotId ? (
                <>
                  <Field label="Day">
                    <select value={slotPanel.day} onChange={(e) => setSlotPanel({ ...slotPanel, day: e.target.value })} className={inputCls()}>
                      {DAYS.map((day) => <option key={day}>{day}</option>)}
                    </select>
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Start time" error={slotErrors.time}>
                      <input type="time" value={slotPanel.startTime} onChange={(e) => setSlotPanel({ ...slotPanel, startTime: e.target.value })} className={inputCls(slotErrors.time)} />
                    </Field>
                    <Field label="End time" error={slotErrors.time}>
                      <input type="time" value={slotPanel.endTime} onChange={(e) => setSlotPanel({ ...slotPanel, endTime: e.target.value })} className={inputCls(slotErrors.time)} />
                    </Field>
                  </div>

                  <Field label="Room" error={slotErrors.room}>
                    <select value={roomValue(slotPanel.room)} onChange={(e) => setSlotPanel({ ...slotPanel, room: e.target.value })} className={inputCls(slotErrors.room)}>{roomOptions}</select>
                  </Field>
                </>
              ) : (
                <fieldset className="space-y-3">
                  <legend className="text-sm font-semibold text-ink">Weekly sessions ({slotPanel.sessions.length})</legend>
                  {slotPanel.sessions.map((row, index) => {
                    const setRow = (changes) => setSlotPanel({ ...slotPanel, sessions: slotPanel.sessions.map((item, i) => (i === index ? { ...item, ...changes } : item)) });
                    return (
                      <div key={index} className="rounded-xl border border-line bg-surface p-3 space-y-3">
                        {slotPanel.sessions.length > 1 && <p className="text-xs font-semibold text-muted">Session {index + 1} of {slotPanel.sessions.length}</p>}
                        <div className="grid grid-cols-2 gap-3">
                          <Field label="Day">
                            <select value={row.day} onChange={(e) => setRow({ day: e.target.value })} className={inputCls()}>
                              {DAYS.map((day) => <option key={day}>{day}</option>)}
                            </select>
                          </Field>
                          <Field label="Room" error={!roomValue(row.room) ? slotErrors.room : undefined}>
                            <select value={roomValue(row.room)} onChange={(e) => setRow({ room: e.target.value })} className={inputCls(!roomValue(row.room) && slotErrors.room)}>{roomOptions}</select>
                          </Field>
                          <Field label="Start time" error={slotErrors.time}>
                            <input type="time" value={row.startTime} onChange={(e) => setRow({ startTime: e.target.value })} className={inputCls(slotErrors.time)} />
                          </Field>
                          <Field label="End time">
                            <input type="time" value={row.endTime} onChange={(e) => setRow({ endTime: e.target.value })} className={inputCls(slotErrors.time)} />
                          </Field>
                        </div>
                      </div>
                    );
                  })}
                </fieldset>
              )}

              <Field label="Maximum capacity" error={slotErrors.capacity} >
                <input type="number" min="1" value={slotPanel.capacity} onChange={(e) => setSlotPanel({ ...slotPanel, capacity: e.target.value })} className={inputCls(slotErrors.capacity)} />
              </Field>


              <Field
                label={STAFF_LABEL[slotStaffType]}
                hint={!currentInstructors.length ? 'Add a suitable instructor to the teaching team first.' : undefined}
              >
                <select value={slotPanel.instructor} onChange={(e) => setSlotPanel({ ...slotPanel, instructor: e.target.value })} className={inputCls()}>
                  <option value="">{slotStaffType === 'dr' ? 'No instructor assigned' : 'No teaching assistant assigned'}</option>
                  {currentInstructors.map((ins) => (
                    <option key={getId(ins)} value={getId(ins)}>{displayInstructor(ins)}</option>
                  ))}
                </select>
              </Field>


            </div>

            <div className="px-6 py-4 border-t border-line flex gap-3">
              <button type="button" onClick={closeSlotPanel} className="btn btn-secondary">Cancel</button>
              <button type="submit" disabled={savingSlot} className="btn btn-primary flex-1">
                {savingSlot ? 'Saving…' : editingSlotId ? 'Update slot' : 'Add slot'}
              </button>
            </div>
          </form>
        </Overlay>
      )}

      {deleteTarget && (
        <Overlay onClose={() => setDeleteTarget(null)} label="Confirm delete">
          <div className="of-pop relative bg-surface rounded-2xl shadow-2xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-ink">
              {deleteTarget.kind === 'slot' ? 'Delete this slot?' : 'Delete this course offering?'}
            </h2>
            <p className="text-muted mt-2">
              {deleteTarget.kind === 'slot'
                ? 'The slot can only be deleted when no students are assigned to it.'
                : 'The offering and all its slots will be removed. The server blocks deletion if students are assigned.'}
            </p>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setDeleteTarget(null)} className="btn btn-secondary">Cancel</button>
              <button onClick={confirmDelete} className="btn btn-danger btn-danger-solid">Delete</button>
            </div>
          </div>
        </Overlay>
      )}



    </div>
  );
}
