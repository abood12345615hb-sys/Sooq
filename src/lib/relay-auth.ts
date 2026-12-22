import 'server-only';
import { timingSafeEqual } from 'node:crypto';

/** يتحقق من السر المشترك بين قاعدة البيانات (pg_net) والموقع في الترويسة x-relay-secret */
export function relayAuthorized(req: Request) {
  const expected = Buffer.from(process.env.PUSH_RELAY_SECRET ?? '');
  const got = Buffer.from(req.headers.get('x-relay-secret') ?? '');
  return expected.length >= 32 && got.length === expected.length && timingSafeEqual(got, expected);
}
