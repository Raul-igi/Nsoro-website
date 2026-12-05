// LoginPage: the owner's login screen for the admin portal.
// Takes a username or email address and the password, and tells the portal once the
// owner is logged in.
import { useState, type FormEvent } from "react";
import { api, ApiError, type Owner } from "./api";

export function LoginPage({
  onLoggedIn,
}: {
  onLoggedIn: (owner: Owner) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Send the details to the backend; show its message if they're wrong.
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ user: Owner }>("/login/", {
        method: "POST",
        body: { username, password },
      });
      onLoggedIn(result.user);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Couldn't reach the server.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="admin grid place-items-center px-4">
      <form onSubmit={submit} className="admin-card w-full max-w-sm p-7">
        {/* Logo and title. */}
        <span
          className="logo-mark logo-mark--black mx-auto block h-7 w-32"
          aria-hidden="true"
        />
        <h1 className="mt-6 text-center text-xl font-semibold">Admin portal</h1>

        {/* Username or email. */}
        <label className="mt-6 block">
          <span className="admin-label mb-1.5">Username or email</span>
          <input
            className="admin-input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            autoFocus
          />
        </label>

        {/* Password. */}
        <label className="mt-4 block">
          <span className="admin-label mb-1.5">Password</span>
          <input
            className="admin-input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        {/* What went wrong, if anything (read out by screen readers too). */}
        <p role="alert" className="mt-3 min-h-5 text-sm text-[#b03a2e]">
          {error}
        </p>

        <button type="submit" disabled={busy} className="admin-btn mt-2 w-full">
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
    </div>
  );
}
