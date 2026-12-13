const { test } = require("node:test");
const assert = require("node:assert/strict");
const { notificationFeed, notificationKey } = require("../notifications");

const now = Date.parse("2026-12-13T12:00:00Z");
const expense = {
  id: "a", kind: "expense", amount: 25000, wallet: "Tunai", category: "Makan",
  created_at: "2026-12-11T08:00:00Z", transaction_date: "2026-12-11",
};
const transfer = {
  id: "a", kind: "transfer", amount: 50000, source_wallet: "BCA", destination_wallet: "Tunai",
  created_at: "2026-12-12T08:00:00Z", transaction_date: "2026-11-20",
};
const index = rows => new Map(rows.map(row => [notificationKey(row), row]));

test("first visit imports existing rows as read, sorted by creation time across tables", () => {
  const feed = notificationFeed([expense, transfer], null, undefined, now);
  assert.deepEqual(feed.map(m => m.key), ["transfer:a", "transaction:a"]);
  assert.ok(feed.every(m => m.read && !m.edited));
  assert.deepEqual(Object.keys(feed[0]).sort(), ["at", "edited", "key", "read"]);
});

test("a new backdated transfer is unread, including after reopening and polling", () => {
  const history = notificationFeed([expense], null, undefined, now);
  const both = [expense, transfer];
  const feed = notificationFeed(both, history, undefined, now);
  assert.deepEqual(feed.map(m => m.read), [false, true]);
  assert.deepEqual(notificationFeed(both, feed, index(both), now + 5000), feed);
  const read = feed.map(m => ({ ...m, read: true }));
  assert.deepEqual(notificationFeed(both, read, undefined, now + 10000), read);
});

test("editing moves a single entry to the top and deletion removes it", () => {
  const previous = [expense, transfer];
  const edited = { ...expense, amount: 1000 };
  const saved = notificationFeed(previous, null, undefined, now);
  const feed = notificationFeed([edited, transfer], saved, index(previous), now);
  assert.equal(feed.length, 2);
  assert.deepEqual(feed[0], { key: "transaction:a", at: now, edited: true, read: false });
  assert.deepEqual(notificationFeed([transfer], feed, index([edited, transfer]), now), [saved[0]]);
});

test("the last 100 entries do not generate new alerts when older rows resurface", () => {
  const rows = Array.from({ length: 104 }, (_, i) => ({
    ...expense, id: String(i), created_at: new Date(now - 1000 * i).toISOString(),
  }));
  const history = notificationFeed(rows, null, undefined, now);
  assert.equal(history.length, 100);
  assert.equal(history[99].key, "transaction:99");
  for (const previous of [undefined, index(rows)]) {
    const feed = notificationFeed(rows.slice(1), history, previous, now);
    assert.equal(feed[99].key, "transaction:100");
    assert.ok(feed.every(m => m.read));
  }
});
