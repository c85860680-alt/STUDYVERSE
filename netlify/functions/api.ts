import serverless from 'serverless-http';
import { app } from '../../server';

// Ensure server.ts does not start Vite or listen on a port inside Netlify Functions
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

export const handler = serverless(app);
