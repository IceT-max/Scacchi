'use strict';

class ChessRenderer {
    constructor(canvasId) {
        this.canvas  = document.getElementById(canvasId);
        this.engine  = null;
        this.scene   = null;
        this.camera  = null;

        // Square meshes
        this.squares = [];       // [8][8] tile meshes
        this.highlights = [];    // temporary highlight meshes

        // Piece meshes: pieceMeshes[r][c] = mesh or null
        this.pieceMeshes = Array.from({ length: 8 }, () => new Array(8).fill(null));

        // Materials
        this.mat = {};

        // Animation queue
        this._animQueue   = [];
        this._animRunning = false;

        // Callbacks
        this.onSquareClick = null; // (r, c) => {}
        this._viewColor    = WHITE; // camera side
        this._labelMeshes  = [];   // board rank/file label planes
    }

    // ── Init ────────────────────────────────────────────────────────────────

    init() {
        this.engine = new BABYLON.Engine(this.canvas, true, { preserveDrawingBuffer: false, stencil: true });
        this.scene  = this._buildScene();
        this._buildMaterials();
        this._buildBoard();
        this._setupPointerEvents();

        this.engine.runRenderLoop(() => this.scene.render());
        window.addEventListener('resize', () => this.engine.resize());
    }

    _buildScene() {
        const scene = new BABYLON.Scene(this.engine);
        scene.clearColor = new BABYLON.Color4(0.03, 0.03, 0.1, 1);
        scene.ambientColor = new BABYLON.Color3(0.2, 0.2, 0.2);

        // Camera
        this.camera = new BABYLON.ArcRotateCamera('cam', Math.PI / 2, Math.PI / 3.5, 14, BABYLON.Vector3.Zero(), scene);
        this.camera.lowerRadiusLimit  = 8;
        this.camera.upperRadiusLimit  = 22;
        this.camera.lowerBetaLimit    = 0.3;
        this.camera.upperBetaLimit    = Math.PI / 2 - 0.05;
        this.camera.attachControl(this.canvas, true);

        // Lighting
        const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
        hemi.intensity = 0.5;
        hemi.diffuse   = new BABYLON.Color3(0.9, 0.9, 1.0);

        const dir = new BABYLON.DirectionalLight('dir', new BABYLON.Vector3(-1, -2, -1), scene);
        dir.intensity = 0.8;
        dir.position  = new BABYLON.Vector3(5, 10, 5);

        // Shadow generator
        this.shadowGen = new BABYLON.ShadowGenerator(1024, dir);
        this.shadowGen.useBlurExponentialShadowMap = true;

        // Background plane (felt texture via color)
        const bg = BABYLON.MeshBuilder.CreateBox('bg', { width: 18, height: 0.05, depth: 18 }, scene);
        bg.position.y = -0.15;
        bg.isPickable = false;
        const bgMat = new BABYLON.StandardMaterial('bgMat', scene);
        bgMat.diffuseColor = new BABYLON.Color3(0.05, 0.08, 0.15);
        bgMat.specularColor = BABYLON.Color3.Black();
        bg.material = bgMat;

        return scene;
    }

    _buildMaterials() {
        const s = this.scene;

        // Light squares
        const light = new BABYLON.StandardMaterial('sqLight', s);
        light.diffuseColor  = new BABYLON.Color3(0.94, 0.85, 0.70);
        light.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);
        this.mat.sqLight = light;

        // Dark squares
        const dark = new BABYLON.StandardMaterial('sqDark', s);
        dark.diffuseColor  = new BABYLON.Color3(0.45, 0.28, 0.12);
        dark.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
        this.mat.sqDark = dark;

        // White pieces
        const wp = new BABYLON.StandardMaterial('pieceWhite', s);
        wp.diffuseColor  = new BABYLON.Color3(0.96, 0.94, 0.88);
        wp.specularColor = new BABYLON.Color3(0.4, 0.4, 0.4);
        wp.specularPower = 64;
        this.mat.pieceWhite = wp;

