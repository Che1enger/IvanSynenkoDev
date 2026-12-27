import {
    BoxGeometry,
    CanvasTexture,
    Color,
    DirectionalLight,
    Euler,
    Group,
    HemisphereLight,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    MeshPhongMaterial,
    PerspectiveCamera,
    PlaneGeometry,
    Quaternion,
    Raycaster,
    RepeatWrapping,
    Scene,
    SRGBColorSpace,
    Vector2,
    Vector3,
    WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { HEIGHT, PIECES, SIDES, WIDTH } from './engine.js';
import { SIDE_COLORS, createPalette } from './palette.js';

const TILE = 0.95;
export const TILE_DEPTH = 0.55;
export const QUARTER = Math.PI / 2;
/** Косинус и синус угла, под которым стоит грань. */
const COS = [1, 0, -1, 0];
const SIN = [0, 1, 0, -1];
const FOV = 26;
const CLEAR_TIME = 0.95;
/** Заливка: сколько падает одна фигура, через сколько падает следующая и с какой высоты. */
const POUR_FALL = 0.2;
const POUR_EVERY = 0.07;
const POUR_HEIGHT = 7;
/** На сколько осколков разлетается клетка кольца и сколько колец взрывается за раз. */
const SHARDS = 4;
const MAX_ROWS = 4;
/** Случайные числа для разлёта осколков: считаем один раз, а не в каждом кадре. */
const CHAOS = Float32Array.from({ length: 1021 }, Math.random);
/** Кадр длиннее этого — рывок. После стольких рывков снижаем разрешение. */
const SLOW_FRAME = 1 / 40;
const SLOW_LIMIT = 45;

/** Цвета самой башни: на бумаге она чёрная, в тёмной теме — графитовая. */
const TOWER = {
    light: { wall: '#1b1b1b', line: '#2e2e2e', trim: '#121212' },
    dark: { wall: '#232323', line: '#383838', trim: '#3d3d3d' },
};

/**
 * Для каждого вида: сколько клеток вокруг башни должно поместиться и откуда смотрим.
 * diagonal — башню видно с угла, поэтому по ширине она занимает больше места.
 */
const VIEWS = {
    game: { marginX: 1.1, marginY: 0.95, pitch: 0.075, yaw: 0, lean: 0.23, centerY: -0.1, markFullRows: true },
    menu: { diagonal: true, marginX: 0.9, marginY: 2.5, pitch: 0.36, yaw: 0.62, lean: 0, centerY: -0.2 },
    /** Башня ролей на первом экране: одна грань почти анфас, соседняя видна сбоку. */
    roles: { diagonal: true, marginX: 0.7, marginY: 1.35, pitch: 0.24, yaw: 0.46, lean: 0, centerY: -0.25 },
};

const matrix = new Matrix4();
const color = new Color();
const point = new Vector3();
const scaling = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
export const WHITE = new Color('#ffffff');

const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = t => Math.min(1, Math.max(0, t));
/** Плавное приближение к цели, не зависящее от частоты кадров. */
export const follow = (value, target, speed, dt) => {
    const next = value + (target - value) * (1 - Math.exp(-speed * dt));
    return Math.abs(target - next) < 0.002 ? target : next;
};

/** Матрица плитки на грани side: сдвиг в плоскости грани, вынос наружу и масштаб. */
export function placeTile(mesh, i, side, x, y, z, scale = 1) {
    const cos = COS[side];
    const sin = SIN[side];
    const c = cos * scale;
    const s = sin * scale;
    matrix.set(c, 0, s, cos * x + sin * z, 0, scale, 0, y, -s, 0, c, cos * z - sin * x, 0, 0, 0, 1);
    mesh.setMatrixAt(i, matrix);
}

/** Отправляет видеокарте данные первых count плиток, а не весь запас. */
function send(attribute, count) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * attribute.itemSize);
    attribute.needsUpdate = true;
}

/** Оставляет на экране первые count плиток. */
function show(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    send(mesh.instanceMatrix, count);
    send(mesh.instanceColor, count);
}

