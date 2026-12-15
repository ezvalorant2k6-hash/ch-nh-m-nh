import assert from "node:assert/strict";
import test from "node:test";
import { buildBrowseUrl, parseBrowseFilters, parseDistrictParam } from "@/lib/browse-filters";
import { encodeChatThreadId, getChatThreadUrl, parseChatThreadId } from "@/lib/chat-routes";

test("parseBrowseFilters trả về mặc định khi không có query params", () => {
  const filters = parseBrowseFilters(new URLSearchParams());
  assert.deepEqual(filters, {
    q: "",
    district: "ALL",
    category: "ALL",
    condition: "ALL",
    minPrice: null,
    maxPrice: null,
    onlyAvailable: true,
    page: 1,
  });
});

test("parseBrowseFilters và buildBrowseUrl giữ đầy đủ bộ lọc tiếng Việt hợp lệ", () => {
  const url = buildBrowseUrl({
    q: "đèn bàn",
    district: "Cầu Giấy",
    category: "Đồ gia dụng",
    condition: "Còn mới",
    minPrice: 100_000,
    maxPrice: 500_000,
    onlyAvailable: false,
    page: 3,
  });

  assert.ok(url.startsWith("/?"));
  const parsed = parseBrowseFilters(new URLSearchParams(url.slice(2)));
  assert.deepEqual(parsed, {
    q: "đèn bàn",
    district: "Cầu Giấy",
    category: "Đồ gia dụng",
    condition: "Còn mới",
    minPrice: 100_000,
    maxPrice: 500_000,
    onlyAvailable: false,
    page: 3,
  });
});

test("buildBrowseUrl trả về / gọn khi mọi bộ lọc đều ở mặc định", () => {
  assert.equal(
    buildBrowseUrl({
      q: "   ",
      district: "ALL",
      category: "ALL",
      condition: "ALL",
      minPrice: null,
      maxPrice: null,
      onlyAvailable: true,
      page: 1,
    }),
    "/"
  );
});

test("parseBrowseFilters bỏ qua giá trị rác và tự hoán đổi khoảng giá ngược an toàn", () => {
  const parsed = parseBrowseFilters(
    new URLSearchParams({
      district: "Quận 1",
      category: "Không tồn tại",
      condition: "Rất cũ",
      minPrice: "-10",
      maxPrice: "abc",
      available: "1",
      page: "-5",
    })
  );
  assert.equal(parsed.district, "ALL");
  assert.equal(parsed.category, "ALL");
  assert.equal(parsed.condition, "ALL");
  assert.equal(parsed.minPrice, null);
  assert.equal(parsed.maxPrice, null);
  assert.equal(parsed.onlyAvailable, true);
  assert.equal(parsed.page, 1);
  assert.equal(parseDistrictParam("Đống Đa"), "Đống Đa");

  const swapped = parseBrowseFilters(
    new URLSearchParams({
      minPrice: "500000",
      maxPrice: "100000",
    })
  );
  assert.equal(swapped.minPrice, 100_000);
  assert.equal(swapped.maxPrice, 500_000);

  const legacy = parseBrowseFilters(new URLSearchParams({ price: "UNDER_150" }));
  assert.equal(legacy.minPrice, null);
  assert.equal(legacy.maxPrice, 150_000);
});

test("encodeChatThreadId và parseChatThreadId hoạt động cho listing và wanted", () => {
  const listingTarget = { kind: "listing" as const, id: "lst_123", peerId: "usr_456" };
  const encodedListing = encodeChatThreadId(listingTarget);
  assert.equal(encodedListing, "listing~lst_123~usr_456");
  assert.equal(getChatThreadUrl(listingTarget), "/chat/listing~lst_123~usr_456");
  assert.deepEqual(parseChatThreadId(encodedListing), listingTarget);

  const wantedTarget = { kind: "wanted" as const, id: "w_abc", peerId: "usr_xyz" };
  assert.deepEqual(parseChatThreadId(encodeChatThreadId(wantedTarget)), wantedTarget);
});

test("parseChatThreadId trả về null với chuỗi lỗi hoặc không hợp lệ", () => {
  assert.equal(parseChatThreadId(null), null);
  assert.equal(parseChatThreadId(""), null);
  assert.equal(parseChatThreadId("id-khong-ton-tai-999"), null);
  assert.equal(parseChatThreadId("order~123~456"), null);
  assert.equal(parseChatThreadId("listing~~usr_1"), null);
  assert.equal(parseChatThreadId("listing~%E0%A4%A~usr_1"), null);
});
