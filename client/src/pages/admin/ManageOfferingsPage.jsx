import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import academicOptions from '../../../../shared/academicOptions.json';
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
  `w-full px-3 py-2 rounded-lg bg-white border text-[#051F20] focus:outline-none focus:ring-2 focus:ring-[#236347] transition ${
    err ? 'border-red-500' : 'border-[#9EC898]'
  }`;

function Field({ label, error, children, hint }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-[#163B32] mb-1">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-[#163B32]/60 mt-1">{hint}</span>}
      {error && <span className="block text-xs text-red-700 mt-1">{error}</span>}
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
      <div className="of-fade absolute inset-0 bg-[#051F20]/60" onClick={onClose} />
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

const instructorLabel = (instructor) => {
  if (!instructor) return 'Unassigned';
  if (typeof instructor === 'string') return instructor;
  return instructor.fullName || instructor.name || instructor.email || instructor.gucEmail || instructor._id;
};

const getId = (value) => (typeof value === 'string' ? value : value?._id || '');

// Group 1 owns tutorials 1-10, group 2 owns 11-20, and so on (same rule as the schedule groups).
const TUTORIALS_PER_GROUP = 10;
const STUDENTS_PER_SECTION = 30;
const lectureGroupOf = (sectionNumber) => Math.ceil(Number(sectionNumber) / TUTORIALS_PER_GROUP);

const NO_SESSIONS = { lecture: 0, tutorial: 0, lab: 0 };
// Sessions one student attends per week, fixed by the course's hours (2 hours = 1 session).
const perWeekOf = (course) => (course && typeof course === 'object'
  ? { lecture: Math.ceil((course.lectureHours || 0) / 2), tutorial: Math.ceil((course.tutorialHours || 0) / 2), lab: Math.ceil((course.labHours || 0) / 2) }
  : NO_SESSIONS);
const hasWeeklyHours = (perWeek) => perWeek.lecture + perWeek.tutorial + perWeek.lab > 0;
const typesFor = (perWeek) => (hasWeeklyHours(perWeek) ? SLOT_TYPES.filter((type) => perWeek[type] > 0) : SLOT_TYPES);
const newSession = () => ({ day: 'Saturday', startTime: '08:00', endTime: '10:00', room: '' });
const sessionsFor = (perWeek, type) => Array.from({ length: perWeek[type] || 1 }, newSession);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// One group has several slots (one per weekly session) that share a capacity, so count each group once.
const capacityByGroup = (slots, type) => {
  const capacities = new Map();
  for (const slot of slots) {
    if (slot.type === type && !capacities.has(slot.groupNumber)) capacities.set(slot.groupNumber, Number(slot.capacity || 0));
  }
  return capacities;
};

// For every lecture group: its students (the lecture capacity) against the seats its tutorials and labs offer.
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
    lecture: 'bg-[#163B32] text-white',
    tutorial: 'bg-[#9EC898] text-[#051F20]',
    lab: 'bg-[#DAF1DE] text-[#163B32] border border-[#9EC898]',
  };
  return styles[type] || 'bg-gray-100 text-gray-700';
};

