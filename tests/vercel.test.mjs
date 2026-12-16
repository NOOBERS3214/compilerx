import test from "node:test";
import assert from "node:assert/strict";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server.js";
import nextConfig from "../next.config.mjs";

test("only the numeric loopback homepage redirects to Vercel", async () => {
  for (const [host, path, redirect] of [
    ["127.0.0.1:3000", "/", true],
    ["127.0.0.1:3000", "/api/help", false],
    ["localhost:3000", "/", false],
    ["compilerx-three.vercel.app", "/", false],
  ]) {
    const res = await unstable_getResponseFromNextConfig({
      url: "http://" + host + path, headers: { host }, nextConfig,
    });
    assert.equal(res.headers.get("location"), redirect ? "https://compilerx-three.vercel.app/" : null);
    if (redirect) assert.equal(res.status, 307);
  }
});
