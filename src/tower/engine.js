/**
 * Правила игры. Чистая логика: без DOM, React и Three.js, поэтому её можно
 * тестировать в Node и переиспользовать на любой платформе.
 *
 * Башня — это четыре одинаковые грани. Ряд исчезает, только когда он
 * замкнут по кругу, то есть заполнен на всех четырёх гранях сразу.
 */
export const WIDTH = 11;
export const HEIGHT = 19;
export const SIDES = 4;
/** Башня для битвы уже: кольцо замыкается чаще, и атаки идут одна за другой. */
export const BATTLE_WIDTH = 8;
export const BATTLE_HEIGHT = 20;

const POINTS_PER_RING = 100;
/** Классика: за ряд, который игрок сам выложил на одной грани. Первая награда приходит задолго до кольца. */
const POINTS_PER_ROW = 10;
/** Классика начинается с основания из случайных фигур: до первого кольца остаётся закрыть просветы. */
const FOUNDATION_ROWS = 3;
/** Заряды заливки в классике: сколько на старте и сколько помещается. Каждое кольцо даёт ещё один. */
const START_CHARGES = 2;
export const MAX_CHARGES = 3;
/** Сколько раскладок случайных фигур пробуем, чтобы взять самую аккуратную. */
const COVER_ATTEMPTS = 12;
const START_INTERVAL = 1000;
const MIN_INTERVAL = 100;
/** Во сколько раз ускоряется падение за каждое собранное кольцо. */
const SPEEDUP = 0.92;
/** Сколько минимум фигура лежит на опоре, прежде чем закрепиться. */
const LOCK_DELAY = 400;
/** В битве падение ускоряется и само по себе, чтобы матч не тянулся бесконечно. */
const BATTLE_LEVEL_TIME = 20000;
/** Серые ряды, с которых начинается битва, и сколько их поднимается за один раз. */
const BATTLE_ROWS = 4;
const MAX_RISE = 4;
/** Ширина просвета на каждой грани — в серых рядах и в основании. */
const GAP = 2;
/** Значение клетки в серых рядах. */
export const GREY = 8;
/** Сдвиги, которые пробуем, если повороту мешает стена или блок. */
const KICKS = [0, 1, -1, 2, -2];

const SHAPES = [
    null,
    ['010', '111', '000'], // 1 T
    ['001', '111', '000'], // 2 L
    ['100', '111', '000'], // 3 J
    ['011', '110', '000'], // 4 S
    ['110', '011', '000'], // 5 Z
    ['11', '11'], // 6 O
    ['0100', '0100', '0100', '0100'], // 7 I
];
export const PIECE_TYPES = SHAPES.length - 1;

/**
 * PIECES[type] = { size, rotations: [[x0, y0, x1, y1, ...] × 4] }.
 * Порядок клеток при повороте сохраняется — на это опирается анимация.
 */
export const PIECES = SHAPES.map(shape => {
    if (!shape) return null;
    const size = shape.length;
    let cells = [];
    shape.forEach((row, y) => [...row].forEach((v, x) => v === '1' && cells.push(x, y)));
    const rotations = [cells];
    for (let r = 1; r < 4; r++) {
        const next = [];
        for (let i = 0; i < cells.length; i += 2) next.push(size - 1 - cells[i + 1], cells[i]);
        rotations.push(next);
        cells = next;
    }
    return { size, rotations };
});

export class Engine {
    /**
     * @param {object} [options]
     * @param {() => number} [options.random] источник случайности (0..1)
     * @param {(name: string, data?: object) => void} [options.onEvent]
     *   move | rotate | turn | lock | row | fill | clear | spawn | over
     *   в битве ещё attack | incoming | rise
     * @param {boolean} [options.battle] правила битвы: кольца мешают сопернику
     * @param {boolean} [options.foundation] начинать с готового основания
     */
    constructor({ random = Math.random, onEvent = () => {}, battle = false, foundation = false } = {}) {
        this.random = random;
        this.battle = battle;
        this.foundation = foundation;
        this.width = battle ? BATTLE_WIDTH : WIDTH;
        this.height = battle ? BATTLE_HEIGHT : HEIGHT;
        this.emit = onEvent;
        this.reset();
    }