function canvasTexture(size, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas.getContext('2d'), size);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

function disposeTree(root) {
    root.traverse(object => {
        object.geometry?.dispose();
        for (const material of [object.material ?? []].flat()) {
            material.map?.dispose();
            material.dispose();
        }
        if (object.isInstancedMesh) object.dispose();
    });
}

/**
 * Рисует башню любого размера. Все плитки — это один InstancedMesh, то есть
 * один вызов отрисовки вместо сотен. Кадр рисуется, только если на экране
 * что-то изменилось, — это бережёт батарею телефона.
 */
export class TowerRenderer {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {object} [options]
     * @param {'game' | 'menu' | 'roles'} [options.view]
     * @param {{ width: number, height: number }} [options.size] размер грани в клетках
     * @param {'light' | 'dark'} [options.theme]
     */
    constructor(canvas, options = {}) {
        const { view = 'game', size = { width: WIDTH, height: HEIGHT }, theme = 'light' } = options;
        this.view = VIEWS[view];
        this.yaw = this.view.yaw; // откуда камера смотрит сейчас; к новому виду она подъезжает плавно
        this.pitch = this.view.pitch;
        this.near = 0;
        this.reducedMotion = Boolean(options.reducedMotion);
        this.theme = TOWER[theme];
        this.palette = createPalette().map(hex => new Color(hex));

        this.gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
        this.gl.debug.checkShaderErrors = false; // проверка останавливает открытие экрана, пока не соберутся шейдеры
        this.fullRatio = Math.min(window.devicePixelRatio || 1, 2);
        this.pixelRatio = this.fullRatio;
        this.gl.setPixelRatio(this.pixelRatio);
        this.camera = new PerspectiveCamera(FOV, 1, 1, 200);
        this.scene = new Scene();
        const sun = new DirectionalLight('#ffffff', 2.7);
        sun.position.set(-5, 10, 13);
        this.scene.add(sun, new HemisphereLight('#ffffff', '#8b8b86', 1.55));

        this.turn = 0; // текущий угол башни в четвертях оборота
        this.turnTarget = 0;
        this.lean = 0;
        this.leanTarget = 0; // куда смотрит камера, пока нет падающей фигуры
        this.thud = 0;
        this.seen = [true, true, true, true]; // какие грани повёрнуты к камере
        this.piece = null;
        this.cells = new Float32Array(8);
        this.pieceVisible = false;
        this.slowFrames = 0;
        this.pace = 1 / 60; // средняя длина кадра
        this.fullPace = 0; // какой она была до снижения разрешения
        this.adaptive = true;
        this.dirty = true;

        this.setTower(size);
        this.onRestore = () => (this.dirty = true);
        canvas.addEventListener('webglcontextrestored', this.onRestore);
    }

    /** Строит пустую башню; можно вызвать снова, чтобы показать башню другого размера. */
    setTower({ width, height }) {
        if (this.model) {
            this.scene.remove(this.model);
            disposeTree(this.model);
        }
        this.columns = width;
        this.rows = height;
        this.halfW = width / 2;
        this.halfH = height / 2;
        this.tileZ = this.halfW + TILE_DEPTH / 2;
        this.grid = new Uint8Array(width * height * SIDES);
        this.clearing = null;
        this.flash = null;
        this.model = new Group();
        this.tower = new Group();
        this.model.add(this.tower);
        this.scene.add(this.model);
        this.buildFrame();
        this.buildTiles();
        if (this.width) this.resize(this.width, this.height);
        this.dirty = true;
    }

