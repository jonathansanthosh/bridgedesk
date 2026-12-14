import { purgeE2ETickets } from './purge';

export default function globalTeardown(): void {
  purgeE2ETickets();
}
