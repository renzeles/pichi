import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { getPlayerToken } from "../lib/playerToken";
import type { Answer, Game, Player, Question, Quiz } from "../types";

export function PlayerGame() {
  const { gameId } = useParams();
  const [game, setGame] = useState<Game | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [player, setPlayer] = useState<Player | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [myAnswer, setMyAnswer] = useState<Answer | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!gameId) return;
    const token = getPlayerToken();
    (async () => {
      const { data: g } = await supabase.from("games").select("*").eq("id", gameId).single();
      if (!g) return;
      setGame(g as Game);
      const { data: q } = await supabase.from("quizzes").select("*").eq("id", (g as Game).quiz_id).single();
      setQuiz(q as Quiz);
      const { data: qs } = await supabase.from("questions").select("*").eq("quiz_id", (g as Game).quiz_id).order("order_index");
      setQuestions((qs as Question[]) ?? []);
      const { data: me } = await supabase.from("players").select("*").eq("game_id", gameId).eq("client_token", token).maybeSingle();
      setPlayer(me as Player | null);
      const { data: ps } = await supabase.from("players").select("*").eq("game_id", gameId);
      setPlayers((ps as Player[]) ?? []);
    })();
  }, [gameId]);

  useEffect(() => {
    if (!gameId) return;
    const ch = supabase
      .channel(`pg:${gameId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `id=eq.${gameId}` }, (payload) => {
        setGame(payload.new as Game);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `game_id=eq.${gameId}` }, (payload) => {
        if (payload.eventType === "INSERT") setPlayers((p) => [...p, payload.new as Player]);
        else if (payload.eventType === "UPDATE") {
          setPlayers((p) => p.map((x) => x.id === (payload.new as Player).id ? payload.new as Player : x));
          if (player && (payload.new as Player).id === player.id) setPlayer(payload.new as Player);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [gameId, player?.id]);

  // Reset answer cuando cambia la pregunta
  useEffect(() => {
    setMyAnswer(null);
  }, [game?.current_index]);

  // Timer tick
  useEffect(() => {
    if (game?.status !== "question") return;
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

  if (!game || !quiz) return <div className="empty">Cargando…</div>;
  if (!player) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <h1 className="auth-title">No estás en esta partida</h1>
          <p className="auth-sub">Pedí el PIN al host y entrá desde el inicio.</p>
          <Link to="/play" className="btn btn-primary">Entrar con PIN</Link>
        </div>
      </div>
    );
  }

  const submit = async (i: number) => {
    if (!currentQ || myAnswer) return;
    const { data, error } = await supabase.rpc("submit_answer", {
      p_game_id: game.id,
      p_question_id: currentQ.id,
      p_player_token: getPlayerToken(),
      p_choice_index: i,
    });
    if (error) { alert(error.message); return; }
    if (data) setMyAnswer(data as Answer);
  };

  const ranked = [...players].sort((a, b) => b.score - a.score);
  const myRank = ranked.findIndex((p) => p.id === player.id) + 1;

  // === LOBBY ===
  if (game.status === "lobby") {
    return (
      <div className="player-shell">
        <header className="player-head">
          <div className="brand small">
            <span className="brand-mark">◆</span>
            <span className="brand-name">pichi</span>
          </div>
          <div className="player-nick">{player.nickname}</div>
        </header>
        <main className="player-main center">
          <div className="loader-dots"><span/><span/><span/></div>
          <div className="player-msg">Estás dentro · esperando que empiece</div>
          <div className="player-sub">{players.length} {players.length === 1 ? "jugador" : "jugadores"} en la sala</div>
        </main>
      </div>
    );
  }

  // === QUESTION ===
  if (game.status === "question" && currentQ) {
    return (
      <div className="player-shell">
        <header className="player-head">
          <div className="player-nick">{player.nickname}</div>
          <div className="player-timer">{Math.ceil(secondsLeft)}s</div>
        </header>
        <main className="player-main">
          <div className="player-prompt">{currentQ.prompt}</div>
          {myAnswer ? (
            <div className="player-answered">
              <div className="loader-dots"><span/><span/><span/></div>
              <div className="player-msg">Respuesta enviada</div>
              <div className="player-sub">Esperando al resto…</div>
            </div>
          ) : (
            <div className="player-options">
              {currentQ.options.map((opt, i) => {
                const cls = ["q-red", "q-blue", "q-yellow", "q-green"][i];
                return (
                  <button
                    key={i}
                    className={`player-opt ${cls}`}
                    onClick={() => submit(i)}
                  >
                    <span className="option-letter">{["A","B","C","D"][i]}</span>
                    <span className="player-opt-text">{opt}</span>
                  </button>
                );
              })}
            </div>
          )}
        </main>
      </div>
    );
  }

  // === REVEAL ===
  if (game.status === "reveal" && currentQ) {
    const correct = myAnswer?.choice_index === currentQ.correct_index;
    return (
      <div className="player-shell">
        <header className="player-head">
          <div className="player-nick">{player.nickname}</div>
          <div className="player-score">{player.score} pts</div>
        </header>
        <main className={`player-main center reveal ${correct ? "win" : "lose"}`}>
          <div className="reveal-icon">{correct ? "✓" : "✗"}</div>
          <div className="reveal-status">{correct ? "¡Correcta!" : "Incorrecta"}</div>
          {myAnswer ? (
            <div className="reveal-points">+{myAnswer.points} pts</div>
          ) : (
            <div className="reveal-points faded">no respondiste</div>
          )}
          <div className="reveal-rank">
            Posición <strong>{myRank}</strong> de {players.length}
          </div>
        </main>
      </div>
    );
  }

  // === FINISHED ===
  return (
    <div className="player-shell">
      <header className="player-head">
        <div className="brand small">
          <span className="brand-mark">◆</span>
          <span className="brand-name">pichi</span>
        </div>
      </header>
      <main className="player-main center">
        <div className="finished-eyebrow">Terminó la partida</div>
        <div className="reveal-rank big">
          Quedaste <strong>{myRank}°</strong>
        </div>
        <div className="player-final-score">{player.score} pts</div>
        <ol className="rest-leaderboard small">
          {ranked.slice(0, 5).map((p, i) => (
            <li key={p.id} className={p.id === player.id ? "me" : ""}>
              <span className="r-pos">{i + 1}.</span>
              <span>{p.nickname}</span>
              <strong>{p.score}</strong>
            </li>
          ))}
        </ol>
        <Link to="/" className="btn">Inicio</Link>
      </main>
    </div>
  );
}
