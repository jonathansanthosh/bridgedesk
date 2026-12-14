import { request } from '@playwright/test';
import { purgeE2ETickets } from './purge';

export default async function globalSetup(): Promise<void> {
  const client = await request.newContext();
  try {
    const health = await client.get('http://localhost:4000/api/health');
    if (!health.ok()) {
      throw new Error('The API at http://localhost:4000 is not answering. From the repo root, run npm run dev and leave it running.');
    }
    const login = await client.get('http://localhost:5173/login');
    if (!login.ok()) {
      throw new Error('The web app at http://localhost:5173 is not answering. From the repo root, run npm run dev and leave it running.');
    }
  } finally {
    await client.dispose();
  }
  purgeE2ETickets();
}
