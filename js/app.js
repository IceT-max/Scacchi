'use strict';

// ─── App state machine ───────────────────────────────────────────────────────

class ChessApp {
    constructor() {
        this.chessEngine  = new ChessEngine();
        this.renderer     = new ChessRenderer('renderCanvas');
        this.ui           = new UIManager('svgUI');
        this.audio        = new AudioManager();
        this.leaderboard  = new LeaderboardManager();
        this.ai           = null; // created per-game

        // Game config
        this.mode         = '1p';   // '1p' | '2p'
        this.difficulty   = 'medium';
        this.aiColor      = BLACK;  // AI always plays black in 1P mode
        this.playerNames  = { [WHITE]: 'Bianco', [BLACK]: 'Nero' };

        // Interaction state
        this.selectedSquare = null;  // { r, c } currently selected
        this.legalMovesCache = [];   // legal moves for selected piece
        this.moveHistory    = [];    // algebraic move strings (alternating W/B)
        this.isAITurn       = false;
        this.awaitingPromotion = null; // pending move needing promotion choice
        this.gameActive     = false;
        this.playerIsWhite  = true;  // set by sorteggio, kept for restart
        this.gameStartTime  = null;  // Date.now() at game start

        this._wireUI();
        this._wireRenderer();
    }

    // ── Bootstrap ────────────────────────────────────────────────────────────

    start() {
        this.renderer.init();
        this.renderer.renderBoard(this.chessEngine);
        this.ui.showScreen('menu');

        // Start music after first user interaction
        document.addEventListener('click', () => {
            if (!this.audio._musicNode) this.audio.startMusic();
        }, { once: true });

        console.log('[ChessApp] ready');
    }

    // ── Wiring ───────────────────────────────────────────────────────────────

    _wireUI() {
        this.ui.onNewGame = (mode, difficulty, p1White = true) => this.newGame(mode, difficulty, p1White);
        this.ui.onRestart = () => this.newGame(this.mode, this.difficulty, this.playerIsWhite);
        this.ui.onMainMenu = () => {
            this.gameActive = false;
            this.audio.stopMusic();
        };
        this.ui.onUndo = () => this.undoMove();
        this.ui.onFlipCamera = () => this.renderer.flipCamera();
        this.ui.onToggleMusic = (on) => this.audio.toggleMusic(on);
        this.ui.onVolumeChange = (type, v) => {
            if (type === 'sfx')   this.audio.setSfxVolume(v);
            if (type === 'music') this.audio.setMusicVolume(v);
        };
        this.ui.onPlayTestTone  = () => this.audio.play('select');
        this.ui.onShowLeaderboard = async () => {
            const entries = await this.leaderboard.load();
            this.ui.showLeaderboard(entries, this.leaderboard.configured);
        };
    }

    _wireRenderer() {
        this.renderer.onSquareClick = (r, c) => {
            if (!this.gameActive || this.isAITurn) return;
            if (this.awaitingPromotion) return;
            this._handleSquareClick(r, c);
        };
    }

    // ── New Game ─────────────────────────────────────────────────────────────

