// Vercel Serverless Function: every /api/* request is rewritten here (see vercel.json).
// The Express app keeps its own /api/... routes, because Vercel passes the original URL through.
import app from '../server/src/app.js';

export default app;
