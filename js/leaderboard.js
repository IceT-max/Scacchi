'use strict';

// JSONBIN_KEY e JSONBIN_BIN_ID sono definiti in js/config.js (escluso da git)
const JSONBIN_BASE = 'https://api.jsonbin.io/v3';

// ── LeaderboardManager ────────────────────────────────────────────────────

class LeaderboardManager {
  constructor() {
    this._cache = null;
  }

  get configured() {
    return !JSONBIN_KEY.includes("YOUR") && !JSONBIN_BIN_ID.includes("YOUR");
  }

  async load() {
    if (!this.configured) return [];
    try {
      const res = await fetch(`${JSONBIN_BASE}/b/${JSONBIN_BIN_ID}/latest`, {
        headers: {
          "X-Master-Key": JSONBIN_KEY,
          "X-Bin-Meta": "false",
        },
      });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      this._cache = Array.isArray(data.leaderboard) ? data.leaderboard : [];
      return this._cache;
    } catch (e) {
      console.warn("[Leaderboard] load error:", e);
      return [];
    }
  }

  async save(entry) {
    if (!this.configured) return false;
    try {
      const current = await this.load();
      const entries = [...current, entry];
      const res = await fetch(`${JSONBIN_BASE}/b/${JSONBIN_BIN_ID}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-Master-Key": JSONBIN_KEY,
        },
        body: JSON.stringify({ leaderboard: entries }),
      });
      if (!res.ok) throw new Error(res.status);
      this._cache = entries;
      return true;
    } catch (e) {
      console.warn("[Leaderboard] save error:", e);
      return false;
    }
  }

  // Returns entries for a given difficulty, sorted best first (fewest moves, then fastest time)
  filterAndSort(entries, difficulty) {
    return entries
      .filter((e) => e.difficulty === difficulty)
      .sort((a, b) =>
        a.moves !== b.moves ? a.moves - b.moves : a.time - b.time,
      )
      .slice(0, 15);
  }

  static formatTime(seconds) {
    const m = Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  static formatDate(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString("it-IT", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
      });
    } catch {
      return "–";
    }
  }
}
