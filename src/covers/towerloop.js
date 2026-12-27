import { flash, prefersReducedMotion, press, whenNear } from '../lib/dom.js';
import { createTowerView } from '../lib/towerView.js';
import { buildDemoGrid, buildPlaceDemo } from '../tower/demo.js';
import { BATTLE_HEIGHT, BATTLE_WIDTH, Engine, HEIGHT, PIECES, SIDES, WIDTH } from '../tower/engine.js';
import { Input } from '../tower/input.js';
import { modeArt } from '../tower/modeArt.js';
import { SIDE_COLORS, createPalette } from '../tower/palette.js';
import { PLACE_HEIGHT, PLACE_WIDTH } from '../tower/place.js';

const TURN_EVERY = 4500;
const RESTART_PAUSE = 900; // пробел, нажатый по инерции, не должен сразу начать новую партию
const RING_GAP = 6; // просвет между гранями кольца, px
const TOTAL = WIDTH * SIDES;
const CLASSIC = { width: WIDTH, height: HEIGHT };

const MODES = {
    classic: { size: CLASSIC, build: () => buildDemoGrid(), about: 'Pieces fall, and every ring makes them faster.' },
    place: {
        size: { width: PLACE_WIDTH, height: PLACE_HEIGHT },
        build: () => buildPlaceDemo(),
        about: 'Nothing falls. Pick one of three pieces and bend it around a corner.',
    },
    battle: {
        size: { width: BATTLE_WIDTH, height: BATTLE_HEIGHT },
        build: () => buildDemoGrid({ battle: true }),
        about: 'Online, one on one. Each ring you close pushes up your opponent’s tower.',
    },
};

/** Обложка Towerloop: башня выбранного режима, а по кнопке — настоящая партия классики. */
export function mountTowerloop(card) {
    const find = selector => card.querySelector(selector);
    const modes = [...card.querySelectorAll('.mode')];
    const about = find('[data-mode-about]');
    const playButton = find('[data-play]');
    const box = find('[data-tower]');
    let tower = null;
    let flat = false; // без WebGL вместо башни рисунок
    let game = null;
    let turning = !prefersReducedMotion();

    for (const art of card.querySelectorAll('[data-art]')) art.innerHTML = modeArt(art.dataset.art);

    const showDemo = mode => {
        if (!tower) {
            if (flat) box.innerHTML = modeArt(mode);
            return;
        }
        const { size, build } = MODES[mode];
        tower.renderer.setView('menu', size);
        tower.renderer.setGrid(build());
        // Новая башня въезжает поворотом, чтобы смена режима была заметна.
        tower.renderer.faceSide(prefersReducedMotion() ? 0 : -0.6);
        tower.renderer.turnTarget = 0;
    };
    for (const button of modes) {
        button.addEventListener('click', () => {
            const { mode } = button.dataset;
            card.dataset.mode = mode;
            press(modes, button);
            about.textContent = MODES[mode].about;
            showDemo(mode);
        });
    }

    whenNear(card, async () => {
        tower = await createTowerView(box, {
            view: 'menu',
            size: CLASSIC,
            onGrab: () => (turning = false),
            onFrame: ms => game?.frame(ms),
        });
        flat = !tower;
        showDemo(card.dataset.mode);
        if (flat) return;
        playButton.hidden = false;
        setInterval(() => {
            if (turning && !game && tower.visible && !document.hidden) tower.renderer.turnBy(1);
        }, TURN_EVERY);
    });

    const stop = () => {
        game.dispose();
        game = null;
        tower.free = true;
        card.classList.remove('is-playing');
        find('[data-panel="play"]').hidden = true;
        find('[data-panel="about"]').hidden = false;
        showDemo(card.dataset.mode);
        playButton.focus({ preventScroll: true });
    };
    playButton.addEventListener('click', () => {
        // Здесь играют в классику; остальные режимы ждут в полной версии.
        modes[0].click();
        tower.free = false;
        card.classList.add('is-playing');
        find('[data-panel="about"]').hidden = true;
        find('[data-panel="play"]').hidden = false;
        game = new Game(tower, card, stop);
        box.focus({ preventScroll: true });
        card.scrollIntoView({ block: card.offsetHeight > innerHeight ? 'start' : 'center' });
    });
    find('[data-stop]').addEventListener('click', stop);

    // Пока пульт на экране, нижняя панель сайта уезжает, чтобы не закрывать кнопки.
    new IntersectionObserver(([entry]) => document.body.classList.toggle('has-game', entry.isIntersecting)).observe(
        find('[data-panel="play"]'),
    );
}

/** Партия на обложке: связывает правила, башню, пульт и кольцо-линейку. */
class Game {
    constructor(tower, card, onStop) {
        const find = selector => card.querySelector(selector);
        this.tower = tower;
        this.renderer = tower.renderer;
        this.view = {
            score: find('[data-score]'),
            next: find('[data-next]'),
            ring: find('[data-ring]'),
            ringText: find('[data-ring-text]'),
            speed: find('[data-speed]'),
            hint: find('[data-hint]'),
            cheer: find('[data-cheer]'),
            drop: find('[data-act="drop"]'),
        };
        this.hintText = this.view.hint.textContent;
        this.dropLabel = this.view.drop.innerHTML;
        this.ended = false;
        this.buildRing();

        this.engine = new Engine({ foundation: true, onEvent: (name, data) => this.engine && this.handle(name, data) });
        this.renderer.setView('game', CLASSIC);
        this.sync();

        this.input = new Input(action => (action === 'pause' ? onStop() : this.act(action)));
        this.detach = this.input.attachGestures(tower.canvas, () => this.renderer.cellSize);
        this.listeners = new AbortController();
        const { signal } = this.listeners;
        for (const button of card.querySelectorAll('[data-act]')) {
            const { act } = button.dataset;
            const release = () => {
                button.classList.remove('is-pressed');
                this.input.release(act);
            };
            button.addEventListener(
                'pointerdown',
                event => {
                    if (event.button > 0) return;
                    button.setPointerCapture(event.pointerId);
                    button.classList.add('is-pressed');
                    this.input.press(act);
                },
                { signal },
            );
            button.addEventListener('pointerup', release, { signal });
            button.addEventListener('pointercancel', release, { signal });
            // Нажатие с клавиатуры: указателя не было, приходит только click.
            button.addEventListener('click', event => event.detail === 0 && this.act(act), { signal });
        }
    }

