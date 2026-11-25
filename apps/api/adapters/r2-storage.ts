import type { PrivateStorage } from "../../../packages/application/ports";

export function r2PrivateStorage(bucket: R2Bucket): PrivateStorage {
  return {
    async put(key, body, contentType) {
      await bucket.put(key, body, {
        httpMetadata: { contentType },
        customMetadata: { private: "true" },
      });
    },
    async get(key) {
      const object = await bucket.get(key);
      if (!object) return null;
      return {
        body: object.body,
        contentType:
          object.httpMetadata?.contentType ?? "application/octet-stream",
      };
    },
    async delete(key) {
      await bucket.delete(key);
    },
  };
}
