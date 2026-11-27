import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { navigationFor } from '../navigation'
import Icon from '../components/Icon'

export default function NotFound() {
  const { user } = useAuth()
  return <section className="page-recovery" aria-labelledby="not-found-title">
    <Icon name="search" />
    <h1 id="not-found-title">Page not found</h1>
    <p>This address does not match a page. Choose a page from the navigation or return to Home.</p>
    <Link className="btn btn-primary" to={navigationFor(user).home.path}>Go to Home</Link>
  </section>
}
