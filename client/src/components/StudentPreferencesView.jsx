import { useEffect, useState } from "react";
import { getStudentPreferences } from "../api/preferences";
import "./StudentPreferencesView.css";

const PRIORITY_LABELS = {
  preferredDays: "Preferred days",
  avoidedDays: "Avoided days",
  preferredTimeRanges: "Preferred time ranges",
  avoidedTimeRanges: "Avoided time ranges",
  preferredGroups: "Preferred groups",
  daysOff: "Days off",
};
const PRIORITY_KEYS = Object.keys(PRIORITY_LABELS);

// The values of one category as a list of short strings.
function valuesFor(key, preferences) {
  const value = preferences[key] || [];
  if (key === "preferredTimeRanges" || key === "avoidedTimeRanges") {
    return value.map((range) => `${range.from} – ${range.to}`);
  }
  return value;
}

function formatDate(value) {
  if (!value) return "unknown";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function describeError(err) {
  if (!err.response) {
    return "Could not reach the server. Check that it is running and try again.";
  }
  return err.response.data?.message || "Something went wrong. Please try again.";
}

export default function StudentPreferencesView({ studentId }) {
  // The answer is stored together with the student it belongs to, so the
  // component knows it is still loading whenever studentId has changed.
  const [result, setResult] = useState({
    studentId: null,
    preferences: null,
    error: null,
  });

  useEffect(() => {
    let ignore = false;

    getStudentPreferences(studentId)
      .then((data) => {
        if (!ignore) {
          setResult({ studentId, preferences: data.preferences, error: null });
        }
      })
      .catch((err) => {
        if (!ignore) {
          setResult({ studentId, preferences: null, error: describeError(err) });
        }
      });

    // If the id changes or the component closes, ignore the late answer.
    return () => {
      ignore = true;
    };
  }, [studentId]);

  if (result.studentId !== studentId) {
    return (
      <section className="spv">
        <p className="spv-muted" role="status">Loading preferences…</p>
      </section>
    );
  }

  if (result.error) {
    return (
      <section className="spv">
        <div className="spv-error" role="alert">
          <p>{result.error}</p>
        </div>
      </section>
    );
  }

  const { preferences } = result;

  if (!preferences) {
    return (
      <section className="spv">
        <p className="spv-empty">No preferences submitted</p>
      </section>
    );
  }

  // Use the student's own priority order, then any category they left out.
  const savedOrder = (preferences.priorityOrder || []).filter((key) =>
    PRIORITY_KEYS.includes(key)
  );
  const order = [
    ...new Set(savedOrder),
    ...PRIORITY_KEYS.filter((key) => !savedOrder.includes(key)),
  ];

  return (
    <section className="spv">
      <h2>Student scheduling preferences</h2>
      <p className="spv-updated">Last updated: {formatDate(preferences.updatedAt)}</p>
      <p className="spv-notice">
        These preferences are requests. Try to satisfy them when feasible, while
        still following all academic and scheduling rules.
      </p>

      <div className="spv-card">
        <h3>Priority order</h3>
        {savedOrder.length === 0 ? (
          <p className="spv-muted">The student did not set a priority order.</p>
        ) : (
          <ol className="spv-priority">
            {savedOrder.map((key) => (
              <li key={key}>{PRIORITY_LABELS[key]}</li>
            ))}
          </ol>
        )}
      </div>

      {order.map((key) => {
        const values = valuesFor(key, preferences);
        return (
          <div key={key} className="spv-card">
            <h3>{PRIORITY_LABELS[key]}</h3>
            {values.length === 0 ? (
              <p className="spv-muted">None</p>
            ) : (
              <ul className="spv-pills">
                {values.map((value, i) => (
                  <li key={i}>{value}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      <div className="spv-card">
        <h3>Note</h3>
        {preferences.note ? (
          <p className="spv-note">{preferences.note}</p>
        ) : (
          <p className="spv-muted">None</p>
        )}
      </div>
    </section>
  );
}
