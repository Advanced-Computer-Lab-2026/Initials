import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon'

export default function PageFinder({ groups }) {
  const dialog = useRef(null)
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase().split(/\s+/)
  const matches = groups.map(group => ({
    ...group,
    items: group.items.filter(item => {
      const text = [group.label, item.name, item.description].join(' ').toLowerCase()
      return words.every(word => text.includes(word))
    }),
  })).filter(group => group.items.length)

  return (
    <>
      <button className="page-finder-trigger" type="button" aria-label="Find a page" aria-haspopup="dialog"
        onClick={() => { setQuery(''); dialog.current.showModal() }}>
        <Icon name="search" /><span>Find a page</span>
      </button>
      <dialog ref={dialog} className="page-finder" aria-labelledby="page-finder-title"
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            dialog.current.close()
          }
        }}>
        <header>
          <h2 id="page-finder-title">Find a page</h2>
          <button className="icon-button" type="button" aria-label="Close search" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </header>
        <label className="search-field"><Icon name="search" />
          <input type="search" autoFocus aria-label="Search pages" placeholder="Search by page or task" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="finder-results">
          {matches.length === 0 && <p role="status">No matching pages. Try a different search.</p>}
          {matches.map(group => <section key={group.label}>
            <h3>{group.label}</h3>
            {group.items.map(item => <Link key={item.path} to={item.path} onClick={() => dialog.current.close()}>
              <Icon name={item.icon} /><span>{item.name}</span><Icon name="chevron-right" />
            </Link>)}
          </section>)}
        </div>
      </dialog>
    </>
  )
}
