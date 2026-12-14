import test from "node:test";
import assert from "node:assert/strict";
import { similarTokens } from "../lib/manage.js";

test("scope and filler words are dropped, the distinguishing word survives", () => {
  assert.deepEqual(similarTokens("@someone/dsh-plugin-todo"), ["todo"]);
  assert.deepEqual(similarTokens("dsh-plugin-console"), ["console"]);
});

test("a name made only of filler still yields a usable search", () => {
  assert.deepEqual(similarTokens("dsh-plugin"), []);
  assert.deepEqual(similarTokens(""), []);
});

test("at most four words, in name order", () => {
  assert.deepEqual(similarTokens("dsh-plugin-git-sync-labels-extra"), ["git", "sync", "labels", "extra"]);
});
