import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePageParam, parseSortParam } from "../src/utils/listParams";
import { bookListTarget } from "../src/utils/bookListNavigation";

test("page 파라미터 검증", () => {
  assert.equal(parsePageParam("3"), 3);
  assert.equal(parsePageParam(null), 1);
  for (const bad of ["0", "-2", "abc", "2.5", ""]) assert.equal(parsePageParam(bad), 1);
});

test("sort 파라미터 검증", () => {
  assert.equal(parseSortParam("title"), "title");
  assert.equal(parseSortParam("zzz"), "recent");
  assert.equal(parseSortParam(null), "recent");
});

test("곡 화면에서 진입한 노래책의 목록 조건을 복원한다", () => {
  const search = "?q=%EC%95%84%EC%9D%B4%E6%98%9F&sort=artist&fav=1&page=2";
  const state = { bookListOwner: "book-a", bookListSearch: search };
  assert.deepEqual(bookListTarget("book-a", state), { pathname: "/books/book-a", search });
  assert.deepEqual(bookListTarget("book-b", state), { pathname: "/books/book-b", search: "" });
  assert.deepEqual(bookListTarget("book-a", null), { pathname: "/books/book-a", search: "" });
});
