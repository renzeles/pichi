import { Navigate, Route, Routes } from "react-router-dom";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { JoinPin } from "./pages/JoinPin";
import { HostQuizzes } from "./pages/HostQuizzes";
import { QuizEdit } from "./pages/QuizEdit";
import { HostGame } from "./pages/HostGame";
import { PlayerGame } from "./pages/PlayerGame";
import { useAuth } from "./useAuth";

export default function App() {
  const { loading } = useAuth();
  if (loading) return <div className="empty">Cargando…</div>;

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/play" element={<JoinPin />} />
      <Route path="/login" element={<Login />} />
      <Route path="/host" element={<HostQuizzes />} />
      <Route path="/host/quiz/:id" element={<QuizEdit />} />
      <Route path="/host/launch/:quizId" element={<HostGame />} />
      <Route path="/host/game/:gameId" element={<HostGame />} />
      <Route path="/play/game/:gameId" element={<PlayerGame />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
