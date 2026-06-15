import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../useAuth";
import type { Question, Quiz } from "../types";

const Q_COLORS = ["q-red", "q-blue", "q-yellow", "q-green"];

export function QuizEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      supabase.from("quizzes").select("*").eq("id", id).single(),
      supabase.from("questions").select("*").eq("quiz_id", id).order("order_index"),
    ]).then(([qz, qs]) => {
      setQuiz(qz.data as Quiz);
      setQuestions(((qs.data as Question[]) ?? []).map((x) => ({
        ...x,
        options: Array.isArray(x.options) ? x.options : ["", "", "", ""],
      })));
      setLoading(false);
    });
  }, [id]);

  if (authLoading || loading) return <div className="empty">Cargando…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!quiz) return <div className="empty">Quiz no encontrado</div>;

  const saveQuizMeta = async (patch: Partial<Quiz>) => {
    setSavingQuiz(true);
    const next = { ...quiz, ...patch };
    setQuiz(next);
    await supabase.from("quizzes").update(patch).eq("id", quiz.id);
    setSavingQuiz(false);
    setSavedAt(Date.now());
  };

  const addQuestion = async () => {
    const order = questions.length;
    const { data, error } = await supabase
      .from("questions")
      .insert({
        quiz_id: quiz.id,
        order_index: order,
        prompt: "",
        options: ["", "", "", ""],
        correct_index: 0,
        time_seconds: 20,
      })
      .select()
      .single();
    if (error || !data) return alert(error?.message);
    setQuestions([...questions, data as Question]);
  };

  const updateQuestion = async (qid: string, patch: Partial<Question>) => {
    setQuestions((qs) => qs.map((q) => (q.id === qid ? { ...q, ...patch } : q)));
    await supabase.from("questions").update(patch).eq("id", qid);
    setSavedAt(Date.now());
  };

  const deleteQuestion = async (qid: string) => {
    if (!confirm("¿Borrar esta pregunta?")) return;
    setQuestions((qs) => qs.filter((q) => q.id !== qid));
    await supabase.from("questions").delete().eq("id", qid);
  };

  const deleteQuiz = async () => {
    if (!confirm("¿Borrar el quiz entero? Esta acción no se puede deshacer.")) return;
    await supabase.from("quizzes").delete().eq("id", quiz.id);
    nav("/host");
  };

  return (
    <div className="host-shell">
      <header className="host-top">
        <Link to="/host" className="brand small">
          <span className="brand-mark">◆</span>
          <span className="brand-name">pichi</span>
        </Link>
        <div className="host-user">
          {savingQuiz ? "Guardando…" : savedAt ? "Guardado ✓" : ""}
        </div>
      </header>

      <main className="host-main">
        <Link to="/host" className="back-link">← Mis quizzes</Link>

        <div className="quiz-meta">
          <input
            className="quiz-title-input"
            value={quiz.title}
            onChange={(e) => saveQuizMeta({ title: e.target.value })}
            placeholder="Título del quiz"
          />
          <textarea
            className="quiz-desc-input"
            value={quiz.description ?? ""}
            onChange={(e) => saveQuizMeta({ description: e.target.value })}
            placeholder="Descripción (opcional)"
            rows={2}
          />
        </div>

        <div className="questions-list">
          {questions.map((q, idx) => (
            <QuestionEditor
              key={q.id}
              q={q}
              n={idx + 1}
              onChange={(patch) => updateQuestion(q.id, patch)}
              onDelete={() => deleteQuestion(q.id)}
            />
          ))}
        </div>

        <button className="btn btn-add-q" onClick={addQuestion}>
          + Agregar pregunta
        </button>

        <div className="quiz-actions">
          <button className="btn btn-danger" onClick={deleteQuiz}>
            Borrar quiz
          </button>
          <div className="quiz-actions-right">
            {quiz.status === "draft" ? (
              <button
                className="btn"
                disabled={questions.length === 0 || !quiz.title.trim()}
                onClick={() => saveQuizMeta({ status: "published" })}
              >
                Marcar como listo
              </button>
            ) : (
              <button
                className="btn"
                onClick={() => saveQuizMeta({ status: "draft" })}
              >
                Volver a borrador
              </button>
            )}
            <button
              className="btn btn-primary"
              disabled={questions.length === 0 || !quiz.title.trim()}
              onClick={() => nav(`/host/launch/${quiz.id}`)}
            >
              Lanzar partida →
            </button>
          </div>
        </div>

        <div className="quiz-status-pill">
          Estado: <strong>{quiz.status === "draft" ? "Borrador" : "Listo"}</strong>
        </div>
      </main>
    </div>
  );
}

function QuestionEditor({
  q,
  n,
  onChange,
  onDelete,
}: {
  q: Question;
  n: number;
  onChange: (patch: Partial<Question>) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(q);

  // Debounced save on text fields
  useEffect(() => {
    setDraft(q);
  }, [q.id]);

  const updateOption = (i: number, val: string) => {
    const opts = [...draft.options];
    opts[i] = val;
    setDraft({ ...draft, options: opts });
    onChange({ options: opts });
  };

  return (
    <div className="question-card">
      <div className="question-head">
        <span className="question-n">Pregunta {n}</span>
        <div className="question-meta">
          <label className="time-input">
            <span>Tiempo</span>
            <input
              type="number"
              min={5}
              max={120}
              value={draft.time_seconds}
              onChange={(e) => {
                const v = Math.max(5, Math.min(120, Number(e.target.value) || 20));
                setDraft({ ...draft, time_seconds: v });
                onChange({ time_seconds: v });
              }}
            />
            <small>seg</small>
          </label>
          <button className="btn-icon-danger" onClick={onDelete} aria-label="Borrar">
            ×
          </button>
        </div>
      </div>

      <textarea
        className="question-prompt"
        value={draft.prompt}
        onChange={(e) => {
          setDraft({ ...draft, prompt: e.target.value });
          onChange({ prompt: e.target.value });
        }}
        placeholder="Escribí la pregunta…"
        rows={2}
      />

      <div className="options-grid">
        {draft.options.map((opt, i) => (
          <label key={i} className={`option-input ${Q_COLORS[i]} ${draft.correct_index === i ? "correct" : ""}`}>
            <input
              type="radio"
              name={`correct-${q.id}`}
              checked={draft.correct_index === i}
              onChange={() => {
                setDraft({ ...draft, correct_index: i });
                onChange({ correct_index: i });
              }}
            />
            <input
              type="text"
              value={opt}
              onChange={(e) => updateOption(i, e.target.value)}
              placeholder={`Opción ${i + 1}`}
            />
          </label>
        ))}
      </div>

      <div className="question-hint">
        Tocá el círculo de la opción correcta.
      </div>
    </div>
  );
}
