import { describe, expect, it, vi } from "vitest";
import { madeWithKey, syncSubscription, testMessage, type PushDeps } from "./pushClient";

const KEY = new Uint8Array([1, 2, 3]);

/** A browser push manager holding at most one subscription. */
function setup(existing: { key: Uint8Array } | null, sendTest?: PushDeps["sendTest"]) {
  let n = 0;
  let current: PushSubscription | null = null;
  const make = (key: Uint8Array) => {
    const endpoint = `https://push/${++n}`;
    current = {
      endpoint,
      options: { applicationServerKey: key.slice().buffer },
      toJSON: () => ({ endpoint }),
      unsubscribe: async () => {
        current = null;
        return true;
      },
    } as unknown as PushSubscription;
    return current;
  };
  if (existing) make(existing.key);
  const save = vi.fn(async () => ({}));
  const deps: PushDeps = {
    manager: { getSubscription: async () => current, subscribe: async () => make(KEY) },
    key: KEY,
    save,
    sendTest: sendTest ?? (async () => ({ sent: true, gone: false })),
  };
  return { deps, save };
}

describe("syncSubscription", () => {
  it("sends an existing subscription to the server again", async () => {
    const { deps, save } = setup({ key: KEY });
    expect(await syncSubscription(deps, false)).toBe("on");
    expect(save).toHaveBeenCalledWith({ endpoint: "https://push/1" });
  });
  it("does not turn on for a player who never asked", async () => {
    const { deps, save } = setup(null);
    expect(await syncSubscription(deps, false)).toBe("off");
    expect(save).not.toHaveBeenCalled();
  });
  it("restores a subscription the browser lost", async () => {
    const { deps, save } = setup(null);
    expect(await syncSubscription(deps, true)).toBe("on");
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("replaces a subscription made with an old key", async () => {
    const { deps, save } = setup({ key: new Uint8Array([9, 9, 9]) });
    await syncSubscription(deps, false);
    expect(save).toHaveBeenCalledWith({ endpoint: "https://push/2" });
  });
  it("fails when the server does not store it, so the screen does not say it is on", async () => {
    const { deps, save } = setup({ key: KEY });
    save.mockRejectedValueOnce(new Error("server_error"));
    await expect(syncSubscription(deps, true)).rejects.toThrow();
  });
});

describe("testMessage", () => {
  it("subscribes again when the push service forgot the phone", async () => {
    const sendTest = vi.fn().mockResolvedValueOnce({ sent: false, gone: true }).mockResolvedValueOnce({ sent: true, gone: false });
    const { deps } = setup({ key: KEY }, sendTest);
    expect(await testMessage(deps)).toBe(true);
    expect(sendTest.mock.calls.map((c) => c[0])).toEqual(["https://push/1", "https://push/2"]);
  });
  it("tries once when the message fails for another reason", async () => {
    const sendTest = vi.fn().mockResolvedValue({ sent: false, gone: false });
    const { deps } = setup({ key: KEY }, sendTest);
    expect(await testMessage(deps)).toBe(false);
    expect(sendTest).toHaveBeenCalledTimes(1);
  });
});

it("trusts a subscription whose key the browser does not show", () => {
  expect(madeWithKey({ options: { applicationServerKey: null, userVisibleOnly: true } }, KEY)).toBe(true);
});
