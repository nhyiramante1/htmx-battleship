import { html, SafeHtml } from './html.js';

// The page shell every full page shares (head, scripts, site header), plus the
// site-wide 404 and error pages. Each view function returns HTML for one page or
// fragment; pages are for full navigations, and fragments are swapped in by HTMX
// (from POST responses and from SSE events).

// HTMX ignores 4xx responses by default; this tells it to swap them in too, so
// an error such as "not your turn" can render as part of the panel.
const HTMX_CONFIG = JSON.stringify({
  responseHandling: [
    {
      code: '204',
      swap: false,
    },
    {
      code: '[23]..',
      swap: true,
    },
    {
      code: '[45]..',
      swap: true,
      error: true,
    },
    {
      code: '...',
      swap: true,
    },
  ],
});

export const layoutPage = (
  title: string,
  viewer: string | null,
  body: SafeHtml,
): SafeHtml => {
  return html`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="htmx-config" content="${HTMX_CONFIG}" />
    <title>${title} · Battleship</title>
    <link rel="stylesheet" href="/styles.css" />
    <script src="/vendor/htmx/htmx.min.js" defer></script>
    <script src="/vendor/htmx-ext-sse/sse.min.js" defer></script>
  </head>
  <body hx-ext="sse">
    <header class="site-header">
      <a class="site-title" href="/lobby">Battleship</a>
      ${viewer === null
        ? ''
        : html`<span class="who">Playing as <strong>${viewer}</strong> · <a href="/">change name</a></span>`}
    </header>
    <main>${body}</main>
  </body>
</html>`;
};

// ---------- errors ----------

export const notFoundPage = (viewer: string | null, path: string): SafeHtml => {
  return layoutPage(
    'Not found',
    viewer,
    html`<section class="card narrow">
      <h1>404: not found</h1>
      <p>There is nothing at <code>${path}</code>.</p>
      <p><a class="button" href="/lobby">Back to the lobby</a></p>
    </section>`,
  );
};

export const errorPage = (viewer: string | null, message: string): SafeHtml => {
  return layoutPage(
    'Something went wrong',
    viewer,
    html`<section class="card narrow">
      <h1>Something went wrong</h1>
      <p>${message}</p>
      <p><a class="button" href="/lobby">Back to the lobby</a></p>
    </section>`,
  );
};