        // Black pieces
        const bp = new BABYLON.StandardMaterial('pieceBlack', s);
        bp.diffuseColor  = new BABYLON.Color3(0.14, 0.10, 0.07);
        bp.specularColor = new BABYLON.Color3(0.5, 0.5, 0.5);
        bp.specularPower = 64;
        this.mat.pieceBlack = bp;

        // Highlights
        const hSel = new BABYLON.StandardMaterial('hSel', s);
        hSel.diffuseColor  = new BABYLON.Color3(1.0, 0.85, 0.0);
        hSel.alpha = 0.55;
        hSel.specularColor = BABYLON.Color3.Black();
        this.mat.hSel = hSel;

        const hMove = new BABYLON.StandardMaterial('hMove', s);
        hMove.diffuseColor = new BABYLON.Color3(0.2, 0.9, 0.3);
        hMove.alpha = 0.45;
        hMove.specularColor = BABYLON.Color3.Black();
        this.mat.hMove = hMove;

        const hLast = new BABYLON.StandardMaterial('hLast', s);
        hLast.diffuseColor = new BABYLON.Color3(0.3, 0.6, 1.0);
        hLast.alpha = 0.4;
        hLast.specularColor = BABYLON.Color3.Black();
        this.mat.hLast = hLast;

        const hCheck = new BABYLON.StandardMaterial('hCheck', s);
        hCheck.diffuseColor = new BABYLON.Color3(1.0, 0.1, 0.1);
        hCheck.alpha = 0.55;
        hCheck.specularColor = BABYLON.Color3.Black();
        this.mat.hCheck = hCheck;

