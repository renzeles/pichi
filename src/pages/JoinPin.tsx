import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { getPlayerToken, setNickname, getNickname } from "../lib/playerToken";

export function JoinPin() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const initialPin = sp.get("pin") ?? "";
  const [pin, setPin] = useState(initialPin);
  const [nick, setNick] = useState(getNickname() ?? "");
  const [step, setStep] = useState<"pin" | "nick">(initialPin ? "nick" : "pin");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const onPin = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!/^\d{4,8}$/.test(pin)) {
      setError("PIN inválido");
      return;
    }
    setStep("nick");
  };

  const onJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (nick.trim().length < 2) {
      setError("Elegí un nombre");
      return;
    }
    setLoading(true);
    const { data, error: rpcErr } = await supabase.rpc("join_game", {
      p_pin: pin,
      p_nickname: nick.trim(),
      p_token: getPlayerToken(),
    });
    setLoading(false);
    if (rpcErr || !data) {
      setError(rpcErr?.message ?? "No se pudo unir");
      return;
    }
    setNickname(nick.trim());
    nav(`/play/game/${data.game_id}`);
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <Link to="/" className="back-link">← Inicio</Link>
        <h1 className="auth-title">{step === "pin" ? "Ingresá el PIN" : "Tu nombre"}</h1>
        <div className="rule" />

        {step === "pin" ? (
          <form onSubmit={onPin} className="auth-form">
            <input
              autoFocus
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              placeholder="000000"
              className="big-pin"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
            <button className="btn btn-primary">Siguiente</button>
            {error && <div className="err">{error}</div>}
          </form>
        ) : (
          <form onSubmit={onJoin} className="auth-form">
            <input
              autoFocus
              maxLength={20}
              placeholder="Cómo te llaman"
              value={nick}
              onChange={(e) => setNick(e.target.value)}
            />
            <button className="btn btn-primary" disabled={loading}>
              {loading ? "Entrando…" : "Entrar a la partida"}
            </button>
            <button type="button" className="btn-link" onClick={() => setStep("pin")}>
              ← Cambiar PIN
            </button>
            {error && <div className="err">{error}</div>}
          </form>
        )}
      </div>
    </div>
  );
}
