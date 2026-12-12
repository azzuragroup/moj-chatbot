import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCAL_SITE_URL, PRODUCTION_SITE_URL, resolveSiteUrl } from "../lib/siteUrl.ts";

test("adres aplikacji: zmienna, potem domena na produkcji, potem localhost", () => {
  assert.equal(PRODUCTION_SITE_URL, "https://asystent.azzuragroup.com");
  assert.equal(resolveSiteUrl("https://asystent.azzuragroup.com/", true).href, "https://asystent.azzuragroup.com/");
  assert.equal(resolveSiteUrl(" https://inny.example/app?x=1 ", false).origin, "https://inny.example");
  assert.equal(resolveSiteUrl(undefined, true).origin, PRODUCTION_SITE_URL);
  assert.equal(resolveSiteUrl("", false).origin, LOCAL_SITE_URL);
  assert.equal(resolveSiteUrl("nie-adres", true).origin, PRODUCTION_SITE_URL);
  assert.equal(resolveSiteUrl("javascript:alert(1)", true).origin, PRODUCTION_SITE_URL);
  assert.equal(resolveSiteUrl("https://jan:haslo@zly.example", true).origin, PRODUCTION_SITE_URL);
});
