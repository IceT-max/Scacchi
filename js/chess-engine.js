'use strict';

// Piece types
const EMPTY  = 0;
const PAWN   = 1;
const KNIGHT = 2;
const BISHOP = 3;
const ROOK   = 4;
const QUEEN  = 5;
const KING   = 6;

// Colors
const WHITE =  1;
const BLACK = -1;

// Piece names for UI
const PIECE_NAMES = {
    1: 'Pedone', 2: 'Cavallo', 3: 'Alfiere', 4: 'Torre', 5: 'Regina', 6: 'Re'
};
const PIECE_SYMBOLS = {
    white: { 1: '♙', 2: '♘', 3: '♗', 4: '♖', 5: '♕', 6: '♔' },
    black: { 1: '♟', 2: '♞', 3: '♝', 4: '♜', 5: '♛', 6: '♚' }
};
const PIECE_LETTERS = { 2: 'C', 3: 'A', 4: 'T', 5: 'D', 6: 'R' };

class ChessEngine {
    constructor() {
        this.reset();
    }

    reset() {
        // board[row][col], row 0 = rank 8 (black back rank), row 7 = rank 1 (white back rank)
        // positive = white, negative = black
        this.board = Array.from({ length: 8 }, () => new Array(8).fill(0));
        this._setupInitialPosition();

        this.currentTurn  = WHITE;
        this.castling     = { wK: true, wQ: true, bK: true, bQ: true };
        this.enPassant    = null;   // { row, col } of the en-passant capture square
        this.halfMoves    = 0;      // 50-move rule
        this.fullMoves    = 1;
        this.history      = [];     // array of { move, savedState }
        this.gameState    = 'playing'; // 'playing'|'check'|'checkmate'|'stalemate'|'draw'
    }

    _setupInitialPosition() {
        const backRank = [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK];
        for (let c = 0; c < 8; c++) {
            this.board[0][c] = -backRank[c];
            this.board[1][c] = -PAWN;
            this.board[6][c] =  PAWN;
            this.board[7][c] =  backRank[c];
        }
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    get(r, c) { return (r >= 0 && r < 8 && c >= 0 && c < 8) ? this.board[r][c] : null; }
    set(r, c, v) { this.board[r][c] = v; }

    colorOf(p)  { return p > 0 ? WHITE : p < 0 ? BLACK : 0; }
    typeOf(p)   { return Math.abs(p); }
    inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }

    // ── move creation ───────────────────────────────────────────────────────

    _mv(fr, fc, tr, tc, opts = {}) {
        return {
            from: { r: fr, c: fc },
            to:   { r: tr, c: tc },
            piece: this.get(fr, fc),
            capture:         opts.capture         ?? null,
            promotion:       opts.promotion        ?? null,
            isEnPassant:     opts.isEnPassant      ?? false,
            isCastleK:       opts.isCastleK        ?? false,
            isCastleQ:       opts.isCastleQ        ?? false,
            isDoublePush:    opts.isDoublePush     ?? false,
        };
    }

    // ── pseudo-legal move generators ────────────────────────────────────────

    _pawnMoves(r, c, color, acc) {
        const dir   = color === WHITE ? -1 : 1;
        const start = color === WHITE ? 6 : 1;
        const promo = color === WHITE ? 0 : 7;
        const nr    = r + dir;

        if (!this.inBounds(nr, c)) return;

        // Forward single push
        if (!this.get(nr, c)) {
            if (nr === promo) {
                for (const pt of [QUEEN, ROOK, BISHOP, KNIGHT])
                    acc.push(this._mv(r, c, nr, c, { promotion: pt * color }));
            } else {
                acc.push(this._mv(r, c, nr, c));
                // Double push
                if (r === start && !this.get(nr + dir, c))
                    acc.push(this._mv(r, c, nr + dir, c, { isDoublePush: true }));
            }
        }

        // Captures
        for (const dc of [-1, 1]) {
            const nc = c + dc;
            if (!this.inBounds(nr, nc)) continue;
            const tgt = this.get(nr, nc);
            // Regular capture
            if (tgt && this.colorOf(tgt) !== color) {
                if (nr === promo) {
                    for (const pt of [QUEEN, ROOK, BISHOP, KNIGHT])
                        acc.push(this._mv(r, c, nr, nc, { capture: tgt, promotion: pt * color }));
                } else {
                    acc.push(this._mv(r, c, nr, nc, { capture: tgt }));
                }
            }
            // En passant
            if (this.enPassant && this.enPassant.r === nr && this.enPassant.c === nc) {
                const epPawn = this.get(r, nc); // the pawn being captured
                acc.push(this._mv(r, c, nr, nc, { isEnPassant: true, capture: epPawn }));
            }
        }
    }

