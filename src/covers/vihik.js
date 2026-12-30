import { press } from '../lib/dom.js';

/* Время по-эстонски говорится к следующему часу: «pool neli», половина четвёртого, это 3:30. */
const HOURS = 'kaksteist üks kaks kolm neli viis kuus seitse kaheksa üheksa kümme üksteist'.split(' ');
const HOURS_EN = 'twelve one two three four five six seven eight nine ten eleven'.split(' ');
/** Для каждой минуты: как сказать и что это значит дословно. n — нынешний час, next — следующий. */
const MINUTES = {
    0: [n => n, n => `“The clock is ${n}.”`],
    5: [n => `viis minutit ${n} läbi`, n => `“Five minutes past ${n}.”`],
    10: [n => `kümme minutit ${n} läbi`, n => `“Ten minutes past ${n}.”`],
    15: [(_, next) => `veerand ${next}`, (_, next) => `Word for word, “a quarter of ${next}”.`],
    20: [n => `kakskümmend minutit ${n} läbi`, n => `“Twenty minutes past ${n}.”`],
    30: [(_, next) => `pool ${next}`, (_, next) => `Word for word, “half of ${next}”.`],
    40: [(_, next) => `kahekümne minuti pärast ${next}`, (_, next) => `“In twenty minutes, ${next}.”`],
    45: [(_, next) => `kolmveerand ${next}`, (_, next) => `Word for word, “three quarters of ${next}”.`],
    50: [(_, next) => `kümne minuti pärast ${next}`, (_, next) => `“In ten minutes, ${next}.”`],
    55: [(_, next) => `viie minuti pärast ${next}`, (_, next) => `“In five minutes, ${next}.”`],
};
const STOPS = [...Object.keys(MINUTES).map(Number), 60];
const DAY = 720; // круг часовой стрелки, минуты
const NEXT = 1700; // сколько видно «Õige!», прежде чем придёт следующее задание, мс

const wrap = time => ((time % DAY) + DAY) % DAY;
/** Ближайшее время, которое проходят в тетради: минуты там не все. */
const settle = time => {
    const minutes = wrap(time) % 60;
    const near = STOPS.reduce((best, stop) => (Math.abs(stop - minutes) < Math.abs(best - minutes) ? stop : best));
    return wrap(time - minutes + near);
};
const digits = time => `${Math.floor(time / 60) || 12}:${String(time % 60).padStart(2, '0')}`;
const say = (time, part, hours) => {
    const hour = Math.floor(time / 60);
    return MINUTES[time % 60][part](hours[hour], hours[(hour + 1) % 12]);
};
const estonian = time => `Kell on ${say(time, 0, HOURS)}.`;

