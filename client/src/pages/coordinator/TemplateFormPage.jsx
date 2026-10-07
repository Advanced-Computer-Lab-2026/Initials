import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/apiClient";
import PageHeader from "../../components/PageHeader";
import { useToast } from "../../components/Toast";

const EMPTY = {
  term: "",
  major: "CS",
  semester: 3,
  studyGroup: "",
  slots: [],
};

const inputBase =
  "rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

export default function TemplateFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [form, setForm] = useState(EMPTY);
  const [terms, setTerms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get("/api/terms")
      .then((res) => setTerms(res.terms || []))
      .catch(() => toast.error("Could not load terms"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isEdit) {
      setLoading(false);
      return;
    }
    api
      .get(`/api/schedule-templates/${id}`)
      .then((res) => {
        const t = res.template;
        setForm({
          term: t.term?._id || t.term,
          major: t.major,
          semester: t.semester,
          studyGroup: t.studyGroup,
          slots: (t.slots || []).map((s) => s._id || s),
        });
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEdit]);

  useEffect(() => {
    if (!form.term) {
      setOfferings([]);
      return;
    }
    api
      .get(`/api/course-offerings?termId=${form.term}`)
      .then((res) => setOfferings(res.offerings || []))
      .catch(() => toast.error("Could not load course offerings"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.term]);

  function toggleSlot(slotId) {
    setForm((f) => {
      const has = f.slots.includes(slotId);
      return {
        ...f,
        slots: has
          ? f.slots.filter((s) => s !== slotId)
          : [...f.slots, slotId],
      };
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`/api/schedule-templates/${id}`, form);
        toast.success("Template updated");
      } else {
        await api.post("/api/schedule-templates", form);
        toast.success("Template created");
      }
      navigate("/coordinator/templates");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg bg-white p-8 text-center text-gray-500 shadow-sm">
        Loading…
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={isEdit ? "Edit Template" : "Create Template"}
        subtitle={
          isEdit
            ? "Update a draft template. Published templates must be unpublished first."
            : "Build a new standard schedule template for a study group."
        }
      />

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-2 gap-6 rounded-lg bg-white p-6 shadow-sm"
      >
        <label className="flex flex-col gap-2 text-sm text-gray-700">
          <span>Term</span>
          <select
            required
            value={form.term}
            onChange={(e) =>
              setForm({ ...form, term: e.target.value, slots: [] })
            }
            className={inputBase}
          >
            <option value="">Select a term…</option>
            {terms.map((t) => (
              <option key={t._id} value={t._id}>
                {t.season} {t.academicYear}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-2 text-sm text-gray-700">
          <span>Major</span>
          <select
            value={form.major}
            onChange={(e) => setForm({ ...form, major: e.target.value })}
            className={inputBase}
          >
            <option value="CS">CS</option>
            <option value="DMET">DMET</option>
          </select>
        </label>

        <label className="flex flex-col gap-2 text-sm text-gray-700">
          <span>Semester</span>
          <input
            type="number"
            min="1"
            required
            value={form.semester}
            onChange={(e) =>
              setForm({ ...form, semester: Number(e.target.value) })
            }
            className={inputBase}
          />
        </label>

        <label className="flex flex-col gap-2 text-sm text-gray-700">
          <span>Study Group</span>
          <input
            type="text"
            required
            placeholder="e.g. 1"
            value={form.studyGroup}
            onChange={(e) =>
              setForm({ ...form, studyGroup: e.target.value })
            }
            className={inputBase}
          />
        </label>

        <div className="col-span-2 flex flex-col gap-2">
          <span className="text-sm font-medium text-gray-700">
            Slots ({form.slots.length} selected)
          </span>
          {offerings.length === 0 && (
            <p className="text-sm text-gray-500">
              Select a term to load available course offerings.
            </p>
          )}
          {offerings.map((offering) => (
            <div
              key={offering._id}
              className="rounded-md bg-gray-50 p-4"
            >
              <div className="mb-2 font-semibold text-gray-900">
                {offering.course?.code} — {offering.course?.name}
              </div>
              <div className="flex flex-wrap gap-2">
                {offering.slots.map((slot) => {
                  const checked = form.slots.includes(slot._id);
                  return (
                    <label
                      key={slot._id}
                      className={
                        checked
                          ? "flex cursor-pointer items-center gap-2 rounded-md border border-blue-600 bg-blue-50 px-3 py-1.5 text-xs"
                          : "flex cursor-pointer items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs hover:border-gray-400"
                      }
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSlot(slot._id)}
                      />
                      <span className="font-semibold capitalize">
                        {slot.type}
                      </span>
                      <span>G{slot.groupNumber}</span>
                      <span>
                        {slot.day} {slot.startTime}–{slot.endTime}
                      </span>
                      <span className="text-gray-500">{slot.room}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="col-span-2 flex justify-end gap-3 border-t border-gray-200 pt-4">
          <button
            type="button"
            onClick={() => navigate("/coordinator/templates")}
            className="rounded-md border border-blue-600 bg-white px-4 py-2 text-sm font-medium text-blue-600 transition-colors hover:bg-blue-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || form.slots.length === 0}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            {saving
              ? "Saving…"
              : isEdit
              ? "Save Changes"
              : "Create Template"}
          </button>
        </div>
      </form>
    </>
  );
}