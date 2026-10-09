import { useEffect, useState } from "react";
import { getMyPreferences, saveMyPreferences } from "../api/preferences";
import "./SchedulingPreferences.css";

const WEEKDAYS = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
];

const PRIORITY_LABELS = {
  preferredDays: "Preferred days",
  avoidedDays: "Avoided days",
  preferredTimeRanges: "Preferred time ranges",
  avoidedTimeRanges: "Avoided time ranges",
  preferredGroups: "Preferred groups",
  daysOff: "Days off",
};
const PRIORITY_KEYS = Object.keys(PRIORITY_LABELS);

const NOTE_MAX = 500;

function emptyForm() {
  return {
    preferredDays: [],
    avoidedDays: [],
    daysOff: [],
    preferredTimeRanges: [],
    avoidedTimeRanges: [],
    groupsText: "",
    note: "",
    priorityOrder: [...PRIORITY_KEYS],
  };
}

// Turns what the server saved into the shape the form works with.
function formFromServer(saved) {
  if (!saved) return emptyForm();

  // Keep the saved order, then add any category that is missing so the list
  // always shows all six.
  const savedOrder = (saved.priorityOrder || []).filter((key) =>
    PRIORITY_KEYS.includes(key)
  );
  const priorityOrder = [
    ...new Set(savedOrder),
    ...PRIORITY_KEYS.filter((key) => !savedOrder.includes(key)),
  ];

  const toRanges = (ranges) =>
    (ranges || []).map(({ from, to }) => ({ from, to }));

  return {
    preferredDays: saved.preferredDays || [],
    avoidedDays: saved.avoidedDays || [],
    daysOff: saved.daysOff || [],
    preferredTimeRanges: toRanges(saved.preferredTimeRanges),
    avoidedTimeRanges: toRanges(saved.avoidedTimeRanges),
    groupsText: (saved.preferredGroups || []).join(", "),
    note: saved.note || "",
    priorityOrder,
  };
}

// Always sends every field, with [] for empty lists, so cleared fields are
// really cleared on the server.
function formToPayload(form) {
  return {
    preferredDays: form.preferredDays,
    avoidedDays: form.avoidedDays,
    daysOff: form.daysOff,
    preferredTimeRanges: form.preferredTimeRanges,
    avoidedTimeRanges: form.avoidedTimeRanges,
    preferredGroups: form.groupsText
      .split(",")
      .map((group) => group.trim())
      .filter(Boolean),
    note: form.note,
    priorityOrder: form.priorityOrder,
  };
}

// "HH:MM" strings compare correctly as plain text.
function rangeProblem({ from, to }) {
  if (!from || !to) {
    return { text: "Enter both a start and an end time.", isError: false };
  }
  if (from >= to) {
    return { text: "The start time must be earlier than the end time.", isError: true };
  }
  return null;
}

function describeError(err) {
  if (!err.response) {
    return {
      headline: "Could not reach the server. Check that it is running and try again.",
      details: [],
    };
  }
  const data = err.response.data || {};
  return {
    headline: data.message || "Something went wrong. Please try again.",
    details: Array.isArray(data.errors) ? data.errors : [],
  };
}

