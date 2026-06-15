export type GameStatus = "lobby" | "question" | "reveal" | "finished";
export type GameMode = "classic" | "self";

export type QuizStatus = "draft" | "published";

export type Quiz = {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  status: QuizStatus;
  created_at: string;
};

export type Question = {
  id: string;
  quiz_id: string;
  order_index: number;
  prompt: string;
  options: string[];
  correct_index: number;
  time_seconds: number;
};

export type Game = {
  id: string;
  quiz_id: string;
  host_id: string;
  pin: string;
  status: GameStatus;
  mode: GameMode;
  current_index: number;
  question_started_at: string | null;
  created_at: string;
};

export type Player = {
  id: string;
  game_id: string;
  nickname: string;
  client_token: string;
  score: number;
  joined_at: string;
};

export type Answer = {
  id: string;
  game_id: string;
  question_id: string;
  player_id: string;
  choice_index: number;
  ms_taken: number | null;
  points: number;
  answered_at: string;
};
