import API_BASE_URL from "../api.js";
import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";

function ProtectedRoute() {
  const [isAuthenticated, setIsAuthenticated] = useState(null);

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      try {
        const response = await fetch(
         `${API_BASE_URL}/api/admin/me`,
          {
            method: "GET",
            credentials: "include",
          }
        );

        if (active) {
          setIsAuthenticated(response.ok);
        }
      } catch {
        if (active) {
          setIsAuthenticated(false);
        }
      }
    };

    checkSession();

    return () => {
      active = false;
    };
  }, []);

  if (isAuthenticated === null) {
    return (
      <main className="admin-dashboard-page">
        <p className="admin-loading">Verifying admin session...</p>
      </main>
    );
  }

  return isAuthenticated ? <Outlet /> : <Navigate to="/admin/login" replace />;
}

export default ProtectedRoute;
