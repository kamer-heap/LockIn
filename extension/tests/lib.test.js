const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("../lib.js");

test("phase edges", () => {
  assert.equal(lib.phaseFromTimes(100, 100 + 180 * 60, 50, 10, 100), "study");
  assert.equal(lib.phaseFromTimes(100, 100 + 180 * 60, 50, 10, 100 + 50 * 60), "break");
  assert.equal(lib.phaseFromTimes(100, 100 + 180 * 60, 50, 10, 100 + 60 * 60), "study");
  assert.equal(lib.phaseFromTimes(100, 100 + 180 * 60, 50, 10, 100 + 180 * 60), "ended");
});

test("YouTube route safety", () => {
  assert.equal(lib.routeYoutubeUrl("https://www.youtube.com/"), "home");
  assert.equal(lib.routeYoutubeUrl("https://www.youtube.com/results?search_query=math"), "results");
  assert.equal(lib.routeYoutubeUrl("https://www.youtube.com/shorts/abc"), "shorts");
  assert.equal(lib.routeYoutubeUrl("https://www.youtube.com/feed/subscriptions"), "blocked");
  assert.equal(lib.routeYoutubeUrl("https://www.youtube.com/channel/UCu"), "blocked");
});

test("blocked-page return goes to home, not an empty results query", () => {
  const target = lib.searchHomeUrl("https://www.youtube.com");
  assert.equal(target, "https://www.youtube.com/");
  assert.equal(lib.routeYoutubeUrl(target), "home");
});

test("video lock is released after approval", () => {
  assert.equal(lib.shouldEnforceVideoLock("study", false), true);
  assert.equal(lib.shouldEnforceVideoLock("study", true), false);
  assert.equal(lib.shouldEnforceVideoLock("break", false), false);
});

test("batch result list is limited to 20", () => {
  const items = Array.from({length: 25}, (_, index) => index);
  assert.equal(lib.limitItems(items, 20).length, 20);
  assert.equal(lib.limitItems(items, 20)[19], 19);
});

test("empty search goes home, live and shorts ids are read", () => {
  assert.equal(lib.routeYoutubeUrl("https://www.youtube.com/results?search_query="), "home");
  assert.equal(lib.videoIdFromUrl("https://www.youtube.com/live/abcdefghijk"), "abcdefghijk");
  assert.equal(lib.videoIdFromUrl("https://www.youtube.com/shorts/abcdefghijk"), "abcdefghijk");
  assert.equal(lib.videoFromHref("/watch?v=abcdefghijk&pp=x", "https://www.youtube.com").isShort, false);
});
