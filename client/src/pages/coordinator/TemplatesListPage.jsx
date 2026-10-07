import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api/apiClient";
import PageHeader from "../../components/PageHeader";
import DataTable from "../../components/DataTable";
import { useToast } from "../../components/Toast";

const badgePublished =
  "inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800";
const badgeDraft =
  "inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800";

const btnSmall =
  "rounded-md border border-blue-600 bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-300";
const btnSmallOutline =
  "rounded-md border border-blue-600 bg-white px-3 py-1.5 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50";

export default function TemplatesListPage() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTerm, setFilterTerm] = useState("");
  const [filterMajor, setFilterMajor] = useState("");
  const [terms, setTerms] = useState([]);
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get("/api/terms")
      .then((res) => setTerms(res.terms || []))
      .catch(() => toast.error("Could not load terms"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadTemplates() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterTerm) params.set("termId", filterTerm);
      if (filterMajor) params.set("major", filterMajor);
      const qs = params.toString();
      const res = await api.get(
        `/api/schedule-templates${qs ? `?${qs}` : ""}`
      );
      setTemplates(res.templates || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterTerm, filterMajor]);

  async function handlePublish(id) {
    try {
      await api.patch(`/api/schedule-templates/${id}/publish`);
      toast.success("Template published");
      loadTemplates();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleUnpublish(id) {
    try {
      await api.patch(`/api/schedule-templates/${id}/unpublish`);
      toast.success("Template unpublished");
      loadTemplates();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const columns = [
    {
      key: "term",
      label: "Term",
      render: (row) =>
        row.term ? `${row.term.season} ${row.term.academicYear}` : "—",
    },
    { key: "major", label: "Major" },
    { key: "semester", label: "Semester" },
    { key: "studyGroup", label: "Group" },
    {
      key: "isPublished",
      label: "Status",
      render: (row) =>
        row.isPublished ? (
          <span className={badgePublished}>Published</span>
        ) : (
          <span className={badgeDraft}>Draft</span>
        ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex gap-2">
          <button
            type="button"
            className={btnSmall}
            onClick={() =>
              navigate(`/coordinator/templates/${row._id}/edit`)
            }
            disabled={row.isPublished}
            title={
              row.isPublished ? "Unpublish to edit" : "Edit this template"
            }
          >
            Edit
          </button>
          {row.isPublished ? (
            <button
              type="button"
              className={btnSmallOutline}
              onClick={() => handleUnpublish(row._id)}
            >
              Unpublish
            </button>
          ) : (
            <button
              type="button"
              className={btnSmallOutline}
              onClick={() => handlePublish(row._id)}
            >
              Publish
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Schedule Templates"
        subtitle="Create, publish, and edit standard schedule templates"
        actions={
          <Link
            to="/coordinator/templates/new"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            + New Template
          </Link>
        }
      />

      <div className="mb-5 flex gap-4 rounded-lg bg-white p-4 shadow-sm">
        <label className="flex flex-col gap-1 text-xs text-gray-700">
          Term:
          <select
            value={filterTerm}
            onChange={(e) => setFilterTerm(e.target.value)}
            className="min-w-[180px] rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="">All terms</option>
            {terms.map((t) => (
              <option key={t._id} value={t._id}>
                {t.season} {t.academicYear}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-gray-700">
          Major:
          <select
            value={filterMajor}
            onChange={(e) => setFilterMajor(e.target.value)}
            className="min-w-[180px] rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="">All majors</option>
            <option value="CS">CS</option>
            <option value="DMET">DMET</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="rounded-lg bg-white p-8 text-center text-gray-500 shadow-sm">
          Loading templates…
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={templates}
          rowKey={(r) => r._id}
          emptyMessage="No templates yet. Create your first one."
        />
      )}
    </>
  );
}