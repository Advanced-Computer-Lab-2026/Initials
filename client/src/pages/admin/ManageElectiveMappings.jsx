import { useEffect, useId, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import {
  createCareerPath, deactivateCareerSkill, getCareerManagement,
  removeCareerPath, saveCareerSkill, updateCareerPath, saveCareerElectives, saveElectiveSkills,
} from '../../api/career'
import Icon from '../../components/Icon'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import './ManageElectiveMappings.css'

const byId = (items) => new Map(items.map((item) => [item._id, item]))
const courseLabel = (course) => course.courseCode + ' — ' + course.name

function SearchPicker({ label, options, selected = [], selectedOptions = options, onChange, onPick, placeholder = 'Search ' + label.toLowerCase(), displayValue = '' }) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const search = useRef(null)
  const names = byId(selectedOptions)
  const available = options.filter((item) => !selected.includes(item._id)
    && item.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <div className="career-admin-picker" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }} onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.stopPropagation()
        search.current.focus()
        setOpen(false)
      }
    }}>
      <label htmlFor={id}>{label}</label>
      {selected.length > 0 && (
        <ul className="career-admin-tags">
          {selected.map((value) => {
            const name = names.get(value)?.name || 'Unavailable catalogue item'
            return <li key={value}><button type="button" aria-label={'Remove ' + name}
              onClick={() => onChange(selected.filter((item) => item !== value))}>
              {name} ×
            </button></li>
          })}
        </ul>
      )}
      <div className="career-admin-search">
        <input id={id} ref={search} type="search" value={open ? query : displayValue || query} placeholder={placeholder}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true) }}
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }} />
        <button type="button" className="career-admin-picker-toggle" aria-label={'Browse ' + label.toLowerCase()}
          aria-expanded={open} aria-controls={id + '-options'} onClick={() => setOpen(!open)}>
          <Icon name="chevron-right" />
        </button>
        <div className="career-admin-options" id={id + '-options'} hidden={!open} role="group" aria-label={label + ' options'}>
          {available.map((item) => (
            <button type="button" key={item._id} onClick={() => {
              search.current.focus()
              if (onPick) {
                if (onPick(item._id) !== false) { setQuery(''); setOpen(false) }
              } else {
                onChange([...selected, item._id])
              }
            }}>{item.name}</button>
          ))}
          {!available.length && <p className="muted">No available matches.</p>}
        </div>
      </div>
    </div>
  )
}

function ManagementDialog({ editor, catalogue, onClose, onSaved }) {
  const dialog = useRef(null)
  const { type, item, removing } = editor
  const isPath = type === 'path'
  const label = isPath ? 'Career Path' : 'Skill'
  const title = (removing ? 'Deactivate ' : item ? 'Edit ' : 'Add ') + label
  const [name, setName] = useState(item?.name || '')
  const [description, setDescription] = useState(item?.description || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const courses = item ? catalogue.mappings.filter((mapping) => (isPath ? mapping.careerPathIds : mapping.skillIds).includes(item._id)) : []

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (saving || !name.trim()) return
    setSaving(true)
    setError(null)
    try {
      if (removing) {
        await (isPath ? removeCareerPath(item._id) : deactivateCareerSkill(item._id))
      } else if (isPath) {
        await (item ? updateCareerPath(item._id, { name, description }) : createCareerPath({ name, description }))
      } else {
        await saveCareerSkill(item?._id, { name })
      }
      onSaved(label + (removing ? ' deactivated.' : item ? ' updated.' : ' created.'))
    } catch (failure) {
      setError(failure)
      setSaving(false)
    }
  }

  return (
    <dialog ref={dialog} className="career-admin-dialog" aria-labelledby="career-admin-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!saving) onClose() }}>
      <form onSubmit={submit}>
        <h2 id="career-admin-dialog-title">{title}</h2>
        {error && <ErrorNotice error={error} />}
        <fieldset disabled={saving}>
          {removing ? (
            <>
              <p>Deactivate <strong>{item.name}</strong>? It will be excluded from active choices. Existing records and links will be retained.</p>
              <p>Mapped electives ({courses.length}): {courses.map(({ course }) => courseLabel(course)).join(', ') || 'None'}</p>
            </>
          ) : (
            <>
              <label>{label} name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
              {isPath && <label>Description<textarea rows={3} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} /></label>}
            </>
          )}
          <div className="career-admin-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button className={removing ? 'btn career-admin-danger' : 'btn btn-primary'} type="submit" disabled={!name.trim()}>
              {saving ? 'Saving…' : removing ? 'Deactivate ' + label : item ? 'Save Changes' : isPath ? 'Create Career Path' : 'Add Skill'}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  )
}


