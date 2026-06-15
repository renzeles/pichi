// Token persistente del jugador (sin auth).
// Vive en localStorage para que si recarga la página o vuelve, lo re-identifiquemos.

const KEY = "pichi:player-token";

export function getPlayerToken(): string {
  let t = localStorage.getItem(KEY);
  if (!t) {
    t = crypto.randomUUID();
    localStorage.setItem(KEY, t);
  }
  return t;
}

export function getNickname(): string | null {
  return localStorage.getItem("pichi:nickname");
}

export function setNickname(name: string) {
  localStorage.setItem("pichi:nickname", name);
}
