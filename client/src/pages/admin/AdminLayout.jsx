import React from 'react';
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const navLinks = [
  { name: 'Dashboard', path: '/admin' },
  { name: 'User Accounts', path: '/admin/users' },
  { name: 'Academic Terms', path: '/admin/terms' },
  { name: 'Course Catalogue', path: '/admin/catalog' },
  { name: 'Course Offerings', path: '/admin/offerings' },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const { logout } = useAuth();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const isActive = (path) =>
    path === '/admin' ? location.pathname === path : location.pathname.startsWith(path);

  return (
    <div className="flex h-screen bg-[#DAF1DE] text-[#051F20] font-sans">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 bg-[#051F20] text-white flex flex-col shadow-xl">
        <div className="p-6 border-b border-[#163B32]">
          <h2 className="text-2xl font-bold tracking-wide text-[#DAF1DE]">GUC Admin Portal</h2>
          <p className="text-xs text-[#9EC898] mt-1">University Schedule Management</p>
        </div>

        <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
          {navLinks.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className={`block px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                isActive(link.path)
                  ? 'bg-[#236347] text-white shadow-md'
                  : 'text-[#DAF1DE] hover:bg-[#163B32] hover:text-[#9EC898]'
              }`}
            >
              {link.name}
            </Link>
          ))}
        </nav>

        <div className="p-4 border-t border-[#163B32]">
          <Link
            to="/dashboard"
            className="block w-full mb-2 py-2 px-4 text-center text-[#DAF1DE] hover:bg-[#163B32] hover:text-[#9EC898] rounded-lg text-sm font-medium transition"
          >
            My Dashboard
          </Link>
          <button
            onClick={handleLogout}
            className="w-full py-2 px-4 bg-[#0B2926] hover:bg-red-900 text-[#9EC898] hover:text-white rounded-lg text-sm font-semibold transition border border-[#236347]"
          >
            Log Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 shrink-0 bg-[#163B32] text-white flex items-center justify-between px-8 shadow-md">
          <span className="text-sm font-medium text-[#DAF1DE]">
            Role: <strong className="text-[#9EC898]">Administrator</strong>
          </span>
          <Link to="/profile" className="text-sm text-[#DAF1DE] hover:text-[#9EC898] transition">
            View Profile
          </Link>
        </header>

        <main className="flex-1 overflow-x-hidden overflow-y-auto bg-[#DAF1DE] p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}