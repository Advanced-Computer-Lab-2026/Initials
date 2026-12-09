import { useEffect, useRef, useState } from 'react'
import { addCareerPathSkill, createCareerPath, getCareerPaths, getElectiveCourses, getElectiveMapping, removeCareerPath, removeCareerPathSkill, saveElectiveMapping } from '../../api/career'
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
  const dialog = useRef(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [pathId, setPathId] = useState(preferredPathId)
  const [skillId, setSkillId] = useState('')
  const [error, setError] = useState(null)
  const addingPath = type === 'path'
  const removingPath = type === 'remove-path'
  const removingSkill = type === 'remove-skill'
  const removing = removingPath || removingSkill
  const selectedPath = paths.find((path) => path._id === pathId)
  const selectedSkill = selectedPath?.skills.find((skill) => skill._id === skillId)
  const canSubmit = removing ? selectedPath && (removingPath || selectedSkill) : name.trim() && (addingPath || selectedPath)
  const title = {
    path: 'Add a career path',
    skill: 'Add a skill to a career path',
    'remove-path': 'Remove career path',
    'remove-skill': 'Remove skill',
  }[type]
  const skills = [...new Set(paths.flatMap((path) => path.skills.map((skill) => skill.name)))]
    .sort((a, b) => a.localeCompare(b))

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (saving || !canSubmit) return
    setSaving(true)
    setError(null)
    try {
      if (removingPath) {
        await removeCareerPath(pathId)
        onSaved(selectedPath, type)
      } else if (removingSkill) {
        const path = await removeCareerPathSkill(pathId, skillId)
        onSaved(path, type, selectedSkill.name)
      } else {
        const path = addingPath ? await createCareerPath({ name, description }) : await addCareerPathSkill(pathId, name)
        onSaved(path, type)
      }
    } catch (requestError) {
      setError(requestError)
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog ref={dialog} className="elective-catalogue-drawer" id="elective-catalogue-drawer"
      aria-labelledby="elective-catalogue-heading"
      onCancel={(event) => { event.preventDefault(); if (!saving) onCancel() }}>
      <form className="elective-catalogue-form" onSubmit={submit}>
        <header className="elective-section-heading">
          <h2 id="elective-catalogue-heading">{title}</h2>
        </header>
        {error && <ErrorNotice title="Career catalogue could not be updated" error={error} />}
        <fieldset className="elective-mapping-fieldset" disabled={saving}>
          <div className="form-grid">
            {!addingPath && (
              <label className="field">
                <span className="field-label">Career path</span>
                <select value={pathId} onChange={(event) => { setPathId(event.target.value); setSkillId('') }} required>
                  <option value="">Choose a path</option>
                  {paths.map((path) => <option key={path._id} value={path._id}>{path.name}</option>)}
                </select>
              </label>
            )}
            {removingSkill && (
              <label className="field">
                <span className="field-label">Skill</span>
                <select value={skillId} onChange={(event) => setSkillId(event.target.value)} disabled={!selectedPath?.skills.length} required>
                  <option value="">{selectedPath && !selectedPath.skills.length ? 'This path has no skills' : 'Choose a skill'}</option>
                  {selectedPath?.skills.map((skill) => <option key={skill._id} value={skill._id}>{skill.name}</option>)}
                </select>
              </label>
            )}
            {!removing && <label className="field">
              <span className="field-label">{addingPath ? 'Path name' : 'Skill name'}</span>
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required
                list={addingPath ? undefined : 'elective-existing-skills'} />
            </label>}
            {addingPath ? (
              <label className="field">
                <span className="field-label">Description</span>
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={2} />
              </label>
            ) : !removing && (
              <datalist id="elective-existing-skills">
                {skills.map((skill) => <option key={skill} value={skill} />)}
              </datalist>
            )}
          </div>
          {removing && <p className="muted">{removingPath
            ? 'This hides the career path from all elective mappings and student recommendations.'
            : 'This removes the skill from the selected career path. It stays available on other paths that use it.'}</p>}
          <div className="elective-catalogue-actions">
            <button className="btn btn-primary" type="submit" disabled={!canSubmit}>
              {saving ? 'Saving…' : removing ? title : addingPath ? 'Create career path' : 'Add skill to path'}
            </button>
            <button className="btn btn-secondary" type="button" onClick={onCancel}>Cancel</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  )
}

