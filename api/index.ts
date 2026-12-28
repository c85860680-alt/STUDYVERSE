import { app } from '../server';

// Ensure server.ts does not start Vite dev middleware or listen on a port in Vercel Functions
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

export default app;
