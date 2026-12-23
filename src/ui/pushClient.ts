/**
 * The phone's side of the daily reminder: makes the browser subscription and
 * keeps the server's copy in step with it. No React here, so it can be tested.
 */

export interface PushDeps {
  manager: Pick<PushManager, "getSubscription" | "subscribe">;
  key: Uint8Array<ArrayBuffer>;
  /** Stores the subscription on the server (POST /api/push). */
  save: (sub: PushSubscriptionJSON) => Promise<unknown>;
  /** Asks the server for one test message; `gone`: the push service no longer knows this phone. */
  sendTest: (endpoint: string) => Promise<{ sent: boolean; gone: boolean }>;
}

/** False only when the subscription was surely made with another key (such a one never gets a message). */
export function madeWithKey(sub: Pick<PushSubscription, "options">, key: Uint8Array): boolean {
  const used = sub.options?.applicationServerKey;
  if (!used) return true;
  const bytes = new Uint8Array(used);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

async function subscribeAndSave(d: PushDeps): Promise<PushSubscription> {
  let sub = await d.manager.getSubscription();
  if (sub && !madeWithKey(sub, d.key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await d.manager.subscribe({ userVisibleOnly: true, applicationServerKey: d.key });
  await d.save(sub.toJSON());
  return sub;
}

/**
 * On opening the game: the server gets the subscription again, in case an
 * earlier save failed. A subscription the browser lost is made again, but only
 * for a player who had the reminder on (`wanted`).
 */
export async function syncSubscription(d: PushDeps, wanted: boolean): Promise<"on" | "off"> {
  if (!wanted && !(await d.manager.getSubscription())) return "off";
  await subscribeAndSave(d);
  return "on";
}

/** One test message. A phone the push service has forgotten is subscribed again and tried once more. */
export async function testMessage(d: PushDeps): Promise<boolean> {
  const sub = await subscribeAndSave(d);
  const first = await d.sendTest(sub.endpoint);
  if (first.sent || !first.gone) return first.sent;
  await sub.unsubscribe();
  const again = await subscribeAndSave(d);
  return (await d.sendTest(again.endpoint)).sent;
}
