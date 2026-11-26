import { html, SafeHtml } from './html.js';
import { layoutPage } from './layout.js';

// The name picker, served by routes/identity.ts.

export const namePage = (
  current: string | null,
  next: string,
  error: string | null,
): SafeHtml => {
  return layoutPage(
    'Choose a name',
    current,
    html`<section class="card narrow">
      <h1>Choose a display name</h1>
      ${error === null ? '' : html`<p class="notice notice--error" role="alert">${error}</p>`}
      <form method="post" action="/name" class="stack">
        <input type="hidden" name="next" value="${next}" />
        <label for="name">Name (1 to 24 characters)</label>
        <input id="name" name="name" value="${current ?? ''}" maxlength="24" required autofocus />
        <button type="submit">Continue</button>
      </form>
    </section>`,
  );
};