    reset() {
        this.grid = new Uint8Array(this.width * this.height * SIDES);
        this.score = 0;
        this.rings = 0;
        this.over = false;
        /** Сколько раз можно залить ряд. */
        this.charges = this.battle ? 0 : START_CHARGES;
        this.clock = 0;
        /** Сколько времени идёт партия: от этого зависит скорость в битве. */
        this.elapsed = 0;
        /** Ряды от соперника, которые поднимут башню, когда закрепится фигура. */
        this.pending = 0;
        this.next = this.randomType();
        this.piece = { type: 0, rot: 0, x: 0, y: 0, side: 0 };
        if (this.battle) this.addGreyRows(BATTLE_ROWS);
        if (this.foundation) this.layFoundation();
        this.spawn();
    }

    /** Номер клетки в grid: грань за гранью, ряд за рядом. */
    index(side, x, y) {
        return (side * this.height + y) * this.width + x;
    }

    randomType() {
        return 1 + Math.floor(this.random() * PIECE_TYPES);
    }

    /** Скорость падения для показа игроку: 1, 2, 3… */
    get speed() {
        return 1 + this.rings + (this.battle ? Math.floor(this.elapsed / BATTLE_LEVEL_TIME) : 0);
    }

    get interval() {
        return Math.max(MIN_INTERVAL, START_INTERVAL * SPEEDUP ** (this.speed - 1));
    }

    collides(x, y, side, rot, type = this.piece.type) {
        const cells = PIECES[type].rotations[rot];
        for (let i = 0; i < 8; i += 2) {
            const cx = x + cells[i];
            const cy = y + cells[i + 1];
            if (cx < 0 || cx >= this.width || cy >= this.height || this.grid[this.index(side, cx, cy)]) return true;
        }
        return false;
    }

    get grounded() {
        const { x, y, side, rot } = this.piece;
        return this.collides(x, y + 1, side, rot);
    }

    /** Строка, на которую фигура упадёт при мгновенном сбросе. */
    get landingY() {
        const { x, side, rot } = this.piece;
        let { y } = this.piece;
        while (!this.collides(x, y + 1, side, rot)) y++;
        return y;
    }

    /** Время идёт: фигура падает под действием гравитации. */
    tick(ms) {
        if (this.over) return;
        this.clock += ms;
        this.elapsed += ms;
        const limit = this.grounded ? Math.max(this.interval, LOCK_DELAY) : this.interval;
        if (this.clock >= limit) this.softDrop();
    }

    /**
     * Сдвиг влево (-1) или вправо (1). Если дальше пути нет, фигура переходит
     * на соседнюю грань, сохраняя столбец.
     */
    move(dir) {
        if (this.over) return false;
        const p = this.piece;
        if (!this.collides(p.x + dir, p.y, p.side, p.rot)) {
            p.x += dir;
            this.emit('move');
            return true;
        }
        const side = (p.side + dir + SIDES) % SIDES;
        if (this.collides(p.x, p.y, side, p.rot)) return false;
        p.side = side;
        if (!this.collides(p.x + dir, p.y, side, p.rot)) p.x += dir;
        this.emit('turn', { dir });
        return true;
    }

    rotate() {
        if (this.over) return false;
        const p = this.piece;
        const rot = (p.rot + 1) % 4;
        for (const kick of KICKS) {
            if (!this.collides(p.x + kick, p.y, p.side, rot)) {
                p.x += kick;
                p.rot = rot;
                this.emit('rotate');
                return true;
            }
        }
        return false;
    }