function RowActions({ type, item, onEdit }) {
  return <div className="career-admin-actions">
    <button type="button" className="btn btn-primary" onClick={() => onEdit({ type, item })}>Edit</button>
    <button type="button" className="btn career-admin-danger" onClick={() => onEdit({ type, item, removing: true })}>Deactivate</button>
  </div>
}

const managementActions = [
  { id: 'paths', icon: 'layers', title: 'Manage Career Paths', description: 'Create, edit and remove career paths.', button: 'View Career Paths' },
  { id: 'skills', icon: 'grid', title: 'Manage Skills', description: 'Create and maintain the skills available in the system.', button: 'View Skills' },
  { id: 'elective', icon: 'book', title: 'Assign Skills to Electives', description: 'Define the skills students develop through each elective.', button: 'Manage Elective Skills' },
  { id: 'career', icon: 'assign', title: 'Assign Electives to Careers', description: 'Choose which university electives support each career path.', button: 'Manage Career Electives' },
]

function ManagementDashboard({ catalogue, onOpen }) {
  const stats = [
    ['Total career paths', catalogue.paths.length],
    ['Total mapped electives', new Set(catalogue.mappings.filter(({ careerPathIds }) => careerPathIds.length).map(({ course }) => course._id)).size],
    ['Total available skills', catalogue.skills.filter(({ active }) => active).length],
  ]
  return (
    <>
      <dl className="career-admin-summary">
        {stats.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className="career-admin-dashboard-grid">
        {managementActions.map(({ id, icon, title, description, button }) => (
          <section key={id} className="career-admin-card career-admin-action-card" aria-labelledby={'career-admin-action-' + id}>
            <span className="career-admin-action-icon"><Icon name={icon} /></span>
            <div>
              <h2 id={'career-admin-action-' + id}>{title}</h2>
              <p className="muted">{description}</p>
            </div>
            <button type="button" className="btn btn-primary" id={'career-admin-open-' + id} onClick={() => onOpen(id)}>{button}<Icon name="chevron-right" /></button>
          </section>
        ))}
      </div>
    </>
  )
}

function ViewHeader({ title, description, children }) {
  return <header className="career-admin-heading career-admin-view-header">
    <div><h2 tabIndex={-1}>{title}</h2><p className="muted">{description}</p></div>
    {children}
  </header>
}

function TableToolbar({ label, query, onChange, children }) {
  return <div className="career-admin-table-toolbar career-admin-table-toolbar-fill">
    <div className="career-admin-table-search"><Icon name="search" />
      <input type="search" aria-label={label} placeholder={label + '…'} value={query} onChange={(event) => onChange(event.target.value)} />
    </div>
    {children}
  </div>
}

function AddMappingItems({ title, label, options, onApply, onClose }) {
  const dialog = useRef(null)
  const [selected, setSelected] = useState([])
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="career-admin-dialog" aria-labelledby="career-admin-add-items-title"
    onCancel={(event) => { event.preventDefault(); onClose() }}>
    <form onSubmit={(event) => { event.preventDefault(); if (selected.length) onApply(selected) }}>
      <h2 id="career-admin-add-items-title">{title}</h2>
      <SearchPicker label={label} options={options} selected={selected} onChange={setSelected} />
      <div className="career-admin-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={!selected.length}>Add Selected</button>
      </div>
    </form>
  </dialog>
}


function CareerPathsPanel({ paths, mappings, onEdit }) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const filtered = paths.filter(({ name, description }) => name.toLowerCase().includes(term) || description?.toLowerCase().includes(term))
  return (
    <>
      <ViewHeader title="Manage Career Paths" description="Create, edit and deactivate career paths." />
      <TableToolbar label="Search career paths" query={query} onChange={setQuery}>
        <button type="button" className="btn btn-primary" onClick={() => onEdit({ type: 'path' })}><Icon name="plus" />Add Career Path</button>
      </TableToolbar>
      {filtered.length ? <div className="career-admin-table">
        <table>
          <thead><tr><th>Career path</th><th>Description</th><th className="career-admin-elective-count">Electives</th><th className="career-admin-row-actions">Actions</th></tr></thead>
          <tbody>{filtered.map((path) => (
            <tr key={path._id}>
              <th scope="row">{path.name}</th>
              <td>{path.description || '—'}</td>
              <td className="career-admin-elective-count">{mappings.filter(({ careerPathIds }) => careerPathIds.includes(path._id)).length}</td>
              <td className="career-admin-row-actions">{path.active ? <RowActions type="path" item={path} onEdit={onEdit} /> : <span className="muted">Inactive</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div> : <EmptyState title={query.trim() ? "No matching career paths" : "No career paths yet"} />}
    </>
  )
}


function SkillsPanel({ skills, mappings, onEdit }) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const pageSize = 12
  const filtered = skills.filter((skill) => skill.name.toLowerCase().includes(query.trim().toLowerCase()))
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const visiblePage = Math.min(page, lastPage)

  return (
    <>
      <ViewHeader title="Manage Skills" description="Maintain the shared skills used in university electives." />
      <TableToolbar label="Search skills" query={query} onChange={(value) => { setQuery(value); setPage(0) }}>
        <button type="button" className="btn btn-primary" onClick={() => onEdit({ type: 'skill' })}><Icon name="plus" />Add Skill</button>
      </TableToolbar>
      {filtered.length ? <div className="career-admin-table">
        <table><thead><tr><th>Skill name</th><th className="career-admin-elective-count">Electives using this skill</th><th className="career-admin-row-actions">Actions</th></tr></thead>
          <tbody>{filtered.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize).map((skill) => (
            <tr key={skill._id}>
              <th scope="row">{skill.name}</th>
              <td className="career-admin-elective-count">{mappings.filter(({ skillIds }) => skillIds.includes(skill._id)).length}</td>
              <td className="career-admin-row-actions"><RowActions type="skill" item={skill} onEdit={onEdit} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div> : <EmptyState title="No matching skills" />}
      {lastPage > 0 && <div className="career-admin-actions career-admin-pagination">
        <button type="button" className="btn btn-secondary" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>Previous</button>
        <span>Page {visiblePage + 1} of {lastPage + 1}</span>
        <button type="button" className="btn btn-secondary" disabled={visiblePage === lastPage} onClick={() => setPage(visiblePage + 1)}>Next</button>
      </div>}
    </>
  )
}

function MappingSection({ catalogue, kind, refresh, onDirty, onCancel }) {
  const isCareer = kind === 'career'
  const [itemId, setItemId] = useState('')
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState(null)
  const entries = isCareer ? catalogue.paths : catalogue.courses
  const item = entries.find(({ _id }) => _id === itemId)
  const mappings = new Map(catalogue.mappings.map((mapping) => [mapping.course._id, mapping]))
  const activeSkills = catalogue.skills.filter(({ active }) => active)
  const skillsById = byId(catalogue.skills)
  const coursesById = byId(catalogue.courses)
  const countSkills = (course) => new Set((mappings.get(course._id)?.skillIds || [])
    .filter((id) => skillsById.get(id)?.active)).size
  const electiveOptions = catalogue.courses.map((course) => {
    const count = countSkills(course)
    return { ...course, name: courseLabel(course) + ' · ' + count + (count === 1 ? ' skill' : ' skills') }
  })
  const savedIds = isCareer ? catalogue.mappings.filter(({ careerPathIds }) => careerPathIds.includes(itemId))
    .map(({ course }) => course._id) : mappings.get(itemId)?.skillIds || []
  const selectedIds = draft?.ids ?? [...new Set(savedIds)]
  const options = isCareer ? electiveOptions : activeSkills
  const available = new Set(options.map(({ _id }) => _id))
  const invalidIds = selectedIds.filter((id) => !available.has(id))
  const blocked = isCareer && item && !item.active
  const derived = (item?.derivedSkillIds || []).map((id) => skillsById.get(id)).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name))
  const dirty = Boolean(draft)

  function discard() {
    setDraft(null)
    onDirty(false)
    setError(null)
  }

  function choose(id) {
    if (id === itemId) return true
    if (saving || (dirty && !window.confirm('Discard unsaved mapping changes?'))) return false
    discard()
    setNotice('')
    setItemId(id)
    return true
  }

  function change(ids) {
    const previous = draft?.previous ?? [...new Set(savedIds)]
    const changed = ids.length !== previous.length || ids.some((id) => !previous.includes(id))
    setDraft(changed ? { ids, previous } : null)
    onDirty(changed)
    setNotice('')
    setError(null)
  }

  async function submit(event) {
    event.preventDefault()
    if (!item || !dirty || blocked || invalidIds.length || saving) return
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      if (isCareer) await saveCareerElectives(itemId, { courseIds: draft.ids, previousCourseIds: draft.previous })
      else await saveElectiveSkills(itemId, { skillIds: draft.ids, previousSkillIds: draft.previous })
      setDraft(null)
      onDirty(false)
      setNotice('Changes saved.')
      await refresh()
    } catch (failure) {
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <ViewHeader title={isCareer ? 'Assign Electives to Careers' : 'Assign Skills to Electives'}
        description={isCareer ? 'Choose the electives this career path recommends.' : 'Define the skills this elective covers.'} />
      {error && <ErrorNotice error={error} />}
      {notice && <Notice tone="success">{notice}</Notice>}
      <form onSubmit={submit}>
        <fieldset className="career-admin-fields" disabled={saving}>
          <section className="career-admin-card career-admin-selection">
            {isCareer ? <SearchPicker label="Career path"
              options={entries.map((path) => ({ ...path, name: path.name + (path.active ? '' : ' (inactive)') }))}
              placeholder="Search career paths…" displayValue={item ? item.name + (item.active ? '' : ' (inactive)') : ''}
              onPick={choose} /> : <SearchPicker label="Elective" options={entries.map((course) => ({ _id: course._id, name: courseLabel(course) }))}
              placeholder="Search by course code or name…" displayValue={item ? courseLabel(item) : ''} onPick={choose} />}
            {isCareer && item?.description && <p className="muted">{item.description}</p>}
          </section>
          {item && <>
            <section className="career-admin-card career-admin-associated" aria-labelledby="career-admin-associated-title">
              <div className="career-admin-heading">
                <div>
                  <h3 id="career-admin-associated-title">{isCareer ? 'Recommended Electives' : 'Associated Skills'}</h3>
                  <p className="muted">{selectedIds.length} {isCareer ? (selectedIds.length === 1 ? 'elective' : 'electives') : (selectedIds.length === 1 ? 'skill' : 'skills')}</p>
                </div>
                {!blocked && <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
                  <Icon name="plus" />{isCareer ? 'Add Elective' : 'Add Skills'}
                </button>}
              </div>
              {blocked && <p className="muted">This career path is inactive.</p>}
              {selectedIds.length ? <div className="career-admin-table">
                <table>
                  <thead><tr>{isCareer ? <><th>Elective</th><th>Course code</th><th>Skills</th></> : <th>Skill</th>}
                    {!blocked && <th className="career-admin-row-actions">Actions</th>}</tr></thead>
                  <tbody>{selectedIds.map((id) => {
                    const course = isCareer ? coursesById.get(id) : null
                    const name = isCareer ? course?.name || 'Unavailable elective' : skillsById.get(id)?.name || 'Unavailable skill'
                    return <tr key={id}>
                      <th scope="row">{name}{invalidIds.includes(id) && <span className="career-admin-item-warning">Inactive or unavailable</span>}</th>
                      {isCareer && <><td>{course?.courseCode || '—'}</td><td>{course ? countSkills(course) : '—'}</td></>}
                      {!blocked && <td className="career-admin-row-actions">
                        <button type="button" className="btn career-admin-danger" aria-label={'Remove ' + name}
                          onClick={() => change(selectedIds.filter((value) => value !== id))}>Remove</button>
                      </td>}
                    </tr>
                  })}</tbody>
                </table>
              </div> : <p className="muted">{isCareer ? 'No electives associated yet.' : 'No skills associated yet.'}</p>}
              {invalidIds.length > 0 && !blocked && <p className="career-admin-warning" role="alert">Remove unavailable items before saving.</p>}
            </section>
            {isCareer && <details className="career-admin-card career-admin-derived">
              <summary><Icon name="chevron-right" /><strong>Derived Career Skills ({derived.length})</strong></summary>
              <p className="muted">These unique skills are derived from the saved electives and update after saving.</p>
              {derived.length ? <ul className="career-admin-derived-list">
                {derived.map(({ _id, name }) => <li key={_id}>{name}</li>)}
              </ul> : <p>Skill mapping unavailable</p>}
            </details>}
            {!blocked && <div className="career-admin-actions career-admin-form-footer">
              <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={!dirty || Boolean(invalidIds.length)}>
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>}
          </>}
        </fieldset>
      </form>
      {adding && <AddMappingItems title={isCareer ? 'Add Electives' : 'Add Skills'} label={isCareer ? 'Electives' : 'Skills'}
        options={options.filter(({ _id }) => !selectedIds.includes(_id))} onClose={() => setAdding(false)}
        onApply={(ids) => { change([...selectedIds, ...ids]); setAdding(false) }} />}
    </>
  )
}


export default function ManageElectiveMappings() {
  const [catalogue, setCatalogue] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [editor, setEditor] = useState(null)
  const [view, setView] = useState(null)
  const [message, setMessage] = useState('')
  const [dirty, setDirty] = useState(false)
  const blocker = useBlocker(dirty)
  const refreshSequence = useRef(0)
  const workspace = useRef(null)
  const lastAction = useRef(null)

  useEffect(() => {
    if (view) workspace.current?.querySelector('h2')?.focus()
    else document.getElementById('career-admin-open-' + lastAction.current)?.focus()
  }, [view])

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('Leave without saving mapping changes?')) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  useEffect(() => {
    if (!dirty) return undefined
    const listener = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', listener)
    return () => window.removeEventListener('beforeunload', listener)
  }, [dirty])

  async function refresh(signal) {
    const sequence = ++refreshSequence.current
    setLoadError(null)
    try {
      const data = await getCareerManagement({ signal })
      if (!signal?.aborted && sequence === refreshSequence.current) setCatalogue(data)
    } catch (failure) {
      if (!signal?.aborted && sequence === refreshSequence.current) setLoadError(failure)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
    return () => controller.abort()
  }, [])

  function saved(text) {
    setEditor(null)
    setMessage(text)
    refresh()
  }

  function openView(id) {
    lastAction.current = id
    setMessage('')
    setView(id)
  }

  function goBack() {
    if (dirty && !window.confirm('Discard unsaved mapping changes?')) return
    setDirty(false)
    setMessage('')
    setView(null)
  }

  return (
    <div className="page career-admin">
      {!view && <PageHeader title="Career Path Management" description="Manage career paths, university electives and the skills students can develop." />}
      {message && <Notice tone="success">{message}</Notice>}
      {loadError && <ErrorNotice error={loadError} onRetry={() => refresh()} />}
      {!catalogue && !loadError && <Loading label="Loading career catalogue…" />}
      {catalogue && (view ? (
        <div className="career-admin-panel" ref={workspace}>
          <a className="career-admin-back" href="/admin/elective-mappings" onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            goBack()
          }}><Icon name="arrow-left" />Career Path Management</a>
          {view === 'paths' && <CareerPathsPanel paths={catalogue.paths} mappings={catalogue.mappings} onEdit={setEditor} />}
          {view === 'skills' && <SkillsPanel skills={catalogue.skills.filter(({ active }) => active)} mappings={catalogue.mappings} onEdit={setEditor} />}
          {(view === 'elective' || view === 'career') && <MappingSection key={view} kind={view} catalogue={catalogue}
            refresh={refresh} onDirty={setDirty} onCancel={goBack} />}
        </div>
      ) : <ManagementDashboard catalogue={catalogue} onOpen={openView} />)}
      {editor && <ManagementDialog editor={editor} catalogue={catalogue} onClose={() => setEditor(null)} onSaved={saved} />}
    </div>
  )
}