function DaySection({ legend, hint, selected, blockedDays = [], onToggle }) {
  return (
    <fieldset className="prefs-card">
      <legend>{legend}</legend>
      {hint && <p className="prefs-hint">{hint}</p>}
      <div className="day-grid">
        {WEEKDAYS.map((day) => {
          const blocked = blockedDays.includes(day);
          return (
            <label
              key={day}
              className={`chip${blocked ? " is-disabled" : ""}`}
              title={blocked ? "Already chosen in the other list" : undefined}
            >
              <input
                type="checkbox"
                checked={selected.includes(day)}
                disabled={blocked}
                onChange={() => onToggle(day)}
              />
              <span>{day}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function TimeRangeSection({ legend, ranges, onAdd, onRemove, onChange }) {
  return (
    <fieldset className="prefs-card">
      <legend>{legend}</legend>
      {ranges.length === 0 && (
        <p className="prefs-hint">No time ranges added yet.</p>
      )}
      {ranges.map((range, index) => {
        const problem = rangeProblem(range);
        return (
          <div key={index} className="range-item">
            <div className="range-row">
              <label>
                <span>From</span>
                <input
                  type="time"
                  value={range.from}
                  onChange={(e) => onChange(index, "from", e.target.value)}
                />
              </label>
              <label>
                <span>To</span>
                <input
                  type="time"
                  value={range.to}
                  onChange={(e) => onChange(index, "to", e.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onRemove(index)}
              >
                Remove
              </button>
            </div>
            {problem && (
              <p className={problem.isError ? "prefs-error-text" : "prefs-hint"}>
                {problem.text}
              </p>
            )}
          </div>
        );
      })}
      <button type="button" className="btn btn-secondary" onClick={onAdd}>
        + Add range
      </button>
    </fieldset>
  );
}

export default function SchedulingPreferences() {
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);

  // Fetch the saved preferences when the page opens (and again on "Try again").
  useEffect(() => {
    let ignore = false;

    getMyPreferences()
      .then((data) => {
        if (!ignore) setForm(formFromServer(data.preferences));
      })
      .catch((err) => {
        if (!ignore) setLoadError(describeError(err));
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    // If the page closes or the effect re-runs, ignore the late answer.
    return () => {
      ignore = true;
    };
  }, [reloadCount]);

  function toggleDay(field, day) {
    setForm((current) => {
      const next = current[field].includes(day)
        ? current[field].filter((d) => d !== day)
        : [...current[field], day];
      next.sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));
      return { ...current, [field]: next };
    });
  }

  function addRange(field) {
    setForm((current) => ({
      ...current,
      [field]: [...current[field], { from: "", to: "" }],
    }));
  }

  function removeRange(field, index) {
    setForm((current) => ({
      ...current,
      [field]: current[field].filter((_, i) => i !== index),
    }));
  }

  function changeRange(field, index, key, value) {
    setForm((current) => ({
      ...current,
      [field]: current[field].map((range, i) =>
        i === index ? { ...range, [key]: value } : range
      ),
    }));
  }

  // Swaps an item with its neighbour (delta is -1 for up, +1 for down).
  function movePriority(index, delta) {
    setForm((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.priorityOrder.length) return current;
      const next = [...current.priorityOrder];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, priorityOrder: next };
    });
  }

  const hasRangeProblem = [
    ...form.preferredTimeRanges,
    ...form.avoidedTimeRanges,
  ].some((range) => rangeProblem(range));

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const data = await saveMyPreferences(formToPayload(form));
      setForm(formFromServer(data.preferences));
      setStatus({ type: "success", headline: "Preferences saved", details: [] });
    } catch (err) {
      setStatus({ type: "error", ...describeError(err) });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="prefs">
        <p className="prefs-hint" role="status">Loading your preferences…</p>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="prefs">
        <div className="prefs-message is-error" role="alert">
          <p>{loadError.headline}</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setLoading(true);
            setLoadError(null);
            setReloadCount((count) => count + 1);
          }}
        >
          Try again
        </button>
      </main>
    );
  }

  return (
    <main className="prefs">
      <h1>Scheduling preferences</h1>
      <p className="prefs-notice">
        Your preferences are requests, not guarantees. They help your advisor
        build your schedule, but they may not all be possible.
      </p>

      <form onSubmit={handleSubmit}>
        <DaySection
          legend="Preferred days"
          selected={form.preferredDays}
          blockedDays={form.avoidedDays}
          onToggle={(day) => toggleDay("preferredDays", day)}
        />
        <DaySection
          legend="Avoided days"
          selected={form.avoidedDays}
          blockedDays={form.preferredDays}
          onToggle={(day) => toggleDay("avoidedDays", day)}
        />
        <DaySection
          legend="Days off"
          selected={form.daysOff}
          onToggle={(day) => toggleDay("daysOff", day)}
        />

        <TimeRangeSection
          legend="Preferred time ranges"
          ranges={form.preferredTimeRanges}
          onAdd={() => addRange("preferredTimeRanges")}
          onRemove={(i) => removeRange("preferredTimeRanges", i)}
          onChange={(i, key, value) => changeRange("preferredTimeRanges", i, key, value)}
        />
        <TimeRangeSection
          legend="Avoided time ranges"
          ranges={form.avoidedTimeRanges}
          onAdd={() => addRange("avoidedTimeRanges")}
          onRemove={(i) => removeRange("avoidedTimeRanges", i)}
          onChange={(i, key, value) => changeRange("avoidedTimeRanges", i, key, value)}
        />

        <fieldset className="prefs-card">
          <legend>Preferred groups</legend>
          <label htmlFor="groups" className="prefs-hint">
            Separate groups with commas, for example: G1, G4, T12
          </label>
          <input
            id="groups"
            type="text"
            className="text-input"
            value={form.groupsText}
            onChange={(e) => setForm({ ...form, groupsText: e.target.value })}
          />
        </fieldset>

        <fieldset className="prefs-card">
          <legend>Note</legend>
          <label htmlFor="note" className="prefs-hint">
            Anything else your advisor should know (optional)
          </label>
          <textarea
            id="note"
            className="text-input"
            rows={4}
            maxLength={NOTE_MAX}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
          <p className="char-count">
            {form.note.length} / {NOTE_MAX}
          </p>
        </fieldset>

        <fieldset className="prefs-card">
          <legend>Priority order</legend>
          <p className="prefs-hint">
            Put what matters most to you at the top.
          </p>
          <ol className="priority-list">
            {form.priorityOrder.map((key, index) => (
              <li key={key}>
                <span className="priority-number">{index + 1}</span>
                <span className="priority-label">{PRIORITY_LABELS[key]}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  aria-label={`Move ${PRIORITY_LABELS[key]} up`}
                  disabled={index === 0}
                  onClick={() => movePriority(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  aria-label={`Move ${PRIORITY_LABELS[key]} down`}
                  disabled={index === form.priorityOrder.length - 1}
                  onClick={() => movePriority(index, 1)}
                >
                  ↓
                </button>
              </li>
            ))}
          </ol>
        </fieldset>

        {status && (
          <div
            className={`prefs-message ${status.type === "success" ? "is-success" : "is-error"}`}
            role={status.type === "success" ? "status" : "alert"}
          >
            <p>{status.headline}</p>
            {status.details.length > 0 && (
              <ul>
                {status.details.map((detail, i) => (
                  <li key={i}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="prefs-actions">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || hasRangeProblem}
          >
            {saving ? "Saving…" : "Save preferences"}
          </button>
        </div>
      </form>
    </main>
  );
}