const point = (time, circle, radius) => {
    const angle = (time / circle) * 2 * Math.PI;
    return [200 + radius * Math.sin(angle), 200 - radius * Math.cos(angle)].map(value => value.toFixed(1));
};
const ray = (time, circle, from, to, name) => {
    const [x1, y1] = point(time, circle, from);
    const [x2, y2] = point(time, circle, to);
    return `<line class="${name}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
};
const FACE = `<circle class="clock__face" cx="200" cy="200" r="186"/>${Array.from({ length: 60 }, (_, i) => ray(i, 60, i % 5 ? 174 : 168, 180, i % 5 ? 'clock__tick' : 'clock__tick clock__tick--big')).join('')}${Array.from({ length: 12 }, (_, i) => {
    const [x, y] = point(i + 1, 12, 142);
    return `<text x="${x}" y="${y}" dy="0.36em">${i + 1}</text>`;
}).join('')}<g data-hands></g>`;

/** Обложка эстонской тетради: часы, у которых можно двигать стрелки. Тетрадь пишет время словами или сама даёт задание. */
export function mountVihik(cover) {
    const clock = cover.querySelector('[data-clock]');
    const [phrase, time, note] = ['phrase', 'time', 'note'].map(name => cover.querySelector(`[data-${name}]`));
    const switcher = cover.querySelector('.segmented');
    const buttons = [...cover.querySelectorAll('[data-task]')];
    clock.innerHTML = FACE;
    const hands = clock.querySelector('[data-hands]');
    let now = 210;
    /** Время, которое просит поставить тетрадь. Без задания она просто называет то, что на часах */
    let goal = null;
    let timer = 0;

    const show = () => {
        const at = settle(now);
        hands.innerHTML = `${ray(now, DAY, -20, 88, 'clock__hand clock__hand--hour')}${ray(now % 60, 60, -26, 138, 'clock__hand')}<circle cx="200" cy="200" r="9"/>`;
        clock.ariaValueNow = String(at);
        clock.ariaValueText = digits(at);
        if (goal !== null) return;
        phrase.textContent = estonian(at);
        time.textContent = digits(at);
        note.textContent = say(at, 1, HOURS_EN);
    };

    const ask = () => {
        const before = goal ?? settle(now);
        do goal = Math.floor(Math.random() * 12) * 60 + STOPS[Math.floor(Math.random() * (STOPS.length - 1))];
        while (goal === before || goal === settle(now));
        cover.dataset.mark = '';
        phrase.textContent = estonian(goal);
        time.textContent = '';
        note.textContent = 'Set the clock to this time.';
    };

    /** Стрелки отпустили: они встают на деление, а в задании тетрадь ещё и проверяет. */
    const rest = () => {
        now = settle(now);
        show();
        if (goal === null || timer) return;
        const right = now === goal;
        cover.dataset.mark = right ? 'right' : 'wrong';
        time.textContent = digits(now);
        note.textContent = right ? 'Õige! That’s right.' : `This is “${say(now, 0, HOURS)}”. Try again.`;
        if (right)
            timer = setTimeout(() => {
                timer = 0;
                if (goal !== null) ask();
            }, NEXT);
    };

    let hold = null;
    const angleAt = event => {
        const box = clock.getBoundingClientRect();
        const [x, y] = [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
        return { turn: (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1, far: Math.hypot(x, y) / (box.width / 2) };
    };
    const gap = (a, b) => Math.abs(((a - b + 1.5) % 1) - 0.5);
    const turnTo = event => {
        const { turn } = angleAt(event);
        if (hold === 'hour') now = turn * DAY;
        else {
            // Минутная стрелка, пройдя двенадцать, ведёт за собой и час
            const step = ((turn * 60 - (now % 60) + 90) % 60) - 30;
            now = wrap(now + step);
        }
        show();
    };
    clock.addEventListener('pointerdown', event => {
        if (event.button || timer) return;
        const { turn, far } = angleAt(event);
        hold = far < 0.55 && gap(turn, now / DAY) < gap(turn, (now % 60) / 60) ? 'hour' : 'minute';
        clock.setPointerCapture(event.pointerId);
        cover.dataset.mark = '';
        turnTo(event);
    });
    clock.addEventListener('pointermove', event => hold && turnTo(event));
    for (const type of ['pointerup', 'pointercancel'])
        clock.addEventListener(type, () => {
            if (!hold) return;
            hold = null;
            rest();
        });
    clock.addEventListener('keydown', event => {
        const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
        if (event.key === 'Enter' && goal !== null) rest();
        if (!step || timer) return;
        event.preventDefault();
        const stops = STOPS.slice(0, -1);
        const at = stops.indexOf(settle(now) % 60) + step;
        const hour = Math.floor(settle(now) / 60) * 60;
        now = wrap(at < 0 ? hour - 60 + stops.at(-1) : at === stops.length ? hour + 60 : hour + stops[at]);
        cover.dataset.mark = '';
        show();
    });

    buttons.forEach((button, i) =>
        button.addEventListener('click', () => {
            press(buttons, button);
            switcher.style.setProperty('--index', i);
            clearTimeout(timer);
            timer = 0;
            cover.dataset.mark = '';
            if (button.dataset.task === 'set') ask();
            else {
                goal = null;
                show();
            }
        }),
    );
    show();
}
