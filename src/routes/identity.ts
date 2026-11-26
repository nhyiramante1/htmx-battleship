import { Router } from 'express';
import { cleanName, safeRedirectPath, setViewer, viewerOf } from '../identity.js';
import { namePage } from '../views/identity.js';

export const identityRoutes = Router();

identityRoutes.get('/', (req, res) => {
  res.send(namePage(viewerOf(req)?.name ?? null, safeRedirectPath(req.query.next), null).value);
});

identityRoutes.post('/name', (req, res) => {
  const next = safeRedirectPath(req.body?.next);
  const name = cleanName(req.body?.name);
  if (name === null) {
    res
      .status(400)
      .send(
        namePage(viewerOf(req)?.name ?? null, next, 'Please enter a name of 1 to 24 characters.')
          .value,
      );
    return;
  }
  setViewer(req, res, name);
  // Post/Redirect/Get: a refresh after submitting will not resubmit the form.
  res.redirect(303, next);
});