    newGame(mode, difficulty, p1White = true) {
        this.mode           = mode       || this.mode;
        this.difficulty     = difficulty || this.difficulty;
        this.playerIsWhite  = p1White;
        this.gameActive     = true;
        this.isAITurn       = false;
        this.selectedSquare  = null;
        this.legalMovesCache = [];
        this.moveHistory     = [];
        this.awaitingPromotion = null;

        this.chessEngine.reset();
        this.renderer.clearHighlights();
        this.renderer.renderBoard(this.chessEngine);

        const diffLabels = { easy: '🌱 Facile', medium: '⚔️ Medio', hard: '🔥 Difficile', expert: '💎 Esperto' };

        if (this.mode === '1p') {
            this.ai = new ChessAI(this.difficulty);
            this.aiColor = p1White ? BLACK : WHITE;
            const aiLabel = `IA · ${diffLabels[this.difficulty] || ''}`;
            this.ui.setDiffBadge(aiLabel);
            this.playerNames = p1White
                ? { [WHITE]: 'Tu (Bianco)', [BLACK]: aiLabel }
                : { [WHITE]: aiLabel,        [BLACK]: 'Tu (Nero)' };
        } else {
            this.ai = null;
            this.ui.setDiffBadge('2 Giocatori');
            this.playerNames = p1White
                ? { [WHITE]: 'Giocatore 1', [BLACK]: 'Giocatore 2' }
                : { [WHITE]: 'Giocatore 2', [BLACK]: 'Giocatore 1' };
        }

        this.ui.setPlayerNames(this.playerNames[WHITE], this.playerNames[BLACK]);
        this.ui.updateMoveHistory([], this.chessEngine);
        this.ui.updateCaptured({ white: [], black: [] });
        this.ui.updateMaterialScore(0);
        this._updateStatus();

        // Camera punta dal lato del giocatore umano (o Giocatore 1 in 2P)
        this.renderer.setViewSide(p1White ? WHITE : BLACK);
        this.gameStartTime = Date.now();
        this.audio.startMusic();

        // Se l'IA ha il bianco, tocca subito a lei
        if (this.mode === '1p' && this.chessEngine.currentTurn === this.aiColor) {
            this._triggerAI();
        }
    }

    // ── Square click handler ─────────────────────────────────────────────────

    _handleSquareClick(r, c) {
        const engine = this.chessEngine;
        const piece  = engine.get(r, c);
        const color  = engine.colorOf(piece);

        // Check if clicking on a valid target from a selected piece
        if (this.selectedSquare) {
            let move = this.legalMovesCache.find(m => m.to.r === r && m.to.c === c);

            // Allow castling by clicking the rook (kingside col 7, queenside col 0)
            if (!move) {
                move = this.legalMovesCache.find(m =>
                    (m.isCastleK && r === m.from.r && c === 7) ||
                    (m.isCastleQ && r === m.from.r && c === 0)
                ) || null;
            }

            if (move) {
                // Check if it's a promotion move
                if (engine.typeOf(move.piece) === PAWN && (r === 0 || r === 7)) {
                    this.awaitingPromotion = move;
                    this.ui.showPromotion(engine.colorOf(move.piece), (type) => {
                        this._executePromotion(type);
                    });
                    return;
                }
                this._executeMove(move);
                return;
            }
            // Clicked elsewhere — deselect or reselect
            this._deselect();
        }

        // Select a piece of the current player
        if (piece && color === engine.currentTurn) {
            const moves = engine.getLegalMoves(r, c);
            if (!moves.length) { this.audio.play('invalid'); return; }
            this._select(r, c, moves);
        }
    }

    _select(r, c, moves) {
        this.selectedSquare  = { r, c };
        this.legalMovesCache = moves;
        this.renderer.clearHighlights();

        // Highlight selected
        this.renderer.highlightSelected(r, c);

        // Highlight legal move targets
        moves.forEach(m => {
            this.renderer.highlightMove(m.to.r, m.to.c);
            // Also highlight the rook as clickable target for castling
            if (m.isCastleK) this.renderer.highlightMove(m.from.r, 7);
            if (m.isCastleQ) this.renderer.highlightMove(m.from.r, 0);
        });

        // Highlight king if in check
        this._highlightCheck();
        this.audio.play('select');
    }

    _deselect() {
        this.selectedSquare  = null;
        this.legalMovesCache = [];
        this.renderer.clearHighlights();
        this._highlightCheck();
        this._highlightLastMove();
    }

    // ── Move execution ───────────────────────────────────────────────────────

