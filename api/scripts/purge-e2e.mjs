// Removes tickets and accounts created by the Playwright suite.
// Seeded tickets and the six demo accounts are left in place.
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(root, '.env') });

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error('Missing SUPABASE_URL or a Supabase key in .env.');
  process.exit(1);
}

const db = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

function fail(error) {
  const message = error?.message || String(error);
  if (message.includes('cannot be deleted')) {
    console.error('Apply migrations/0011_purge_test_tickets.sql in the Supabase SQL editor, then rerun. Do not re-run 0001.');
  } else {
    console.error(message);
  }
  process.exit(1);
}

async function eachPage(build) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) fail(error);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

function chunks(values, size) {
  const groups = [];
  for (let index = 0; index < values.length; index += size) groups.push(values.slice(index, index + size));
  return groups;
}

const users = await eachPage(() => db.from('users').select('id, email').ilike('email', 'e2e.%@demo.io'));
const userIds = users.map((user) => user.id);

const ticketIds = new Set();
for (const pattern of ['E2E %', '%E2E %']) {
  const rows = await eachPage(() => db.from('tickets').select('id').ilike('title', pattern));
  for (const row of rows) ticketIds.add(row.id);
}
if (userIds.length > 0) {
  for (const group of chunks(userIds, 100)) {
    const rows = await eachPage(() => db.from('tickets').select('id').in('customer_id', group));
    for (const row of rows) ticketIds.add(row.id);
  }
}

let grew = true;
while (grew) {
  grew = false;
  const parents = [...ticketIds];
  if (parents.length === 0) break;
  for (const group of chunks(parents, 100)) {
    const rows = await eachPage(() => db.from('tickets').select('id').in('parent_ticket_id', group));
    for (const row of rows) {
      if (!ticketIds.has(row.id)) {
        ticketIds.add(row.id);
        grew = true;
      }
    }
  }
}

const ids = [...ticketIds];
if (ids.length > 0) {
  for (const group of chunks(ids, 100)) {
    const cleared = await db.from('tickets').update({ parent_ticket_id: null }).in('parent_ticket_id', group);
    if (cleared.error) fail(cleared.error);
    const unlinked = await db.from('tickets').update({ parent_ticket_id: null }).in('id', group);
    if (unlinked.error) fail(unlinked.error);
    const removed = await db.from('tickets').delete().in('id', group);
    if (removed.error) fail(removed.error);
  }
}

if (userIds.length > 0) {
  for (const group of chunks(userIds, 100)) {
    const removed = await db.from('users').delete().in('id', group);
    if (removed.error) fail(removed.error);
  }
}

const ticketLabel = ids.length === 1 ? 'ticket' : 'tickets';
const accountLabel = userIds.length === 1 ? 'account' : 'accounts';
console.log(`Removed ${ids.length} end-to-end ${ticketLabel} and ${userIds.length} test ${accountLabel}.`);
