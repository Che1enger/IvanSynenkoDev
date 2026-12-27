import { press } from '../lib/dom.js';

const PICTURES = {
    renaissance: { sizes: [[197, 237], [314, 158], [211, 252], [210, 252]], alt: 'Fragment of a Renaissance ceiling painting' },
    street: { sizes: [[211, 247], [140, 308], [211, 246], [214, 244]], alt: 'Fragment of a San Francisco street photo' },
    architecture: { sizes: [[167, 325], [194, 217], [207, 246], [194, 246]], alt: 'Fragment of a photo of skyscrapers' },
};
/** Развески: для каждой рамы — левый край, верх, наибольшая ширина и нижняя граница, всё в процентах от стены. */
const WIDE = [
    [[6, 9, 28, 84], [39, 7, 29, 84], [74, 12, 21, 84], [43, 50, 21, 95]],
    [[68, 8, 27, 84], [6, 9, 32, 84], [43, 11, 21, 84], [15, 49, 20, 95]],
    [[39, 8, 27, 84], [71, 7, 23, 84], [6, 13, 27, 84], [73, 52, 19, 95]],
    [[5, 11, 23, 84], [67, 8, 28, 84], [33, 7, 29, 84], [71, 50, 21, 95]],
];
const NARROW = [
    [[6, 6, 37, 50], [50, 9, 44, 48], [55, 51, 34, 96], [12, 54, 33, 96]],
    [[56, 5, 37, 50], [6, 10, 45, 48], [8, 52, 35, 96], [54, 54, 34, 96]],
    [[7, 47, 38, 94], [51, 56, 43, 94], [57, 6, 34, 50], [10, 5, 32, 44]],
];
/** Стена уже этого — телефон, картины висят в два ряда. */
const NARROW_WALL = 430;
const FRAME = 28; // рама и паспарту вокруг снимка, px

/** Обложка галереи: три зала, и каждый раз картины висят по-новому. */
export function mountGallery(cover) {
    const wall = cover.querySelector('[data-wall]');
    const switcher = cover.querySelector('.segmented');
    const buttons = [...cover.querySelectorAll('[data-hall]')];
    let hall = 'renaissance';
    let layout = Math.floor(Math.random() * WIDE.length);

    const frames = WIDE[0].map((_, i) => {
        const frame = document.createElement('button');
        frame.type = 'button';
        frame.className = 'frame';
        frame.append(Object.assign(new Image(), { draggable: false, loading: 'lazy' }));
        frame.addEventListener('click', () => {
            const near = frame.classList.contains('is-near');
            for (const other of frames) other.classList.remove('is-near');
            frame.classList.toggle('is-near', !near);
            place();
        });
        frame.dataset.picture = i;
        return frame;
    });
    wall.append(...frames);

    /** Каждая рама помещается на стену: если снимок высокий, он висит уже. */
    function place() {
        const { offsetWidth: width, offsetHeight: height } = wall;
        if (!width) return;
        const layouts = width < NARROW_WALL ? NARROW : WIDE;
        frames.forEach((frame, i) => {
            const [w, h] = PICTURES[hall].sizes[i];
            const near = frame.classList.contains('is-near');
            const [x, y, span, floor] = near ? [0, 4, 70, 96] : layouts[layout % layouts.length][i];
            const room = (height * (floor - y)) / 100;
            const size = Math.min((width * span) / 100, ((room - FRAME) * w) / h + FRAME);
            const tall = ((size - FRAME) * h) / w + FRAME;
            frame.style.setProperty('--w', `${size}px`);
            frame.style.setProperty('--ratio', `${size} / ${tall}`);
            frame.style.setProperty('--x', near ? `${(width - size) / 2}px` : `${x}%`);
            frame.style.setProperty('--y', near ? `${(height - tall) / 2}px` : `${y}%`);
            frame.ariaPressed = String(near);
        });
    }
    const hang = () => {
        frames.forEach((frame, i) => {
            const [image] = frame.children;
            image.src = `/img/gallery/${hall}-${i + 1}.webp`;
            image.alt = `${PICTURES[hall].alt}, ${i + 1} of ${frames.length}`;
            frame.classList.remove('is-near');
        });
        layout += 1;
        place();
    };

    buttons.forEach((button, i) =>
        button.addEventListener('click', () => {
            hall = button.dataset.hall;
            press(buttons, button);
            switcher.style.setProperty('--index', i);
            hang();
        }),
    );
    cover.querySelector('[data-rehang]').addEventListener('click', hang);
    new ResizeObserver(place).observe(wall);
    hang();
}
