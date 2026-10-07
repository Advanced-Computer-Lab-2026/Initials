import { createContext, useContext, useState } from "react";

// ⚠️ MOCK AUTH — replace with real Auth team's context when ready.
// The backend's temporary dev mock will accept these headers.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user] = useState({
    role: "Coordinator",
    fullName: "Coordinator User",
    email: "coordinator@guc.edu.eg",
  });

  return (
    <AuthContext.Provider value={{ user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}