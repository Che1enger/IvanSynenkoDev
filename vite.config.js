import { defineConfig } from 'vite';

/** Адрес сайта для карточки в соцсетях. Vercel сообщает его при сборке. */
const host = process.env.SITE_HOST || process.env.VERCEL_PROJECT_PRODUCTION_URL;
const siteUrl = host ? `https://${host}` : '';

export default defineConfig({
    plugins: [
        {
            name: 'site-url',
            transformIndexHtml: html => html.replaceAll('%SITE_URL%', siteUrl),
        },
    ],
    build: { target: 'es2022' },
});
