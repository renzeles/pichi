import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../useAuth";

export function Login() {
  const { user, loading } = useAuth();
  const [email, setEmail] = useState("");

  if (loading) return <div className="empty">Cargando…</div>;
  if (user) return <Navigate to="/host" replace />;
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  const sendMagic = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    setError("");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin + "/host" },
    });
    if (error) { setStatus("error"); setError(error.message); }
    else { setStatus("sent"); }
  };

  const loginGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + "/host" },
    });
    if (error) { setError(error.message); setStatus("error"); }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <Link to="/" className="back-link">← Inicio</Link>
        <h1 className="auth-title">Soy host</h1>
        <p className="auth-sub">para crear quizzes y lanzar partidas</p>
        <div className="rule" />

        <button className="btn btn-google" onClick={loginGoogle}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84c-.21 1.12-.85 2.07-1.8 2.71v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.61z"/>
            <path fill="#34A853" d="M9 18c2.43 0 4.46-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.71H.96v2.33C2.44 15.98 5.48 18 9 18z"/>
            <path fill="#FBBC05" d="M3.97 10.71c-.18-.54-.29-1.12-.29-1.71s.1-1.17.29-1.71V4.96H.96C.35 6.18 0 7.55 0 9s.35 2.82.96 4.04l3.01-2.33z"/>
            <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58C13.46.86 11.43 0 9 0 5.48 0 2.44 2.02.96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/>
          </svg>
          Continuar con Google
        </button>

        <div className="auth-or"><span>o con correo</span></div>

        {status === "sent" ? (
          <div className="ok">Revisá tu correo (<b>{email}</b>) y abrí el enlace.</div>
        ) : (
          <form onSubmit={sendMagic} className="auth-form">
            <input
              type="email"
              required
              placeholder="tu correo"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button className="btn btn-primary" disabled={status === "sending"}>
              {status === "sending" ? "Enviando…" : "Enviar enlace"}
            </button>
            {error && <div className="err">{error}</div>}
          </form>
        )}
      </div>
    </div>
  );
}