    /** На клетку вниз; если внизу опора — фигура закрепляется. */
    softDrop() {
        if (this.over) return;
        this.clock = 0;
        if (this.grounded) {
            this.lock(0);
        } else {
            this.piece.y++;
            this.emit('move');
        }
    }

    hardDrop() {
        if (this.over) return;
        const y = this.landingY;
        const distance = y - this.piece.y;
        this.piece.y = y;
        this.lock(distance);
    }

    lock(distance) {
        const { type, rot, x, y, side } = this.piece;
        const cells = PIECES[type].rotations[rot];
        const placed = [];
        for (let i = 0; i < 8; i += 2) {
            const index = this.index(side, x + cells[i], y + cells[i + 1]);
            this.grid[index] = type;
            placed.push(index);
        }
        this.clock = 0;
        this.emit('lock', { distance, placed });
        if (!this.battle) this.scoreRows(side, new Set([1, 3, 5, 7].map(i => y + cells[i])));
        // Свои кольца сдерживают атаку: серые ряды поднимаются, только если кольца не было.
        if (!this.clearRings() && this.pending && !this.rise()) return this.finish();

        const top = this.index(side, 0, 0);
        if (this.grid.subarray(top, top + this.width).some(Boolean)) this.finish();
        else this.spawn();
    }

    /** Очки за ряды, которые фигура закончила на своей грани. За замкнутое кольцо платит clearRings. */
    scoreRows(side, touched) {
        const rows = [...touched].filter(row => this.isRowFull(side, row) && !this.isRing(row));
        if (!rows.length) return;
        const points = rows.length * POINTS_PER_ROW;
        this.score += points;
        this.emit('row', { side, rows, points });
    }

    /** Соперник замкнул кольца: столько же рядов ждут своей очереди под нашей башней. */
    receive(rows) {
        if (this.over || !(rows > 0)) return;
        this.pending += Math.floor(rows);
        this.emit('incoming', { pending: this.pending });
    }

    /** Поднимает башню на присланные ряды. @returns {boolean} поместилась ли она */
    rise() {
        const rows = Math.min(this.pending, MAX_RISE);
        this.pending -= rows;
        const fits = this.addGreyRows(rows);
        this.emit('rise', { rows });
        return fits;
    }

    /** Серые ряды снизу: на каждой грани просвет в две клетки, один и тот же для всей пачки. */
    addGreyRows(rows) {
        let fits = true;
        for (let side = 0; side < SIDES; side++) {
            const start = this.index(side, 0, 0);
            const end = start + this.width * this.height;
            if (this.grid.subarray(start, start + rows * this.width).some(Boolean)) fits = false;
            this.grid.copyWithin(start, start + rows * this.width, end);
            this.grid.fill(GREY, end - rows * this.width, end);
            const gap = Math.floor(this.random() * (this.width - GAP + 1));
            for (let y = this.height - rows; y < this.height; y++) {
                this.grid.fill(0, this.index(side, gap, y), this.index(side, gap, y) + GAP);
            }
        }
        return fits;
    }

    /** Основание партии: ряды из случайных фигур с просветом на каждой грани. */
    layFoundation() {
        for (let side = 0; side < SIDES; side++) {
            const gap = Math.floor(this.random() * (this.width - GAP + 1));
            for (let i = 1; i <= FOUNDATION_ROWS; i++) this.coverRow(side, this.height - i, gap);
        }
    }

    /**
     * Заливка: случайные фигуры закрывают нижний незаконченный ряд на грани, где
     * сейчас фигура игрока. Тратит заряд. Если фигура мешает, она приподнимается.
     * Верхний ряд не трогаем: это был бы проигрыш.
     */
    fillRow() {
        if (this.over || !this.charges) return false;
        const { side } = this.piece;
        let row = this.height - 1;
        while (row > 0 && this.isRowFull(side, row)) row--;
        if (row === 0) return false;

        const before = this.grid.slice();
        const pieces = this.coverRow(side, row);
        if (!this.raisePiece()) {
            this.grid.set(before);
            return false;
        }
        this.charges--;
        this.clock = 0;
        this.emit('fill', { pieces });
        this.clearRings();
        // После сбора кольца ряды над ним опускаются и могут задеть фигуру.
        if (!this.raisePiece()) this.finish();
        return true;
    }

