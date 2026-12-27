/** Миниатюры режимов: башня с угла, собранная из тех же блоков, что и в игре. */
const [PINK, RED, GREEN, BLUE, ORANGE, YELLOW, GREY] = ['#fe8fd1', '#fb4b4d', '#2fcf8a', '#229cff', '#ff9248', '#ffcf1f', '#a3a39b'];
const SLOPE = 0.42;
const ROW = 1.12;

/**
 * Клетка на видимой грани. Колонки считаются от угла: −1, −2… влево, 1, 2… вправо;
 * ряды — от нижнего.
 */
export function cell({ x, y, unit }, [column, row, fill], { inset = 0.35, attrs = '' } = {}) {
    const dir = Math.sign(column);
    const near = (Math.abs(column) - 1) * unit + inset;
    const far = near + unit - inset * 2;
    const at = (distance, height) => `${x + dir * distance},${y - distance * SLOPE - height}`;
    const [low, high] = [row * unit * ROW + inset, (row + 1) * unit * ROW - inset];
    return `<polygon points="${at(near, low)} ${at(far, low)} ${at(far, high)} ${at(near, high)}" fill="${fill}" ${attrs}/>`;
}

/** Корпус башни: две видимые грани и крышка. */
export function body({ x, y, unit, width, height }) {
    const w = width * unit;
    const h = height * unit * ROW;
    const lift = w * SLOPE;
    return `<polygon points="${x},${y} ${x - w},${y - lift} ${x - w},${y - lift - h} ${x},${y - h}" fill="#1b1b1b"/>
        <polygon points="${x},${y} ${x + w},${y - lift} ${x + w},${y - lift - h} ${x},${y - h}" fill="#0c0c0c"/>
        <polygon points="${x},${y - h} ${x - w},${y - lift - h} ${x},${y - lift * 2 - h} ${x + w},${y - lift - h}" fill="#3a3a3a"/>`;
}

const draw = (tower, cells) => body(tower) + cells.map(item => cell(tower, item)).join('');

const ARTS = {
    classic: () =>
        draw({ x: 40, y: 73, unit: 6.6, width: 4, height: 6 }, [
            [-4, 0, BLUE], [-3, 0, BLUE], [-2, 0, RED], [-1, 0, RED], [1, 0, YELLOW], [2, 0, YELLOW], [4, 0, PINK],
            [-4, 1, BLUE], [-2, 1, RED], [1, 1, YELLOW], [2, 1, YELLOW],
            [1, 4, GREEN], [2, 4, GREEN], [3, 4, GREEN], [2, 3, GREEN],
        ]),
    place: () => {
        const tower = { x: 40, y: 72, unit: 8.4, width: 3, height: 5 };
        const lifted = { inset: 0, attrs: 'stroke="#fff" stroke-width="1.6" stroke-linejoin="round"' };
        const piece = [[-2, 3, YELLOW], [-1, 3, YELLOW], [1, 3, YELLOW], [1, 2, YELLOW]];
        return (
            draw(tower, [[-3, 0, RED], [-2, 0, RED], [-3, 1, RED], [2, 0, BLUE], [3, 0, BLUE], [3, 1, BLUE]]) +
            piece.map(item => cell(tower, item, lifted)).join('')
        );
    },
    battle: () => {
        const grey = [-3, -2, 1, 3].flatMap(c => [0, 1, 2].map(r => [c, r, GREY]));
        return (
            draw({ x: 21, y: 70, unit: 5, width: 3, height: 8 }, [[-3, 0, GREEN], [-2, 0, GREEN], [1, 0, PINK], [2, 0, PINK], [2, 1, PINK]]) +
            draw({ x: 59, y: 70, unit: 5, width: 3, height: 8 }, [...grey, [-3, 3, ORANGE], [-2, 3, ORANGE], [1, 3, BLUE], [1, 4, BLUE]]) +
            '<path d="M32 26h11v-6l12 10-12 10v-6H32z" fill="#fff" stroke="#121212" stroke-width="2" stroke-linejoin="round"/>'
        );
    },
};

export const modeArt = mode => `<svg viewBox="0 0 80 80" aria-hidden="true">${ARTS[mode]()}</svg>`;
