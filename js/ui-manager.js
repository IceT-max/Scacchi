'use strict';

class UIManager {
    constructor(svgId) {
        this.svg = document.getElementById(svgId);

        // Callbacks
        this.onNewGame        = null; // (mode, difficulty) => {}
        this.onUndo           = null;
        this.onFlipCamera     = null;
        this.onToggleMusic    = null;
        this.onPromotion      = null; // (pieceType) => {}
        this.onMainMenu       = null;
        this.onRestart        = null;
        this.onVolumeChange   = null; // (type, v) => {}
        this.onPlayTestTone   = null; // () => {}
        this.onShowLeaderboard = null; // () => {}

        this._currentScreen  = null;
        this._screens        = {};
        this._moveHistory    = [];
        this._musicOn        = true;
        this._promotionCB    = null;
        this._selectedMode   = null;

        this._init();
    }

    // ── Bootstrap ────────────────────────────────────────────────────────────

    _init() {
        this._screens.menu       = this._buildMenuScreen();
        this._screens.difficulty = this._buildDifficultyScreen();
        this._screens.game       = this._buildGameScreen();
        this._screens.promotion  = this._buildPromotionScreen();
        this._screens.gameOver   = this._buildGameOverScreen();
        this._screens.settings   = this._buildSettingsScreen();

        Object.values(this._screens).forEach(g => {
            g.style.display = 'none';
            this.svg.appendChild(g);
        });
    }

    // ── SVG helpers ──────────────────────────────────────────────────────────