    _executeMove(move) {
        const engine = this.chessEngine;
        const wasCap = !!move.capture;
        const wasCC  = move.isCastleK || move.isCastleQ;

        // Animate
        this.renderer.clearHighlights();

        // Handle capture visual: remove captured piece mesh first
        if (wasCap && !move.isEnPassant) {
            this.renderer.disposePieceAt(move.to.r, move.to.c);
        }
        if (move.isEnPassant) {
            this.renderer.disposePieceAt(move.from.r, move.to.c);
        }

        // Apply to engine
        engine.makeMove(move);

        // Move mesh
        this.renderer.animateMove(move.from.r, move.from.c, move.to.r, move.to.c, () => {
            // Handle castling: also move rook visually
            if (wasCC) this._animateCastleRook(move);
            // Handle promotion: update the mesh
            if (move.promotion) {
                this.renderer.disposePieceAt(move.to.r, move.to.c);
                this.renderer.pieceMeshes[move.to.r][move.to.c] =
                    this.renderer._createPieceMesh(move.promotion, move.to.r, move.to.c);
            }
        });

        // Play sound
        if (wasCC)            this.audio.play('castle');
        else if (wasCap)      this.audio.play('capture');
        else if (move.promotion) this.audio.play('promotion');
        else                  this.audio.play('move');

        // Record move
        const algMove = engine.history.length > 0
            ? this.chessEngine.history[this.chessEngine.history.length - 1]
            : null;
        this.moveHistory.push(algMove ? engine.toAlgebraic(algMove.move) : '?');
        this.ui.updateMoveHistory(this.moveHistory, engine);
        this.ui.updateCaptured(engine.getCapturedPieces());
        this.ui.updateMaterialScore(engine.getMaterialBalance());

        this.selectedSquare  = null;
        this.legalMovesCache = [];

        this._highlightLastMove();
        this._updateStatus();
        this._checkGameOver();

        // Trigger AI if needed
        if (this.gameActive && this.mode === '1p' && engine.currentTurn === this.aiColor) {
            this._triggerAI();
        }
    }

    _executePromotion(chosenType) {
        const move = this.awaitingPromotion;
        this.awaitingPromotion = null;
        if (!move) return;
        // Apply correct color to promotion type
        move.promotion = chosenType * this.chessEngine.currentTurn;
        // Update all matching promotion moves to use the chosen type
        const allMoves = this.chessEngine.getLegalMoves(move.from.r, move.from.c);
        const finalMove = allMoves.find(m =>
            m.to.r === move.to.r && m.to.c === move.to.c &&
            m.promotion && Math.abs(m.promotion) === chosenType
        ) || move;
        this._executeMove(finalMove);
    }

    _animateCastleRook(move) {
        const row = move.from.r;
        if (move.isCastleK) {
            this.renderer.animateMove(row, 7, row, 5);
        } else if (move.isCastleQ) {
            this.renderer.animateMove(row, 0, row, 3);
        }
    }

    // ── AI ───────────────────────────────────────────────────────────────────

    _triggerAI() {
        if (!this.ai) return;
        this.isAITurn = true;
        this.ui.updateStatus(`${this.playerNames[this.aiColor]} sta pensando…`, '#8899cc');

        this.ai.getBestMoveAsync(this.chessEngine, (move) => {
            this.isAITurn = false;
            if (!this.gameActive) return;
            if (!move) return;
            this._executeMove(move);
        });
    }

    // ── Undo ─────────────────────────────────────────────────────────────────

    undoMove() {
        if (!this.chessEngine.history.length) return;
        if (this.isAITurn) return;

        // In 1P mode undo two moves (AI + player)
        const steps = (this.mode === '1p') ? 2 : 1;
        let undone = 0;
        while (undone < steps && this.chessEngine.history.length) {
            this.chessEngine.undoLastMove();
            this.moveHistory.pop();
            undone++;
        }

        this.renderer.clearHighlights();
        this.renderer.renderBoard(this.chessEngine);
        this.ui.updateMoveHistory(this.moveHistory, this.chessEngine);
        this.ui.updateCaptured(this.chessEngine.getCapturedPieces());
        this.ui.updateMaterialScore(this.chessEngine.getMaterialBalance());
        this._updateStatus();
        this._highlightLastMove();
    }

    // ── Status helpers ────────────────────────────────────────────────────────

