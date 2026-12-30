import { press } from './lib/dom.js';

const PLACES = {
    towerloop: '<a href="#work">Towerloop</a>',
    konspekt: '<a href="#work">Konspekt</a>',
    editor: '<a href="#work">Photo editor</a>',
    gallery: '<a href="#work">Gallery</a>',
    cinema: '<a href="#work">Cinema</a>',
    arzni: '<a href="#work">ARZNI</a>',
    vihik: '<a href="#work">Eesti keele vihik</a>',
    mobidev: '<a href="#experience">Mobidev</a>',
    freelance: '<a href="#experience">freelance work</a>',
};
const { towerloop, konspekt, editor, gallery, cinema, arzni, vihik, mobidev, freelance } = PLACES;

/** [значок, название, где использовал] */
const TOOLS = [
    ['react', 'React', [towerloop, konspekt, editor, gallery, cinema, mobidev]],
    ['javascript', 'JavaScript', [towerloop, gallery, vihik, arzni]],
    ['typescript', 'TypeScript', [konspekt, editor, cinema, freelance]],
    ['redux', 'Redux', [mobidev]],
    ['threedotjs', 'Three.js', [towerloop, 'and the tower on this page']],
    ['html5', 'HTML', [arzni, 'and this page']],
    ['css', 'CSS', [konspekt, editor, cinema, vihik, arzni, 'and this page']],
    ['sass', 'SCSS', []],
    ['nodedotjs', 'Node.js', [towerloop, vihik]],
    ['socketdotio', 'Socket.IO', [towerloop]],
    ['mongodb', 'MongoDB', [towerloop]],
    ['capacitor', 'Capacitor', [towerloop]],
    ['vite', 'Vite', [towerloop, konspekt, editor, cinema, 'and this page']],
    ['github', 'GitHub', [towerloop, 'where every build is tested by GitHub Actions']],
    ['python', 'Python', []],
    ['php', 'PHP', []],
];

function sentence(name, places) {
    if (!places.length) return `I know ${name}, though no project on this page needed it.`;
    if (places.length === 1) return `I used ${name} in ${places[0]}.`;
    const last = places.at(-1);
    const list = places.slice(0, -1).join(', ');
    return `I used ${name} in ${list}${last.startsWith('<') ? ` and ${last}` : ` ${last}`}.`;
}

/** Инструменты плиткой, как в Snapseed. Нажатая показывает, где инструмент пригодился. */
export function mountTools(grid, used) {
    const buttons = TOOLS.map(([icon, name, places]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tool';
        button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="/icons.svg#${icon}"></use></svg>${name}`;
        button.addEventListener('click', () => {
            press(buttons, button);
            used.innerHTML = sentence(name, places);
        });
        return button;
    });
    grid.append(...buttons);
    buttons[0].click();
}