    /**
     * Закрывает пустые клетки ряда случайными фигурами, будто их поставил игрок:
     * верх получается неровным. Дыру, куда фигура не пролезает, закрывает одна клетка.
     * @param {number} [gap] первая колонка просвета, который надо оставить
     * @returns {number[][]} клетки каждой фигуры, слева направо
     */
    coverRow(side, row, gap = -GAP) {
        const start = this.index(side, 0, 0);
        const before = this.grid.slice(start, start + this.width * this.height);
        let best = null;
        for (let attempt = 0; attempt < COVER_ATTEMPTS && best?.holes !== 0; attempt++) {
            this.grid.set(before, start);
            const pieces = [];
            let holes = 0;
            for (let x = 0; x < this.width; x++) {
                if (this.grid[this.index(side, x, row)] || (x >= gap && x < gap + GAP)) continue;
                const piece = this.pickCover(side, x, row, gap);
                for (const cell of piece.cells) this.grid[cell] = piece.type;
                pieces.push(piece.cells);
                holes += piece.holes;
            }
            if (!best || holes < best.holes) best = { holes, pieces, side: this.grid.slice(start, start + before.length) };
        }
        this.grid.set(best.side, start);
        return best.pieces;
    }

    /** Случайная фигура, которая закрывает клетку, не оставляет дыр и не торчит высоко. */
    pickCover(side, x, row, gap) {
        const options = [];
        for (let type = 1; type <= PIECE_TYPES; type++) {
            PIECES[type].rotations.forEach((shape, rot) => {
                for (let i = 0; i < 8; i += 2) {
                    const left = x - shape[i];
                    const top = row - shape[i + 1];
                    if (!this.canCover(shape, left, top, gap) || this.collides(left, top, side, rot, type)) continue;
                    const cells = [0, 2, 4, 6].map(c => this.index(side, left + shape[c], top + shape[c + 1]));
                    const peak = row - top - Math.min(shape[1], shape[3], shape[5], shape[7]);
                    options.push({ type, cells, peak, holes: this.countHoles(cells, side, row) });
                }
            });
        }
        if (!options.length) return { type: this.randomType(), cells: [this.index(side, x, row)], holes: 1 };
        const holes = Math.min(...options.map(option => option.holes));
        const clean = options.filter(option => option.holes === holes);
        // Лишний ряд высоты разрешаем: иначе в узкий просвет всегда падал бы один и тот же квадрат.
        const peak = Math.min(...clean.map(option => option.peak)) + 1;
        const low = clean.filter(option => option.peak <= peak);
        // Сначала вид фигуры, потом её положение: иначе чаще выпадали бы те, у кого положений больше.
        const pick = list => list[Math.floor(this.random() * list.length)];
        const type = pick([...new Set(low.map(option => option.type))]);
        return pick(low.filter(option => option.type === type));
    }

    /** Фигура не заходит в просвет и не достаёт до верхнего ряда. */
    canCover(shape, left, top, gap) {
        for (let i = 0; i < 8; i += 2) {
            const x = left + shape[i];
            if (top + shape[i + 1] < 1 || (x >= gap && x < gap + GAP)) return false;
        }
        return true;
    }

    /** Сколько пустых клеток фигура накроет сверху. Сам ряд не считаем: его закроют следующие фигуры. */
    countHoles(cells, side, row) {
        const floor = this.index(side, 0, row);
        return cells.filter(cell => {
            const below = cell + this.width;
            return below < floor && !this.grid[below] && !cells.includes(below);
        }).length;
    }

