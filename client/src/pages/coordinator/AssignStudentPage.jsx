import { useEffect, useState } from "react";
import { api } from "../../api/apiClient";
import PageHeader from "../../components/PageHeader";
import DataTable from "../../components/DataTable";
import { useToast } from "../../components/Toast";

export default function AssignStudentPage() {
  const [terms, setTerms] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [assignTerm, setAssignTerm] = useState("");
  const [assignTemplates, setAssignTemplates] = useState([]);

  const toast = useToast();

  useEffect(() => {
    Promise.all([
      api.get("/api/terms"),
      api.get("/api/students?studentType=Normal"),
    ])
      .then(([termsRes, studentsRes]) => {
        setTerms(termsRes.terms || []);
        setStudents(studentsRes.students || []);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredStudents = students.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.studentId.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (!assignTerm) {
      setAssignTemplates([]);
      return;
    }
    api
      .get(
        `/api/schedule-templates?termId=${assignTerm}&isPublished=true`
      )
      .then((res) => setAssignTemplates(res.templates || []))
      .catch(() => toast.error("Could not load published templates"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignTerm]);

  async function handleAssign(student, templateId) {
    const template = assignTemplates.find((t) => t._id === templateId);
    if (!template) return;

    try {
      await api.post(
        `/api/students/${student._id}/assign-schedule-group`,
        {
          term: assignTerm,
          studyGroup: template.studyGroup,
        }
      );
      toast.success(
        `${student.fullName} assigned to group ${template.studyGroup}`
      );
    } catch (err) {
      toast.error(err.message);
    }
  }

  const columns = [
    { key: "studentId", label: "Student ID" },
    { key: "fullName", label: "Name" },
    { key: "email", label: "Email" },
    { key: "major", label: "Major" },
    { key: "currentSemester", label: "Semester" },
    {
      key: "actions",
      label: "Assign",
      render: (row) => (
        <select
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              handleAssign(row, e.target.value);
              e.target.value = "";
            }
          }}
          disabled={!assignTerm || assignTemplates.length === 0}
          className="rounded-md border border-gray-300 px-2 py-1 text-xs disabled:bg-gray-100"
        >
          <option value="">
            {assignTerm ? "Select group…" : "Select a term first"}
          </option>
          {assignTemplates
            .filter(
              (t) =>
                t.major === row.major &&
                t.semester === row.currentSemester
            )
            .map((t) => (
              <option key={t._id} value={t._id}>
                Group {t.studyGroup}
              </option>
            ))}
        </select>
      ),
    },
  ];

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
        title="Assign Students to Groups"
        subtitle="Pick a term and a published group, then assign Normal students."
      />

      <div className="mb-5 flex gap-4 rounded-lg bg-white p-4 shadow-sm">
        <label className="flex flex-col gap-1 text-xs text-gray-700">
          Term:
          <select
            value={assignTerm}
            onChange={(e) => setAssignTerm(e.target.value)}
            className="min-w-[180px] rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="">Select a term…</option>
            {terms.map((t) => (
              <option key={t._id} value={t._id}>
                {t.season} {t.academicYear}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-gray-700">
          Search:
          <input
            type="text"
            placeholder="Name, ID, or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-[220px] rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
        </label>
      </div>

      <DataTable
        columns={columns}
        rows={filteredStudents}
        rowKey={(r) => r._id}
        emptyMessage="No Normal students found."
      />
    </>
  );
}