        // Board frame
        const frame = new BABYLON.StandardMaterial('frame', s);
        frame.diffuseColor  = new BABYLON.Color3(0.25, 0.14, 0.06);
        frame.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);
        this.mat.frame = frame;
    }

    _buildBoard() {
        const s = this.scene;

        // Board frame
        const fr = BABYLON.MeshBuilder.CreateBox('boardFrame', { width: 9.2, height: 0.12, depth: 9.2 }, s);
        fr.position.y   = -0.06;
        fr.material     = this.mat.frame;
        fr.isPickable   = false;
        fr.receiveShadows = true;
        fr.isPickable = false;

        // Squares
        this.squares = [];
        for (let r = 0; r < 8; r++) {
            this.squares[r] = [];
            for (let c = 0; c < 8; c++) {
                const sq = BABYLON.MeshBuilder.CreateBox(`sq_${r}_${c}`, { width: 1, height: 0.05, depth: 1 }, s);
                sq.position = this._sq3D(r, c);
                sq.material = (r + c) % 2 === 0 ? this.mat.sqLight : this.mat.sqDark;
                sq.receiveShadows = true;
                sq.metadata = { r, c };
                this.squares[r][c] = sq;
            }
        }

        // Rank/file labels
        this._addBoardLabels();
    }

    _addBoardLabels() {
        const files = 'abcdefgh';
        const ranks = '87654321';
        // Using dynamic texture for text labels
        for (let i = 0; i < 8; i++) {
            this._makeLabel(files[i], this._sq3D(7.55, i), true);
            this._makeLabel(ranks[i], this._sq3D(i, -0.65), false);
        }
    }

    _makeLabel(text, pos, isFile) {
        const dt = new BABYLON.DynamicTexture(`lbl_${text}`, { width: 128, height: 128 }, this.scene, false);
        dt.drawText(text, null, null, 'bold 72px Arial', '#d4a843', 'transparent', true);
        const plane = BABYLON.MeshBuilder.CreatePlane(`lbl_p_${text}`, { width: 0.4, height: 0.4 }, this.scene);
        const mat   = new BABYLON.StandardMaterial(`lbl_m_${text}`, this.scene);
        mat.diffuseTexture  = dt;
        mat.specularColor   = BABYLON.Color3.Black();
        mat.backFaceCulling = false;
        plane.material   = mat;
        plane.position   = new BABYLON.Vector3(pos.x, 0.04, pos.z);
        plane.rotation.x = Math.PI / 2;
        plane.rotation.y = Math.PI; // default: white's view (camera at +Z)
        plane.isPickable = false;
        this._labelMeshes.push(plane);
    }

    // ── 3D position helpers ─────────────────────────────────────────────────

    _sq3D(r, c) {
        return new BABYLON.Vector3(c - 3.5, 0.025, r - 3.5);
    }

    // ── Piece mesh creation ─────────────────────────────────────────────────

    _createPieceMesh(piece, r, c) {
        const color = piece > 0 ? WHITE : BLACK;
        const type  = Math.abs(piece);
        const mat   = color === WHITE ? this.mat.pieceWhite : this.mat.pieceBlack;
        const pos   = this._sq3D(r, c);
        // All piece bases have height=0.10 centered at local y=0 (bottom at y=-0.05).
        // Board surface is at y=0.05. So position.y=0.10 places piece base on the board.
        pos.y = 0.10;

        let mesh;
        switch (type) {
            case PAWN:   mesh = this._buildPawn(pos, mat);   break;
            case KNIGHT:
                mesh = this._buildKnight(pos, mat);
                mesh.rotation.y = color === WHITE ? Math.PI : 0;
                break;
            case BISHOP: mesh = this._buildBishop(pos, mat); break;
            case ROOK:   mesh = this._buildRook(pos, mat);   break;
            case QUEEN:  mesh = this._buildQueen(pos, mat);  break;
            case KING:   mesh = this._buildKing(pos, mat);   break;
            default:     mesh = this._buildPawn(pos, mat);
        }

        mesh.receiveShadows = true;
        this.shadowGen.addShadowCaster(mesh, true);
        mesh.metadata = { r, c, piece };
        return mesh;
    }

    _merge(meshes, name, pos) {
        const merged = BABYLON.Mesh.MergeMeshes(meshes, true, true, undefined, false, true);
        merged.name     = name;
        merged.position = pos;
        return merged;
    }

    _buildPawn(pos, mat) {
        const s = this.scene;
        const base = BABYLON.MeshBuilder.CreateCylinder('pb', { diameter: 0.30, height: 0.10, tessellation: 16 }, s);
        const stem = BABYLON.MeshBuilder.CreateCylinder('ps', { diameterTop: 0.14, diameterBottom: 0.18, height: 0.28, tessellation: 12 }, s);
        stem.position.y = 0.19;
        const head = BABYLON.MeshBuilder.CreateSphere('ph', { diameter: 0.26, segments: 10 }, s);
        head.position.y = 0.38;
        [base, stem, head].forEach(m => { m.material = mat; });
        const merged = BABYLON.Mesh.MergeMeshes([base, stem, head], true, true, undefined, false, true);
        merged.position = pos;
        return merged;
    }

    _buildKnight(pos, mat) {
        const s = this.scene;

        // Base disc
        const base = BABYLON.MeshBuilder.CreateCylinder('kb', {
            diameter: 0.32, height: 0.10, tessellation: 16
        }, s);

        // Short body stub rising from base
        const body = BABYLON.MeshBuilder.CreateCylinder('kbo', {
            diameterTop: 0.19, diameterBottom: 0.26, height: 0.20, tessellation: 12
        }, s);
        body.position.y = 0.15;

        // Neck — tapered, leaning forward (~26°)
        const neck = BABYLON.MeshBuilder.CreateCylinder('kne', {
            diameterTop: 0.12, diameterBottom: 0.18, height: 0.28, tessellation: 10
        }, s);
        neck.position.y = 0.39;
        neck.position.z = 0.04;
        neck.rotation.x = 0.45;

        // Horse head — elongated horizontally (face toward +Z)
        const head = BABYLON.MeshBuilder.CreateBox('kh', {
            width: 0.21, height: 0.14, depth: 0.30
        }, s);
        head.position.y = 0.60;
        head.position.z = 0.13;
        head.rotation.x = 0.10;

        // Muzzle — lower nose/jaw protruding forward
        const muzzle = BABYLON.MeshBuilder.CreateBox('km', {
            width: 0.16, height: 0.10, depth: 0.13
        }, s);
        muzzle.position.y = 0.55;
        muzzle.position.z = 0.27;

        // Nostrils bump — tiny box on the nose tip
        const nostril = BABYLON.MeshBuilder.CreateBox('kno', {
            width: 0.12, height: 0.06, depth: 0.05
        }, s);
        nostril.position.y = 0.53;
        nostril.position.z = 0.33;

        // Left ear — small pointed cone
        const earL = BABYLON.MeshBuilder.CreateCylinder('keL', {
            diameterBottom: 0.05, diameterTop: 0.005, height: 0.10, tessellation: 5
        }, s);
        earL.position.set(-0.07, 0.70, 0.01);
        earL.rotation.z = -0.20;

        // Right ear
        const earR = BABYLON.MeshBuilder.CreateCylinder('keR', {
            diameterBottom: 0.05, diameterTop: 0.005, height: 0.10, tessellation: 5
        }, s);
        earR.position.set(0.07, 0.70, 0.01);
        earR.rotation.z = 0.20;

        // Mane — thin ridge along back of neck
        const mane = BABYLON.MeshBuilder.CreateBox('kma', {
            width: 0.07, height: 0.26, depth: 0.07
        }, s);
        mane.position.y = 0.43;
        mane.position.z = -0.04;
        mane.rotation.x = 0.45;

        const all = [base, body, neck, head, muzzle, nostril, earL, earR, mane];
        all.forEach(m => { m.material = mat; });
        const merged = BABYLON.Mesh.MergeMeshes(all, true, true, undefined, false, true);
        merged.position = pos;
        return merged;
    }

    _buildBishop(pos, mat) {
        const s = this.scene;
        const base = BABYLON.MeshBuilder.CreateCylinder('bb', { diameter: 0.30, height: 0.10, tessellation: 16 }, s);
        const body = BABYLON.MeshBuilder.CreateCylinder('bs', { diameterTop: 0.10, diameterBottom: 0.22, height: 0.42, tessellation: 12 }, s);
        body.position.y = 0.26;
        const ball = BABYLON.MeshBuilder.CreateSphere('bh', { diameter: 0.18, segments: 10 }, s);
        ball.position.y = 0.53;
        const tip = BABYLON.MeshBuilder.CreateCylinder('bt', { diameterTop: 0.04, diameterBottom: 0.08, height: 0.14, tessellation: 8 }, s);
        tip.position.y = 0.66;
        [base, body, ball, tip].forEach(m => { m.material = mat; });
        const merged = BABYLON.Mesh.MergeMeshes([base, body, ball, tip], true, true, undefined, false, true);
        merged.position = pos;
        return merged;
    }

    _buildRook(pos, mat) {
        const s = this.scene;
        const base   = BABYLON.MeshBuilder.CreateCylinder('rb', { diameter: 0.34, height: 0.10, tessellation: 16 }, s);
        const tower  = BABYLON.MeshBuilder.CreateCylinder('rt', { diameter: 0.30, height: 0.40, tessellation: 16 }, s);
        tower.position.y = 0.25;
        const top    = BABYLON.MeshBuilder.CreateCylinder('rT', { diameter: 0.34, height: 0.10, tessellation: 16 }, s);
        top.position.y = 0.50;
        // Battlements (4 small boxes at corners)
        const batt = [];
        for (const [dx, dz] of [[0.12,0.12],[0.12,-0.12],[-0.12,0.12],[-0.12,-0.12]]) {
            const b = BABYLON.MeshBuilder.CreateBox(`rB_${dx}`, { width: 0.09, height: 0.12, depth: 0.09 }, s);
            b.position.set(dx, 0.61, dz);
            batt.push(b);
        }
        [...[base, tower, top], ...batt].forEach(m => { m.material = mat; });
        const merged = BABYLON.Mesh.MergeMeshes([base, tower, top, ...batt], true, true, undefined, false, true);
        merged.position = pos;
        return merged;
    }

    _buildQueen(pos, mat) {
        const s = this.scene;
        const base  = BABYLON.MeshBuilder.CreateCylinder('qb',  { diameter: 0.36, height: 0.10, tessellation: 16 }, s);
        const neck  = BABYLON.MeshBuilder.CreateCylinder('qn',  { diameterTop: 0.10, diameterBottom: 0.26, height: 0.48, tessellation: 12 }, s);
        neck.position.y = 0.29;
        const crown = BABYLON.MeshBuilder.CreateSphere('qc',    { diameter: 0.30, segments: 10 }, s);
        crown.position.y = 0.60;
        // Crown spikes
        const spikes = [];
        for (let i = 0; i < 5; i++) {
            const angle = (i / 5) * Math.PI * 2;
            const sp = BABYLON.MeshBuilder.CreateCylinder(`qs_${i}`, { diameterTop: 0.02, diameterBottom: 0.07, height: 0.18, tessellation: 6 }, s);
            sp.position.set(Math.cos(angle) * 0.12, 0.77, Math.sin(angle) * 0.12);
            spikes.push(sp);
        }
        [[base, neck, crown], spikes].flat().forEach(m => { m.material = mat; });
        const merged = BABYLON.Mesh.MergeMeshes([base, neck, crown, ...spikes], true, true, undefined, false, true);
        merged.position = pos;
        return merged;
    }

    _buildKing(pos, mat) {
        const s = this.scene;
        const base  = BABYLON.MeshBuilder.CreateCylinder('Kb', { diameter: 0.36, height: 0.10, tessellation: 16 }, s);
        const neck  = BABYLON.MeshBuilder.CreateCylinder('Kn', { diameterTop: 0.10, diameterBottom: 0.26, height: 0.52, tessellation: 12 }, s);
        neck.position.y = 0.31;
        const orb   = BABYLON.MeshBuilder.CreateSphere('Ko', { diameter: 0.22, segments: 10 }, s);
        orb.position.y = 0.63;
        // Cross
        const cv = BABYLON.MeshBuilder.CreateBox('Kv', { width: 0.07, height: 0.26, depth: 0.07 }, s);
        cv.position.y = 0.84;
        const ch = BABYLON.MeshBuilder.CreateBox('Kh', { width: 0.20, height: 0.07, depth: 0.07 }, s);
        ch.position.y = 0.90;
        [base, neck, orb, cv, ch].forEach(m => { m.material = mat; });
        const merged = BABYLON.Mesh.MergeMeshes([base, neck, orb, cv, ch], true, true, undefined, false, true);
        merged.position = pos;
        return merged;
    }

    // ── Board rendering ─────────────────────────────────────────────────────

    renderBoard(engine) {
        // Remove all existing piece meshes
        for (let r = 0; r < 8; r++)
            for (let c = 0; c < 8; c++)
                if (this.pieceMeshes[r][c]) {
                    this.pieceMeshes[r][c].dispose();
                    this.pieceMeshes[r][c] = null;
                }

        // Create meshes for current board state
        for (let r = 0; r < 8; r++)
            for (let c = 0; c < 8; c++) {
                const p = engine.get(r, c);
                if (p) {
                    this.pieceMeshes[r][c] = this._createPieceMesh(p, r, c);
                }
            }
    }

    updatePieces(chessEngine) {
        // Re-sync piece meshes with engine board (cheaper than full rebuild)
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const p     = chessEngine.get(r, c);
                const mesh  = this.pieceMeshes[r][c];
                if (!p && mesh) {
                    mesh.dispose();
                    this.pieceMeshes[r][c] = null;
                } else if (p && !mesh) {
                    this.pieceMeshes[r][c] = this._createPieceMesh(p, r, c);
                } else if (p && mesh && mesh.metadata.piece !== p) {
                    mesh.dispose();
                    this.pieceMeshes[r][c] = this._createPieceMesh(p, r, c);
                }
            }
        }
    }

    // ── Highlights ──────────────────────────────────────────────────────────

    clearHighlights() {
        this.highlights.forEach(h => h.dispose());
        this.highlights = [];
    }

    _addHighlight(r, c, matKey) {
        const h = BABYLON.MeshBuilder.CreateBox(`hl_${r}_${c}`, { width: 0.96, height: 0.04, depth: 0.96 }, this.scene);
        h.position = this._sq3D(r, c);
        h.position.y = 0.03;
        h.material   = this.mat[matKey];
        h.isPickable = false;
        this.highlights.push(h);
    }

    highlightSelected(r, c) { this._addHighlight(r, c, 'hSel');   }
    highlightMove(r, c)     { this._addHighlight(r, c, 'hMove');  }
    highlightLast(r, c)     { this._addHighlight(r, c, 'hLast');  }
    highlightCheck(r, c)    { this._addHighlight(r, c, 'hCheck'); }

    // ── Animation ───────────────────────────────────────────────────────────

    animateMove(fromR, fromC, toR, toC, callback) {
        const mesh = this.pieceMeshes[fromR][fromC];
        if (!mesh) { callback && callback(); return; }

        const pieceY = mesh.position.y;
        const start   = new BABYLON.Vector3(fromC - 3.5, pieceY, fromR - 3.5);
        const end     = new BABYLON.Vector3(toC   - 3.5, pieceY, toR   - 3.5);

        const frames  = 20;
        const anim    = new BABYLON.Animation(
            'moveAnim', 'position', 60,
            BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );

        const arcHeight = 0.8;
        const keys = [];
        for (let i = 0; i <= frames; i++) {
            const t  = i / frames;
            const x  = start.x + (end.x - start.x) * t;
            const z  = start.z + (end.z - start.z) * t;
            const y  = start.y + arcHeight * Math.sin(Math.PI * t);
            keys.push({ frame: i, value: new BABYLON.Vector3(x, y, z) });
        }
        anim.setKeys(keys);

        const ease = new BABYLON.CubicEase();
        ease.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);
        anim.setEasingFunction(ease);

        mesh.animations = [anim];
        this.scene.beginAnimation(mesh, 0, frames, false, 1.5, () => {
            // Update mesh registry
            this.pieceMeshes[toR][toC]?.dispose();
            this.pieceMeshes[toR][toC]   = mesh;
            this.pieceMeshes[fromR][fromC] = null;
            mesh.metadata = { ...mesh.metadata, r: toR, c: toC };
            callback && callback();
        });
    }

    disposePieceAt(r, c) {
        if (this.pieceMeshes[r][c]) {
            this.pieceMeshes[r][c].dispose();
            this.pieceMeshes[r][c] = null;
        }
    }

    // ── Camera ──────────────────────────────────────────────────────────────

    setViewSide(color) {
        this._viewColor = color;
        const targetAlpha = color === WHITE ? Math.PI / 2 : -Math.PI / 2;
        BABYLON.Animation.CreateAndStartAnimation(
            'camAnim', this.camera, 'alpha', 60, 30,
            this.camera.alpha, targetAlpha,
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        const labelRot = color === WHITE ? Math.PI : 0;
        this._labelMeshes.forEach(m => { m.rotation.y = labelRot; });
    }

    flipCamera() {
        this.setViewSide(this._viewColor === WHITE ? BLACK : WHITE);
    }

    // ── Pointer events ──────────────────────────────────────────────────────

    _setupPointerEvents() {
        this.scene.onPointerObservable.add(pointerInfo => {
            if (pointerInfo.type !== BABYLON.PointerEventTypes.POINTERPICK) return;
            const pick = pointerInfo.pickInfo;
            if (!pick.hit || !pick.pickedMesh) return;

            const meta = pick.pickedMesh.metadata;
            if (!meta) return;

            // Support clicking both squares and piece meshes
            let r = meta.r, c = meta.c;
            if (r === undefined || c === undefined) return;

            if (this.onSquareClick) this.onSquareClick(r, c);
        });
    }

    dispose() {
        this.engine.dispose();
    }
}
