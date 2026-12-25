// 新闻分页、仓库榜单和详情跳转的数据库层测试。
// 直接运行测试文件时也使用内存库。
import test from "node:test";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
const {
  createBatch,
  completeBatch,
  insertNewsItems,
  insertRepoItems,
  getNewsPageByCategory,
  getLatestRepos,
  getFeedItem,
  getArticleDetails,
  saveArticleDetail,
  hasData,
  closeDb,
} = await import("../server/db.mjs");

const TEST_CATEGORY = "__测试分类__";

function makeItems(batchId, count, tag) {
  return Array.from({ length: count }, (_, i) => ({
    id: `test-${tag}-${i}`,
    category: TEST_CATEGORY,
    title: `标题 ${tag}-${i}`,
    summary: "摘要",
    source: "测试源",
    url: `https://example.com/${tag}/${i}`,
    publishedAt: new Date(1700000000000 + i * 60000).toISOString(),
  }));
}

test.after(() => {
  closeDb();
});

test.before(() => {
  assert.equal(hasData(), false, "分页测试必须从独立的空数据库开始");
});

test("分页按存入时间倒序、不重复、能翻到底", () => {
  const batchId = createBatch("12:00", 12, "scheduled");
  insertNewsItems(batchId, makeItems(batchId, 12, "a"));
  completeBatch(batchId);

  // 第一页 5 条
  const page1 = getNewsPageByCategory(TEST_CATEGORY, null, 5);
  assert.equal(page1.items.length, 5);
  assert.ok(page1.nextCursor);

  // 第二页 5 条
  const page2 = getNewsPageByCategory(TEST_CATEGORY, page1.nextCursor, 5);
  assert.equal(page2.items.length, 5);

  // 第三页只剩 2 条 → 不足 5 条即到底
  const page3 = getNewsPageByCategory(TEST_CATEGORY, page2.nextCursor, 5);
  assert.equal(page3.items.length, 2);

  // 到底之后再翻为空
  const page4 = getNewsPageByCategory(TEST_CATEGORY, page3.nextCursor, 5);
  assert.equal(page4.items.length, 0);

  // 全量无重复
  const ids = [...page1.items, ...page2.items, ...page3.items].map((item) => item.id);
  assert.equal(new Set(ids).size, 12);
});

test("重复入库保留首次 created_at（旧闻不置顶）", () => {
  const first = getNewsPageByCategory(TEST_CATEGORY, null, 12);
  const before = new Map(first.items.map((item) => [item.id, item.createdAt]));

  // 同一批 id 再次入库（模拟隔天重复抓到）
  const batchId = createBatch("18:00", 18, "scheduled");
  insertNewsItems(batchId, makeItems(batchId, 12, "a"));
  completeBatch(batchId);

  const second = getNewsPageByCategory(TEST_CATEGORY, null, 12);
  for (const item of second.items) {
    assert.equal(item.createdAt, before.get(item.id), `${item.id} 的 created_at 不应被更新`);
  }
});

test("批量详情查询返回 url → detail 映射", () => {
  saveArticleDetail({ url: "https://example.com/a/0", title: "中文标题", paragraphs: ["要点一", "要点二"] });
  const details = getArticleDetails(["https://example.com/a/0", "https://example.com/missing"]);
  assert.equal(details["https://example.com/a/0"].title, "中文标题");
  assert.deepEqual(details["https://example.com/a/0"].paragraphs, ["要点一", "要点二"]);
  assert.equal(details["https://example.com/missing"], undefined);
});

test("各周期独立取最近一次有数据的榜单，短榜不从旧批次补位", () => {
  const first = createBatch("02:00", 2);
  insertRepoItems(first, [
    { id: "daily-a", name: "org/a", period: "daily", rank: 1 },
    { id: "daily-b", name: "org/b", period: "daily", rank: 2 },
    { id: "weekly-a", name: "org/a", period: "weekly", rank: 1 },
  ]);
  completeBatch(first);
  const previous = getLatestRepos()[0];
  const second = createBatch("10:00", 10);
  insertRepoItems(second, [
    { id: "daily-c", name: "org/c", period: "daily", rank: 2 },
    { id: "daily-b", name: "org/b", period: "daily", rank: 1 },
  ]);
  completeBatch(second);
  completeBatch(createBatch("18:00", 18));
  assert.deepEqual(getLatestRepos().map((item) => item.id), ["daily-b", "daily-c"]);
  assert.deepEqual(getLatestRepos(1).map((item) => item.id), ["daily-b"]);
  assert.deepEqual(getLatestRepos(15, "weekly").map((item) => item.id), ["weekly-a"]);
  assert.deepEqual(getFeedItem("repo", previous.id), previous);
});

test("深链接按类型和完整 ID 查询，保留列表字段和分页外的文章", () => {
  const batch = createBatch("10:00", 10);
  const items = makeItems(batch, 12, "links").map((item) => ({ ...item, category: "links" }));
  insertNewsItems(batch, items);
  insertRepoItems(batch, [{ id: "monthly-d", period: "monthly", name: "org/d", rank: 1, growth: { monthly: "42" } }]);
  completeBatch(batch);
  const news = getNewsPageByCategory("links", null, 12).items.at(-1);
  const repo = getLatestRepos(1, "monthly")[0];
  assert.deepEqual(getFeedItem("news", news.id), news);
  assert.deepEqual(getFeedItem("repo", repo.id), repo);
  assert.equal(getFeedItem("news", repo.id), null);
  assert.equal(getFeedItem("repo", "monthly-%"), null);
  assert.equal(getFeedItem("unknown", news.id), null);
});
