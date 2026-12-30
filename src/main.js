import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import '@fontsource-variable/aleo/wght.css';
import '@fontsource/bad-script/latin.css';
import './styles/base.css';
import './styles/hero.css';
import './styles/work.css';
import './styles/about.css';

import { mountCareer } from './career.js';
import { mountContact } from './contact.js';
import { mountArzni } from './covers/arzni.js';
import { mountCinema } from './covers/cinema.js';
import { mountGallery } from './covers/gallery.js';
import { mountKonspekt } from './covers/konspekt.js';
import { mountTowerloop } from './covers/towerloop.js';
import { mountVihik } from './covers/vihik.js';
import { mountDock } from './dock.js';
import { mountHero } from './hero.js';
import { whenNear } from './lib/dom.js';
import { mountLogos } from './lib/logo.js';
import { mountTheme } from './lib/theme.js';
import { mountPortrait } from './portrait.js';
import { mountTools } from './tools.js';

const $ = selector => document.querySelector(selector);

mountLogos();
mountTheme($('[data-theme-toggle]'));
mountHero($('.hero'));
mountDock($('[data-dock]'));
mountTowerloop($('[data-towerloop]'));
mountKonspekt($('[data-cover="konspekt"]'));
mountVihik($('[data-cover="vihik"]'));
const editor = $('[data-cover="editor"]');
whenNear(editor, async () => {
    try {
        const { mountEditor } = await import('./covers/editor.js');
        await mountEditor(editor);
    } catch (error) {
        // Без WebGL 2 править нечем: остаётся сам снимок.
        console.error(error);
        editor.classList.add('is-plain');
    }
});
mountGallery($('[data-cover="gallery"]'));
mountCinema($('[data-cover="cinema"]'));
mountArzni($('[data-cover="arzni"]'));
mountCareer($('[data-career]'));
mountPortrait($('[data-portrait]'));
mountTools($('.tools__grid'), $('[data-tools-used]'));
mountContact($('#contact'));
