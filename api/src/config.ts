import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });
dotenv.config({ path: path.join(process.cwd(), '../.env') });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Add it to the project .env file.`);
  }
  return value;
}

const extraOrigins = (process.env.WEB_ORIGIN || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

export const config = {
  supabaseUrl: required('SUPABASE_URL'),
  supabaseKey: process.env.SUPABASE_SECRET_KEY || required('SUPABASE_PUBLISHABLE_KEY'),
  port: Number(process.env.PORT || 4000),
  webOrigins: Array.from(new Set(['http://localhost:5173', 'http://127.0.0.1:5173', ...extraOrigins])),
};