function MappingEditor({ course, paths, pathAction, skillAction }) {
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

      <section aria-labelledby="elective-paths-heading">
        <div className="elective-section-heading">
          <h3 id="elective-paths-heading">Career paths</h3>
          {pathAction}
        </div>
        <fieldset className="elective-mapping-fieldset" aria-labelledby="elective-paths-heading" disabled={saving}>
          <div className="elective-mapping-choices">
            {paths.map((path) => (
              <label className="choice" key={path._id}>
                <input type="checkbox" checked={pathIds.includes(path._id)} onChange={() => changePath(path._id)} />
                {path.name}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section className="elective-mapping-skills" aria-labelledby="elective-skills-heading">
        <div className="elective-section-heading">
          <h3 id="elective-skills-heading">Skills</h3>
          {skillAction}
        </div>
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

  useEffect(() => {
    let controller
    function refreshCourses() {
      if (document.hidden) return
      controller?.abort()
      const request = new AbortController()
      controller = request
      getElectiveCourses({ signal: request.signal })
        .then(courses => {
          if (!request.signal.aborted) setLoad(current => current?.courses ? { ...current, courses } : current)
        })
        .catch(() => {})
    }
    const timer = window.setInterval(refreshCourses, 10_000)
    window.addEventListener('focus', refreshCourses)
    return () => {
      controller?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshCourses)
    }
  }, [])

  const query = search.trim().toLowerCase()
  const visible = load?.courses?.filter((course) => `${course.courseCode} ${course.name}`.toLowerCase().includes(query))
  const course = load?.courses?.find((item) => item._id === courseId)

  function updateCatalogue(path, type, skillName) {
    const removingPath = type === 'remove-path'
    setLoad((current) => ({
      ...current,
      paths: [...current.paths.filter(({ _id }) => _id !== path._id), ...(removingPath ? [] : [path])]
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    setPreferredPathId(removingPath ? '' : path._id)
    setCatalogueNotice({
      path: `${path.name} was added.`,
      skill: `Skill added to ${path.name}.`,
      'remove-path': `${path.name} was removed.`,
      'remove-skill': `${skillName} was removed from ${path.name}.`,
    }[type])
    setCatalogueForm('')
  }

  function catalogueAction(type, label, disabled = false) {
    const variant = type.startsWith('remove-') ? 'btn-secondary elective-remove-action' : 'btn-primary'
    return (
      <button type="button" className={`btn btn-sm ${variant}`} aria-haspopup="dialog" disabled={disabled}
        onClick={() => { setCatalogueNotice(''); setCatalogueForm(type) }}>
        {label}
      </button>
    )
  }

  const pathAction = (
    <div className="elective-section-actions">
      {catalogueAction('path', 'Add career path')}
      {catalogueAction('remove-path', 'Remove career path', !load?.paths?.length)}
    </div>
  )
  const skillAction = (
    <div className="elective-section-actions">
      {catalogueAction('skill', 'Add skill', !load?.paths?.length)}
      {catalogueAction('remove-skill', 'Remove skill', !load?.paths?.some((path) => path.skills.length))}
    </div>
  )
  const showEditor = Boolean(course && load?.paths?.length)
  const catalogueActions = load?.paths && !showEditor && (
    <section className="panel panel-body elective-catalogue-sections" aria-labelledby="elective-catalogue-title">
      <header>
        <h2 id="elective-catalogue-title">Career catalogue</h2>
        <p className="muted">{!load.paths.length ? 'Add a career path to start mapping electives.'
          : load.courses.length ? 'Select an elective to edit its mapping.' : 'Publish an elective to start mapping it.'}</p>
      </header>
      <div className="elective-section-heading"><h3>Career paths</h3>{pathAction}</div>
      <div className="elective-section-heading"><h3>Skills</h3>{skillAction}</div>
    </section>
  )

  let content
  if (!load) {
    content = <Loading label="Loading electives and career paths…" />
  } else if (load.error) {
    content = <ErrorNotice error={load.error} onRetry={() => {
      setLoad(null)
      setAttempt((count) => count + 1)
    }} />
  } else if (!load.courses.length) {
    content = catalogueActions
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
          {showEditor
            ? <MappingEditor key={course._id} course={course} paths={load.paths} pathAction={pathAction} skillAction={skillAction} />
            : catalogueActions}
        </section>
      </div>
    )
  }
  return (
    <div className="page">
      <PageHeader
        title="Manage Elective Mappings"
        description="Choose which career paths and skills each elective supports."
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
