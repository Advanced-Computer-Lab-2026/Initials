import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

const COORDINATOR_LINKS = [
  { to: "/coordinator/templates", label: "Schedule Templates" },
  { to: "/coordinator/templates/new", label: "Create Template" },
  { to: "/coordinator/assign", label: "Assign Students" },
];

export default function Layout() {
  const { user } = useAuth();
  const location = useLocation();

  return (
    <div className="flex min-h-screen bg-gray-50">
      <aside className="flex w-60 flex-col bg-gray-800 text-gray-200">
        <div className="border-b border-gray-700 px-5 py-5 text-lg font-bold tracking-wide text-white">
          ACL Scheduler
        </div>

        <nav className="flex flex-1 flex-col py-3">
          {COORDINATOR_LINKS.map((link) => {
            const active = location.pathname === link.to;
            return (
              <Link
                key={link.to}
                to={link.to}
                className={
                  active
                    ? "bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white"
                    : "px-5 py-2.5 text-sm text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
                }
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gray-700 px-5 py-4 text-xs">
          <div className="font-semibold text-gray-100">
            {user.fullName}
          </div>
          <div className="text-gray-400">{user.role}</div>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-7xl flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}