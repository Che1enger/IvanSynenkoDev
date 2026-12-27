/**
 * Правила режима «Расстановка». Фигуры не падают: игрок сам ставит их на башню
 * из лотка по три, в том числе с заходом за угол. Кольцо, заполненное по всему
 * кругу, исчезает. Партия кончается, когда ни одна фигура из лотка не помещается.
 *
 * Чистая логика без DOM и графики, как и engine.js.
 */
import { SIDES } from './engine.js';

export const PLACE_WIDTH = 5;
export const PLACE_HEIGHT = 8;
/** Столько колонок в одном кольце: счёт идёт по кругу через все грани. */
export const RING = PLACE_WIDTH * SIDES;
const CELLS = RING * PLACE_HEIGHT;
const TRAY = 3;
const POINTS_PER_RING = 100;

/** [вес, цвет, рисунок]. Вес — как часто фигура попадает в лоток. */
const CATALOG = [
    null,
    [3, 7, ['1']],
    [4, 7, ['11']],
    [4, 7, ['1', '1']],
    [6, 6, ['111']],
    [4, 6, ['1', '1', '1']],
    [6, 5, ['1111']],
    [2, 5, ['1', '1', '1', '1']],
    [5, 4, ['11111']],
    [6, 3, ['11', '11']],
    [4, 3, ['111', '111']],
    [2, 3, ['11', '11', '11']],
    [3, 2, ['10', '11']],
    [3, 2, ['01', '11']],
    [3, 2, ['11', '10']],
    [3, 2, ['11', '01']],
    [3, 1, ['100', '111']],
    [3, 1, ['001', '111']],
    [3, 1, ['111', '100']],
    [3, 1, ['111', '001']],
    [3, 6, ['010', '111']],
    [3, 6, ['111', '010']],
    [2, 4, ['110', '011']],
    [2, 4, ['011', '110']],
    [1, 1, ['111', '111', '111']],
];

/** SHAPES[id] = { width, height, color, weight, cells: [x0, y0, x1, y1, …] } */
export const SHAPES = CATALOG.map(entry => {
    if (!entry) return null;
    const [weight, color, rows] = entry;
    const cells = [];
    rows.forEach((row, y) => [...row].forEach((v, x) => v === '1' && cells.push(x, y)));
    return { width: rows[0].length, height: rows.length, color, weight, cells };
});
const TOTAL_WEIGHT = SHAPES.reduce((sum, shape) => sum + (shape?.weight ?? 0), 0);

const wrap = column => ((column % RING) + RING) % RING;
/** Клетка по колонке кольца и ряду. Порядок в массиве такой же, как у большой башни: грань за гранью. */
export const placeIndex = (column, y) => {
    const c = wrap(column);
    const side = Math.floor(c / PLACE_WIDTH);
    return (side * PLACE_HEIGHT + y) * PLACE_WIDTH + (c % PLACE_WIDTH);
};

export class PlaceEngine {
    /**
     * @param {object} [options]
     * @param {() => number} [options.random]
     * @param {(name: string, data?: object) => void} [options.onEvent] place | clear | deal | over
     */
    constructor({ random = Math.random, onEvent = () => {} } = {}) {
        this.random = random;
        this.emit = onEvent;
        this.reset();
    }

    reset() {
        this.grid = new Uint8Array(CELLS);
        this.score = 0;
        this.rings = 0;
        this.over = false;
        this.tray = [];
        this.deal();
    }

    randomShape() {
        let roll = this.random() * TOTAL_WEIGHT;
        for (let id = 1; id < SHAPES.length; id++) {
            roll -= SHAPES[id].weight;
            if (roll < 0) return id;
        }
        return 1;
    }

    /** Новый лоток. Хотя бы одна фигура в нём всегда помещается, пока на башне есть место. */
    deal() {
        this.tray = Array.from({ length: TRAY }, () => this.randomShape());
        if (!this.canContinue) {
            const fitting = SHAPES.map((_, id) => id).filter(id => id && this.fitsAnywhere(id));
            if (fitting.length) this.tray[0] = fitting[Math.floor(this.random() * fitting.length)];
        }
        this.emit('deal');
    }

    /** @param {number} column колонка кольца для левого края фигуры */
    fits(id, column, y) {
        const { cells, height } = SHAPES[id];
        if (y < 0 || y + height > PLACE_HEIGHT) return false;
        for (let i = 0; i < cells.length; i += 2) {
            if (this.grid[placeIndex(column + cells[i], y + cells[i + 1])]) return false;
        }
        return true;
    }

    fitsAnywhere(id) {
        for (let y = 0; y <= PLACE_HEIGHT - SHAPES[id].height; y++) {
            for (let column = 0; column < RING; column++) if (this.fits(id, column, y)) return true;
        }
        return false;
    }

    get canContinue() {
        return this.tray.some(id => id && this.fitsAnywhere(id));
    }

    /** Какие ряды замкнутся, если поставить фигуру сюда: их подсвечиваем до того, как игрок отпустит палец. */
    ringsAfter(id, column, y) {
        const own = new Set();
        const { cells } = SHAPES[id];
        for (let i = 0; i < cells.length; i += 2) own.add(placeIndex(column + cells[i], y + cells[i + 1]));
        const rows = [];
        for (let row = 0; row < PLACE_HEIGHT; row++) {
            let full = true;
            for (let c = 0; full && c < RING; c++) {
                const index = placeIndex(c, row);
                full = this.grid[index] !== 0 || own.has(index);
            }
            if (full) rows.push(row);
        }
        return rows;
    }

    /** @returns {boolean} поставлена ли фигура */
    place(slot, column, y) {
        const id = this.tray[slot];
        if (this.over || !id || !this.fits(id, column, y)) return false;
        const { cells, color } = SHAPES[id];
        const placed = [];
        for (let i = 0; i < cells.length; i += 2) {
            const index = placeIndex(column + cells[i], y + cells[i + 1]);
            this.grid[index] = color;
            placed.push(index);
        }
        this.tray[slot] = 0;
        this.score += placed.length;
        this.emit('place', { placed });
        this.clearRings();
        if (this.tray.every(shape => !shape)) this.deal();
        if (!this.canContinue) {
            this.over = true;
            this.emit('over');
        }
        return true;
    }

    clearRings() {
        const rows = [];
        for (let y = 0; y < PLACE_HEIGHT; y++) {
            let full = true;
            for (let c = 0; full && c < RING; c++) full = this.grid[placeIndex(c, y)] !== 0;
            if (full) rows.push(y);
        }
        if (!rows.length) return;
        const before = this.grid.slice();
        for (const y of rows) for (let c = 0; c < RING; c++) this.grid[placeIndex(c, y)] = 0;
        const points = POINTS_PER_RING * rows.length ** 2;
        this.rings += rows.length;
        this.score += points;
        this.emit('clear', { rows, before, points });
    }

    save() {
        return { grid: this.grid.join(''), score: this.score, rings: this.rings, tray: [...this.tray] };
    }

    load(state) {
        const { grid, tray, score, rings } = state ?? {};
        const valid =
            typeof grid === 'string' &&
            grid.length === CELLS &&
            !/[^0-7]/.test(grid) &&
            Array.isArray(tray) &&
            tray.length === TRAY &&
            tray.every(id => id === 0 || SHAPES[id]) &&
            tray.some(Boolean);
        if (!valid) return false;
        this.grid = Uint8Array.from(grid, Number);
        this.tray = [...tray];
        this.score = Number(score) || 0;
        this.rings = Number(rings) || 0;
        this.over = !this.canContinue;
        return true;
    }
}