    _updateStatus() {
        const engine = this.chessEngine;
        const whose  = this.playerNames[engine.currentTurn] || (engine.currentTurn === WHITE ? 'Bianco' : 'Nero');
        switch (engine.gameState) {
            case 'check':
                this.ui.updateStatus(`⚠ Scacco! · Turno di ${whose}`, '#ff8844');
                this.audio.play('check');
                break;
            case 'playing':
                this.ui.updateStatus(`Turno di ${whose}`, engine.currentTurn === WHITE ? '#d4c080' : '#8899cc');
                break;
        }
    }

    _highlightCheck() {
        const engine = this.chessEngine;
        if (engine.isInCheck()) {
            const k = engine.findKing(engine.currentTurn);
            if (k) this.renderer.highlightCheck(k.r, k.c);
        }
    }

    _highlightLastMove() {
        if (!this.chessEngine.history.length) return;
        const last = this.chessEngine.history[this.chessEngine.history.length - 1].move;
        this.renderer.highlightLast(last.from.r, last.from.c);
        this.renderer.highlightLast(last.to.r,   last.to.c);
        this._highlightCheck();
    }

    _checkGameOver() {
        const engine = this.chessEngine;
        if (engine.gameState === 'playing' || engine.gameState === 'check') return;

        this.gameActive = false;
        const winner = -engine.currentTurn; // the one who just moved

        switch (engine.gameState) {
            case 'checkmate': {
                const winName = this.playerNames[winner] || (winner === WHITE ? 'Bianco' : 'Nero');
                const totalMoves = this.chessEngine.history.length;
                this.ui.showGameOver('Scaccomatto!', `${winName} vince!`, `Partita conclusa in ${totalMoves} mosse`);
                if (this.mode === '1p' && winner !== this.aiColor) {
                    this.audio.play('victory');
                    setTimeout(() => this.audio.playFallback('victory'), 300);
                    const elapsed      = Math.round((Date.now() - (this.gameStartTime || Date.now())) / 1000);
                    const playerMoves  = Math.ceil(totalMoves / 2);
                    const difficulty   = this.difficulty;
                    const lb           = this.leaderboard;
                    this.ui.showNameInput((name) => {
                        lb.save({ name, difficulty, moves: playerMoves, time: elapsed, date: new Date().toISOString() });
                    });
                } else {
                    this.audio.play('defeat');
                    this.audio.playFallback('defeat');
                }
                break;
            }
            case 'stalemate':
                this.ui.showGameOver('Stallo!', 'Patta per stallo', 'Nessuna mossa legale disponibile');
                this.audio.play('stalemate');
                break;
            case 'draw':
                this.ui.showGameOver('Patta!', 'Pareggio', 'Regola delle 50 mosse o materiale insufficiente');
                this.audio.play('stalemate');
                break;
        }

        this.audio.stopMusic();
    }
}

// ── Entry point ──────────────────────────────────────────────────────────────

window.addEventListener('DOMContentLoaded', () => {
    // Show loading indicator
    const loading = document.createElement('div');
    loading.id = 'loadingScreen';
    loading.innerHTML = `
        <div style="font-size:48px;margin-bottom:16px;filter:drop-shadow(0 0 12px #d4a843)">♔</div>
        <div>SCACCHI 3D</div>
        <div style="font-size:14px;color:#445566;margin-top:8px;letter-spacing:2px">Caricamento…</div>
        <div class="loading-bar-container">
            <div class="loading-bar" id="loadBar"></div>
        </div>
    `;
    document.body.appendChild(loading);

    let progress = 0;
    const loadInterval = setInterval(() => {
        progress += Math.random() * 15 + 5;
        const bar = document.getElementById('loadBar');
        if (bar) bar.style.width = Math.min(progress, 92) + '%';
    }, 80);

    // Wait for Babylon.js CDN to be ready
    const tryStart = () => {
        if (typeof BABYLON === 'undefined') {
            setTimeout(tryStart, 100);
            return;
        }
        clearInterval(loadInterval);
        const bar = document.getElementById('loadBar');
        if (bar) bar.style.width = '100%';

        setTimeout(() => {
            loading.classList.add('fade-out');
            setTimeout(() => { loading.remove(); }, 800);

            const app = new ChessApp();
            app.start();
            window.chessApp = app; // expose for debugging
        }, 400);
    };
    tryStart();
});
