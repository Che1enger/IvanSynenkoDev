import { Engine, PIECES, PIECE_TYPES, SIDES } from './engine.js';
import { PLACE_HEIGHT, PlaceEngine, RING, SHAPES, placeIndex } from './place.js';

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Складывает правдоподобную недостроенную башню для главного меню. */
export function buildDemoGrid({ battle = false, piecesPerSide = battle ? 9 : 24, seed = battle ? 11 : 21 } = {}) {
    const random = seeded(seed);
    const engine = new Engine({ random, battle });
    for (let i = 0; i < piecesPerSide * SIDES; i++) {
        const side = i % SIDES;
        const type = 1 + Math.floor(random() * PIECE_TYPES);
        let best = null;
        for (let rot = 0; rot < 4; rot++) {
            for (let x = -1; x < engine.width; x++) {
                engine.piece = { type, rot, x, y: 0, side };
                if (engine.collides(x, 0, side, rot)) continue;
                const y = engine.landingY;
                const cells = PIECES[type].rotations[rot];
                let value = random() * 26;
                for (let c = 0; c < 8; c += 2) {
                    value += y + cells[c + 1];
                    engine.piece.y = y;
                    const below = y + cells[c + 1] + 1;
                    const covered = cells.some((v, k) => k % 2 === 0 && v === cells[c] && cells[k + 1] === cells[c + 1] + 1);
                    const hole = below < engine.height && !covered && !engine.grid[engine.index(side, x + cells[c], below)];
                    if (hole) value -= 5;
                }
                if (!best || value > best.value) best = { value, rot, x };
            }
        }
        if (!best) continue;
        engine.piece = { type, rot: best.rot, x: best.x, y: 0, side };
        engine.hardDrop();
        if (engine.over) break;
    }
    return engine.grid;
}

/** Башня «Расстановки» посреди партии: фигуры стоят в разных местах, часть заходит за угол. */
export function buildPlaceDemo(pieces = 21, seed = 5) {
    const random = seeded(seed);
    const engine = new PlaceEngine({ random });
    for (let i = 0; i < pieces; i++) {
        const id = 4 + Math.floor(random() * (SHAPES.length - 5));
        const { cells, color, height } = SHAPES[id];
        for (let attempt = 0; attempt < 30; attempt++) {
            const column = Math.floor(random() * RING);
            const row = Math.floor(random() * (PLACE_HEIGHT - height + 1));
            if (!engine.fits(id, column, row)) continue;
            for (let c = 0; c < cells.length; c += 2) engine.grid[placeIndex(column + cells[c], row + cells[c + 1])] = color;
            break;
        }
    }
    return engine.grid;
}
