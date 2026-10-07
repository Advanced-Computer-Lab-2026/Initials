import React from 'react';
import { Link } from 'react-router-dom';

const icon = (paths) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7" aria-hidden="true">
    {paths}
  </svg>
);

const modules = [
  {
    title: 'User Accounts',
    path: '/admin/users',
    color: 'bg-[#163B32]',
    icon: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2 .7 3.5 2.6 3.5 5.7" /></>),
  },
  {
    title: 'Academic Terms',
    path: '/admin/terms',
    color: 'bg-[#236347]',
    icon: icon(<><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>),
  },
  {
    title: 'Course Catalogue',
    path: '/admin/catalog',
    color: 'bg-[#0B2926]',
    icon: icon(<><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" /><path d="M9 8h7" /></>),
  },
  {
    title: 'Course Offerings',
    path: '/admin/offerings',
    color: 'bg-[#163B32]',
    icon: icon(<><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><path d="M14 17h6.5M17.25 13.75v6.5" /></>),
  },
];

export default function AdminDashboard() {
  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-3xl font-bold text-[#163B32] mb-8">Welcome, Administrator</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {modules.map((m, i) => (
          <Link
            key={m.path}
            to={m.path}
            style={{ animationDelay: `${i * 80}ms` }}
            className={`${m.color} animate-fadeIn opacity-0 group flex flex-col justify-between gap-10 min-h-[180px] p-7 rounded-2xl border border-[#236347] text-[#DAF1DE] shadow-lg transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-[#9EC898]`}
          >
            <span className="w-14 h-14 rounded-2xl grid place-items-center bg-[#9EC898]/15 text-[#9EC898] transition-colors duration-300 group-hover:bg-[#9EC898] group-hover:text-[#051F20]">
              {m.icon}
            </span>
            <h2 className="text-2xl font-bold">{m.title}</h2>
          </Link>
        ))}
      </div>
    </div>
  );
}