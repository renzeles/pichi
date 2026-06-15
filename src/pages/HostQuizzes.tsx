import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../useAuth";
import type { Quiz, QuizStatus } from "../types";

export function HostQuizzes() {
  const { user, loading: authLoading, signOut } = useAuth();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<QuizStatus>("draft");

  useEffect(() => {
    if (!user) return;
    supabase
      .from("quizzes")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        setQuizzes((data as Quiz[]) ?? []);
        setLoading(false);
      });
  }, [user]);

  const counts = useMemo(() => ({
    draft: quizzes.filter((q) => q.status === "draft").length,
    published: quizzes.filter((q) => q.status === "published").length,
  }), [quizzes]);

  const filtered = useMemo(() => quizzes.filter((q) => q.status === tab), [quizzes, tab]);

  if (authLoading) return <div className="empty">Cargando…</div>;
  if (!user) return <Navigate to="/login" replace />;

  const createQuiz = async () => {
    setCreating(true);
    const { data, error } = await supabase
      .from("quizzes")
      .insert({ owner_id: user.id, title: "Quiz sin título", status: "draft" })
      .select()
      .single();
    setCreating(false);
    if (error || !data) {
      alert(error?.message ?? "No se pudo crear");
      return;
    }
    window.location.href = `/host/quiz/${data.id}`;
  };

  return (
    <div className="host-shell">
      <header className="host-top">
        <Link to="/" className="brand small">
          <span className="brand-mark">◆</span>
          <span className="brand-name">pichi</span>
        </Link>
        <div className="host-user">
          <span className="host-email">{user.email}</span>
          <button className="btn-link" onClick={signOut}>Salir</button>
        </div>
      </header>

      <main className="host-main">
        <div className="host-head">
          <h1 className="page-title">Mis quizzes</h1>
          <button className="btn btn-primary" onClick={createQuiz} disabled={creating}>
            {creating ? "Creando…" : "+ Nuevo quiz"}
          </button>
        </div>

        <div className="tabs">
          <button
            className={`tab ${tab === "draft" ? "active" : ""}`}
            onClick={() => setTab("draft")}
          >
            Borradores <em>{counts.draft}</em>
          </button>
          <button
            className={`tab ${tab === "published" ? "active" : ""}`}
            onClick={() => setTab("published")}
          >
            Listos <em>{counts.published}</em>
          </button>
        </div>

        {loading ? (
          <div className="empty">Cargando…</div>
        ) : filtered.length === 0 ? (
          <div className="empty">
            {tab === "draft" ? (
              <>Sin borradores. Tocá <strong>+ Nuevo quiz</strong> para empezar uno.</>
            ) : (
              <>Todavía no marcaste ningún quiz como listo.</>
            )}
          </div>
        ) : (
          <ul className="quiz-list">
            {filtered.map((q) => (
              <li key={q.id}>
                <Link to={`/host/quiz/${q.id}`} className="quiz-row">
                  <div className="quiz-row-main">
                    <div className="quiz-row-title">{q.title}</div>
                    {q.description && <div className="quiz-row-desc">{q.description}</div>}
                  </div>
                  <span className="quiz-row-cta">
                    {q.status === "draft" ? "Seguir editando →" : "Editar / Lanzar →"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
