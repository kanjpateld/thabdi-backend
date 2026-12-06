/**
 * Vercel serverless entry. /api/index.js (repo root) re-exports this from dist/vercel.js.
 * An Express app is a (req, res) handler, so it is exported as-is; no app.listen() here.
 */
import { createApp } from './app';
import './models';

const app = createApp();

export default app;