export default function ManageOfferingsPage() {
  const [offerings, setOfferings] = useState([]);
  const [terms, setTerms] = useState([]);
  const [courses, setCourses] = useState([]);
  const [instructors, setInstructors] = useState([]);
  const displayInstructor = (value) => instructorLabel(instructors.find((item) => item._id === getId(value)) || value);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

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
  const [groupMajor, setGroupMajor] = useState('');
  const [groupSemester, setGroupSemester] = useState('1');

  const [slotPanel, setSlotPanel] = useState(null);
  const [slotOfferingId, setSlotOfferingId] = useState(null);
  const [editingSlotId, setEditingSlotId] = useState(null);
  const [slotErrors, setSlotErrors] = useState({});
  const [slotError, setSlotError] = useState('');
  const [savingSlot, setSavingSlot] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicateForm, setDuplicateForm] = useState({ sourceTermId: '', targetTermId: '' });
  const [duplicateResult, setDuplicateResult] = useState(null);
  const [duplicateError, setDuplicateError] = useState('');
  const [duplicating, setDuplicating] = useState(false);

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [offeringRes, termRes, courseRes, instructorRes] = await Promise.all([
        axios.get(API),
        axios.get(TERMS_API),
        axios.get(COURSES_API),
        axios.get('/api/instructors'),
      ]);
      setOfferings(offeringRes.data || []);
      setTerms(termRes.data || []);
      setCourses(courseRes.data || []);
      setInstructors(instructorRes.data || []);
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
    setEditingOfferingId(null);
    setOfferingPanel({ ...EMPTY_OFFERING, term: termFilter === 'all' ? '' : termFilter });
    setOfferingErrors({});
    setOfferingError('');
    setInstructorInput('');
    setGroupMajor('');
    setGroupSemester('1');
  };

  const openEditOffering = (offering) => {
    setGroupMajor('');
    setGroupSemester('1');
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
    setOfferingPanel(null);
    setEditingOfferingId(null);
    setOfferingErrors({});
    setOfferingError('');
  };

  const selectedInstructorIds = [...(offeringPanel?.instructors || []), ...(instructorInput ? [instructorInput] : [])];
  const selectedMajors = [...new Set([...(offeringPanel?.eligibleGroups || []).map((group) => group.major), ...(groupMajor ? [groupMajor] : [])])];
  const availableMajors = MAJORS.filter((major) => selectedInstructorIds.every((id) =>
    instructors.find((instructor) => instructor._id === id)?.majors.includes(major)
  ));
  const availableInstructors = instructors.filter((instructor) =>
    !offeringPanel?.instructors.includes(instructor._id) && selectedMajors.every((major) => instructor.majors.includes(major))
  );

  const validateOffering = (form) => {
    const errors = {};
    if (!editingOfferingId && !form.course) errors.course = 'Choose a course.';
    if (!editingOfferingId && !form.term) errors.term = 'Choose an academic term.';
    if (!form.instructors.length) errors.instructors = 'Choose at least one instructor.';
    if (!form.eligibleGroups.length) errors.eligibleGroups = 'Add at least one eligible major/semester group.';
    if (form.instructors.some((id) => form.eligibleGroups.some((group) =>
      !instructors.find((instructor) => instructor._id === id)?.majors.includes(group.major)
    ))) errors.instructors = 'Each selected instructor must teach all selected majors. Remove incompatible instructors or major groups.';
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

  const addEligibleGroup = () => {
    const major = groupMajor.trim();
    const semester = Number(groupSemester);
    if (!availableMajors.includes(major) || !semester) return;
    const exists = offeringPanel.eligibleGroups.some(
      (g) => g.major.toLowerCase() === major.toLowerCase() && Number(g.semester) === semester
    );
    if (!exists) {
      setOfferingPanel((prev) => ({
        ...prev,
        eligibleGroups: [...prev.eligibleGroups, { major, semester }],
      }));
    }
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
      room: slot.room,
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
    if (rows.some((row) => !row.room.trim())) errors.room = 'Room is required.';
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
    // Adding sends every weekly session of the group at once; editing changes one slot.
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
    try {
      await axios.patch(`${API}/publish`, {
        offeringIds: [offering._id],
        isPublished: !offering.isPublished,
      });
      setToast(offering.isPublished ? 'Offering unpublished' : 'Offering published');
      refreshOfferings();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to change publication status.');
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
    if (!duplicateForm.sourceTermId || !duplicateForm.targetTermId) {
      setDuplicateError('Choose both a source and target term.');
      return;
    }
    setDuplicating(true);
    setDuplicateError('');
    setDuplicateResult(null);
    try {
      const res = await axios.post(`${API}/duplicate`, duplicateForm);
      setDuplicateResult(res.data);
      setToast('Offering duplication completed');
      refreshOfferings();
    } catch (err) {
      setDuplicateError(err.response?.data?.message || 'Duplication failed.');
    } finally {
      setDuplicating(false);
    }
  };

  const currentSlotOffering = offerings.find((o) => o._id === slotOfferingId);
  const currentInstructors = currentSlotOffering?.instructors || [];
  const btn = 'px-4 py-2 rounded-lg font-semibold transition';

  // The offering the slot form is working on, and the numbers its hints show.
  const panelOffering = offerings.find((offering) => offering._id === slotOfferingId);
  const panelPerWeek = perWeekOf(panelOffering?.course);
  const panelGroup = slotPanel && Number(slotPanel.groupNumber) >= 1 ? lectureGroupOf(slotPanel.groupNumber) : null;
  const panelSection = slotPanel && panelGroup
    ? sectionPlan(panelOffering?.slots || [], panelPerWeek).find((item) => item.group === panelGroup)?.sections.find((item) => item.type === slotPanel.type)
    : null;

  return (
    <div className="max-w-6xl mx-auto text-[#051F20]">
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

      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-[#163B32]">Course Offerings</h1>
          <p className="text-[#163B32]/80 mt-1 max-w-2xl">
            Build term-specific offerings, manage lecture/tutorial/lab groups, and control publication before schedules can use them.
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => {
              setDuplicateOpen(true);
              setDuplicateResult(null);
              setDuplicateError('');
            }}
            className={`${btn} border border-[#236347] text-[#236347] hover:bg-white`}
          >
            Duplicate term
          </button>
          <button
            onClick={openCreateOffering}
            className={`${btn} bg-[#163B32] text-white shadow-md hover:bg-[#236347]`}
          >
            + New offering
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-100 text-red-800 border border-red-300 p-3 mb-4 rounded-lg flex justify-between gap-3">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss" className="font-bold">×</button>
        </div>
      )}

      <div className="flex flex-wrap gap-3 items-center justify-between mb-5">
        <div className="flex flex-wrap gap-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by course code or name"
            className="w-full sm:w-72 px-4 py-2 rounded-full bg-white border border-[#9EC898] focus:outline-none focus:ring-2 focus:ring-[#236347]"
          />
          <select
            value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="px-4 py-2 rounded-full bg-white border border-[#9EC898] text-[#163B32] focus:outline-none focus:ring-2 focus:ring-[#236347]"
          >
            <option value="all">All terms</option>
            {terms.map((t) => (
              <option key={t._id} value={t._id}>{termLabel(t)}</option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
          {[
            ['all', 'All'],
            ['published', 'Published'],
            ['draft', 'Drafts'],
          ].map(([value, label]) => (
            <button
              key={value}
              onClick={() => setPublicationFilter(value)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition ${
                publicationFilter === value
                  ? 'bg-[#163B32] text-white border-[#163B32]'
                  : 'bg-white/60 text-[#163B32] border-[#9EC898] hover:bg-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {selectedTerm && (
        <div className="mb-4 rounded-xl border border-[#9EC898] bg-white/60 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-[#163B32]">Viewing {termLabel(selectedTerm)}</span>
          <span className="text-[#163B32]/70">{visible.length} offering{visible.length === 1 ? '' : 's'}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 bg-white/60 rounded-xl animate-pulse" />)}
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white/70 border border-dashed border-[#236347] rounded-xl p-12 text-center">
          <p className="text-xl font-semibold text-[#163B32]">No course offerings found</p>
          <p className="text-[#163B32]/80 mt-1 mb-5">
            {offerings.length ? 'Try another filter or create an offering for this term.' : 'Create the first course offering to start assigning slots.'}
          </p>
          <button onClick={openCreateOffering} className={`${btn} bg-[#236347] text-white hover:bg-[#163B32]`}>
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
                className="of-row bg-white rounded-xl border border-[#9EC898] shadow-sm overflow-hidden"
                style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <button
                      onClick={() => setExpanded(isOpen ? null : offering._id)}
                      className="text-left flex-1 min-w-[240px]"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h2 className="text-xl font-bold text-[#163B32]">{courseLabel(offering.course)}</h2>
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                          offering.isPublished
                            ? 'bg-[#236347] text-white'
                            : 'bg-[#DAF1DE] text-[#163B32] border border-[#9EC898]'
                        }`}>
                          {offering.isPublished ? 'Published' : 'Draft'}
                        </span>
                      </div>
                      <p className="text-sm text-[#163B32]/70">{termLabel(offering.term)}</p>
                    </button>

                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => togglePublication(offering)}
                        className={`${btn} text-sm ${
                          offering.isPublished
                            ? 'border border-[#236347] text-[#236347] hover:bg-[#DAF1DE]'
                            : 'bg-[#236347] text-white hover:bg-[#163B32]'
                        }`}
                      >
                        {offering.isPublished ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        onClick={() => openEditOffering(offering)}
                        className={`${btn} text-sm border border-[#236347] text-[#236347] hover:bg-[#236347] hover:text-white`}
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => setDeleteTarget({ kind: 'offering', offering })}
                        className={`${btn} text-sm border border-red-700 text-red-700 hover:bg-red-700 hover:text-white`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 text-sm">
                    <div className="rounded-lg bg-[#DAF1DE]/60 px-3 py-2">
                      <div className="text-xs text-[#163B32]/65">Instructors</div>
                      <div className="font-semibold">{offering.instructors?.length || 0}</div>
                    </div>
                    <div className="rounded-lg bg-[#DAF1DE]/60 px-3 py-2">
                      <div className="text-xs text-[#163B32]/65">Eligible groups</div>
                      <div className="font-semibold">{offering.eligibleGroups?.length || 0}</div>
                    </div>
                    <div className="rounded-lg bg-[#DAF1DE]/60 px-3 py-2">
                      <div className="text-xs text-[#163B32]/65">Slots</div>
                      <div className="font-semibold">{slots.length}</div>
                    </div>
                    <div className="rounded-lg bg-[#DAF1DE]/60 px-3 py-2">
                      <div className="text-xs text-[#163B32]/65">Assigned / capacity</div>
                      <div className="font-semibold">{assigned} / {totalCapacity}</div>
                    </div>
                  </div>
                </div>

                {isOpen && (
                  <div className="of-pop border-t border-[#DAF1DE] bg-[#DAF1DE]/25 p-5 space-y-5">
                    <div className="grid md:grid-cols-2 gap-5">
                      <section>
                        <h3 className="font-semibold text-[#163B32] mb-2">Assigned instructors</h3>
                        <div className="flex flex-wrap gap-2">
                          {(offering.instructors || []).length ? offering.instructors.map((ins) => (
                            <span key={getId(ins)} className="px-3 py-1 rounded-full bg-white border border-[#9EC898] text-sm text-[#163B32]">
                              {displayInstructor(ins)}
                            </span>
                          )) : <span className="text-sm text-[#163B32]/60">None</span>}
                        </div>
                      </section>

                      <section>
                        <h3 className="font-semibold text-[#163B32] mb-2">Eligible groups</h3>
                        <div className="flex flex-wrap gap-2">
                          {(offering.eligibleGroups || []).length ? offering.eligibleGroups.map((g, idx) => (
                            <span key={`${g.major}-${g.semester}-${idx}`} className="px-3 py-1 rounded-full bg-white border border-[#9EC898] text-sm text-[#163B32]">
                              {g.major} · Semester {g.semester}
                            </span>
                          )) : <span className="text-sm text-[#163B32]/60">None</span>}
                        </div>
                      </section>
                    </div>

                    <section>
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div>
                          <h3 className="font-semibold text-[#163B32]">Lecture, tutorial & lab groups</h3>
                          <p className="text-xs text-[#163B32]/65">
                            {hasWeeklyHours(perWeekOf(offering.course))
                              ? `Each group attends ${typesFor(perWeekOf(offering.course)).map((type) => plural(perWeekOf(offering.course)[type], type)).join(', ')} per week. `
                              : ''}
                            Remaining capacity drops as students are assigned to schedule groups.
                          </p>
                        </div>
                        <button
                          onClick={() => openCreateSlot(offering)}
                          className={`${btn} bg-[#163B32] text-white hover:bg-[#236347] text-sm`}
                        >
                          + Add group
                        </button>
                      </div>

                      {sectionPlan(slots, perWeekOf(offering.course)).filter((plan) => plan.sections.length > 0).map((plan) => (
                        <div key={plan.group} className="mb-3 rounded-xl border border-[#9EC898] bg-white p-4 text-sm text-[#163B32]">
                          <p className="font-semibold">Lecture group {plan.group}: {plural(plan.students, 'student')}</p>
                          <ul className="mt-1 space-y-1">
                            {plan.sections.map((section) => (
                              <li key={section.type}>
                                {section.type[0].toUpperCase() + section.type.slice(1)}s: {section.recommended} recommended ({STUDENTS_PER_SECTION} students each), {section.created} created seating {section.seats}.{' '}
                                {section.left > 0
                                  ? <strong>{plural(section.left, 'student')} still unseated: add {plural(section.toAdd, 'more group')}.</strong>
                                  : <span className="text-[#236347] font-semibold">Every student has a seat.</span>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}

                      {slots.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[#9EC898] bg-white/60 p-6 text-center text-sm text-[#163B32]/70">
                          No slots yet. Add at least one before publishing this offering.
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-[#9EC898] bg-white">
                          <table className="w-full text-sm text-left">
                            <thead className="bg-[#163B32] text-white">
                              <tr>
                                {['Type', 'Group', 'Day', 'Time', 'Room', 'Instructor', 'Capacity', 'Remaining', ''].map((h) => (
                                  <th key={h} className="px-3 py-3 font-semibold whitespace-nowrap">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {slots.map((slot) => (
                                <tr key={slot._id} className="border-t border-[#DAF1DE] hover:bg-[#DAF1DE]/35">
                                  <td className="px-3 py-3">
                                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${badgeForType(slot.type)}`}>
                                      {slot.type}
                                    </span>
                                  </td>
                                  <td className="px-3 py-3 font-semibold">{slot.groupNumber}</td>
                                  <td className="px-3 py-3">{slot.day}</td>
                                  <td className="px-3 py-3 whitespace-nowrap">{slot.startTime} – {slot.endTime}</td>
                                  <td className="px-3 py-3">{slot.room}</td>
                                  <td className="px-3 py-3">{displayInstructor(slot.instructor)}</td>
                                  <td className="px-3 py-3">{slot.capacity}</td>
                                  <td className="px-3 py-3 font-semibold text-[#236347]">
                                    {slot.remainingCapacity ?? Number(slot.capacity || 0) - Number(slot.assignedCount || 0)}
                                  </td>
                                  <td className="px-3 py-3 text-right whitespace-nowrap">
                                    <button
                                      onClick={() => openEditSlot(offering, slot)}
                                      className="px-3 py-1 rounded-lg border border-[#236347] text-[#236347] font-semibold hover:bg-[#236347] hover:text-white transition mr-2"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => setDeleteTarget({ kind: 'slot', offeringId: offering._id, slot })}
                                      className="px-3 py-1 rounded-lg border border-red-700 text-red-700 font-semibold hover:bg-red-700 hover:text-white transition"
                                    >
                                      Delete
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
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

      {offeringPanel && (
        <Overlay onClose={closeOfferingPanel} label={editingOfferingId ? 'Edit course offering' : 'New course offering'} side>
          <form onSubmit={submitOffering} noValidate className="of-slide relative w-full max-w-xl h-full bg-[#DAF1DE] shadow-2xl flex flex-col">
            <div className="bg-[#163B32] text-white px-6 py-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{editingOfferingId ? 'Edit course offering' : 'New course offering'}</h2>
                <p className="text-sm text-[#9EC898]">Req {editingOfferingId ? '25' : '22'}</p>
              </div>
              <button type="button" onClick={closeOfferingPanel} className="text-2xl text-[#9EC898] hover:text-white" aria-label="Close">×</button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {offeringError && <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">{offeringError}</div>}

              {!editingOfferingId && (
                <section className="grid md:grid-cols-2 gap-3">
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
                <h3 className="font-semibold text-[#163B32] mb-2">Instructors</h3>
                <Field
                  label="Select instructor"
                  error={offeringErrors.instructors}
                  hint="Only instructors who teach the selected majors are shown. Choose an instructor, then click Add."
                >
                  <div className="flex gap-2">
                    <select value={instructorInput} onChange={(event) => setInstructorInput(event.target.value)} className={inputCls(offeringErrors.instructors)} aria-label="Select instructor">
                      <option value="">Choose an instructor</option>
                      {availableInstructors.map((instructor) => <option key={instructor._id} value={instructor._id}>{instructor.fullName} ({instructor.majors.join(' / ')})</option>)}
                    </select>
                    <button type="button" onClick={addInstructor} className="px-4 rounded-lg bg-[#236347] text-white font-semibold hover:bg-[#163B32] transition">
                      Add
                    </button>
                  </div>
                </Field>

                <div className="flex flex-wrap gap-2 mt-3">
                  {offeringPanel.instructors.map((id) => (
                    <span key={id} className="of-pop inline-flex items-center gap-2 pl-3 pr-2 py-1 rounded-full bg-white border border-[#9EC898] text-xs text-[#163B32] max-w-full">
                      <span className="truncate max-w-[280px]">{displayInstructor(id)}</span>
                      <button
                        type="button"
                        onClick={() => setOfferingPanel((prev) => ({ ...prev, instructors: prev.instructors.filter((x) => x !== id) }))}
                        className="text-lg leading-none hover:text-red-700"
                        aria-label="Remove instructor"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="font-semibold text-[#163B32] mb-2">Eligible major / semester groups</h3>
                <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                  <Field label="Major">
                    <select value={groupMajor} onChange={(e) => setGroupMajor(e.target.value)} className={inputCls()} aria-label="Eligible major"><option value="">Choose a major</option>{availableMajors.map((major) => <option key={major} value={major}>{major}</option>)}</select>
                  </Field>
                  <Field label="Semester">
                    <select value={groupSemester} onChange={(e) => setGroupSemester(e.target.value)} className={inputCls()}>
                      {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
                    </select>
                  </Field>
                  <button type="button" onClick={addEligibleGroup} className="h-[42px] px-4 rounded-lg bg-[#236347] text-white font-semibold hover:bg-[#163B32] transition">
                    Add
                  </button>
                </div>
                {offeringErrors.eligibleGroups && <p className="text-xs text-red-700 mt-1">{offeringErrors.eligibleGroups}</p>}

                <div className="flex flex-wrap gap-2 mt-3">
                  {offeringPanel.eligibleGroups.map((g, idx) => (
                    <span key={`${g.major}-${g.semester}-${idx}`} className="of-pop inline-flex items-center gap-2 pl-3 pr-2 py-1 rounded-full bg-white border border-[#9EC898] text-sm text-[#163B32]">
                      {g.major} · Semester {g.semester}
                      <button
                        type="button"
                        onClick={() => setOfferingPanel((prev) => ({
                          ...prev,
                          eligibleGroups: prev.eligibleGroups.filter((_, i) => i !== idx),
                        }))}
                        className="text-lg leading-none hover:text-red-700"
                        aria-label="Remove eligible group"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </section>

              {!editingOfferingId && (
                <div className="rounded-xl border border-[#9EC898] bg-white p-4 text-sm text-[#163B32]">
                  <strong>Draft first:</strong> the offering will be created unpublished. Add its slots, review conflicts and capacities, then publish it from the offerings list.
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#9EC898] flex gap-3">
              <button type="button" onClick={closeOfferingPanel} className={`${btn} border border-[#236347] text-[#236347] hover:bg-white`}>Cancel</button>
              <button type="submit" disabled={savingOffering} className={`${btn} flex-1 bg-[#163B32] text-white hover:bg-[#236347] disabled:opacity-60`}>
                {savingOffering ? 'Saving…' : editingOfferingId ? 'Update offering' : 'Create offering'}
              </button>
            </div>
          </form>
        </Overlay>
      )}

      {slotPanel && (
        <Overlay onClose={closeSlotPanel} label={editingSlotId ? 'Edit slot' : 'Add slot'} side>
          <form onSubmit={submitSlot} noValidate className="of-slide relative w-full max-w-lg h-full bg-[#DAF1DE] shadow-2xl flex flex-col">
            <div className="bg-[#163B32] text-white px-6 py-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{editingSlotId ? 'Edit slot' : 'Add lecture, tutorial or lab group'}</h2>
                <p className="text-sm text-[#9EC898]">Req {editingSlotId ? '25' : '22'}</p>
              </div>
              <button type="button" onClick={closeSlotPanel} className="text-2xl text-[#9EC898] hover:text-white" aria-label="Close">×</button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              {slotError && <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">{slotError}</div>}

              <div className="grid grid-cols-2 gap-3">
                <Field label="Type">
                  <select
                    value={slotPanel.type}
                    disabled={Boolean(editingSlotId)}
                    onChange={(e) => setSlotPanel({ ...slotPanel, type: e.target.value, sessions: sessionsFor(panelPerWeek, e.target.value) })}
                    className={`${inputCls()} disabled:bg-[#DAF1DE] disabled:text-[#163B32]/60`}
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
                    className={`${inputCls(slotErrors.groupNumber)} disabled:bg-[#DAF1DE] disabled:text-[#163B32]/60`}
                  />
                </Field>
              </div>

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
                    <input value={slotPanel.room} onChange={(e) => setSlotPanel({ ...slotPanel, room: e.target.value })} placeholder="C7.201" className={inputCls(slotErrors.room)} />
                  </Field>
                </>
              ) : (
                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium text-[#163B32]">
                    {hasWeeklyHours(panelPerWeek)
                      ? `Weekly times: this course has ${plural(panelPerWeek[slotPanel.type], slotPanel.type)} per week, so choose ${plural(slotPanel.sessions.length, 'time')}`
                      : 'Weekly time'}
                  </legend>
                  {slotPanel.sessions.map((row, index) => {
                    const setRow = (changes) => setSlotPanel({ ...slotPanel, sessions: slotPanel.sessions.map((item, i) => (i === index ? { ...item, ...changes } : item)) });
                    return (
                      <div key={index} className="rounded-xl border border-[#9EC898] bg-white p-3 space-y-3">
                        {slotPanel.sessions.length > 1 && <p className="text-xs font-semibold text-[#163B32]/70">Session {index + 1} of {slotPanel.sessions.length}</p>}
                        <div className="grid grid-cols-2 gap-3">
                          <Field label="Day">
                            <select value={row.day} onChange={(e) => setRow({ day: e.target.value })} className={inputCls()}>
                              {DAYS.map((day) => <option key={day}>{day}</option>)}
                            </select>
                          </Field>
                          <Field label="Room" error={!row.room.trim() ? slotErrors.room : undefined}>
                            <input value={row.room} onChange={(e) => setRow({ room: e.target.value })} placeholder="C7.201" className={inputCls(!row.room.trim() && slotErrors.room)} />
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

              <Field label="Maximum capacity" error={slotErrors.capacity} hint={slotPanel.type === 'lecture' ? 'For a lecture this is the number of students in the group.' : undefined}>
                <input type="number" min="1" value={slotPanel.capacity} onChange={(e) => setSlotPanel({ ...slotPanel, capacity: e.target.value })} className={inputCls(slotErrors.capacity)} />
              </Field>

              {!editingSlotId && slotPanel.type !== 'lecture' && (
                <div className="rounded-xl border border-[#9EC898] bg-white p-4 text-sm text-[#163B32]" role="status">
                  {panelSection
                    ? <>Lecture group {panelGroup} has <strong>{plural(panelSection.students, 'student')}</strong>. Its {slotPanel.type} groups seat {panelSection.seats} so far, leaving {plural(panelSection.left, 'student')}: <strong>{plural(panelSection.toAdd, `more ${slotPanel.type} group`)}</strong> recommended ({panelSection.recommended} in total at {STUDENTS_PER_SECTION} students each).</>
                    : <>{slotPanel.type[0].toUpperCase() + slotPanel.type.slice(1)} {slotPanel.groupNumber || '…'} belongs to lecture group {panelGroup || '…'}, which has no lecture yet. Add that lecture first to see how many {slotPanel.type} groups it needs.</>}
                </div>
              )}

              <Field label="Instructor" hint="Optional. It must be one of this offering's assigned instructors.">
                <select value={slotPanel.instructor} onChange={(e) => setSlotPanel({ ...slotPanel, instructor: e.target.value })} className={inputCls()}>
                  <option value="">No instructor assigned</option>
                  {currentInstructors.map((ins) => (
                    <option key={getId(ins)} value={getId(ins)}>{displayInstructor(ins)}</option>
                  ))}
                </select>
              </Field>

              <div className="rounded-xl border border-[#9EC898] bg-white p-4 text-sm text-[#163B32]">
                The server will reject room or instructor clashes. When editing, it also prevents reducing capacity below the current assigned-student count.
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#9EC898] flex gap-3">
              <button type="button" onClick={closeSlotPanel} className={`${btn} border border-[#236347] text-[#236347] hover:bg-white`}>Cancel</button>
              <button type="submit" disabled={savingSlot} className={`${btn} flex-1 bg-[#163B32] text-white hover:bg-[#236347] disabled:opacity-60`}>
                {savingSlot ? 'Saving…' : editingSlotId ? 'Update slot' : 'Add group'}
              </button>
            </div>
          </form>
        </Overlay>
      )}

      {deleteTarget && (
        <Overlay onClose={() => setDeleteTarget(null)} label="Confirm delete">
          <div className="of-pop relative bg-white rounded-2xl shadow-2xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-[#163B32]">
              {deleteTarget.kind === 'slot' ? 'Delete this slot?' : 'Delete this course offering?'}
            </h2>
            <p className="text-[#163B32]/80 mt-2">
              {deleteTarget.kind === 'slot'
                ? 'The slot can only be deleted when no students are assigned to it.'
                : 'The offering and all its slots will be removed. The server blocks deletion if students are assigned.'}
            </p>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setDeleteTarget(null)} className={`${btn} border border-[#236347] text-[#236347] hover:bg-[#DAF1DE]`}>Cancel</button>
              <button onClick={confirmDelete} className={`${btn} bg-red-700 text-white hover:bg-red-800`}>Delete</button>
            </div>
          </div>
        </Overlay>
      )}

      {duplicateOpen && (
        <Overlay onClose={() => !duplicating && setDuplicateOpen(false)} label="Duplicate course offerings">
          <form onSubmit={runDuplicate} className="of-pop relative bg-[#DAF1DE] rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-[#163B32] text-white px-6 py-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">Duplicate course offerings</h2>
                <p className="text-sm text-[#9EC898]">Req 24</p>
              </div>
              <button type="button" onClick={() => setDuplicateOpen(false)} className="text-2xl text-[#9EC898] hover:text-white" aria-label="Close">×</button>
            </div>

            <div className="px-6 py-5 space-y-4">
              {duplicateError && <div className="bg-red-100 text-red-800 border border-red-300 p-3 rounded-lg text-sm">{duplicateError}</div>}

              <Field label="Source term">
                <select
                  value={duplicateForm.sourceTermId}
                  onChange={(e) => setDuplicateForm({ ...duplicateForm, sourceTermId: e.target.value })}
                  className={inputCls()}
                >
                  <option value="">Choose source…</option>
                  {terms.map((t) => <option key={t._id} value={t._id}>{termLabel(t)}</option>)}
                </select>
              </Field>

              <Field label="Target term">
                <select
                  value={duplicateForm.targetTermId}
                  onChange={(e) => setDuplicateForm({ ...duplicateForm, targetTermId: e.target.value })}
                  className={inputCls()}
                >
                  <option value="">Choose target…</option>
                  {terms.map((t) => <option key={t._id} value={t._id}>{termLabel(t)}</option>)}
                </select>
              </Field>

              <div className="rounded-xl border border-[#9EC898] bg-white p-4 text-sm text-[#163B32]">
                Copies are created as unpublished drafts. Assigned students/counts are reset, existing target offerings are skipped, and room/instructor conflicts are reported.
              </div>

              {duplicateResult && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3 text-center">
                    {[
                      ['Copied', duplicateResult.copiedCount ?? 0],
                      ['Skipped', duplicateResult.skippedCount ?? 0],
                      ['Conflicts', duplicateResult.conflictCount ?? 0],
                    ].map(([label, value]) => (
                      <div key={label} className="bg-white rounded-xl border border-[#9EC898] py-3">
                        <div className="text-2xl font-bold text-[#163B32]">{value}</div>
                        <div className="text-xs text-[#163B32]/70">{label}</div>
                      </div>
                    ))}
                  </div>

                  {(duplicateResult.conflicts || []).length > 0 && (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-sm text-amber-900 max-h-36 overflow-y-auto">
                      <p className="font-semibold mb-1">Conflicts to review</p>
                      {duplicateResult.conflicts.map((c, i) => (
                        <p key={i}>{c.course} · {c.type} {c.groupNumber}: {c.conflict}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#9EC898] flex gap-3">
              <button type="button" onClick={() => setDuplicateOpen(false)} className={`${btn} border border-[#236347] text-[#236347] hover:bg-white`}>Close</button>
              <button type="submit" disabled={duplicating} className={`${btn} flex-1 bg-[#163B32] text-white hover:bg-[#236347] disabled:opacity-60`}>
                {duplicating ? 'Duplicating…' : 'Duplicate offerings'}
              </button>
            </div>
          </form>
        </Overlay>
      )}

      {toast && (
        <div className="of-pop fixed bottom-6 right-6 z-[60] bg-[#051F20] text-[#DAF1DE] px-5 py-3 rounded-lg shadow-xl border border-[#236347]" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
