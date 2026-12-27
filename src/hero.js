import { clamp, prefersReducedMotion, press } from './lib/dom.js';
import { createTowerView } from './lib/towerView.js';
import { modeArt } from './tower/modeArt.js';
import { ROLE_SIZE, buildRoles, buildWave } from './tower/roles.js';

const TURN_EVERY = 5000;
const WAVE_STEP = 0.028;
const SIDES = 4;

const ROLES = [
    ['Software engineer.', 'I build web apps from the interface to the server: React in front, Node.js behind it.'],
    ['UX/UI designer.', 'I work side by side with design teams, and I draw the screens for my own products.'],
    ['QA tester.', 'I know how things break. Unit tests and a tester’s habits come with every build.'],
    ['Photographer.', 'Photos trained my eye for light, colour and framing. I use that on every page.'],
];

const sideOf = turn => ((Math.round(turn) % SIDES) + SIDES) % SIDES;

/** Башня ролей: у каждой грани своя картинка, свой цвет сцены и своя подпись. */
export async function mountHero(hero) {
    const ring = hero.querySelector('[data-roles]');
    const buttons = [...ring.querySelectorAll('button')];
    const [title, text] = hero.querySelector('[data-role-text]').children;
    const pointer = document.createElement('i');
    pointer.className = 'ring__pointer';
    ring.append(pointer);

    let tower = null;
    let side = 0;
    let timer = 0;

    /** Указатель стоит над той колонкой кольца, на которую смотрит камера. */
    const point = turn => {
        const part = (((turn + 0.5) % SIDES) + SIDES) % SIDES;
        const segment = Math.min(SIDES - 1, Math.floor(part));
        const button = buttons[segment];
        pointer.style.left = `${button.offsetLeft + (part - segment) * button.offsetWidth}px`;
    };
    const show = next => {
        if (next === side) return;
        side = next;
        hero.dataset.side = side;
        [title.textContent, text.textContent] = ROLES[side];
        press(buttons, buttons[side]);
    };
    /** Кратчайший поворот до грани. */
    const turnTo = next => {
        clearInterval(timer);
        if (!tower) {
            show(next);
            point(next);
            return;
        }
        const { renderer } = tower;
        const delta = ((next - renderer.turnTarget) % SIDES + SIDES) % SIDES;
        renderer.turnBy(delta > SIDES / 2 ? delta - SIDES : delta);
    };

    buttons.forEach((button, i) => button.addEventListener('click', () => turnTo(i)));
    point(0);
    addEventListener('resize', () => point(tower?.renderer.turn ?? side));

    // Указатель можно вести по кольцу: башня крутится следом.
    let drag = null;
    ring.addEventListener('pointerdown', event => (drag = { x: event.clientX, moved: false }));
    ring.addEventListener('pointermove', event => {
        if (!drag || !tower || !event.buttons) return;
        if (!drag.moved && Math.abs(event.clientX - drag.x) < 6) return;
        if (!drag.moved) ring.setPointerCapture(event.pointerId);
        drag.moved = true;
        clearInterval(timer);
        const box = ring.getBoundingClientRect();
        const { renderer } = tower;
        const wanted = clamp((event.clientX - box.left) / box.width, 0, 0.999) * SIDES - 0.5;
        renderer.turnTarget = wanted + Math.round((renderer.turn - wanted) / SIDES) * SIDES;
        renderer.dirty = true;
    });
    const drop = () => {
        if (drag?.moved) tower.renderer.turnTarget = Math.round(tower.renderer.turnTarget);
        drag = null;
    };
    ring.addEventListener('pointerup', drop);
    ring.addEventListener('pointercancel', drop);

    const grid = buildRoles();
    const wave = buildWave(grid);
    let lastTurn = null;
    const box = hero.querySelector('[data-tower]');
    tower = await createTowerView(box, {
        view: 'roles',
        size: ROLE_SIZE,
        onGrab: () => clearInterval(timer),
        onTap: (x, y) => blast(x, y),
        onFrame: () => {
            const { renderer } = tower;
            if (renderer.busy || renderer.turn === lastTurn) return;
            lastTurn = renderer.turn;
            point(renderer.turn);
            show(sideOf(renderer.turn));
        },
    });
    if (!tower) {
        box.innerHTML = modeArt('classic'); // без WebGL вместо башни рисунок
        return;
    }
    const { renderer } = tower;
    renderer.pour(grid, wave, WAVE_STEP);

    /** Коснулись ряда: он взрывается по кругу, а потом картинка собирается заново. */
    function blast(x, y) {
        const row = renderer.rowAt(x, y);
        if (row === null || renderer.busy || renderer.flash) return;
        const { width, height } = ROLE_SIZE;
        const after = grid.slice();
        for (let s = 0; s < SIDES; s++) {
            const start = s * height * width;
            after.copyWithin(start + width, start, start + row * width);
            after.fill(0, start, start + width);
        }
        renderer.clearRings(after, { rows: [row], before: grid.slice() });
        renderer.onCleared = () => renderer.pour(grid, wave, WAVE_STEP);
    }

    if (prefersReducedMotion()) return;
    timer = setInterval(() => {
        if (tower.visible && !document.hidden && !tower.grabbed && !renderer.busy) renderer.turnBy(1);
    }, TURN_EVERY);
    // Башня чуть поворачивается за курсором
    if (matchMedia('(hover: hover)').matches) {
        hero.addEventListener('pointermove', event => {
            renderer.leanTarget = (event.clientX / innerWidth - 0.5) * -0.28;
            renderer.dirty = true;
        });
    }
}
