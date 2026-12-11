import API_BASE_URL from "../api.js";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./Admin.css";

function AdminLogin() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    try {
      setIsLoading(true);

      const response = await fetch(
        `${API_BASE_URL}/api/admin/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify({
            email: email.trim(),
            password,
          }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message || "Login failed. Please try again."
        );
      }

      setPassword("");
      navigate("/admin/dashboard", { replace: true });

    } catch (err) {
      console.error("Admin login error:", err);

      setError(
        err instanceof TypeError
          ? "Unable to connect to the server. Please try again later."
          : err.message || "Login failed. Please try again."
      );

    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="admin-auth-page">
      <section className="admin-auth-card">
        <div className="admin-auth-header">
          <span className="admin-eyebrow">SECURE ACCESS</span>
          <h1>Admin Login</h1>
          <p>Sign in to manage your payments and messages.</p>
        </div>

        <form onSubmit={handleSubmit} className="admin-auth-form">
          <div className="admin-form-group">
            <label htmlFor="admin-email">Email address</label>
            <input
              id="admin-email"
              type="email"
              placeholder="Enter admin email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className="admin-form-group">
            <label htmlFor="admin-password">Password</label>
            <input
              id="admin-password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <p className="admin-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="admin-submit-button"
            disabled={isLoading}
          >
            {isLoading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="admin-auth-footer">
          Paid Message System · Administration
        </p>
      </section>
    </main>
  );
}

export default AdminLogin;
