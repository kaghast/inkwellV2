// Side bar items: note counts, archive and groups, per workspace space.
//   INKWELL_BASE_URL=http://localhost:3092 npm run test:api
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.INKWELL_BASE_URL;

async function client() {
  let cookie = "";
  const req = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie?.() || [];
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const email = `items_${Date.now()}_${Math.random().toString(36).slice(2, 7)}@example.test`;
  assert.equal((await req("POST", "/auth/register", { email, password: "it-password-123", name: "I" })).status, 200);
  return req;
}

describe("Side bar items API", { skip: !BASE }, () => {
  let a: Awaited<ReturnType<typeof client>>;
  let b: Awaited<ReturnType<typeof client>>;
  let space = "";
  let home = "";
  let place = "";

  before(async () => {
    a = await client();
    b = await client();
    const spaces = (await a("GET", "/spaces")).body;
    home = spaces.find((s: any) => s.is_default).space_id;
    space = (await a("POST", "/spaces", { name: "İş" })).body.space_id;
    place = (await a("POST", "/locations", { name: "Ofis", lat: 41, lng: 29 })).body.location_id;
    await a("POST", "/notes", { title: "1", content: "bir #ortak #ortak @ayşe" });
    await a("POST", "/notes", { title: "2", content: "iki #ortak #is", space_id: space, location_id: place });
    const old = await a("POST", "/notes", { title: "3", content: "üç #ortak" });
    await a("PUT", `/notes/${old.body.note_id}`, { archived: true });
  });

  test("counts: each note once, archived notes left out, limited to the space", async () => {
    const all = (await a("GET", "/item-counts")).body;
    assert.equal(all.tags.ortak, 2);
    assert.equal(all.people["ayşe"], 1);
    assert.equal(all.locations[place], 1);
    const scoped = (await a("GET", `/item-counts?space_id=${space}`)).body;
    assert.deepEqual([scoped.tags.ortak, scoped.tags.is, scoped.locations[place]], [1, 1, 1]);
    assert.deepEqual((await b("GET", "/item-counts")).body, { tags: {}, people: {}, locations: {} });
  });

  test("archive: listed under its space, still searchable, can come back", async () => {
    const tag = (await a("GET", "/tags?q=is")).body.find((t: any) => t.name === "is");
    const person = (await a("GET", "/people")).body[0];
    const sticker = (await a("POST", "/stickers", { name: "Roket", content: "🚀", space_id: space })).body;
    const phrase = (await a("POST", "/phrases", { name: "Selam", phrase: "Merhaba" })).body;
    const paths = [`/tags/${tag.tag_id}`, `/people/${person.person_id}`, `/locations/${place}`, `/stickers/${sticker.sticker_id}`, `/phrases/${phrase.phrase_id}`];
    for (const p of paths) {
      assert.equal((await b("PUT", p, { archived: true })).status, 404, "only the owner");
      const r = await a("PUT", p, { archived: true });
      assert.deepEqual([r.status, r.body.archived], [200, true], p);
    }
    const list = (await a("GET", "/archived-items")).body;
    const where = Object.fromEntries(list.map((i: any) => [i.kind, i.space_id]));
    assert.deepEqual(where, { tag: space, person: home, location: space, sticker: space, phrase: home });
    assert.deepEqual((await b("GET", "/archived-items")).body, []);

    assert.equal((await a("GET", "/tags?q=is")).body.find((t: any) => t.name === "is").archived, true, "found when adding to a note");
    await a("POST", "/notes", { title: "4", content: "dört #is", space_id: space });
    assert.equal((await a("GET", "/item-counts")).body.tags.is, 2, "usable while archived");
    assert.match((await a("POST", "/tags", { name: "is" })).body.detail, /arşivde/);

    const backup = (await a("GET", "/backup/export")).body;
    assert.equal(backup.data.tags.find((t: any) => t.name === "is").archived, true);
    for (const p of paths) assert.equal((await a("PUT", p, { archived: false })).body.archived, false);
    assert.deepEqual((await a("GET", "/archived-items")).body, []);
  });

  test("a group is set together with the other settings", async () => {
    const person = (await a("GET", "/people")).body[0];
    const g = (await a("POST", "/groups", { name: "Aile", type: "people" })).body.group_id;
    const r = await a("PUT", `/people/${person.person_id}`, { name: person.name, group_id: g });
    assert.equal(r.body.group_id, g);
    assert.equal((await a("PUT", `/people/${person.person_id}`, { group_id: null })).body.group_id, null);
  });
});