    frame(ms) {
        if (!this.ended && !document.hidden && !this.renderer.busy) {
            this.input.tick(ms);
            this.engine.tick(ms);
        }
        if (!this.moved) return;
        this.moved = false;
        if (!this.engine.over) this.renderer.setPiece(this.engine.piece, this.engine.landingY);
        this.drawRing();
    }

    act(action) {
        const { engine } = this;
        if (this.ended) {
            if (action === 'drop' && performance.now() - this.endedAt > RESTART_PAUSE) this.restart();
            return null;
        }
        if (!this.tower.visible || this.renderer.busy) return null;
        const { side } = engine.piece;
        if (action === 'left') engine.move(-1);
        else if (action === 'right') engine.move(1);
        else if (action === 'rotate') engine.rotate();
        else if (action === 'down') engine.softDrop();
        else if (action === 'drop') engine.hardDrop();
        return engine.piece.side === side ? null : 'turn';
    }

    handle(name, data) {
        const { engine, renderer, view } = this;
        this.moved = true;
        if (name === 'turn') renderer.turnBy(data.dir);
        else if (name === 'lock') {
            this.input.pieceLocked();
            renderer.lockPiece(engine.grid, data.placed, data.distance);
        } else if (name === 'row') renderer.flashRows(data);
        else if (name === 'clear') {
            renderer.clearRings(engine.grid, data);
            flash(view.cheer, data.rows.length > 1 ? `${data.rows.length} rings closed!` : 'Ring closed!', 1500);
        } else if (name === 'spawn') {
            renderer.setPiece(engine.piece, engine.landingY, { snap: true });
            this.drawPanel();
        } else if (name === 'over') this.end();
    }

    end() {
        const { rings } = this.engine;
        this.ended = true;
        this.endedAt = performance.now();
        this.renderer.pieceVisible = false;
        this.renderer.dirty = true;
        this.input.release();
        this.drawPanel();
        this.view.drop.textContent = 'Play again';
        flash(this.view.cheer, rings ? `Tower full. Rings closed: ${rings}` : 'The tower is full', 4000);
    }

    restart() {
        this.ended = false;
        this.view.cheer.classList.remove('is-shown');
        this.view.drop.innerHTML = this.dropLabel;
        this.engine.reset();
        this.sync();
    }

    sync() {
        const { engine, renderer } = this;
        renderer.setGrid(engine.grid);
        renderer.faceSide(engine.piece.side);
        renderer.setPiece(engine.piece, engine.landingY, { snap: true });
        renderer.pieceVisible = true;
        this.moved = true;
        this.drawPanel();
    }

    drawPanel() {
        const { score, speed, next } = this.engine;
        const { view } = this;
        view.score.textContent = score;
        view.speed.textContent = `Speed ${speed}`;
        const cells = PIECES[next].rotations[0];
        const xs = [0, 2, 4, 6].map(i => cells[i]);
        const ys = [1, 3, 5, 7].map(i => cells[i]);
        const [left, top] = [Math.min(...xs), Math.min(...ys)];
        const [width, height] = [Math.max(...xs) - left + 1, Math.max(...ys) - top + 1];
        const color = createPalette()[next];
        view.next.innerHTML = xs
            .map((x, i) => {
                const [px, py] = [x - left + (4 - width) / 2, ys[i] - top + (4 - height) / 2];
                return `<rect x="${px + 0.05}" y="${py + 0.05}" width="0.9" height="0.9" rx="0.16" fill="${color}"/>`;
            })
            .join('');
    }

    buildRing() {
        const sides = SIDE_COLORS.map(hex => `<div class="ring__side" style="--side: ${hex}">${'<b></b>'.repeat(WIDTH)}</div>`);
        this.view.ring.innerHTML = `${sides.join('')}<i class="ring__pointer"></i>`;
        this.cells = [...this.view.ring.querySelectorAll('b')];
        this.pointer = this.view.ring.querySelector('.ring__pointer');
    }

    /** Кольцо показывает ряд, которому осталось меньше всего до замыкания: жёлтое заполнено, деления — просветы. */
    drawRing() {
        const { engine } = this;
        const { y, filled } = engine.bestRow;
        this.cells.forEach((cell, i) => {
            const side = Math.floor(i / WIDTH);
            cell.classList.toggle('is-filled', engine.grid[engine.index(side, i % WIDTH, y)] > 0);
        });
        this.view.ringText.textContent = `Ring ${filled}/${TOTAL}`;
        const { type, rot, x, side } = engine.piece;
        const cells = PIECES[type].rotations[rot];
        const part = (side * WIDTH + x + 0.5 + (cells[0] + cells[2] + cells[4] + cells[6]) / 4) / TOTAL;
        this.pointer.style.left = `calc(${part * 100}% + ${side * RING_GAP - part * RING_GAP * (SIDES - 1)}px)`;
    }

    dispose() {
        this.renderer.pieceVisible = false;
        this.view.cheer.classList.remove('is-shown');
        this.view.drop.innerHTML = this.dropLabel;
        this.listeners.abort();
        this.detach();
        this.input.dispose();
    }
}
