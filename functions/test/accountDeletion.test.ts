import {imageUrls, isRecentLogin, storagePathFromUrl} from "../src/users/accountDeletion";
import {emailKey} from "../src/hash";

const BUCKET = "smartrental-8c487.appspot.com";

describe("storagePathFromUrl", () => {
  test("decodes Firebase Storage download URLs of the project's bucket", () => {
    const url = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/` +
      "cover_photo_1733.jpg?alt=media&token=abc";
    expect(storagePathFromUrl(url, BUCKET)).toBe("cover_photo_1733.jpg");

    const nested = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/` +
      "folder%2Fprofile_1%20a.jpg?alt=media";
    expect(storagePathFromUrl(nested, BUCKET)).toBe("folder/profile_1 a.jpg");
  });

  test("ignores other buckets, hosts and invalid values", () => {
    expect(storagePathFromUrl(
      "https://firebasestorage.googleapis.com/v0/b/other-bucket/o/x.jpg?alt=media", BUCKET,
    )).toBeNull();
    expect(storagePathFromUrl("https://example.com/v0/b/" + BUCKET + "/o/x.jpg", BUCKET))
      .toBeNull();
    expect(storagePathFromUrl("file:///data/user/0/x.jpg", BUCKET)).toBeNull();
    expect(storagePathFromUrl("not a url", BUCKET)).toBeNull();
    expect(storagePathFromUrl(null, BUCKET)).toBeNull();
    expect(storagePathFromUrl(42, BUCKET)).toBeNull();
  });
});

describe("imageUrls", () => {
  test("collects string URLs from all image fields", () => {
    expect(imageUrls({
      images: ["a", 1],
      imagesBefore: ["b"],
      imagesAfter: ["c", null],
      title: "x",
    })).toEqual(["a", "b", "c"]);
    expect(imageUrls({images: "a"})).toEqual([]);
    expect(imageUrls(undefined)).toEqual([]);
  });
});

describe("isRecentLogin", () => {
  const now = Date.UTC(2026, 11, 10, 12, 0, 0);
  const sec = now / 1000;

  test("accepts a sign-in within the last 5 minutes", () => {
    expect(isRecentLogin(sec - 10, now)).toBe(true);
    expect(isRecentLogin(sec - 300, now)).toBe(true);
    expect(isRecentLogin(sec + 30, now)).toBe(true); // small clock skew
  });

  test("rejects old, future or missing sign-in times", () => {
    expect(isRecentLogin(sec - 301, now)).toBe(false);
    expect(isRecentLogin(sec + 120, now)).toBe(false);
    expect(isRecentLogin(undefined, now)).toBe(false);
    expect(isRecentLogin("123", now)).toBe(false);
    expect(isRecentLogin(NaN, now)).toBe(false);
  });
});

describe("emailKey", () => {
  test("normalizes case and whitespace before hashing", () => {
    expect(emailKey(" User@Example.com ")).toBe(emailKey("user@example.com"));
    expect(emailKey("user@example.com")).toMatch(/^[0-9a-f]{64}$/);
    expect(emailKey("a@example.com")).not.toBe(emailKey("b@example.com"));
  });
});