    _knightMoves(r, c, color, acc) {
        for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
            const nr = r + dr, nc = c + dc;
            if (!this.inBounds(nr, nc)) continue;
            const tgt = this.get(nr, nc);
            if (this.colorOf(tgt) === color) continue;
            acc.push(this._mv(r, c, nr, nc, { capture: tgt || null }));
        }
    }

    _slideMoves(r, c, color, dirs, acc) {
        for (const [dr, dc] of dirs) {
            let nr = r + dr, nc = c + dc;
            while (this.inBounds(nr, nc)) {
                const tgt = this.get(nr, nc);
                if (tgt) {
                    if (this.colorOf(tgt) !== color)
                        acc.push(this._mv(r, c, nr, nc, { capture: tgt }));
                    break;
                }
                acc.push(this._mv(r, c, nr, nc));
                nr += dr; nc += dc;
            }
        }
    }

    _bishopMoves(r, c, color, acc) {
        this._slideMoves(r, c, color, [[-1,-1],[-1,1],[1,-1],[1,1]], acc);
    }
    _rookMoves(r, c, color, acc) {
        this._slideMoves(r, c, color, [[-1,0],[1,0],[0,-1],[0,1]], acc);
    }
    _queenMoves(r, c, color, acc) {
        this._slideMoves(r, c, color, [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]], acc);
    }

    _kingMoves(r, c, color, acc) {
        for (const [dr, dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
            const nr = r + dr, nc = c + dc;
            if (!this.inBounds(nr, nc)) continue;
            const tgt = this.get(nr, nc);
            if (this.colorOf(tgt) === color) continue;
            acc.push(this._mv(r, c, nr, nc, { capture: tgt || null }));
        }

        // Castling
        if (color === WHITE && r === 7 && c === 4) {
            if (this.castling.wK && !this.get(7,5) && !this.get(7,6) && this.get(7,7) === ROOK)
                acc.push(this._mv(7, 4, 7, 6, { isCastleK: true }));
            if (this.castling.wQ && !this.get(7,3) && !this.get(7,2) && !this.get(7,1) && this.get(7,0) === ROOK)
                acc.push(this._mv(7, 4, 7, 2, { isCastleQ: true }));
        }
        if (color === BLACK && r === 0 && c === 4) {
            if (this.castling.bK && !this.get(0,5) && !this.get(0,6) && this.get(0,7) === -ROOK)
                acc.push(this._mv(0, 4, 0, 6, { isCastleK: true }));
            if (this.castling.bQ && !this.get(0,3) && !this.get(0,2) && !this.get(0,1) && this.get(0,0) === -ROOK)
                acc.push(this._mv(0, 4, 0, 2, { isCastleQ: true }));
        }
    }

    _pseudoMovesAt(r, c) {
        const p = this.get(r, c);
        if (!p) return [];
        const color = this.colorOf(p);
        const type  = this.typeOf(p);
        const acc   = [];
        switch (type) {
            case PAWN:   this._pawnMoves(r, c, color, acc);   break;
            case KNIGHT: this._knightMoves(r, c, color, acc); break;
            case BISHOP: this._bishopMoves(r, c, color, acc); break;
            case ROOK:   this._rookMoves(r, c, color, acc);   break;
            case QUEEN:  this._queenMoves(r, c, color, acc);  break;
            case KING:   this._kingMoves(r, c, color, acc);   break;
        }
        return acc;
    }

    _allPseudoMoves(color) {
        const acc = [];
        for (let r = 0; r < 8; r++)
            for (let c = 0; c < 8; c++)
                if (this.colorOf(this.get(r, c)) === color)
                    acc.push(...this._pseudoMovesAt(r, c));
        return acc;
    }

    // ── attack detection ────────────────────────────────────────────────────

    isSquareAttacked(r, c, byColor) {
        // Knights
        for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
            const p = this.get(r + dr, c + dc);
            if (p && this.colorOf(p) === byColor && this.typeOf(p) === KNIGHT) return true;
        }
        // Rook / Queen (orthogonal)
        for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
            let nr = r + dr, nc = c + dc;
            while (this.inBounds(nr, nc)) {
                const p = this.get(nr, nc);
                if (p) {
                    if (this.colorOf(p) === byColor && (this.typeOf(p) === ROOK || this.typeOf(p) === QUEEN)) return true;
                    break;
                }
                nr += dr; nc += dc;
            }
        }
        // Bishop / Queen (diagonal)
        for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
            let nr = r + dr, nc = c + dc;
            while (this.inBounds(nr, nc)) {
                const p = this.get(nr, nc);
                if (p) {
                    if (this.colorOf(p) === byColor && (this.typeOf(p) === BISHOP || this.typeOf(p) === QUEEN)) return true;
                    break;
                }
                nr += dr; nc += dc;
            }
        }
        // King
        for (const [dr, dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
            const p = this.get(r + dr, c + dc);
            if (p && this.colorOf(p) === byColor && this.typeOf(p) === KING) return true;
        }
        // Pawns
        const pawnDir = byColor === WHITE ? 1 : -1; // white pawns attack upward (row decreases for white)
        for (const dc of [-1, 1]) {
            const p = this.get(r + pawnDir, c + dc);
            if (p && this.colorOf(p) === byColor && this.typeOf(p) === PAWN) return true;
        }
        return false;
    }

    findKing(color) {
        const kingPiece = color * KING;
        for (let r = 0; r < 8; r++)
            for (let c = 0; c < 8; c++)
                if (this.board[r][c] === kingPiece) return { r, c };
        return null;
    }

    isInCheck(color = this.currentTurn) {
        const k = this.findKing(color);
        return k ? this.isSquareAttacked(k.r, k.c, -color) : false;
    }

    // ── move application / undo ─────────────────────────────────────────────

    _saveState() {
        return {
            board:      this.board.map(row => [...row]),
            castling:   { ...this.castling },
            enPassant:  this.enPassant ? { ...this.enPassant } : null,
            halfMoves:  this.halfMoves,
            fullMoves:  this.fullMoves,
            currentTurn: this.currentTurn,
        };
    }

    _applyMove(move) {
        const saved = this._saveState();
        const { from: f, to: t } = move;

        // Move piece (may be replaced by promotion)
        this.set(t.r, t.c, move.promotion || move.piece);
        this.set(f.r, f.c, 0);

        // En passant capture: remove the captured pawn
        if (move.isEnPassant) this.set(f.r, t.c, 0);

        // Castling: move the rook
        if (move.isCastleK) {
            this.set(f.r, 5, this.get(f.r, 7));
            this.set(f.r, 7, 0);
        }
        if (move.isCastleQ) {
            this.set(f.r, 3, this.get(f.r, 0));
            this.set(f.r, 0, 0);
        }

        // Update castling rights
        const type = this.typeOf(move.piece);
        const color = this.colorOf(move.piece);
        if (type === KING) {
            if (color === WHITE) { this.castling.wK = false; this.castling.wQ = false; }
            else                 { this.castling.bK = false; this.castling.bQ = false; }
        }
        if (type === ROOK) {
            if (f.r === 7 && f.c === 0) this.castling.wQ = false;
            if (f.r === 7 && f.c === 7) this.castling.wK = false;
            if (f.r === 0 && f.c === 0) this.castling.bQ = false;
            if (f.r === 0 && f.c === 7) this.castling.bK = false;
        }
        // Rook captured on starting square loses castling rights
        if (t.r === 7 && t.c === 0) this.castling.wQ = false;
        if (t.r === 7 && t.c === 7) this.castling.wK = false;
        if (t.r === 0 && t.c === 0) this.castling.bQ = false;
        if (t.r === 0 && t.c === 7) this.castling.bK = false;

        // En passant target for next move
        this.enPassant = move.isDoublePush
            ? { r: f.r + (t.r - f.r) / 2, c: f.c }
            : null;

        // Clocks
        this.halfMoves = (type === PAWN || move.capture) ? 0 : this.halfMoves + 1;
        if (color === BLACK) this.fullMoves++;

        this.currentTurn = -this.currentTurn;
        return saved;
    }

    _undoMove(saved) {
        this.board       = saved.board;
        this.castling    = saved.castling;
        this.enPassant   = saved.enPassant;
        this.halfMoves   = saved.halfMoves;
        this.fullMoves   = saved.fullMoves;
        this.currentTurn = saved.currentTurn;
    }

    // ── legal move generation ────────────────────────────────────────────────

    _isCastlingLegal(move) {
        const color = this.colorOf(move.piece);
        if (this.isInCheck(color)) return false;
        const row = move.from.r;
        if (move.isCastleK) {
            if (this.isSquareAttacked(row, 5, -color)) return false;
            if (this.isSquareAttacked(row, 6, -color)) return false;
        }
        if (move.isCastleQ) {
            if (this.isSquareAttacked(row, 3, -color)) return false;
            if (this.isSquareAttacked(row, 2, -color)) return false;
        }
        return true;
    }

    getLegalMoves(fr, fc) {
        const pseudo = (fr !== undefined)
            ? this._pseudoMovesAt(fr, fc)
            : this._allPseudoMoves(this.currentTurn);

        return pseudo.filter(move => {
            if ((move.isCastleK || move.isCastleQ) && !this._isCastlingLegal(move)) return false;
            const saved = this._applyMove(move);
            const safe  = !this.isInCheck(-this.currentTurn); // check color that just moved
            this._undoMove(saved);
            return safe;
        });
    }

    // ── public API ──────────────────────────────────────────────────────────

    makeMove(move) {
        const saved = this._applyMove(move);
        this.history.push({ move, saved });
        this._updateGameState();
        return true;
    }

    undoLastMove() {
        if (!this.history.length) return false;
        const { saved } = this.history.pop();
        this._undoMove(saved);
        this._updateGameState();
        return true;
    }

    _updateGameState() {
        const legal = this.getLegalMoves();
        const check = this.isInCheck();
        if (legal.length === 0) {
            this.gameState = check ? 'checkmate' : 'stalemate';
        } else if (check) {
            this.gameState = 'check';
        } else if (this.halfMoves >= 100) {
            this.gameState = 'draw';
        } else if (this._isInsufficientMaterial()) {
            this.gameState = 'draw';
        } else {
            this.gameState = 'playing';
        }
    }

    _isInsufficientMaterial() {
        const pieces = [];
        for (let r = 0; r < 8; r++)
            for (let c = 0; c < 8; c++) {
                const p = this.get(r, c);
                if (p) pieces.push(p);
            }
        if (pieces.length === 2) return true; // K vs K
        if (pieces.length === 3) {
            const types = pieces.map(p => Math.abs(p));
            if (types.includes(KNIGHT) || types.includes(BISHOP)) return true;
        }
        return false;
    }

    // Return captured pieces for each side
    getCapturedPieces() {
        const initial = { [PAWN]:8, [KNIGHT]:2, [BISHOP]:2, [ROOK]:2, [QUEEN]:1 };
        const onBoard = {};
        for (let r = 0; r < 8; r++)
            for (let c = 0; c < 8; c++) {
                const p = this.get(r, c);
                if (p) onBoard[p] = (onBoard[p] || 0) + 1;
            }

        const captured = { white: [], black: [] };
        for (const [type, count] of Object.entries(initial)) {
            const t = parseInt(type);
            const wMissing = count - (onBoard[t]  || 0);
            const bMissing = count - (onBoard[-t] || 0);
            for (let i = 0; i < wMissing; i++) captured.black.push(t);  // white captured black
            for (let i = 0; i < bMissing; i++) captured.white.push(t);  // black captured white
        }
        return captured;
    }

    // Algebraic notation for a move
    toAlgebraic(move) {
        if (move.isCastleK) return 'O-O';
        if (move.isCastleQ) return 'O-O-O';
        const files = 'abcdefgh';
        const ranks = '87654321';
        const type  = this.typeOf(move.piece);
        let s = '';
        if (type !== PAWN)  s += PIECE_LETTERS[type] || '';
        else if (move.capture) s += files[move.from.c];
        if (move.capture) s += 'x';
        s += files[move.to.c] + ranks[move.to.r];
        if (move.promotion) s += '=' + (PIECE_LETTERS[this.typeOf(move.promotion)] || 'D');
        return s;
    }

    // Evaluate material score from white's perspective (for display)
    getMaterialBalance() {
        const vals = { 1:1, 2:3, 3:3, 4:5, 5:9, 6:0 };
        let score = 0;
        for (let r = 0; r < 8; r++)
            for (let c = 0; c < 8; c++) {
                const p = this.get(r, c);
                if (p) score += this.colorOf(p) * vals[this.typeOf(p)];
            }
        return score;
    }
}