    _el(tag, attrs = {}) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        return el;
    }

    _group(id) { return this._el('g', { id }); }

    _rect(x, y, w, h, rx = 8, fill = 'url(#panelGrad)', stroke = '#3a5a8a', sw = 1) {
        return this._el('rect', { x, y, width: w, height: h, rx, ry: rx, fill, stroke, 'stroke-width': sw });
    }

    _text(x, y, content, style = '') {
        const t = this._el('text', { x, y, 'text-anchor': 'middle', style });
        t.textContent = content;
        return t;
    }

    _button(x, y, w, h, label, id, fill = 'url(#btnGrad)') {
        const g = this._el('g', { id, class: 'svg-btn interactive' });
        const bg = this._el('rect', { x, y, width: w, height: h, rx: 8, fill, stroke: '#5a8ac5', 'stroke-width': 1.5 });
        const txt = this._el('text', {
            x: x + w / 2, y: y + h / 2 + 7,
            'text-anchor': 'middle',
            style: 'font-size:22px;fill:#e8e8f0;font-family:Segoe UI,sans-serif;font-weight:600;pointer-events:none'
        });
        txt.textContent = label;
        g.appendChild(bg); g.appendChild(txt);
        return g;
    }

    _overlay(opacity = '0.88') {
        return this._el('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: `rgba(5,5,20,${opacity})` });
    }

    // ── Main Menu ────────────────────────────────────────────────────────────

    _buildMenuScreen() {
        const g = this._group('screen-menu');

        g.appendChild(this._overlay('0.82'));

        // Title
        const title = this._el('text', {
            x: 960, y: 200,
            'text-anchor': 'middle',
            style: 'font-size:96px;fill:url(#titleGrad);font-family:Segoe UI,sans-serif;font-weight:700;filter:url(#glow)'
        });
        title.textContent = '♔ SCACCHI 3D ♚';
        g.appendChild(title);

        const subtitle = this._text(960, 255, 'Chess · Echecs · Ajedrez', 'font-size:22px;fill:#8899bb;font-family:Segoe UI,sans-serif;letter-spacing:4px');
        g.appendChild(subtitle);

        // Separator
        const line = this._el('line', { x1: 710, y1: 275, x2: 1210, y2: 275, stroke: '#d4a843', 'stroke-width': 1.5, opacity: '0.5' });
        g.appendChild(line);

        // Buttons
        const btn1P = this._button(760, 320, 400, 56, '👤  1 Giocatore',  'btn-1p');
        const btn2P = this._button(760, 396, 400, 56, '👥  2 Giocatori',  'btn-2p');
        const btnLb = this._button(760, 472, 400, 56, '🏆  Classifica',   'btn-lb');
        const btnSt = this._button(760, 548, 400, 56, '⚙️  Impostazioni', 'btn-settings');

        btn1P.addEventListener('click', () => { this._selectedMode = '1p'; this.showScreen('difficulty'); });
        btn2P.addEventListener('click', () => { this._selectedMode = '2p'; this._triggerNewGame('2p', null); });
        btnLb.addEventListener('click', () => { if (this.onShowLeaderboard) this.onShowLeaderboard(); });
        btnSt.addEventListener('click', () => this.showScreen('settings'));

        g.appendChild(btn1P); g.appendChild(btn2P); g.appendChild(btnLb); g.appendChild(btnSt);



        return g;
    }

    // ── Difficulty Screen ────────────────────────────────────────────────────

    _buildDifficultyScreen() {
        const g = this._group('screen-difficulty');
        g.appendChild(this._overlay());

        const title = this._text(960, 160, 'Scegli Difficoltà',
            'font-size:52px;fill:url(#titleGrad);font-family:Segoe UI,sans-serif;font-weight:700');
        g.appendChild(title);

        const sep = this._el('line', { x1: 660, y1: 190, x2: 1260, y2: 190, stroke: '#d4a843', 'stroke-width': 1, opacity: '0.4' });
        g.appendChild(sep);

        // Buttons with description embedded inside (height=90, spacing=120)
        const levels = [
            { id: 'easy',   icon: '🌱', name: 'Facile',    sub: 'Mosse casuali, ideale per principianti', y: 215 },
            { id: 'medium', icon: '⚔️', name: 'Medio',     sub: 'Qualche errore, sfida moderata',         y: 335 },
            { id: 'hard',   icon: '🔥', name: 'Difficile', sub: 'Gioca bene, pochi errori',                y: 455 },
            { id: 'expert', icon: '💎', name: 'Esperto',   sub: 'Forza massima, calcolo profondo',         y: 575 },
        ];

        levels.forEach(({ id, icon, name, sub, y }) => {
            const BW = 660, BH = 90;
            const bx = 630;

            // Button background
            const bg = this._el('rect', {
                id: `btn-diff-${id}`, x: bx, y, width: BW, height: BH,
                rx: 10, fill: 'url(#btnGrad)', stroke: '#5a8ac5', 'stroke-width': 1.5,
                class: 'svg-btn interactive'
            });

            // Icon
            const ic = this._el('text', {
                x: bx + 52, y: y + 52, 'text-anchor': 'middle',
                style: 'font-size:36px;pointer-events:none'
            });
            ic.textContent = icon;

            // Level name
            const nm = this._el('text', {
                x: bx + 110, y: y + 38, 'text-anchor': 'start',
                style: 'font-size:26px;fill:#e8e8f0;font-family:Segoe UI,sans-serif;font-weight:700;pointer-events:none'
            });
            nm.textContent = name;

            // Description
            const ds = this._el('text', {
                x: bx + 110, y: y + 65, 'text-anchor': 'start',
                style: 'font-size:17px;fill:#8899bb;font-family:Segoe UI,sans-serif;pointer-events:none'
            });
            ds.textContent = sub;

            bg.addEventListener('click', () => this._triggerNewGame('1p', id));
            bg.style.cursor = 'pointer';

            g.appendChild(bg); g.appendChild(ic); g.appendChild(nm); g.appendChild(ds);
        });

        const back = this._button(810, 710, 300, 52, '← Indietro', 'btn-diff-back', 'rgba(40,40,80,0.8)');
        back.addEventListener('click', () => this.showScreen('menu'));
        g.appendChild(back);

        return g;
    }

    // ── Game HUD ─────────────────────────────────────────────────────────────

    _buildGameScreen() {
        const g = this._group('screen-game');
        // Make panel interactive but let click-through to canvas elsewhere
        g.setAttribute('class', 'svg-panel');
        g.style.pointerEvents = 'none';

        // ── Left panel (player info + moves) ────────────────────────────────
        const lp = this._el('g', { id: 'left-panel', style: 'pointer-events:all' });

        lp.appendChild(this._rect(10, 10, 260, 580, 10));

        // Player 2 (top = black)
        lp.appendChild(this._el('circle', { cx: 50, cy: 52, r: 22, fill: '#1a1a2e', stroke: '#888', 'stroke-width': 2 }));
        lp.appendChild(this._text(50, 58, '♚', 'font-size:28px;fill:#ccc;text-anchor:middle'));
        const p2name = this._el('text', { id: 'p2-name', x: 135, y: 45, 'text-anchor': 'middle', style: 'font-size:18px;fill:#ddd;font-family:Segoe UI,sans-serif;font-weight:600' });
        p2name.textContent = 'Nero';
        lp.appendChild(p2name);
        const p2score = this._el('text', { id: 'p2-score', x: 135, y: 68, 'text-anchor': 'middle', style: 'font-size:14px;fill:#aaa;font-family:Segoe UI,sans-serif' });
        p2score.textContent = '';
        lp.appendChild(p2score);
        const p2captured = this._el('text', { id: 'p2-captured', x: 135, y: 86, 'text-anchor': 'middle', style: 'font-size:16px;fill:#aaa;font-family:Segoe UI,sans-serif' });
        lp.appendChild(p2captured);

        // Divider
        lp.appendChild(this._el('line', { x1: 20, y1: 102, x2: 260, y2: 102, stroke: '#334', 'stroke-width': 1 }));

        // Move history
        lp.appendChild(this._text(135, 125, 'Mosse', 'font-size:16px;fill:#8899cc;font-family:Segoe UI,sans-serif;font-weight:600'));
        const fo = this._el('foreignObject', { id: 'move-history-fo', x: 15, y: 135, width: 250, height: 340 });
        const div = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        div.setAttribute('id', 'move-history');
        div.setAttribute('class', 'move-list');
        div.style.cssText = 'color:#ccc;font-family:monospace;font-size:13px;padding:4px;overflow-y:auto;height:340px;';
        fo.appendChild(div);
        lp.appendChild(fo);

        // Divider
        lp.appendChild(this._el('line', { x1: 20, y1: 483, x2: 260, y2: 483, stroke: '#334', 'stroke-width': 1 }));

        // Player 1 (bottom = white)
        lp.appendChild(this._el('circle', { cx: 50, cy: 530, r: 22, fill: '#f8f8ee', stroke: '#888', 'stroke-width': 2 }));
        lp.appendChild(this._text(50, 537, '♔', 'font-size:28px;fill:#333;text-anchor:middle'));
        const p1name = this._el('text', { id: 'p1-name', x: 135, y: 524, 'text-anchor': 'middle', style: 'font-size:18px;fill:#ddd;font-family:Segoe UI,sans-serif;font-weight:600' });
        p1name.textContent = 'Bianco';
        lp.appendChild(p1name);
        const p1score = this._el('text', { id: 'p1-score', x: 135, y: 546, 'text-anchor': 'middle', style: 'font-size:14px;fill:#aaa;font-family:Segoe UI,sans-serif' });
        p1score.textContent = '';
        lp.appendChild(p1score);
        const p1captured = this._el('text', { id: 'p1-captured', x: 135, y: 564, 'text-anchor': 'middle', style: 'font-size:16px;fill:#aaa;font-family:Segoe UI,sans-serif' });
        lp.appendChild(p1captured);

        g.appendChild(lp);

        // ── Right panel (controls) ───────────────────────────────────────────
        const rp = this._el('g', { id: 'right-panel', style: 'pointer-events:all' });
        rp.appendChild(this._rect(1650, 10, 260, 380, 10));

        const controls = [
            { id: 'btn-menu',     label: '🏠 Menu',       y: 30  },
            { id: 'btn-restart',  label: '🔄 Nuova',       y: 100 },
            { id: 'btn-undo',     label: '↩ Annulla',     y: 170 },
            { id: 'btn-flip',     label: '🔁 Ruota',       y: 240 },
            { id: 'btn-music',    label: '🎵 Musica',      y: 310 },
        ];

        controls.forEach(({ id, label, y }) => {
            const btn = this._button(1660, y, 240, 52, label, id);
            btn.addEventListener('click', () => this._handleControl(id));
            rp.appendChild(btn);
        });

        g.appendChild(rp);

        // ── Status bar (turn indicator) ──────────────────────────────────────
        const sb = this._el('g', { id: 'status-bar', style: 'pointer-events:none' });
        const statusBg = this._el('rect', { id: 'status-bg', x: 650, y: 10, width: 620, height: 50, rx: 10, fill: 'rgba(10,10,30,0.85)', stroke: '#2a4a6a', 'stroke-width': 1 });
        const statusText = this._el('text', {
            id: 'status-text', x: 960, y: 42,
            'text-anchor': 'middle',
            style: 'font-size:22px;fill:#d4c080;font-family:Segoe UI,sans-serif;font-weight:600'
        });
        statusText.textContent = 'Turno del Bianco';
        sb.appendChild(statusBg); sb.appendChild(statusText);
        g.appendChild(sb);

        // ── Difficulty badge ─────────────────────────────────────────────────
        const diffBadge = this._el('text', {
            id: 'diff-badge', x: 960, y: 80,
            'text-anchor': 'middle',
            style: 'font-size:16px;fill:#667788;font-family:Segoe UI,sans-serif;pointer-events:none'
        });
        diffBadge.textContent = '';
        g.appendChild(diffBadge);

        return g;
    }

    // ── Promotion Dialog ─────────────────────────────────────────────────────

    _buildPromotionScreen() {
        const g = this._group('screen-promotion');

        g.appendChild(this._overlay('0.75'));

        g.appendChild(this._rect(630, 340, 660, 300, 14, 'url(#panelGrad)', '#d4a843', 2));

        const title = this._text(960, 400, 'Promozione Pedone!',
            'font-size:36px;fill:#d4a843;font-family:Segoe UI,sans-serif;font-weight:700');
        g.appendChild(title);
        const sub = this._text(960, 435, 'Scegli il pezzo',
            'font-size:20px;fill:#8899bb;font-family:Segoe UI,sans-serif');
        g.appendChild(sub);

        const pieces = [
            { type: QUEEN,  sym: '♛', name: 'Regina', x: 670  },
            { type: ROOK,   sym: '♜', name: 'Torre',  x: 820  },
            { type: BISHOP, sym: '♝', name: 'Alfiere', x: 970  },
            { type: KNIGHT, sym: '♞', name: 'Cavallo', x: 1120 },
        ];

        pieces.forEach(({ type, sym, name, x }) => {
            const bg = this._el('rect', { id: `promo-${type}`, x, y: 460, width: 110, height: 120, rx: 10, fill: 'rgba(60,60,100,0.8)', stroke: '#5a8ac5', 'stroke-width': 1.5, class: 'svg-btn interactive' });
            const icon = this._text(x + 55, 525, sym, 'font-size:52px;fill:#e0e0e0;text-anchor:middle;pointer-events:none');
            const lbl  = this._text(x + 55, 562, name, 'font-size:16px;fill:#aab;text-anchor:middle;pointer-events:none;font-family:Segoe UI,sans-serif');
            bg.addEventListener('click', () => this._handlePromotion(type));
            bg.style.cursor = 'pointer';
            g.appendChild(bg); g.appendChild(icon); g.appendChild(lbl);
        });

        return g;
    }

    // ── Game Over Screen ─────────────────────────────────────────────────────

    _buildGameOverScreen() {
        const g = this._group('screen-gameover');
        g.appendChild(this._overlay('0.85'));

        g.appendChild(this._rect(560, 280, 800, 420, 16, 'url(#panelGrad)', '#d4a843', 2));

        const resultText = this._el('text', {
            id: 'go-result', x: 960, y: 390,
            'text-anchor': 'middle',
            style: 'font-size:60px;fill:url(#titleGrad);font-family:Segoe UI,sans-serif;font-weight:700;filter:url(#glow)'
        });
        resultText.textContent = 'Scaccomatto!';
        g.appendChild(resultText);

        const winnerText = this._el('text', {
            id: 'go-winner', x: 960, y: 460,
            'text-anchor': 'middle',
            style: 'font-size:28px;fill:#aabbcc;font-family:Segoe UI,sans-serif'
        });
        winnerText.textContent = 'Il Bianco vince!';
        g.appendChild(winnerText);

        const detailText = this._el('text', {
            id: 'go-detail', x: 960, y: 505,
            'text-anchor': 'middle',
            style: 'font-size:20px;fill:#667788;font-family:Segoe UI,sans-serif'
        });
        g.appendChild(detailText);

        const btnNew  = this._button(660,  560, 270, 56, '🔄 Nuova Partita', 'go-btn-new');
        const btnMenu = this._button(990, 560, 270, 56, '🏠 Menu Principale', 'go-btn-menu');
        btnNew.addEventListener('click',  () => { this.hideScreen('gameOver'); this.onRestart && this.onRestart(); });
        btnMenu.addEventListener('click', () => { this.hideScreen('gameOver'); this.showScreen('menu'); this.onMainMenu && this.onMainMenu(); });
        g.appendChild(btnNew); g.appendChild(btnMenu);

        return g;
    }

    // ── Settings Screen ──────────────────────────────────────────────────────

    // Convert a pointer event to SVG viewBox coordinates
    _toSVGCoords(e) {
        const rect  = this.svg.getBoundingClientRect();
        const vbW   = 1920, vbH = 1080;
        const scale = Math.min(rect.width / vbW, rect.height / vbH);
        const offX  = (rect.width  - vbW * scale) / 2;
        const offY  = (rect.height - vbH * scale) / 2;
        return {
            x: (e.clientX - rect.left - offX) / scale,
            y: (e.clientY - rect.top  - offY) / scale,
        };
    }

    // Build an interactive horizontal slider. Returns the group element.
    _makeSlider(g, fillId, thumbId, trackX, trackY, trackW, initVal, onChange) {
        const H = 12, TH = 18; // track height, thumb half-size

        const track = this._el('rect', {
            x: trackX, y: trackY - H / 2, width: trackW, height: H,
            rx: H / 2, fill: '#223355', stroke: '#3a5577', 'stroke-width': 1,
            class: 'svg-clickable', style: 'cursor:pointer'
        });
        const fill = this._el('rect', {
            id: fillId, x: trackX, y: trackY - H / 2,
            width: initVal * trackW, height: H,
            rx: H / 2, fill: 'url(#btnGrad)'
        });
        const thumb = this._el('circle', {
            id: thumbId,
            cx: trackX + initVal * trackW, cy: trackY,
            r: TH, fill: '#6a9fd8', stroke: '#aaccff', 'stroke-width': 2,
            class: 'svg-clickable', style: 'cursor:grab'
        });

        const applyVal = (val) => {
            val = Math.max(0, Math.min(1, val));
            const w = val * trackW;
            fill.setAttribute('width',  Math.max(0, w));
            thumb.setAttribute('cx',    trackX + w);
            onChange(val);
        };

        const onPointer = (e) => {
            e.preventDefault();
            const coords = this._toSVGCoords(e);
            applyVal((coords.x - trackX) / trackW);
        };

        // Click on track or thumb
        track.addEventListener('pointerdown', onPointer);
        thumb.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            const move = (ev) => {
                const coords = this._toSVGCoords(ev);
                applyVal((coords.x - trackX) / trackW);
            };
            const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
        });

        g.appendChild(track);
        g.appendChild(fill);
        g.appendChild(thumb);
    }

    _buildSettingsScreen() {
        const g = this._group('screen-settings');
        g.appendChild(this._overlay('0.90'));
        g.appendChild(this._rect(560, 180, 800, 600, 14));

        const title = this._text(960, 250, '⚙️ Impostazioni',
            'font-size:44px;fill:url(#titleGrad);font-family:Segoe UI,sans-serif;font-weight:700');
        g.appendChild(title);

        const sep = this._el('line', { x1: 580, y1: 275, x2: 1340, y2: 275, stroke: '#d4a843', 'stroke-width': 1, opacity: '0.3' });
        g.appendChild(sep);

        // ── Effects volume ───────────────────────────────────────────────────
        g.appendChild(this._text(660, 340, '🔊 Volume Effetti',
            'font-size:22px;fill:#aabbcc;font-family:Segoe UI,sans-serif;text-anchor:start'));
        const volPct = this._el('text', {
            id: 'vol-pct', x: 1320, y: 340, 'text-anchor': 'end',
            style: 'font-size:20px;fill:#d4a843;font-family:Segoe UI,sans-serif;font-weight:600'
        });
        volPct.textContent = '80%';
        g.appendChild(volPct);

        const sfxSlider = this._el('g', { style: 'pointer-events:all' });
        this._makeSlider(sfxSlider, 'vol-fill', 'vol-thumb', 660, 375, 660, 0.8, (v) => {
            document.getElementById('vol-pct').textContent = Math.round(v * 100) + '%';
            if (this.onVolumeChange) this.onVolumeChange('sfx', v);
            if (this.onPlayTestTone) this.onPlayTestTone();
        });
        g.appendChild(sfxSlider);

        // ── Music volume ─────────────────────────────────────────────────────
        g.appendChild(this._text(660, 460, '🎵 Volume Musica',
            'font-size:22px;fill:#aabbcc;font-family:Segoe UI,sans-serif;text-anchor:start'));
        const mvolPct = this._el('text', {
            id: 'mvol-pct', x: 1320, y: 460, 'text-anchor': 'end',
            style: 'font-size:20px;fill:#d4a843;font-family:Segoe UI,sans-serif;font-weight:600'
        });
        mvolPct.textContent = '40%';
        g.appendChild(mvolPct);

        const musicSlider = this._el('g', { style: 'pointer-events:all' });
        this._makeSlider(musicSlider, 'mvol-fill', 'mvol-thumb', 660, 495, 660, 0.4, (v) => {
            document.getElementById('mvol-pct').textContent = Math.round(v * 100) + '%';
            if (this.onVolumeChange) this.onVolumeChange('music', v);
        });
        g.appendChild(musicSlider);

        // ── Music toggle ─────────────────────────────────────────────────────
        const musicToggle = this._button(760, 560, 400, 56, '🎵 Musica: ON', 'btn-music-toggle');
        musicToggle.addEventListener('click', () => {
            this._musicOn = !this._musicOn;
            musicToggle.querySelector('text').textContent = `🎵 Musica: ${this._musicOn ? 'ON' : 'OFF'}`;
            this.onToggleMusic && this.onToggleMusic(this._musicOn);
        });
        g.appendChild(musicToggle);

        const back = this._button(810, 660, 300, 52, '← Indietro', 'btn-settings-back', 'rgba(40,40,80,0.8)');
        back.addEventListener('click', () => this.showScreen('menu'));
        g.appendChild(back);

        return g;
    }

    // ── Screen management ─────────────────────────────────────────────────────

    showScreen(name) {
        if (this._currentScreen) {
            const prev = this._screens[this._currentScreen];
            if (prev) prev.style.display = 'none';
        }
        const screen = this._screens[name];
        if (screen) {
            screen.style.display = '';
            this._currentScreen = name;
        }
    }

    hideScreen(name) {
        const screen = this._screens[name];
        if (screen) screen.style.display = 'none';
        if (this._currentScreen === name) this._currentScreen = null;
    }

    overlayScreen(name) {
        const screen = this._screens[name];
        if (screen) screen.style.display = '';
    }

    // ── HUD updates ──────────────────────────────────────────────────────────

    setPlayerNames(p1, p2) {
        const el1 = document.getElementById('p1-name');
        const el2 = document.getElementById('p2-name');
        if (el1) el1.textContent = p1;
        if (el2) el2.textContent = p2;
    }

    updateStatus(text, color = '#d4c080') {
        const el = document.getElementById('status-text');
        const bg = document.getElementById('status-bg');
        if (el) { el.textContent = text; el.style.fill = color; }
        if (bg) { bg.setAttribute('stroke', color === '#ff4444' ? '#aa2222' : '#2a4a6a'); }
    }

    setDiffBadge(text) {
        const el = document.getElementById('diff-badge');
        if (el) el.textContent = text;
    }

    updateMoveHistory(moves, engine) {
        const div = document.getElementById('move-history');
        if (!div) return;
        let html = '<table style="width:100%;border-collapse:collapse">';
        for (let i = 0; i < moves.length; i += 2) {
            const w = moves[i]   ? `<span style="color:#e8e0c0">${moves[i]}</span>` : '';
            const b = moves[i+1] ? `<span style="color:#8899cc">${moves[i+1]}</span>` : '';
            html += `<tr>
                <td style="color:#556677;width:28px;padding:2px 4px">${Math.floor(i/2)+1}.</td>
                <td style="padding:2px 6px">${w}</td>
                <td style="padding:2px 6px">${b}</td>
            </tr>`;
        }
        html += '</table>';
        div.innerHTML = html;
        div.scrollTop = div.scrollHeight;
    }

    updateCaptured(captured) {
        const syms = {
            white: PIECE_SYMBOLS.white,
            black: PIECE_SYMBOLS.black,
        };
        const el1 = document.getElementById('p1-captured'); // white's captures (black pieces)
        const el2 = document.getElementById('p2-captured'); // black's captures (white pieces)
        if (el1) el1.textContent = captured.black.map(t => syms.black[t]).join('');
        if (el2) el2.textContent = captured.white.map(t => syms.white[t]).join('');
    }

    updateMaterialScore(balance) {
        const el1 = document.getElementById('p1-score');
        const el2 = document.getElementById('p2-score');
        if (balance > 0) {
            if (el1) el1.textContent = `+${balance}`;
            if (el2) el2.textContent = '';
        } else if (balance < 0) {
            if (el1) el1.textContent = '';
            if (el2) el2.textContent = `+${-balance}`;
        } else {
            if (el1) el1.textContent = '';
            if (el2) el2.textContent = '';
        }
    }

    // ── Game Over ─────────────────────────────────────────────────────────────

    showGameOver(result, winner, detail = '') {
        document.getElementById('go-result').textContent  = result;
        document.getElementById('go-winner').textContent  = winner;
        document.getElementById('go-detail').textContent  = detail;
        this.overlayScreen('gameOver');
    }

    // ── Promotion ────────────────────────────────────────────────────────────

    showPromotion(color, callback) {
        this._promotionColor = color;
        this._promotionCB    = callback;
        // Update piece symbols based on color
        const syms = color === WHITE ? PIECE_SYMBOLS.white : PIECE_SYMBOLS.black;
        const map  = [[QUEEN, '♛'], [ROOK, '♜'], [BISHOP, '♝'], [KNIGHT, '♞']];
        map.forEach(([type, sym]) => {
            // Piece text elements are positioned by buildPromotion; just update symbols
        });
        this.overlayScreen('promotion');
    }

    _handlePromotion(type) {
        this.hideScreen('promotion');
        if (this._promotionCB) this._promotionCB(type);
        this._promotionCB = null;
    }

    // ── Control buttons ───────────────────────────────────────────────────────

    _handleControl(id) {
        switch (id) {
            case 'btn-menu':    this.hideScreen('game'); this.showScreen('menu'); this.onMainMenu && this.onMainMenu(); break;
            case 'btn-restart': this.onRestart && this.onRestart(); break;
            case 'btn-undo':    this.onUndo    && this.onUndo();    break;
            case 'btn-flip':    this.onFlipCamera && this.onFlipCamera(); break;
            case 'btn-music':
                this._musicOn = !this._musicOn;
                const musicBtn = document.getElementById('btn-music');
                if (musicBtn) musicBtn.querySelector('text').textContent = `🎵 Musica ${this._musicOn ? 'ON' : 'OFF'}`;
                this.onToggleMusic && this.onToggleMusic(this._musicOn);
                break;
        }
    }

    _triggerNewGame(mode, difficulty) {
        this.hideScreen('menu');
        this.hideScreen('difficulty');

        const DIFF = { easy: 'Facile', medium: 'Medio', hard: 'Difficile', expert: 'Esperto' };
        const name1 = 'Giocatore 1';
        const name2 = mode === '1p' ? `IA · ${DIFF[difficulty] || ''}` : 'Giocatore 2';

        this.showSorteggio(name1, name2, (p1White) => {
            this.showScreen('game');
            if (this.onNewGame) this.onNewGame(mode, difficulty, p1White);
        });
    }

    // ── Sorteggio screen ──────────────────────────────────────────────────────

    showSorteggio(name1, name2, onResult) {
        document.getElementById('screen-sorteggio')?.remove();

        const trunc = (s, n = 17) => s.length > n ? s.slice(0, n - 1) + '…' : s;
        const p1White = Math.random() < 0.5;

        const g = this._el('g', { id: 'screen-sorteggio' });
        this.svg.appendChild(g);

        g.appendChild(this._overlay('0.93'));
        g.appendChild(this._rect(480, 155, 960, 700, 16));

        // Titolo
        const title = this._el('text', {
            x: 960, y: 238, 'text-anchor': 'middle',
            style: 'font-size:54px;fill:url(#titleGrad);font-family:Segoe UI,sans-serif;font-weight:700;filter:url(#glow)'
        });
        title.textContent = '⚔ Sorteggio';
        g.appendChild(title);

        g.appendChild(this._text(960, 290, 'Chi gioca con i pezzi bianchi?',
            'font-size:22px;fill:#8899bb;font-family:Segoe UI,sans-serif'));
        g.appendChild(this._el('line', {
            x1: 500, y1: 314, x2: 1420, y2: 314,
            stroke: '#d4a843', 'stroke-width': 1, opacity: '0.4'
        }));

        // Nomi giocatori
        g.appendChild(this._text(700, 368, trunc(name1),
            'font-size:27px;fill:#c8d8f0;font-family:Segoe UI,sans-serif;font-weight:600'));
        g.appendChild(this._text(1220, 368, trunc(name2),
            'font-size:27px;fill:#c8d8f0;font-family:Segoe UI,sans-serif;font-weight:600'));

        // Orbs
        const leftOrb = this._el('circle', {
            cx: 700, cy: 492, r: 108,
            fill: 'rgba(12,18,45,0.97)', stroke: '#3a5a8a', 'stroke-width': 2.5
        });
        const rightOrb = this._el('circle', {
            cx: 1220, cy: 492, r: 108,
            fill: 'rgba(12,18,45,0.97)', stroke: '#3a5a8a', 'stroke-width': 2.5
        });
        g.appendChild(leftOrb);
        g.appendChild(rightOrb);

        // VS
        g.appendChild(this._text(960, 507,  'VS',
            'font-size:40px;fill:#1e2c50;font-family:Segoe UI,sans-serif;font-weight:900'));

        // Simboli pezzi
        const mkSym = (x) => {
            const t = this._el('text', {
                x, y: 534, 'text-anchor': 'middle',
                style: 'font-size:98px;font-family:Segoe UI,sans-serif'
            });
            t.textContent = '♟';
            return t;
        };
        const leftSym  = mkSym(700);
        const rightSym = mkSym(1220);
        g.appendChild(leftSym);
        g.appendChild(rightSym);

        // Etichette colore (nascoste)
        const leftLbl = this._el('text', {
            x: 700, y: 632, 'text-anchor': 'middle',
            style: 'font-size:24px;font-family:Segoe UI,sans-serif;font-weight:700'
        });
        leftLbl.setAttribute('opacity', '0');
        const rightLbl = this._el('text', {
            x: 1220, y: 632, 'text-anchor': 'middle',
            style: 'font-size:24px;font-family:Segoe UI,sans-serif;font-weight:700'
        });
        rightLbl.setAttribute('opacity', '0');
        g.appendChild(leftLbl);
        g.appendChild(rightLbl);

        // Annuncio vincitore (nascosto)
        const ann = this._el('text', {
            x: 960, y: 685, 'text-anchor': 'middle',
            style: 'font-size:25px;fill:#e0e8f8;font-family:Segoe UI,sans-serif'
        });
        ann.setAttribute('opacity', '0');
        g.appendChild(ann);

        // Pulsante Inizia (nascosto)
        const btn = this._button(710, 718, 500, 56, '▶  Inizia la Partita', 'sort-btn');
        btn.setAttribute('opacity', '0');
        btn.style.pointerEvents = 'none';
        g.appendChild(btn);

        // ── Animazione ────────────────────────────────────────────────────────
        const PIECES = ['♔', '♚', '♕', '♛', '♘', '♞', '♗', '♝', '♖', '♜', '♙', '♟'];
        let frame = 0;
        const TOTAL = 32;

        const reveal = () => {
            leftSym.textContent  = p1White ? '♔' : '♚';
            rightSym.textContent = p1White ? '♚' : '♔';

            leftOrb.setAttribute('stroke',       p1White ? '#d4a843' : '#4466bb');
            rightOrb.setAttribute('stroke',      p1White ? '#4466bb' : '#d4a843');
            leftOrb.setAttribute('stroke-width',  '4');
            rightOrb.setAttribute('stroke-width', '4');

            leftLbl.textContent  = p1White ? 'BIANCO ⬜' : '⬛ NERO';
            rightLbl.textContent = p1White ? '⬛ NERO'   : 'BIANCO ⬜';
            leftLbl.setAttribute('fill',  p1White ? '#d4c070' : '#8899cc');
            rightLbl.setAttribute('fill', p1White ? '#8899cc' : '#d4c070');
            leftLbl.setAttribute('opacity', '1');
            rightLbl.setAttribute('opacity', '1');

            ann.textContent = `${trunc(p1White ? name1 : name2, 20)} gioca con i pezzi bianchi!`;
            ann.setAttribute('opacity', '1');

            setTimeout(() => {
                btn.setAttribute('opacity', '1');
                btn.style.pointerEvents = 'all';
            }, 500);
        };

        const tick = () => {
            leftSym.textContent  = PIECES[(frame * 3)     % PIECES.length];
            rightSym.textContent = PIECES[(frame * 3 + 6) % PIECES.length];
            frame++;
            if (frame < TOTAL) {
                setTimeout(tick, frame < 22 ? 52 : 52 + (frame - 22) * 28);
            } else {
                reveal();
            }
        };
        setTimeout(tick, 350);

        btn.addEventListener('click', () => {
            document.getElementById('screen-sorteggio')?.remove();
            onResult(p1White);
        });
    }

    // ── Name input dialog ─────────────────────────────────────────────────────

    showNameInput(onConfirm) {
        const ov = document.createElement('div');
        ov.id = 'name-input-overlay';
        ov.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(5,5,20,0.82);display:flex;align-items:center;justify-content:center;z-index:2000;font-family:Segoe UI,sans-serif';

        const panel = document.createElement('div');
        panel.style.cssText = 'background:linear-gradient(180deg,#1a1a2e,#0d0d1a);border:1.5px solid #3a5a8a;border-radius:14px;padding:44px 52px;text-align:center;min-width:400px;box-shadow:0 0 40px rgba(0,0,0,0.7)';
        panel.innerHTML = `
            <div style="font-size:52px;margin-bottom:10px">🏆</div>
            <div style="color:#d4a843;font-size:28px;font-weight:700;margin-bottom:6px">Vittoria!</div>
            <div style="color:#8899bb;font-size:15px;margin-bottom:26px">Inserisci il tuo nome per la classifica</div>
            <input id="lb-name-inp" type="text" maxlength="15" placeholder="Il tuo nome"
                style="width:100%;padding:11px;font-size:21px;background:#0b0b22;border:2px solid #3a5a8a;border-radius:8px;color:#e8e8f0;text-align:center;outline:none;box-sizing:border-box">
            <div style="color:#445566;font-size:13px;margin-top:6px">max 15 caratteri</div>
            <div style="display:flex;gap:12px;justify-content:center;margin-top:22px">
                <button id="lb-name-ok" style="padding:11px 34px;font-size:18px;background:linear-gradient(180deg,#4a6fa5,#2c4a7c);border:1.5px solid #5a8ac5;border-radius:8px;color:#e8e8f0;cursor:pointer;font-family:inherit;font-weight:600">✓ Salva</button>
                <button id="lb-name-skip" style="padding:11px 34px;font-size:18px;background:rgba(255,255,255,0.05);border:1.5px solid #3a5a8a;border-radius:8px;color:#8899bb;cursor:pointer;font-family:inherit">Salta</button>
            </div>`;
        ov.appendChild(panel);
        document.body.appendChild(ov);

        const inp  = document.getElementById('lb-name-inp');
        inp.focus();

        const confirm = () => {
            const name = inp.value.trim().slice(0, 15) || 'Anonimo';
            ov.remove();
            onConfirm(name);
        };
        document.getElementById('lb-name-ok').addEventListener('click', confirm);
        document.getElementById('lb-name-skip').addEventListener('click', () => { ov.remove(); onConfirm('Anonimo'); });
        inp.addEventListener('keydown', e => {
            if (e.key === 'Enter')  confirm();
            if (e.key === 'Escape') { ov.remove(); onConfirm('Anonimo'); }
        });
    }

    // ── Leaderboard screen (rotating levels) ─────────────────────────────────

    showLeaderboard(entries, configured) {
        document.getElementById('screen-leaderboard')?.remove();

        const DIFFS = [
            { id: 'easy',   label: '🌱 Facile',    color: '#66bb66' },
            { id: 'medium', label: '⚔️ Medio',     color: '#d4a843' },
            { id: 'hard',   label: '🔥 Difficile',  color: '#e87040' },
            { id: 'expert', label: '💎 Esperto',    color: '#aa66dd' },
        ];

        const g = this._el('g', { id: 'screen-leaderboard' });
        this.svg.appendChild(g);
        g.appendChild(this._overlay('0.95'));
        g.appendChild(this._rect(340, 80, 1240, 900, 16));

        // Title
        const titleEl = this._el('text', {
            x: 960, y: 160, 'text-anchor': 'middle',
            style: 'font-size:50px;fill:url(#titleGrad);font-family:Segoe UI,sans-serif;font-weight:700;filter:url(#glow)'
        });
        titleEl.textContent = '🏆 Classifica';
        g.appendChild(titleEl);

        if (!configured) {
            const w = this._el('text', { x: 960, y: 530, 'text-anchor': 'middle',
                style: 'font-size:20px;fill:#ff9966;font-family:Segoe UI,sans-serif' });
            w.textContent = '⚠  Configura JSONBIN_KEY e JSONBIN_BIN_ID in leaderboard.js';
            g.appendChild(w);
        }

        // Level badge row
        const badgeG = this._el('g');
        g.appendChild(badgeG);
        const badgeBg = this._el('rect', { x: 660, y: 188, width: 600, height: 52, rx: 26,
            fill: 'rgba(255,255,255,0.05)', stroke: '#3a5a8a', 'stroke-width': 1.5 });
        badgeG.appendChild(badgeBg);
        const badgeLabel = this._el('text', { x: 960, y: 224, 'text-anchor': 'middle',
            style: 'font-size:24px;font-family:Segoe UI,sans-serif;font-weight:700' });
        badgeG.appendChild(badgeLabel);

        // Dots indicator
        const dotsG = this._el('g');
        g.appendChild(dotsG);
        const dots = DIFFS.map((_, i) => {
            const d = this._el('circle', { cx: 900 + i * 40, cy: 258, r: 7,
                fill: 'rgba(255,255,255,0.15)', class: 'svg-clickable' });
            dotsG.appendChild(d);
            return d;
        });

        // Table container
        const tableG = this._el('g');
        g.appendChild(tableG);

        // Columns
        const COLS = [
            { x: 430,  label: '#'     },
            { x: 590,  label: 'Nome'  },
            { x: 850,  label: 'Mosse' },
            { x: 1050, label: 'Tempo' },
            { x: 1240, label: 'Data'  },
        ];
        const medals = ['🥇', '🥈', '🥉'];

        const renderTable = (diff) => {
            const info = DIFFS.find(d => d.id === diff);
            badgeLabel.textContent = info.label;
            badgeLabel.setAttribute('fill', info.color);

            DIFFS.forEach((d, i) => {
                dots[i].setAttribute('fill', d.id === diff ? info.color : 'rgba(255,255,255,0.15)');
                dots[i].setAttribute('r',    d.id === diff ? '9' : '7');
            });

            while (tableG.firstChild) tableG.removeChild(tableG.firstChild);

            // Header
            COLS.forEach(col => {
                const h = this._el('text', { x: col.x, y: 300, 'text-anchor': 'middle',
                    style: `font-size:18px;fill:${info.color};font-family:Segoe UI,sans-serif;font-weight:700` });
                h.textContent = col.label;
                tableG.appendChild(h);
            });
            tableG.appendChild(this._el('line', { x1: 370, y1: 310, x2: 1310, y2: 310,
                stroke: info.color, 'stroke-width': 1, opacity: '0.35' }));

            if (!configured) return;

            const sorted = (entries || [])
                .filter(e => e.difficulty === diff)
                .sort((a, b) => a.moves !== b.moves ? a.moves - b.moves : a.time - b.time)
                .slice(0, 12);

            if (sorted.length === 0) {
                const empty = this._el('text', { x: 960, y: 520, 'text-anchor': 'middle',
                    style: 'font-size:21px;fill:#556688;font-family:Segoe UI,sans-serif' });
                empty.textContent = 'Nessuna partita registrata';
                tableG.appendChild(empty);
                return;
            }

            sorted.forEach((e, i) => {
                const y = 348 + i * 48;
                tableG.appendChild(this._el('rect', { x: 370, y: y - 30, width: 940, height: 44, rx: 6,
                    fill: i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)' }));

                const fill  = i < 3 ? '#e8d870' : '#c8d8f0';
                const style = `font-size:20px;font-family:Segoe UI,sans-serif;fill:${fill}`;
                const name  = (e.name || 'Anonimo').slice(0, 15);
                [
                    [430,  medals[i] || String(i + 1)],
                    [590,  name],
                    [850,  String(e.moves)],
                    [1050, LeaderboardManager.formatTime(e.time)],
                    [1240, LeaderboardManager.formatDate(e.date)],
                ].forEach(([x, txt]) => {
                    const t = this._el('text', { x, y, 'text-anchor': 'middle', style });
                    t.textContent = txt;
                    tableG.appendChild(t);
                });
            });
        };

        let idx = 0;
        let timer = null;

        const show = (i) => {
            idx = ((i % DIFFS.length) + DIFFS.length) % DIFFS.length;
            renderTable(DIFFS[idx].id);
        };

        const startAuto = () => {
            if (timer) clearInterval(timer);
            timer = setInterval(() => show(idx + 1), 5000);
        };

        dots.forEach((d, i) => d.addEventListener('click', () => { show(i); startAuto(); }));

        show(0);
        startAuto();

        // Close
        const btnClose = this._button(710, 910, 500, 52, '← Torna al Menu', 'lb-close');
        g.appendChild(btnClose);
        btnClose.addEventListener('click', () => {
            clearInterval(timer);
            document.getElementById('screen-leaderboard')?.remove();
        });
    }
}

