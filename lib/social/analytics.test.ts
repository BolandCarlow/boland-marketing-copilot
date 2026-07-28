import assert from "node:assert/strict";
import test from "node:test";
import { classifySocialBrand, inSocialRange, rankedSocialPosts, socialBrandPerformance, socialDashboardAvailability, socialEngagementRate, socialThumbnail, socialTotals, type SocialPost, type SocialProfileSnapshot } from "./analytics.ts";

const snapshots = [
  { id: "f-1", connectionId: "facebook", platform: "facebook", snapshotDate: "2026-07-20", followers: 1000, newFollowers: 20, unfollows: 2, profileVisits: 80, reach: 5000, impressions: 7000, engagements: 320, videoViews: 1000 },
  { id: "i-1", connectionId: "instagram", platform: "instagram", snapshotDate: "2026-07-20", followers: 800, newFollowers: 10, unfollows: 1, profileVisits: 60, reach: 3000, impressions: 4000, engagements: 180, videoViews: 500 },
  { id: "f-2", connectionId: "facebook", platform: "facebook", snapshotDate: "2026-07-21", followers: 1018, newFollowers: 18, unfollows: 0, profileVisits: 90, reach: 5500, impressions: 7600, engagements: 360, videoViews: 1200 }
] satisfies SocialProfileSnapshot[];

const posts = [
  { id: "1", connectionId: "facebook", platform: "facebook", externalPostId: "post-1", permalink: null, mediaType: "image", thumbnailUrl: "", caption: "Škoda handover", publishedAt: "2026-07-20T10:00:00Z", assignedBrand: "Skoda", reach: 500, impressions: 700, engagements: 50, likes: 30, comments: 10, shares: 5, saves: 5, videoViews: 0, metricDate: "2026-07-20" },
  { id: "2", connectionId: "instagram", platform: "instagram", externalPostId: "post-2", permalink: null, mediaType: "video", thumbnailUrl: "https://cdn.example/post.jpg", caption: "Volvo delivery", publishedAt: "2026-07-21T10:00:00Z", assignedBrand: "Volvo", reach: 400, impressions: 600, engagements: 80, likes: 50, comments: 15, shares: 5, saves: 10, videoViews: 300, metricDate: "2026-07-21" },
  { id: "3", connectionId: "instagram", platform: "instagram", externalPostId: "post-3", permalink: null, mediaType: "image", thumbnailUrl: null, caption: "Used cars offer", publishedAt: "2026-07-21T10:00:00Z", assignedBrand: null, reach: 1000, impressions: 1200, engagements: 20, likes: 15, comments: 3, shares: 2, saves: 0, videoViews: 0, metricDate: "2026-07-21" }
] satisfies SocialPost[];

test("classifies only the four franchise brands with diacritic-safe matching", () => {
  assert.equal(classifySocialBrand({ caption: "New ŠKODA Kamiq" }), "Skoda");
  assert.equal(classifySocialBrand({ hashtags: "#Volvo #Electric" }), "Volvo");
  assert.equal(classifySocialBrand({ linkedUrl: "https://boland.ie/peugeot/3008" }), "Peugeot");
  assert.equal(classifySocialBrand({ profileName: "Mazda Carlow" }), "Mazda");
  assert.equal(classifySocialBrand({ caption: "Used Cars clearance" }), null);
  assert.equal(classifySocialBrand({ caption: "Aftersales special" }), null);
});

test("aggregates latest followers, net growth and engagement rate safely", () => {
  const totals = socialTotals(snapshots);
  assert.equal(totals.followers, 1818); assert.equal(totals.newFollowers, 48); assert.equal(totals.unfollows, 3); assert.equal(totals.netFollowerGrowth, 45);
  assert.equal(totals.reach, 13_500); assert.equal(totals.engagements, 860); assert.equal(totals.engagementRate, 860 / 13_500 * 100);
  assert.equal(socialEngagementRate(20, null, 100), 20); assert.equal(socialEngagementRate(20, 0, 0), null);
});

test("filters dates, excludes unclassified brands, ranks posts, and has a thumbnail fallback", () => {
  assert.equal(inSocialRange(posts, { start: "2026-07-21", end: "2026-07-21" }).length, 2);
  const brands = socialBrandPerformance(posts); assert.equal(brands.find((brand) => brand.brand === "Skoda")?.postsPublished, 1); assert.equal(brands.find((brand) => brand.brand === "Volvo")?.engagements, 80); assert.equal(brands.reduce((total, brand) => total + brand.postsPublished, 0), 2);
  assert.equal(rankedSocialPosts(posts, "engagements")[0].externalPostId, "post-2"); assert.equal(socialThumbnail(posts[0]), null); assert.equal(socialThumbnail(posts[1]), "https://cdn.example/post.jpg");
});

test("uses a safe empty connection state until connected data exists", () => {
  assert.equal(socialDashboardAvailability(false, 0, 0), "connection");
  assert.equal(socialDashboardAvailability(true, 0, 0), "awaiting-data");
  assert.equal(socialDashboardAvailability(true, 1, 0), "ready");
});