    /** Стены с разметкой клеток, рама и цветные полосы граней у основания. */
    buildFrame() {
        const { columns, rows, halfW, halfH, theme } = this;
        const wallTexture = canvasTexture(64, (ctx, s) => {
            ctx.fillStyle = theme.wall;
            ctx.fillRect(0, 0, s, s);
            ctx.strokeStyle = theme.line;
            ctx.lineWidth = 3;
            ctx.strokeRect(0, 0, s, s);
        });
        wallTexture.wrapS = wallTexture.wrapT = RepeatWrapping;
        wallTexture.repeat.set(columns, rows);
        const wall = new Mesh(new BoxGeometry(columns, rows, columns), new MeshBasicMaterial({ map: wallTexture }));

        // Рама: верхняя и нижняя плиты и четыре стойки. Это один куб, растянутый шестью способами.
        const slab = columns + 1.3;
        const bars = [[0, halfH + 0.2, 0, slab, 0.4, slab], [0, -halfH - 0.2, 0, slab - 0.02, 0.4, slab - 0.02]];
        for (const x of [-1, 1]) for (const z of [-1, 1]) bars.push([x * (halfW + 0.2), 0, z * (halfW + 0.2), 0.4, rows, 0.4]);
        const trim = new InstancedMesh(new BoxGeometry(), new MeshLambertMaterial({ color: theme.trim }), bars.length);
        trim.frustumCulled = false;
        bars.forEach(([x, y, z, w, h, d], i) => trim.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z)));

        // Цветные полосы вокруг нижней плиты — по одной на грань.
        const stripes = new PlaneGeometry(slab, 0.4).translate(0, 0, slab / 2);
        const base = new InstancedMesh(stripes, new MeshBasicMaterial(), SIDES);
        base.frustumCulled = false;
        SIDE_COLORS.forEach((hex, side) => {
            placeTile(base, side, side, 0, -halfH - 0.2, 0);
            base.setColorAt(side, color.set(hex));
        });
        this.wall = wall;
        this.tower.add(wall, trim, base);
    }

    buildTiles() {
        const { columns } = this;
        const tile = new RoundedBoxGeometry(TILE, TILE, TILE_DEPTH, 1, 0.13);
        // Задняя сторона клетки прижата к стене и не видна. В геометрии она последняя из шести.
        tile.setDrawRange(0, (tile.attributes.position.count / 6) * 5);
        const gloss = new MeshPhongMaterial({ shininess: 48, specular: '#5a5a5a' });
        const tiles = (count, geometry = tile) => {
            const mesh = new InstancedMesh(geometry, gloss, count);
            mesh.setColorAt(0, WHITE); // создаёт буфер цветов до первой компиляции шейдера
            mesh.frustumCulled = false;
            mesh.count = 0;
            return mesh;
        };
        this.settled = tiles(this.grid.length);
        /** Номер плитки для каждой клетки поля и её цвет без вспышки. */
        this.slots = new Int16Array(this.grid.length);
        this.tones = new Float32Array(this.grid.length * 3);
        // Осколки мелкие и быстро летят: скругление на них не разглядеть.
        this.shards = tiles(columns * SIDES * MAX_ROWS * SHARDS, new BoxGeometry(0.4, 0.4, 0.4));
        this.active = tiles(9);

        const outline = canvasTexture(64, (ctx, s) => {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.roundRect(6, 6, s - 12, s - 12, 9);
            ctx.stroke();
        });
        this.ghost = new InstancedMesh(
            new PlaneGeometry(TILE, TILE),
            new MeshBasicMaterial({ map: outline, transparent: true, depthWrite: false }),
            9,
        );
        this.ghost.frustumCulled = false;
        this.ghost.count = 0;
        this.tower.add(this.settled, this.shards);
        this.model.add(this.active, this.ghost);
    }

    get busy() {
        return this.clearing !== null;
    }

    /** Меняет точку зрения, а с ней и башню: в меню она стоит углом, в игре лицом. */
    setView(name, size) {
        this.view = VIEWS[name];
        this.setTower(size);
    }

    /** Ряд башни под точкой холста; null — мимо башни. */
    rowAt(x, y) {
        const ray = new Raycaster();
        ray.setFromCamera(new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera);
        const [hit] = ray.intersectObject(this.wall);
        if (!hit) return null;
        return Math.min(this.rows - 1, Math.max(0, Math.floor(this.halfH - hit.point.y)));
    }

    /** Размер клетки на экране — нужен для жестов. */
    get cellSize() {
        return this.cellPixels || 24;
    }

    resize(width, height) {
        if (!width || !height) return;
        this.width = width;
        this.height = height;
        this.gl.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        const { diagonal, marginX, marginY } = this.view;
        const corner = this.halfW * (diagonal ? Math.SQRT2 : 1);
        const tan = Math.tan((FOV * Math.PI) / 360);
        const reach = Math.max((this.halfH + marginY) / tan, (corner + marginX) / (tan * this.camera.aspect));
        this.distance = reach + corner;
        this.near ||= this.distance;
        this.cellPixels = height / (2 * tan * reach);
        this.dirty = true;
    }

    // ——— Состояние ———

    setGrid(grid) {
        this.grid.set(grid);
        this.clearing = null;
        this.flash = null;
        show(this.shards, 0);
        this.drawSettled();
    }

    /** @param {number} ghostY строка приземления */
    setPiece(piece, ghostY, { snap = false } = {}) {
        const isNew = snap || !this.piece || this.piece.type !== piece.type;
        this.piece = { ...piece, ghostY };
        if (isNew) this.snapPiece();
        this.dirty = true;
    }

    snapPiece() {
        const { type, rot, x, y } = this.piece;
        const cells = PIECES[type].rotations[rot];
        for (let i = 0; i < 8; i += 2) {
            this.cells[i] = x + cells[i];
            this.cells[i + 1] = y + cells[i + 1];
        }
    }

    turnBy(quarters) {
        this.turnTarget += quarters;
        if (this.reducedMotion) this.turn = this.turnTarget;
        this.dirty = true;
    }

    /** Мгновенно показать нужную грань (начало или загрузка партии). */
    faceSide(side) {
        this.turn = this.turnTarget = side;
        this.dirty = true;
    }

    lockPiece(grid, placed, distance) {
        this.clearing = null; // новая фигура обрывает прошлую вспышку
        show(this.shards, 0);
        this.grid.set(grid);
        this.flash = { cells: new Set(placed), time: 0 };
        this.thud = this.reducedMotion ? 0 : Math.min(0.4, distance * 0.03);
        this.drawSettled();
    }

    /**
     * Группы клеток по очереди падают на свои места.
     * @param {number} [every] через сколько секунд падает следующая группа
     */
    pour(grid, pieces, every = POUR_EVERY) {
        this.lockPiece(grid, pieces.flat(), 0);
        if (this.reducedMotion) return;
        this.flash.every = every;
        this.flash.order = new Map(pieces.flatMap((cells, i) => cells.map(cell => [cell, i])));
        this.flash.length = POUR_FALL + every * (pieces.length - 1);
        this.drawSettled();
    }

    /** Подсвечивает ряды, законченные на одной грани. */
    flashRows({ side, rows }) {
        for (const row of rows) {
            const start = (side * this.rows + row) * this.columns;
            for (let x = 0; x < this.columns; x++) this.flash?.cells.add(start + x);
        }
        if (this.flash) this.flash.length = 0.45;
    }

    /** @param {boolean} [falls] делает ли башня оборот и опускаются ли ряды над исчезнувшим кольцом */
    clearRings(grid, { rows, before }, falls = true) {
        this.after = grid.slice();
        this.grid.set(before);
        const wait = this.flash?.order ? this.flash.length : 0; // сначала долетают фигуры заливки
        if (!wait) this.flash = null;
        this.spinFrom = this.turn;
        this.clearing = { rows, falls, spins: falls && !this.reducedMotion, time: 0, wait };
        this.dirty = true;
    }

    // ——— Кадр ———

    /** @returns {boolean} нарисован ли кадр */
    frame(dt) {
        const moving = this.animate(dt);
        if (!this.dirty && !moving) return false;
        this.dirty = false;
        this.adaptQuality(dt); // до отрисовки: смена разрешения стирает холст
        this.gl.render(this.scene, this.camera);
        return true;
    }

    /** Приближает число к цели. @returns {boolean} двигается ли оно ещё */
    step(key, target, speed, dt) {
        if (this[key] === target) return false;
        this[key] = follow(this[key], target, speed, dt);
        return true;
    }

    animate(dt) {
        let moving = false;
        if (this.flash) {
            this.flash.time = Math.min(1, this.flash.time + dt / (this.flash.length ?? 0.22));
            // Во время заливки клетки падают, а обычная вспышка меняет только цвет.
            if (this.flash.order) this.drawSettled();
            else this.paintFlash();
            if (this.flash.time === 1) this.flash = null;
        }
        if (this.clearing) {
            this.animateClear(dt);
            moving = true;
        }
        if (!this.clearing?.spins) moving = this.step('turn', this.turnTarget, 13, dt) || moving;
        moving = this.step('thud', 0, 16, dt) || moving;
        this.tower.rotation.y = -this.turn * QUARTER;
        this.tower.position.y = -this.thud;

        moving = this.animatePiece(dt) || moving;

        const { view } = this;
        if (this.reducedMotion) [this.yaw, this.pitch, this.near] = [view.yaw, view.pitch, this.distance];
        moving = this.step('yaw', view.yaw, 8, dt) || moving;
        moving = this.step('pitch', view.pitch, 8, dt) || moving;
        moving = this.step('near', this.distance, 8, dt) || moving;
        const { pitch } = this;
        const yaw = this.yaw + this.lean;
        // На повороте башня шире: отъезжаем, чтобы её углы не обрезались.
        const d = this.near + (view.diagonal ? 0 : this.cornerLift * 2.2);
        this.camera.position.set(
            Math.sin(yaw) * Math.cos(pitch) * d,
            Math.sin(pitch) * d + view.centerY,
            Math.cos(yaw) * Math.cos(pitch) * d,
        );
        this.camera.lookAt(0, view.centerY, 0);
        this.updateSeen();
        return moving;
    }

    /** У отвёрнутых граней видны только торцы плиток по краям башни — такие грани не рисуем. */
    updateSeen() {
        const { x, z } = this.camera.position;
        let changed = false;
        for (let side = 0; side < SIDES; side++) {
            const angle = (side - this.turn) * QUARTER;
            const seen = Math.sin(angle) * x + Math.cos(angle) * z > this.halfW;
            changed ||= seen !== this.seen[side];
            this.seen[side] = seen;
        }
        if (changed && !this.clearing) this.drawSettled();
    }

    /** Насколько угол башни выступает вперёд, пока она поворачивается. */
    get cornerLift() {
        const angle = Math.abs(this.turn - Math.round(this.turn)) * QUARTER;
        return (this.halfW + TILE_DEPTH) * (Math.cos(angle) + Math.sin(angle) - 1);
    }

    /** Падающая фигура и контур места, куда она приземлится. */
    animatePiece(dt) {
        const { piece, halfW, halfH, view } = this;
        const visible = Boolean(this.pieceVisible && piece && !this.clearing);
        this.active.visible = this.ghost.visible = visible;
        if (!visible) return this.step('lean', this.leanTarget, 7, dt);

        const { type, rot, x, y, ghostY } = piece;
        const cells = PIECES[type].rotations[rot];
        let moving = false;
        for (let i = 0; i < 8; i++) {
            const target = cells[i] + (i % 2 ? y : x);
            if (this.cells[i] === target) continue;
            this.cells[i] = this.reducedMotion ? target : follow(this.cells[i], target, 30, dt);
            moving = true;
        }

        const lift = this.cornerLift; // держим фигуру над выступающим углом
        const settled = clamp01(1 - Math.abs(this.turn - this.turnTarget) * 4);
        color.copy(this.palette[type]).lerp(WHITE, 0.08);
        for (let i = 0; i < 4; i++) {
            const cx = this.cells[i * 2] + 0.5 - halfW;
            const cy = halfH - 0.5 - this.cells[i * 2 + 1];
            placeTile(this.active, i, 0, cx, cy, this.tileZ + 0.06 + lift);
            this.active.setColorAt(i, color);
            const gx = x + cells[i * 2] + 0.5 - halfW;
            const gy = halfH - 0.5 - (ghostY + cells[i * 2 + 1]);
            placeTile(this.ghost, i, 0, gx, gy, halfW + 0.04, ghostY === y ? 0 : 1);
        }
        this.active.count = this.ghost.count = 4;
        this.active.instanceMatrix.needsUpdate = this.active.instanceColor.needsUpdate = true;
        this.ghost.instanceMatrix.needsUpdate = true;
        this.ghost.material.color.copy(color);
        this.ghost.material.opacity = settled * 0.8;

        // Камера чуть заглядывает за тот угол, к которому близка фигура.
        const center = (this.cells[0] + this.cells[2] + this.cells[4] + this.cells[6]) / 4;
        return this.step('lean', ((center + 0.5 - halfW) / halfW) * view.lean, 7, dt) || moving;
    }

    drawSettled(clearedRows = null, fall = 0) {
        const { grid, settled, slots, tones, flash, columns, rows, halfW, halfH, tileZ, hotRows } = this;
        let n = 0;
        slots.fill(-1);
        for (let side = 0; side < SIDES; side++) {
            if (!this.seen[side]) continue;
            for (let y = 0; y < rows; y++) {
                if (clearedRows?.includes(y)) continue;
                const start = (side * rows + y) * columns;
                let full = true;
                for (let x = 0; full && x < columns; x++) full = grid[start + x] !== 0;
                const drop = clearedRows ? clearedRows.filter(row => row > y).length * fall : 0;
                const hot = hotRows?.includes(y);
                for (let x = 0; x < columns; x++) {
                    const value = grid[start + x];
                    if (!value) continue;
                    const lift = flash?.order?.has(start + x) ? this.pourLift(flash, flash.order.get(start + x)) : 0;
                    if (lift === null) continue;
                    placeTile(settled, n, side, x + 0.5 - halfW, halfH - 0.5 - y - drop + lift, tileZ);
                    color.copy(this.palette[value]);
                    // Готовый на своей грани ряд светлее: ему осталось сомкнуться по кругу.
                    if (hot || (full && this.view.markFullRows)) color.lerp(WHITE, 0.55);
                    color.toArray(tones, n * 3);
                    settled.setColorAt(n, color);
                    slots[start + x] = n++;
                }
            }
        }
        show(settled, n);
        if (flash) this.paintFlash();
        this.dirty = true;
    }

    /** Только что поставленные клетки светятся и гаснут. */
    paintFlash() {
        const { settled, slots, tones, flash } = this;
        for (const cell of flash.cells) {
            const slot = slots[cell];
            if (slot < 0) continue;
            settled.setColorAt(slot, color.fromArray(tones, slot * 3).lerp(WHITE, 0.6 * (1 - flash.time)));
        }
        send(settled.instanceColor, settled.count);
        this.dirty = true;
    }

    /** На какой высоте сейчас фигура заливки; null — ещё не появилась. */
    pourLift(flash, order) {
        const t = clamp01((flash.time * flash.length - order * flash.every) / POUR_FALL);
        return t === 0 ? null : (1 - t * t) * POUR_HEIGHT;
    }

    /** По кольцу бежит вспышка, клетки разлетаются осколками. */
    animateClear(dt) {
        const c = this.clearing;
        if (c.wait > 0) {
            c.wait -= dt;
            return;
        }
        c.time += dt / (this.reducedMotion ? 0.35 : CLEAR_TIME);
        if (c.time >= 1) {
            if (c.spins) this.turn = this.turnTarget;
            this.setGrid(this.after);
            this.onCleared?.();
            return;
        }
        if (c.spins) {
            const target = this.turnTarget - SIDES;
            this.turn = this.spinFrom + (target - this.spinFrom) * easeInOut(c.time);
        }
        const fall = c.falls ? clamp01((c.time - 0.55) / 0.35) : 0;
        this.drawSettled(c.rows, fall * fall);
        this.drawRing(c);
    }

    /** Клетки исчезающих рядов: сначала белеют и растут, потом распадаются. */
    drawRing(c) {
        const { columns, halfW, halfH, tileZ, shards, settled } = this;
        const perimeter = columns * SIDES;
        let whole = settled.count;
        let n = 0;
        c.rows.forEach((y, k) => {
            for (let i = 0; i < perimeter; i++) {
                const side = Math.floor(i / columns);
                const x = (i % columns) + 0.5 - halfW;
                const top = halfH - 0.5 - y;
                const t = clamp01((c.time - (i / perimeter) * 0.3) / 0.65);
                const value = this.grid[(side * this.rows + y) * columns + (i % columns)];
                if (!value) continue; // на башне ролей ряд может быть с просветами
                const base = this.palette[value];
                if (this.reducedMotion || t < 0.22) {
                    if (!this.seen[side]) continue;
                    const scale = this.reducedMotion ? 1 - t : 1 + t * 0.6;
                    placeTile(settled, whole, side, x, top, tileZ, scale);
                    settled.setColorAt(whole++, color.copy(base).lerp(WHITE, 0.4 + 0.6 * clamp01(t * 5)));
                    continue;
                }
                const fly = (t - 0.22) / 0.78;
                for (let s = 0; s < SHARDS; s++) {
                    const id = (k * perimeter + i) * SHARDS + s;
                    const a = CHAOS[(id * 3) % CHAOS.length];
                    const b = CHAOS[(id * 3 + 1) % CHAOS.length];
                    const d = CHAOS[(id * 3 + 2) % CHAOS.length];
                    const px = x + (s % 2 ? 0.23 : -0.23) + (a - 0.5) * 7 * fly;
                    const py = top + (s < 2 ? 0.23 : -0.23) + (2 + b * 4) * fly - 9 * fly * fly;
                    const pz = tileZ + (1.5 + d * 6) * fly;
                    this.placeShard(n, side, px, py, pz, 1 - fly * fly, fly * (3 + a * 6), fly * (3 + b * 6));
                    shards.setColorAt(n++, color.copy(base).lerp(WHITE, 0.7 * (1 - fly)));
                }
            }
        });
        show(settled, whole);
        show(shards, n);
    }

    placeShard(i, side, x, y, z, scale, spinX, spinY) {
        const angle = side * QUARTER;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        point.set(cos * x + sin * z, y, cos * z - sin * x);
        rotation.setFromEuler(euler.set(spinX, angle + spinY, 0));
        this.shards.setMatrixAt(i, matrix.compose(point, rotation, scaling.setScalar(Math.max(0.001, scale))));
    }

    /**
     * На слабых устройствах снижаем разрешение, чтобы сохранить плавность. Если кадры не
     * ускорились, дело не в нём: например, iPhone в режиме экономии сам держит 30 кадров
     * в секунду. Тогда возвращаем чёткую картинку.
     */
    adaptQuality(dt) {
        if (!this.adaptive) return;
        this.pace += (dt - this.pace) * 0.05;
        this.slowFrames = dt > SLOW_FRAME ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
        if (this.slowFrames < SLOW_LIMIT) return;
        this.slowFrames = 0;
        if (this.pixelRatio > 1) {
            this.fullPace ||= this.pace;
            this.pixelRatio = Math.max(1, this.pixelRatio - 0.5);
        } else {
            this.adaptive = false;
            if (this.pace < this.fullPace * 0.9) return;
            this.pixelRatio = this.fullRatio;
        }
        this.gl.setPixelRatio(this.pixelRatio);
        this.resize(this.width, this.height);
    }

    dispose() {
        this.gl.domElement.removeEventListener('webglcontextrestored', this.onRestore);
        disposeTree(this.scene);
        this.gl.dispose();
    }
}
