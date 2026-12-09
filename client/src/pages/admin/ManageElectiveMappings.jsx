import { useEffect, useState } from 'react'
import { addCareerPathSkill, createCareerPath, getCareerPaths, getElectiveCourses, getElectiveMapping, saveElectiveMapping } from '../../api/career'
import Icon from '../../components/Icon'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import './ManageElectiveMappings.css'

function toggle(ids, id) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]
}

function filterSkills(paths, pathIds, skillIds) {
  const available = new Set(paths.filter((path) => pathIds.includes(path._id))
    .flatMap((path) => path.skills.map((skill) => skill._id)))
  return skillIds.filter((id) => available.has(id))
}

function CatalogueEntryForm({ type, paths, preferredPathId, saving, setSaving, onSaved, onCancel }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [pathId, setPathId] = useState(preferredPathId)
  const [error, setError] = useState(null)
  const addingPath = type === 'path'
  const skills = [...new Set(paths.flatMap((path) => path.skills.map((skill) => skill.name)))]
    .sort((a, b) => a.localeCompare(b))

  async function submit(event) {
    event.preventDefault()
    if (saving || !name.trim() || (!addingPath && !pathId)) return
    setSaving(true)
    setError(null)
    try {
      const path = addingPath
        ? await createCareerPath({ name, description })
        : await addCareerPathSkill(pathId, name)
      onSaved(path, type)
      setName('')
    } catch (requestError) {
      setError(requestError)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="panel panel-body elective-catalogue-form" id="elective-catalogue-form" onSubmit={submit} aria-labelledby="elective-catalogue-heading">
      <h2 id="elective-catalogue-heading">{addingPath ? 'Add a career path' : 'Add a skill to a career path'}</h2>
      {error && <ErrorNotice title={addingPath ? 'Career path could not be added' : 'Skill could not be added'} error={error} />}
      <fieldset className="elective-mapping-fieldset" disabled={saving}>
        <div className="form-grid">
          {!addingPath && (
            <label className="field">
              <span className="field-label">Career path</span>
              <select value={pathId} onChange={(event) => setPathId(event.target.value)} required>
                <option value="">Choose a path</option>
                {paths.map((path) => <option key={path._id} value={path._id}>{path.name}</option>)}
              </select>
            </label>
          )}
          <label className="field">
            <span className="field-label">{addingPath ? 'Path name' : 'Skill name'}</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required
              list={addingPath ? undefined : 'elective-existing-skills'} />
          </label>
          {addingPath ? (
            <label className="field">
              <span className="field-label">Description</span>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={2} />
            </label>
          ) : (
            <datalist id="elective-existing-skills">
              {skills.map((skill) => <option key={skill} value={skill} />)}
            </datalist>
          )}
        </div>
        <div className="elective-catalogue-actions">
          <button className="btn btn-primary" type="submit" disabled={!name.trim() || (!addingPath && !pathId)}>
            {saving ? 'Adding…' : addingPath ? 'Create career path' : 'Add skill to path'}
          </button>
          <button className="btn btn-secondary" type="button" onClick={onCancel}>{addingPath ? 'Cancel' : 'Close'}</button>
        </div>
      </fieldset>
    </form>
  )
}

function MappingEditor({ course, paths }) {
  const [attempt, setAttempt] = useState(0)
  const [load, setLoad] = useState(null)
  const [pathIds, setPathIds] = useState([])
  const [skillIds, setSkillIds] = useState([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    getElectiveMapping(course._id, { signal: controller.signal })
      .then((mapping) => {
        if (controller.signal.aborted) return
        setPathIds(mapping?.careerPathIds ?? [])
        setSkillIds(mapping?.skillIds ?? [])
        setLoad({ exists: Boolean(mapping) })
      })
      .catch((error) => { if (!controller.signal.aborted) setLoad({ error }) })
    return () => controller.abort()
  }, [course._id, attempt])

  // The catalogue can grow while a mapping is open. Keep the draft independent.
  const selectedPaths = paths.filter((path) => pathIds.includes(path._id))
  const activePathIds = selectedPaths.map((path) => path._id)
  const activeSkillIds = filterSkills(paths, activePathIds, skillIds)
  const unavailable = activePathIds.length !== pathIds.length || activeSkillIds.length !== skillIds.length

  function changePath(id) {
    const next = toggle(activePathIds, id)
    setPathIds(next)
    setSkillIds(filterSkills(paths, next, skillIds))
    setSaved(false)
    setSaveError(null)
  }

  function changeSkill(id) {
    setSkillIds((current) => toggle(current, id))
    setSaved(false)
    setSaveError(null)
  }

  async function save(event) {
    event.preventDefault()
    if (!activePathIds.length || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      const mapping = await saveElectiveMapping(course._id, { careerPathIds: activePathIds, skillIds: activeSkillIds })
      setPathIds(mapping.careerPathIds)
      setSkillIds(mapping.skillIds)
      setLoad({ exists: true })
      setSaved(true)
    } catch (error) {
      setSaveError(error)
    } finally {
      setSaving(false)
    }
  }

  if (!load) return <Loading label="Loading elective mapping…" />
  if (load.error) {
    return <ErrorNotice title="Mapping could not be loaded" error={load.error} onRetry={() => {
      setLoad(null)
      setAttempt((count) => count + 1)
    }} />
  }

  return (
    <form className="elective-mapping-editor panel panel-body" onSubmit={save} aria-labelledby="elective-mapping-heading">
      <div className="elective-mapping-heading">
        <div>
          <p className="muted">{course.courseCode}</p>
          <h2 id="elective-mapping-heading">{course.name}</h2>
        </div>
        <button className="btn btn-primary" disabled={!activePathIds.length || saving} type="submit">
          {saving ? 'Saving…' : load.exists ? 'Save changes' : 'Create mapping'}
        </button>
      </div>
      {unavailable && (
        <Notice>Some saved options are no longer available. Saving will remove those options from this mapping.</Notice>
      )}
      {saveError && <ErrorNotice title="Mapping could not be saved" error={saveError} />}
      {saved && <Notice tone="success">Elective mapping saved.</Notice>}

      <fieldset className="elective-mapping-fieldset" disabled={saving}>
        <legend>Career paths</legend>
        <div className="elective-mapping-choices">
          {paths.map((path) => (
            <label className="choice" key={path._id}>
              <input type="checkbox" checked={pathIds.includes(path._id)} onChange={() => changePath(path._id)} />
              {path.name}
            </label>
          ))}
        </div>
      </fieldset>

      <section className="elective-mapping-skills" aria-labelledby="elective-skills-heading">
        <h3 id="elective-skills-heading">Skills</h3>
        {!selectedPaths.length && <p className="muted">Select a career path to see its skills.</p>}
        {selectedPaths.map((path) => (
          <fieldset className="elective-mapping-fieldset" disabled={saving} key={path._id}>
            <legend>{path.name}</legend>
            {path.skills.length ? (
              <div className="elective-mapping-choices">
                {path.skills.map((skill) => (
                  <label className="choice" key={skill._id}>
                    <input type="checkbox" checked={skillIds.includes(skill._id)} onChange={() => changeSkill(skill._id)} />
                    {skill.name}
                  </label>
                ))}
              </div>
            ) : <p className="muted">This path has no active skills.</p>}
          </fieldset>
        ))}
      </section>
    </form>
  )
}

export default function ManageElectiveMappings() {
  const [load, setLoad] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [courseId, setCourseId] = useState('')
  const [catalogueForm, setCatalogueForm] = useState('')
  const [catalogueNotice, setCatalogueNotice] = useState('')
  const [catalogueSaving, setCatalogueSaving] = useState(false)
  const [preferredPathId, setPreferredPathId] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([getElectiveCourses(options), getCareerPaths(options)])
      .then(([courses, paths]) => { if (!controller.signal.aborted) setLoad({ courses, paths }) })
      .catch((error) => { if (!controller.signal.aborted) setLoad({ error }) })
    return () => controller.abort()
  }, [attempt])

  const query = search.trim().toLowerCase()
  const visible = load?.courses?.filter((course) => `${course.courseCode} ${course.name}`.toLowerCase().includes(query))
  const course = load?.courses?.find((item) => item._id === courseId)

  function updateCatalogue(path, type) {
    setLoad((current) => ({
      ...current,
      paths: [...current.paths.filter(({ _id }) => _id !== path._id), path].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    setPreferredPathId(path._id)
    setCatalogueNotice(type === 'path' ? `${path.name} was added.` : `Skill added to ${path.name}.`)
    if (type === 'path') setCatalogueForm((current) => current === 'path' ? '' : current)
  }

  let content
  if (!load) {
    content = <Loading label="Loading electives and career paths…" />
  } else if (load.error) {
    content = <ErrorNotice error={load.error} onRetry={() => {
      setLoad(null)
      setAttempt((count) => count + 1)
    }} />
  } else if (!load.paths.length || !load.courses.length) {
    content = <EmptyState title={load.paths.length ? 'No catalogue electives' : 'No active career paths'} />
  } else {
    content = (
      <div className="elective-mapping-layout">
        <section aria-label="Find an elective" className="elective-mapping-catalogue">
          <label className="search-field">
            <Icon name="search" />
            <input type="search" aria-label="Search electives" placeholder="Search by course code or name" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          {visible.length ? (
            <ul className="elective-mapping-courses" role="list">
              {visible.map((item) => (
                <li key={item._id}>
                  <button type="button" aria-pressed={item._id === courseId} onClick={() => setCourseId(item._id)}>
                    <strong>{item.courseCode}</strong>
                    <span>{item.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <EmptyState boxed={false} title="No electives match your search" />}
        </section>
        <section aria-label="Edit elective mapping">
          {course
            ? <MappingEditor key={course._id} course={course} paths={load.paths} />
            : <EmptyState title="Choose an elective">Select a course to view or edit its mapping.</EmptyState>}
        </section>
      </div>
    )
  }
  return (
    <div className="page">
      <PageHeader
        title="Manage Elective Mappings"
        description="Choose which career paths and skills each elective supports."
        actions={load?.paths && (
          <>
            <button type="button" className="btn btn-secondary" aria-expanded={catalogueForm === 'path'} aria-controls="elective-catalogue-form"
              disabled={catalogueSaving}
              onClick={() => { setCatalogueNotice(''); setCatalogueForm((current) => current === 'path' ? '' : 'path') }}>
              Add career path
            </button>
            <button type="button" className="btn btn-secondary" aria-expanded={catalogueForm === 'skill'} aria-controls="elective-catalogue-form"
              disabled={catalogueSaving || !load.paths.length}
              onClick={() => { setCatalogueNotice(''); setCatalogueForm((current) => current === 'skill' ? '' : 'skill') }}>
              Add skill
            </button>
          </>
        )}
      />
      {catalogueNotice && <Notice tone="success">{catalogueNotice}</Notice>}
      {catalogueForm && load?.paths && (
        <CatalogueEntryForm key={catalogueForm} type={catalogueForm} paths={load.paths} preferredPathId={preferredPathId}
          saving={catalogueSaving} setSaving={setCatalogueSaving} onSaved={updateCatalogue} onCancel={() => setCatalogueForm('')} />
      )}
      {content}
    </div>
  )
}