    /** Поднимает фигуру до первого свободного места. */
    raisePiece() {
        const p = this.piece;
        for (let { y } = p; y >= 0; y--) {
            if (!this.collides(p.x, y, p.side, p.rot)) {
                p.y = y;
                return true;
            }
        }
        return false;
    }

    isRowFull(side, y) {
        const start = this.index(side, 0, y);
        for (let i = start; i < start + this.width; i++) if (!this.grid[i]) return false;
        return true;
    }

    isRing(y) {
        for (let side = 0; side < SIDES; side++) if (!this.isRowFull(side, y)) return false;
        return true;
    }

    clearRings() {
        const rows = [];
        for (let y = 0; y < this.height; y++) if (this.isRing(y)) rows.push(y);
        if (!rows.length) return 0;

        const before = this.grid.slice();
        // Сверху вниз: удаление верхнего ряда не сдвигает те, что ниже.
        for (const row of rows) {
            for (let side = 0; side < SIDES; side++) {
                const start = this.index(side, 0, 0);
                this.grid.copyWithin(start + this.width, start, start + row * this.width);
                this.grid.fill(0, start, start + this.width);
            }
        }
        this.rings += rows.length;
        if (!this.battle) this.charges = Math.min(MAX_CHARGES, this.charges + rows.length);
        const points = rows.length * POINTS_PER_RING;
        this.score += points;
        this.emit('clear', { rows, before, points });
        if (this.battle) this.attack(rows.length);
        return rows.length;
    }

    /** Кольцо сначала снимает ряд, который шёл к нам, и только потом бьёт по сопернику. */
    attack(rings) {
        const blocked = Math.min(this.pending, rings);
        this.pending -= blocked;
        if (blocked) this.emit('incoming', { pending: this.pending });
        if (rings > blocked) this.emit('attack', { rows: rings - blocked });
    }

    /**
     * Ряд, которому осталось меньше всего до кольца, — его показывает линейка.
     * @returns {{ y: number, filled: number }}
     */
    get bestRow() {
        return bestRow(this.grid, this.width, this.height);
    }

    spawn() {
        const p = this.piece;
        p.type = this.next;
        p.rot = 0;
        p.x = Math.round((this.width - PIECES[p.type].size) / 2);
        p.y = 0;
        this.next = this.randomType();
        if (this.collides(p.x, p.y, p.side, p.rot)) this.finish();
        else this.emit('spawn');
    }

    finish() {
        this.over = true;
        this.emit('over');
    }

    /** Снимок партии — для продолжения после закрытия приложения. */
    save() {
        const { score, rings, next, piece, charges } = this;
        return { grid: gridToString(this.grid), score, rings, next, piece: { ...piece }, charges };
    }

    load(state) {
        const grid = gridFromString(state.grid);
        if (!grid || !PIECES[state.next] || !PIECES[state.piece?.type]) return false;
        this.grid = grid;
        this.score = state.score;
        this.rings = state.rings;
        this.next = state.next;
        this.piece = { ...state.piece };
        this.charges = Math.min(MAX_CHARGES, state.charges ?? START_CHARGES);
        this.over = false;
        this.clock = 0;
        return true;
    }
}

export const gridToString = grid => grid.join('');

/** @returns {Uint8Array | null} null — поле испорчено или другого размера */
export function gridFromString(text, width = WIDTH, height = HEIGHT) {
    if (typeof text !== 'string' || text.length !== width * height * SIDES || /[^0-8]/.test(text)) return null;
    return Uint8Array.from(text, Number);
}

/** Самый заполненный ряд башни любого размера; при равенстве — нижний. */
export function bestRow(grid, width, height) {
    let best = { y: height - 1, filled: 0 };
    for (let y = height - 1; y >= 0; y--) {
        let filled = 0;
        for (let side = 0; side < SIDES; side++) {
            const start = (side * height + y) * width;
            for (let x = 0; x < width; x++) if (grid[start + x]) filled++;
        }
        if (filled > best.filled) best = { y, filled };
    }
    return best;
}
