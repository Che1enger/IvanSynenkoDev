import { PIECES, PIECE_TYPES, SIDES } from './engine.js';
import { WHITE_BLOCK } from './palette.js';

export const ROLE_SIZE = { width: 11, height: 15 };

/** Картинки четырёх граней. # — белый блок, буквы — цвета фигур: b синий, y жёлтый, r красный, g зелёный. */
const PICTURES = [
    // </>
    [
        '...........',
        '......y....',
        '..#...y.#..',
        '.#....y..#.',
        '#....y....#',
        '.#..y....#.',
        '..#.y...#..',
        '....y......',
    ],
    // курсор
    [
        '..#........',
        '..##.......',
        '..###......',
        '..####.....',
        '..#####....',
        '..######...',
        '..###......',
        '..#.gg.....',
        '.....gg....',
    ],
    // галочка
    [
        '...........',
        '.........#.',
        '........##.',
        '.......##..',
        '.#....##...',
        '.##..##....',
        '..####.....',
        '...##......',
    ],
    // фотоаппарат
    [
        '...........',
        '...####....',
        '.########r.',
        '.###bbb###.',
        '.##bb#bb##.',
        '.##bbbbb##.',
        '.###bbb###.',
        '.#########.',
    ],
];
const COLORS = { '#': WHITE_BLOCK, b: 4, y: 7, r: 2, g: 3 };
const BASE_ROWS = 4;
const TOP = 1;

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Основание из обычных фигур, как в начале партии Towerloop. */
function layBase(grid, side, random) {
    const { width, height } = ROLE_SIZE;
    const floor = height - BASE_ROWS;
    const at = (x, y) => (side * height + y) * width + x;
    for (let i = 0; i < 60; i++) {
        const type = 1 + Math.floor(random() * PIECE_TYPES);
        const cells = PIECES[type].rotations[Math.floor(random() * 4)];
        const x = Math.floor(random() * (width + 2)) - 2;
        const fits = y => {
            for (let c = 0; c < 8; c += 2) {
                const [cx, cy] = [x + cells[c], y + cells[c + 1]];
                if (cx < 0 || cx >= width || cy < floor || cy >= height || grid[at(cx, cy)]) return false;
            }
            return true;
        };
        let y = height - 1;
        while (y >= floor - 3 && !fits(y)) y--;
        if (y < floor - 3) continue;
        for (let c = 0; c < 8; c += 2) grid[at(x + cells[c], y + cells[c + 1])] = type;
    }
}

export function buildRoles(seed = 7) {
    const { width, height } = ROLE_SIZE;
    const random = seeded(seed);
    const grid = new Uint8Array(width * height * SIDES);
    PICTURES.forEach((picture, side) => {
        layBase(grid, side, random);
        picture.forEach((line, y) =>
            [...line].forEach((mark, x) => {
                if (COLORS[mark]) grid[(side * height + y + TOP) * width + x] = COLORS[mark];
            }),
        );
    });
    return grid;
}

/** Группы клеток для падения: ряд за рядом снизу, внутри ряда волной слева направо. */
export function buildWave(grid) {
    const { width, height } = ROLE_SIZE;
    const groups = [];
    grid.forEach((value, cell) => {
        if (!value) return;
        const x = cell % width;
        const y = Math.floor(cell / width) % height;
        const order = (height - 1 - y) * 3 + Math.floor(x / 3);
        (groups[order] ??= []).push(cell);
    });
    return Array.from(groups, group => group ?? []);
}
