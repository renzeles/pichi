import { Link } from "react-router-dom";

export function Home() {
  return (
    <div className="home">
      <header className="home-head">
        <div className="brand">
          <span className="brand-mark">◆</span>
          <span className="brand-name">pichi</span>
        </div>
        <p className="brand-tag">trivia en vivo</p>
      </header>

      <main className="home-cards">
        <Link to="/play" className="home-card home-card-player">
          <div className="home-card-eyebrow">soy jugador</div>
          <div className="home-card-title">Entrar con PIN</div>
          <div className="home-card-desc">
            Ingresá el código que te dio el host y sumate a la partida.
          </div>
          <div className="home-card-cta">
            <span>Jugar</span>
            <span aria-hidden>→</span>
          </div>
        </Link>

        <Link to="/host" className="home-card home-card-host">
          <div className="home-card-eyebrow">soy host</div>
          <div className="home-card-title">Crear un quiz</div>
          <div className="home-card-desc">
            Armá preguntas y lanzá una partida en vivo.
          </div>
          <div className="home-card-cta">
            <span>Empezar</span>
            <span aria-hidden>→</span>
          </div>
        </Link>
      </main>

      <footer className="home-foot">
        <span>pichi</span>
        <span className="dot">·</span>
        <span>v0.1</span>
      </footer>
    </div>
  );
}
