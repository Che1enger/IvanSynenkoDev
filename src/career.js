const COLORS = ['#fcba00', '#0ac267', '#8ec9ff', '#f4511e'];
const UNIT = 38; // ширина плитки, px
const TILES = 5;
const SLOPE = 0.42;
const HEIGHT = 46;
const STEP = 58;

/** Точка на грани: сторона −1 слева, 1 справа; расстояние от ближнего угла и высота над низом ряда. */
const at = (dir, distance, height) => `${dir * distance},${-distance * SLOPE - height}`;

function level(color) {
    const w = UNIT * TILES;
    const lift = w * SLOPE;
    const side = (dir, fill) =>
        `<polygon points="${at(dir, 0, 0)} ${at(dir, w, 0)} ${at(dir, w, HEIGHT)} ${at(dir, 0, HEIGHT)}" fill="${fill}"/>`;
    const tiles = dir =>
        Array.from({ length: TILES }, (_, i) => {
            const [near, far] = [i * UNIT + 2.5, (i + 1) * UNIT - 2.5];
            const points = [at(dir, near, 3), at(dir, far, 3), at(dir, far, HEIGHT - 3), at(dir, near, HEIGHT - 3)].join(' ');
            return `<polygon class="level__tile" points="${points}" fill="${color}" stroke="${color}" stroke-width="3" stroke-linejoin="round" ${dir > 0 ? 'style="filter: brightness(0.78)"' : ''}/>`;
        }).join('');
    return `${side(-1, '#1f1f1f')}${side(1, '#141414')}
        <polygon points="0,${-HEIGHT} ${-w},${-lift - HEIGHT} 0,${-lift * 2 - HEIGHT} ${w},${-lift - HEIGHT}" fill="#3a3a39"/>
        ${tiles(-1)}${tiles(1)}`;
}

/** Опыт: строки списка — ряды башни. Открытый ряд выезжает из стопки, а ряд можно и нажать. */
export function mountCareer(section) {
    const rows = [...section.querySelectorAll('details')];
    const box = section.querySelector('[data-rows]');
    const count = rows.length;
    const width = UNIT * TILES;
    // Нижние ряды рисуются первыми, чтобы верхние их закрывали.
    const levels = rows.map((_, i) => `<g transform="translate(0 ${i * STEP})"><g class="level" data-level="${i}">${level(COLORS[i])}</g></g>`);
    const top = -width * SLOPE * 2 - HEIGHT;
    box.innerHTML = `<svg viewBox="${-width - 10} ${top - 10} ${width * 2 + 66} ${-top + (count - 1) * STEP + 40}">${levels.reverse().join('')}</svg>`;

    const sync = () => {
        for (const group of box.querySelectorAll('.level')) {
            group.classList.toggle('is-open', rows[group.dataset.level].open);
        }
    };
    for (const row of rows) row.addEventListener('toggle', sync);
    box.addEventListener('click', event => {
        const group = event.target.closest('.level');
        if (group) rows[group.dataset.level].open = !rows[group.dataset.level].open;
    });
    sync();
}
