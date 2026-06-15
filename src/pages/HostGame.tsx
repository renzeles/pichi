import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../useAuth";
import type { Answer, Game, Player, Question, Quiz } from "../types";

export function HostGame() {
  const { quizId, gameId } = useParams();
  const nav = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  // Crea el game si entramos via /host/launch/:quizId
  useEffect(() => {
    let cancel = false;
    (async () => {
      if (!user) return;
      if (gameId) {
        const { data: g } = await supabase.from("games").select("*").eq("id", gameId).single();
        if (cancel) return;
        if (g) {
          setGame(g as Game);
          const { data: q } = await supabase.from("quizzes").select("*").eq("id", (g as Game).quiz_id).single();
          const { data: qs } = await supabase.from("questions").select("*").eq("quiz_id", (g as Game).quiz_id).order("order_index");
          setQuiz(q as Quiz);
          setQuestions((qs as Question[]) ?? []);
        }
        return;
      }
      if (quizId) {
        const { data: q } = await supabase.from("quizzes").select("*").eq("id", quizId).single();
        const { data: qs } = await supabase.from("questions").select("*").eq("quiz_id", quizId).order("order_index");
        if (cancel || !q) return;
        setQuiz(q as Quiz);
        setQuestions((qs as Question[]) ?? []);

        const { data: pin } = await supabase.rpc("generate_pin");
        const { data: gNew, error } = await supabase
          .from("games")
          .insert({
            quiz_id: quizId,
            host_id: user.id,
            pin: pin as string,
            status: "lobby",
            mode: "classic",
            current_index: -1,
          })
          .select()
          .single();
        if (error || !gNew) {
          alert(error?.message ?? "No se pudo crear la partida");
          nav("/host");
          return;
        }
        if (cancel) return;
        setGame(gNew as Game);
        // limpia la URL: /host/launch/:quizId → /host/game/:id
        nav(`/host/game/${(gNew as Game).id}`, { replace: true });
      }
    })();
    return () => { cancel = true; };
  }, [user, quizId, gameId, nav]);

  // Realtime: players + game updates + answers
  useEffect(() => {
    if (!game) return;
    supabase.from("players").select("*").eq("game_id", game.id).then(({ data }) => {
      setPlayers((data as Player[]) ?? []);
    });
    const ch = supabase
      .channel(`g:${game.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `game_id=eq.${game.id}` }, (payload) => {
        if (payload.eventType === "INSERT") setPlayers((p) => [...p, payload.new as Player]);
        else if (payload.eventType === "UPDATE") setPlayers((p) => p.map((x) => x.id === (payload.new as Player).id ? payload.new as Player : x));
        else if (payload.eventType === "DELETE") setPlayers((p) => p.filter((x) => x.id !== (payload.old as Player).id));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `id=eq.${game.id}` }, (payload) => {
        setGame(payload.new as Game);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "answers", filter: `game_id=eq.${game.id}` }, (payload) => {
        setAnswers((a) => [...a, payload.new as Answer]);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [game?.id]);

  // Timer tick
  useEffect(() => {
    if (!game || game.status !== "question") return;
    const i = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(i);
  }, [game?.status]);

  const currentQ = useMemo(() => {
    if (!game || game.current_index < 0) return null;
    return questions[game.current_index] ?? null;
  }, [game, questions]);

  const secondsLeft = useMemo(() => {
    if (!game || !currentQ || !game.question_started_at) return 0;
    const elapsed = (Date.now() - new Date(game.question_started_at).getTime()) / 1000;
    return Math.max(0, currentQ.time_seconds - elapsed);
  }, [game, currentQ, tick]);

  // Auto-cerrar pregunta al cumplirse el tiempo o cuando todos respondieron
  useEffect(() => {
    if (!game || game.status !== "question" || !currentQ) return;
    const answeredCount = answers.filter((a) => a.question_id === currentQ.id).length;
    if (secondsLeft <= 0 || answeredCount >= players.length) {
      supabase.from("games").update({ status: "reveal" }).eq("id", game.id);
    }
  }, [secondsLeft, answers, players.length, game?.status, currentQ?.id]);

  if (authLoading) return <div className="empty">Cargando…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!game || !quiz) return <div className="empty">Cargando partida…</div>;

  const start = async () => {
    if (questions.length === 0) return;
    setBusy(true);
    await supabase.from("games").update({
      status: "question",
      current_index: 0,
      question_started_at: new Date().toISOString(),
    }).eq("id", game.id);
    setBusy(false);
  };

  const next = async () => {
    if (!game) return;
    const idx = game.current_index + 1;
    if (idx >= questions.length) {
      await supabase.from("games").update({ status: "finished" }).eq("id", game.id);
      return;
    }
    await supabase.from("games").update({
      status: "question",
      current_index: idx,
      question_started_at: new Date().toISOString(),
    }).eq("id", game.id);
  };

  const cancel = async () => {
    if (!confirm("¿Cancelar la partida?")) return;
    await supabase.from("games").delete().eq("id", game.id);
    nav("/host");
  };

  const ansForCurrent = currentQ ? answers.filter((a) => a.question_id === currentQ.id) : [];
  const ranked = [...players].sort((a, b) => b.score - a.score);

  // === LOBBY ===
  if (game.status === "lobby") {
    return (
      <div className="game-shell">
        <header className="game-top">
          <Link to="/host" className="brand small">
            <span className="brand-mark">◆</span>
            <span className="brand-name">pichi</span>
          </Link>
          <button className="btn-link" onClick={cancel}>Cancelar</button>
        </header>

        <main className="lobby">
          <div className="lobby-quiz">{quiz.title}</div>

          <div className="lobby-join">
            <div className="lobby-join-text">
              <div className="lobby-pin-label">PIN para unirse</div>
              <div className="lobby-pin">{game.pin}</div>
              <div className="lobby-url">{window.location.host}/play</div>
            </div>
            <div className="lobby-qr">
              <QRCodeSVG
                value={`${window.location.origin}/play?pin=${game.pin}`}
                size={180}
                bgColor="#0d0a14"
                fgColor="#f1e9ff"
                level="M"
                marginSize={2}
              />
              <div className="lobby-qr-cap">Escaneá para entrar</div>
            </div>
          </div>

          <div className="lobby-players">
            <div className="lobby-players-head">
              <span>Jugadores</span>
              <em>{players.length}</em>
            </div>
            {players.length === 0 ? (
              <div className="empty small">Esperando que se sumen…</div>
            ) : (
              <ul className="lobby-list">
                {players.map((p) => (
                  <li key={p.id}>{p.nickname}</li>
                ))}
              </ul>
            )}
          </div>

          <button
            className="btn btn-primary btn-xl"
            onClick={start}
            disabled={busy || players.length === 0}
          >
            Empezar partida →
          </button>
          {players.length === 0 && (
            <div className="hint">Necesitás al menos 1 jugador para empezar.</div>
          )}
        </main>
      </div>
    );
  }

  // === QUESTION / REVEAL ===
  if (game.status === "question" || game.status === "reveal") {
    return (
      <div className="game-shell">
        <header className="game-top">
          <div className="brand small">
            <span className="brand-mark">◆</span>
            <span className="brand-name">{quiz.title}</span>
          </div>
          <div className="game-progress">
            Pregunta {game.current_index + 1}/{questions.length}
          </div>
        </header>

        <main className="game-main">
          {currentQ && (
            <>
              <h2 className="game-prompt">{currentQ.prompt}</h2>

              {game.status === "question" ? (
                <>
                  <div className="game-timer">
                    <div
                      className="game-timer-bar"
                      style={{ width: `${(secondsLeft / currentQ.time_seconds) * 100}%` }}
                    />
                    <div className="game-timer-num">{Math.ceil(secondsLeft)}</div>
                  </div>
                  <div className="game-counter">
                    {ansForCurrent.length} / {players.length} respondieron
                  </div>
                  <div className="options-grid options-grid-display">
                    {currentQ.options.map((opt, i) => {
                      const cls = ["q-red", "q-blue", "q-yellow", "q-green"][i];
                      return (
                        <div key={i} className={`option-display ${cls}`}>
                          <span className="option-letter">{["A","B","C","D"][i]}</span>
                          <span>{opt}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="reveal-correct">
                    Respuesta correcta: <strong>{currentQ.options[currentQ.correct_index]}</strong>
                  </div>
                  <div className="options-grid options-grid-display">
                    {currentQ.options.map((opt, i) => {
                      const cls = ["q-red", "q-blue", "q-yellow", "q-green"][i];
                      const isCorrect = i === currentQ.correct_index;
                      const count = ansForCurrent.filter((a) => a.choice_index === i).length;
                      return (
                        <div key={i} className={`option-display ${cls} ${isCorrect ? "is-correct" : "is-wrong"}`}>
                          <span className="option-letter">{["A","B","C","D"][i]}</span>
                          <span>{opt}</span>
                          <span className="option-count">{count}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="reveal-leaderboard">
                    <h3>Posiciones</h3>
                    <ol>
                      {ranked.slice(0, 5).map((p) => (
                        <li key={p.id}>
                          <span>{p.nickname}</span>
                          <strong>{p.score}</strong>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <button className="btn btn-primary btn-xl" onClick={next}>
                    {game.current_index + 1 >= questions.length ? "Terminar →" : "Siguiente →"}
                  </button>
                </>
              )}
            </>
          )}
        </main>
      </div>
    );
  }

  // === FINISHED ===
  return (
    <div className="game-shell">
      <header className="game-top">
        <Link to="/host" className="brand small">
          <span className="brand-mark">◆</span>
          <span className="brand-name">pichi</span>
        </Link>
      </header>

      <main className="game-main finished">
        <div className="finished-eyebrow">Partida terminada</div>
        <h1 className="finished-title">{quiz.title}</h1>

        <div className="podium">
          {ranked.slice(0, 3).map((p, i) => (
            <div key={p.id} className={`podium-step pos-${i + 1}`}>
              <div className="podium-pos">{i + 1}</div>
              <div className="podium-name">{p.nickname}</div>
              <div className="podium-score">{p.score} pts</div>
            </div>
          ))}
        </div>

        {ranked.length > 3 && (
          <ol className="rest-leaderboard">
            {ranked.slice(3).map((p, i) => (
              <li key={p.id}>
                <span className="r-pos">{i + 4}.</span>
                <span>{p.nickname}</span>
                <strong>{p.score} pts</strong>
              </li>
            ))}
          </ol>
        )}

        <Link to="/host" className="btn btn-primary btn-xl">Volver a mis quizzes</Link>
      </main>
    </div>
  );
}
