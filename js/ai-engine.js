'use strict';

class ChessAI {
    constructor(difficulty = 'medium') {
        this.difficulty  = difficulty;
        this.nodesSearched = 0;
        // Depths reduced: easy/medium intentionally weak
        this._depths = { easy: 1, medium: 1, hard: 2, expert: 3 };
    }

    // ── Piece values (centipawns) ────────────────────────────────────────────
    static VAL = { 1: 100, 2: 320, 3: 330, 4: 500, 5: 900, 6: 20000 };

    // ── Piece-square tables (from white's POV, row 0 = rank 8) ──────────────
    static PST = {
        1: [  // Pawn
             0,  0,  0,  0,  0,  0,  0,  0,
            50, 50, 50, 50, 50, 50, 50, 50,
            10, 10, 20, 30, 30, 20, 10, 10,
             5,  5, 10, 25, 25, 10,  5,  5,
             0,  0,  0, 20, 20,  0,  0,  0,
             5, -5,-10,  0,  0,-10, -5,  5,
             5, 10, 10,-20,-20, 10, 10,  5,
             0,  0,  0,  0,  0,  0,  0,  0
        ],
        2: [  // Knight
            -50,-40,-30,-30,-30,-30,-40,-50,
            -40,-20,  0,  0,  0,  0,-20,-40,
            -30,  0, 10, 15, 15, 10,  0,-30,
            -30,  5, 15, 20, 20, 15,  5,-30,
            -30,  0, 15, 20, 20, 15,  0,-30,
            -30,  5, 10, 15, 15, 10,  5,-30,
            -40,-20,  0,  5,  5,  0,-20,-40,
            -50,-40,-30,-30,-30,-30,-40,-50
        ],
        3: [  // Bishop
            -20,-10,-10,-10,-10,-10,-10,-20,
            -10,  0,  0,  0,  0,  0,  0,-10,
            -10,  0,  5, 10, 10,  5,  0,-10,
            -10,  5,  5, 10, 10,  5,  5,-10,
            -10,  0, 10, 10, 10, 10,  0,-10,
            -10, 10, 10, 10, 10, 10, 10,-10,
            -10,  5,  0,  0,  0,  0,  5,-10,
            -20,-10,-10,-10,-10,-10,-10,-20
        ],
        4: [  // Rook
             0,  0,  0,  0,  0,  0,  0,  0,
             5, 10, 10, 10, 10, 10, 10,  5,
            -5,  0,  0,  0,  0,  0,  0, -5,
            -5,  0,  0,  0,  0,  0,  0, -5,
            -5,  0,  0,  0,  0,  0,  0, -5,
            -5,  0,  0,  0,  0,  0,  0, -5,
            -5,  0,  0,  0,  0,  0,  0, -5,
             0,  0,  0,  5,  5,  0,  0,  0
        ],
        5: [  // Queen
            -20,-10,-10, -5, -5,-10,-10,-20,
            -10,  0,  0,  0,  0,  0,  0,-10,
            -10,  0,  5,  5,  5,  5,  0,-10,
             -5,  0,  5,  5,  5,  5,  0, -5,
              0,  0,  5,  5,  5,  5,  0, -5,
            -10,  5,  5,  5,  5,  5,  0,-10,
            -10,  0,  5,  0,  0,  0,  0,-10,
            -20,-10,-10, -5, -5,-10,-10,-20
        ],
        6: [  // King (middlegame — castle safety)
            -30,-40,-40,-50,-50,-40,-40,-30,
            -30,-40,-40,-50,-50,-40,-40,-30,
            -30,-40,-40,-50,-50,-40,-40,-30,
            -30,-40,-40,-50,-50,-40,-40,-30,
            -20,-30,-30,-40,-40,-30,-30,-20,
            -10,-20,-20,-20,-20,-20,-20,-10,
             20, 20,  0,  0,  0,  0, 20, 20,
             20, 30, 10,  0,  0, 10, 30, 20
        ],
    };

    _pstValue(type, row, col, color) {
        const tbl = ChessAI.PST[type];
        if (!tbl) return 0;
        // Flip rows for black (black's strong squares mirror white's)
        const idx = color === WHITE ? row * 8 + col : (7 - row) * 8 + col;
        return tbl[idx] ?? 0;
    }

    // ── Static evaluation from current player's perspective ─────────────────
    evaluate(engine) {
        let score = 0;
        const usePST = (this.difficulty === 'hard' || this.difficulty === 'expert');
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const p = engine.get(r, c);
                if (!p) continue;
                const color = engine.colorOf(p);
                const type  = engine.typeOf(p);
                const pst   = usePST ? this._pstValue(type, r, c, color) : 0;
                score += color * (ChessAI.VAL[type] + pst);
            }
        }
        return score * engine.currentTurn;
    }

    // ── Negamax with alpha-beta ──────────────────────────────────────────────
    _negamax(engine, depth, alpha, beta) {
        this.nodesSearched++;

        if (depth === 0) return this.evaluate(engine);

        const moves = engine.getLegalMoves();

        if (moves.length === 0) {
            if (engine.isInCheck()) return -100000 - depth; // prefer shorter mates
            return 0; // stalemate
        }

        // Move ordering: captures first, then castling
        moves.sort((a, b) => {
            const va = (a.capture ? ChessAI.VAL[engine.typeOf(a.capture)] : 0) + (a.isCastleK || a.isCastleQ ? 50 : 0);
            const vb = (b.capture ? ChessAI.VAL[engine.typeOf(b.capture)] : 0) + (b.isCastleK || b.isCastleQ ? 50 : 0);
            return vb - va;
        });

        let best = -Infinity;
        for (const move of moves) {
            const saved = engine._applyMove(move);
            const score = -this._negamax(engine, depth - 1, -beta, -alpha);
            engine._undoMove(saved);

            if (score > best) best = score;
            if (score > alpha) alpha = score;
            if (alpha >= beta) break; // beta cutoff
        }
        return best;
    }

    // ── Public: get best move for current position ───────────────────────────
    getBestMove(engine) {
        const depth = this._depths[this.difficulty] ?? 2;
        this.nodesSearched = 0;

        const moves = engine.getLegalMoves();
        if (!moves.length) return null;

        // Easy: 85% random — intentionally weak and unpredictable
        if (this.difficulty === 'easy' && Math.random() < 0.85)
            return moves[Math.floor(Math.random() * moves.length)];

        // Medium: 50% random — occasional blunders
        if (this.difficulty === 'medium' && Math.random() < 0.50)
            return moves[Math.floor(Math.random() * moves.length)];

        // Move ordering at root
        moves.sort((a, b) =>
            (b.capture ? ChessAI.VAL[engine.typeOf(b.capture)] : 0) -
            (a.capture ? ChessAI.VAL[engine.typeOf(a.capture)] : 0)
        );

        let bestMove  = moves[0];
        let bestScore = -Infinity;
        const alpha   = -Infinity;
        const beta    = Infinity;

        for (const move of moves) {
            const saved = engine._applyMove(move);
            const score = -this._negamax(engine, depth - 1, -beta, -bestScore);
            engine._undoMove(saved);

            if (score > bestScore) {
                bestScore = score;
                bestMove  = move;
            }
        }

        return bestMove;
    }

    // Async wrapper to avoid blocking the UI thread on deeper searches
    getBestMoveAsync(engine, onDone) {
        setTimeout(() => {
            const move = this.getBestMove(engine);
            onDone(move);
        }, 0);
    }
}
