import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mintIntentId } from "@/core/donate/intent";
import { receiveWebhook } from "@/core/donate/webhook";
import {
  ART_GENERATE,
  ART_QUEUE_OPTIONS,
  artFilePath,
  artJobOptions,
  artKey,
  CREW_BASIS,
  crewExternalId,
  FACT,
  grantBasis,
  intentPaints,
  mintShareToken,
  shareTokenOfIntent,
  snapshotKeepsake,
  sweepKeepsakes,
  type SendArtJob,
} from "@/core/keepsake";
import type { ShelterEntry } from "@/core/shelters";
import { closeDb, type Db } from "@/db/client";
import { animalDisplay, animalIdentities, animals, donationIntents, keepsake, keepsakeFact } from "@/db/schema";
import { SKIP_DB_TESTS, TEST_DATABASE_URL, testDb, truncateCorpus, truncateDonor } from "./support/db";

const SLUG = "a-staging-nonprofit";
const EIN = "12-3456789";

function deliveryFor(intentId: string, chargeId: string): string {
  return JSON.stringify({
    event: "donation.completed",
    chargeId,
    partnerDonationId: intentId,
    firstName: "Pat",
    lastName: "Example",
    email: "pat@example.org",
    toNonprofit: { slug: SLUG, ein: "123456789", name: "A Staging Nonprofit" },
    amount: "5",
    netAmount: "4.50",
    currency: "USD",
    frequency: "ONCE",
    donationDate: "2026-11-03T12:00:00.000Z",
    paymentMethod: "STRIPE",
  });
}

describe("the keepsake contract, away from a database (ADR-0035 decision 9)", () => {
  it("mints a share token of 128 bits, each its own", () => {
    const token = mintShareToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(mintShareToken()).not.toBe(token);
  });

  it("dedupes on a slot, because pg-boss ignores a key alone on a standard queue", () => {
    expect(artJobOptions(7)).toEqual({ singletonKey: "keepsake:7", singletonSeconds: 3600 });
  });

  it("keeps art inside the store and refuses to run without one", () => {
    expect(artFilePath(artKey(7, 1), "/store")).toBe("/store/keepsakes/7/1.jpg");
    expect(() => artFilePath("../../etc/passwd", "/store")).toThrow("leaves the store");
    expect(() => artFilePath(artKey(7, 1), "")).toThrow("ART_STORE_DIR");
  });

  it("is never switched on by the droplet's compose (ADR-0028 §6)", () => {
    expect(readFileSync("docker-compose.prod.yml", "utf8")).not.toContain("ART_SWEEP");
  });
});

describe.skipIf(SKIP_DB_TESTS)("the keepsake sweep (ADR-0035 decisions 6 and 9)", () => {
  let db: Db;
  const sends: { keepsakeId: number; options: ReturnType<typeof artJobOptions> }[] = [];
  const send: SendArtJob = async (_name, data, options) => {
    sends.push({ keepsakeId: data.keepsakeId, options });
    return "job";
  };

  beforeAll(() => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    db = testDb();
  });

  beforeEach(async () => {
    await truncateCorpus(db);
    await truncateDonor(db);
    sends.length = 0;
  });

  afterAll(async () => {
    await closeDb();
  });

  async function intentFor(animalSource: "manual" | "rescuegroups", animalExternalId: string): Promise<string> {
    const id = mintIntentId();
    await db.insert(donationIntents).values({ id, animalSource, animalExternalId, nonprofitSlug: SLUG, nonprofitEin: EIN, donorEmail: "pat@example.org" });
    return id;
  }

  async function recorded(animalSource: "manual" | "rescuegroups", animalExternalId: string): Promise<string> {
    const id = await intentFor(animalSource, animalExternalId);
    const { outcome } = await receiveWebhook(db, { body: deliveryFor(id, `charge-${id}`), headers: [], secrets: {} });
    expect(outcome).toBe("recorded");
    return id;
  }

  it("gives one keepsake to a webhook and two sweeps at once, and one set of facts", async () => {
    const intentId = await recorded("manual", crewExternalId("plum"));
    await Promise.all([sweepKeepsakes(db, send), sweepKeepsakes(db, send)]);
    await sweepKeepsakes(db, send);

    const rows = await db.select().from(keepsake);
    expect(rows).toHaveLength(1);
    expect(rows[0].intentId).toBe(intentId);
    expect(rows[0].shareToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(rows[0].shareToken).not.toBe(intentId);

    const facts = await db.select().from(keepsakeFact).where(eq(keepsakeFact.keepsakeId, rows[0].id));
    expect(Object.fromEntries(facts.map((fact) => [fact.field, fact.value]))).toEqual({
      [FACT.name]: "Plum",
      [FACT.species]: "dog",
      [FACT.kind]: "Cane Corso",
      [FACT.age]: "4 months",
      [FACT.sex]: "male",
      [FACT.sourcePhoto]: { pet: "plum", photo: null },
    });
    expect(new Set(facts.map((fact) => fact.basis))).toEqual(new Set([CREW_BASIS]));
  });

  it("reads a keepsake's share token through its intent, and none before it exists", async () => {
    const id = await recorded("manual", crewExternalId("plum"));
    expect(await shareTokenOfIntent(db, id)).toBeNull();
    await sweepKeepsakes(db, send);
    const [row] = await db.select({ token: keepsake.shareToken }).from(keepsake);
    expect(await shareTokenOfIntent(db, id)).toBe(row.token);
  });

  it("leaves a share token that is each keepsake's own", async () => {
    await recorded("manual", crewExternalId("plum"));
    await recorded("manual", crewExternalId("marty"));
    await sweepKeepsakes(db, send);
    const rows = await db.select({ token: keepsake.shareToken }).from(keepsake);
    expect(new Set(rows.map((row) => row.token)).size).toBe(2);
  });

  it("writes nothing for a gift not yet recorded: tonight's signal is the webhook alone", async () => {
    await intentFor("manual", crewExternalId("plum"));
    expect(await sweepKeepsakes(db, send)).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
    expect(await db.select().from(keepsake)).toEqual([]);
  });

  it("never paints a listing or a gift with no animal, recorded or not (ADR-0028 §6)", async () => {
    const listing = await recorded("rescuegroups", "rg-7");
    const testGift = await recorded("manual", "test-gift");
    const unknown = await recorded("manual", crewExternalId("nobody"));
    expect(await sweepKeepsakes(db, send)).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
    expect(await snapshotKeepsake(db, listing)).toBeNull();
    expect(await snapshotKeepsake(db, testGift)).toBeNull();
    expect(await snapshotKeepsake(db, unknown)).toBeNull();
    expect(await db.select().from(keepsake)).toEqual([]);
  });

  it("takes no place in the batch for a crew slug that doesn't exist", async () => {
    await recorded("manual", crewExternalId("nobody"));
    const later = new Date(Date.now() + 31 * 60 * 1000);
    expect(await sweepKeepsakes(db, send, later)).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
  });

  it("sends for every owed keepsake, so a stuck hundred at the front can't starve the next", async () => {
    const ids = Array.from({ length: 101 }, () => mintIntentId());
    await db.insert(donationIntents).values(ids.map((id) => ({ id, animalSource: "manual" as const, animalExternalId: crewExternalId("plum"), nonprofitSlug: SLUG, nonprofitEin: EIN, closedAt: new Date() })));
    await db.insert(keepsake).values(ids.map((intentId) => ({ intentId, shareToken: mintShareToken(), snapshottedAt: new Date() })));
    expect(await sweepKeepsakes(db, send)).toMatchObject({ sent: 101 });
  });

  it("carries on past a send that throws, and names the failure by code alone", async () => {
    await recorded("manual", crewExternalId("plum"));
    await recorded("manual", crewExternalId("marty"));
    let calls = 0;
    const flaky: SendArtJob = async () => {
      calls += 1;
      if (calls === 1) throw Object.assign(new Error("the address pat@example.org"), { code: "ECONNRESET" });
      return "job";
    };
    const report = await sweepKeepsakes(db, flaky);
    expect(report).toMatchObject({ written: 2, sent: 1 });
    expect(report.failures).toHaveLength(1);
    expect(report.failures[0]).not.toContain("pat@example.org");
  });

  it("sends until art exists, so a lost job is sent again, and never after", async () => {
    await recorded("manual", crewExternalId("plum"));
    await sweepKeepsakes(db, send);
    await sweepKeepsakes(db, send);
    expect(sends).toHaveLength(2);
    const [{ id }] = await db.select({ id: keepsake.id }).from(keepsake);
    expect(sends[0]).toEqual({ keepsakeId: id, options: artJobOptions(id) });

    await db.insert(keepsakeFact).values({ keepsakeId: id, field: FACT.art, value: { key: artKey(id, 1), candidate: 1 }, basis: CREW_BASIS, snapshottedAt: new Date() });
    expect(await sweepKeepsakes(db, send)).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
  });

  describe("a listing's gift, under a shelter's grant (ADR-0006 decision 5, ADR-0022 as amended)", () => {
    const SHELTER = "rescuegroups:org:1";
    const PHOTO = { url: "https://cdn.rescuegroups.org/rex.jpg", width: 600, height: 800 };
    const granted = (grantedAt: string, revokedAt?: string): readonly ShelterEntry[] => [
      {
        slug: "happy-tails",
        name: "Happy Tails",
        siteUrl: "https://example.org",
        listingsUrl: "https://example.org/dogs",
        tier: "aggregator",
        goldenFixture: null,
        shelterExternalIds: [SHELTER],
        grants: [{ permission: "digify", grantedAt, revokedAt, granter: "A Person, director", basis: "yes", evidence: "<a@b> sha256:0" }],
      },
    ];

    async function listing(photos: { url: string; width: number; height: number }[] = [PHOTO]) {
      const [row] = await db
        .insert(animals)
        .values({ name: "Rex", species: "dog", breed: "Beagle", sex: "Male", status: "available", shelterExternalId: SHELTER, orgName: "Happy Tails" })
        .returning({ id: animals.id });
      const now = new Date();
      await db.insert(animalIdentities).values({ animalId: row.id, source: "rescuegroups", externalId: "rg-7", lastSeenAt: now, sourceUpdatedAt: now });
      await db.insert(animalDisplay).values({ animalId: row.id, source: "rescuegroups", photos, fetchedAt: now } as typeof animalDisplay.$inferInsert);
    }

    it("paints nothing for a shelter with no grant", async () => {
      await listing();
      await recorded("rescuegroups", "rg-7");
      expect(await sweepKeepsakes(db, send)).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
      expect(await db.select().from(keepsake)).toEqual([]);
    });

    it("writes the facts on the grant, with no photo field, and carries the photos in the job", async () => {
      await listing();
      await recorded("rescuegroups", "rg-7");
      const sent: unknown[] = [];
      await sweepKeepsakes(db, async (_name, data) => (sent.push(data), "job"), new Date(), granted("2026-01-01"));
      const [{ id }] = await db.select({ id: keepsake.id }).from(keepsake);
      const facts = await db.select().from(keepsakeFact).where(eq(keepsakeFact.keepsakeId, id));
      expect(Object.fromEntries(facts.map((fact) => [fact.field, fact.value]))).toEqual({
        [FACT.name]: "Rex",
        [FACT.species]: "dog",
        [FACT.kind]: "Beagle",
        [FACT.sex]: "Male",
        [FACT.shelter]: "Happy Tails",
      });
      expect(new Set(facts.map((fact) => fact.basis))).toEqual(new Set([grantBasis("happy-tails")]));
      expect(sent).toEqual([{ keepsakeId: id, photos: [PHOTO] }]);
    });

    const LATER = new Date(Date.now() + 31 * 60 * 1000);

    async function began(intentId: string, at: string) {
      await db.update(donationIntents).set({ createdAt: new Date(at) }).where(eq(donationIntents.id, intentId));
    }

    it("reads the grant as of when the gift began, so a charge after a withdrawal still paints (ADR-0035 question 4)", async () => {
      await listing();
      const id = await recorded("rescuegroups", "rg-7");
      await began(id, "2026-10-01");
      expect(await sweepKeepsakes(db, send, LATER, granted("2026-01-01", "2026-10-02"))).toMatchObject({ written: 1 });
    });

    it("leaves a gift begun outside the grant alone, with no alert, however long it waits", async () => {
      await listing();
      const id = await recorded("rescuegroups", "rg-7");
      await began(id, "2026-10-03");
      expect(await sweepKeepsakes(db, send, LATER, granted("2026-01-01", "2026-10-02"))).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
      expect(await sweepKeepsakes(db, send, LATER, granted("2026-11-01"))).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
      expect(await sweepKeepsakes(db, send, LATER, granted("not a date"))).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
      expect(await db.select().from(keepsake)).toEqual([]);
    });

    it("lets a full batch of gifts from before the grant starve nothing behind it", async () => {
      await listing();
      for (let i = 0; i < 100; i += 1) await began(await recorded("rescuegroups", "rg-7"), "2026-01-15");
      const good = await recorded("rescuegroups", "rg-7");
      const report = await sweepKeepsakes(db, send, LATER, granted("2026-06-01"));
      expect(report).toMatchObject({ written: 1, sent: 1 });
      expect((await db.select({ intentId: keepsake.intentId }).from(keepsake)).map((row) => row.intentId)).toEqual([good]);
    }, 60_000);

    it("starts the stall clock at the gift, so a gift first seen late says so at once", async () => {
      await listing([]);
      await recorded("rescuegroups", "rg-7");
      expect(await sweepKeepsakes(db, send, LATER, granted("2026-01-01"))).toEqual({ written: 1, sent: 0, stalled: 1, failures: [] });
    });

    it("says so when a listing's gift has lost its identity row, and never for a test gift", async () => {
      await listing();
      await recorded("rescuegroups", "rg-7");
      await recorded("manual", "test-gift");
      await db.delete(animalIdentities);
      expect(await sweepKeepsakes(db, send, new Date(), granted("2026-01-01"))).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
      expect(await sweepKeepsakes(db, send, LATER, granted("2026-01-01"))).toEqual({ written: 0, sent: 0, stalled: 1, failures: [] });
    });

    it("tells a page the sweep's own answer on whether this gift paints", async () => {
      await listing();
      const id = await recorded("rescuegroups", "rg-7");
      // Begun on a fixed day: a gift begun "now" passed the 2026-12-01 grant on that date and failed from then on.
      await began(id, "2026-10-03");
      expect(await intentPaints(db, id, [])).toBe(false);
      expect(await intentPaints(db, id, granted("2026-01-01"))).toBe(true);
      expect(await intentPaints(db, id, granted("2026-12-01"))).toBe(false);
      expect(await intentPaints(db, await recorded("manual", "test-gift"), granted("2026-01-01"))).toBe(false);
      expect(await intentPaints(db, await recorded("manual", crewExternalId("plum")))).toBe(true);
      expect(await intentPaints(db, "no-such-intent")).toBe(false);
    });

    it("never touches another shelter's gift", async () => {
      await listing();
      await recorded("rescuegroups", "rg-7");
      const other = granted("2026-01-01").map((entry) => ({ ...entry, shelterExternalIds: ["rescuegroups:org:2"] }));
      expect(await sweepKeepsakes(db, send, LATER, other)).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
    });

    it("sends no job for a listing with no photo, and says so once it has waited 30 minutes", async () => {
      await listing([]);
      await recorded("rescuegroups", "rg-7");
      const registry = granted("2026-01-01");
      const first = new Date();
      expect(await sweepKeepsakes(db, send, first, registry)).toEqual({ written: 1, sent: 0, stalled: 0, failures: [] });
      const later = new Date(first.getTime() + 31 * 60 * 1000);
      expect(await sweepKeepsakes(db, send, later, registry)).toEqual({ written: 0, sent: 0, stalled: 1, failures: [] });
    });

    it("stops calling a gift stalled once its art exists", async () => {
      await listing();
      await recorded("rescuegroups", "rg-7");
      const registry = granted("2026-01-01");
      const first = new Date();
      await sweepKeepsakes(db, send, first, registry);
      const later = new Date(first.getTime() + 31 * 60 * 1000);
      expect((await sweepKeepsakes(db, send, later, registry)).stalled).toBe(1);
      const [{ id }] = await db.select({ id: keepsake.id }).from(keepsake);
      await db.insert(keepsakeFact).values({ keepsakeId: id, field: FACT.art, value: { key: artKey(id, 1), candidate: 1 }, basis: grantBasis("happy-tails"), snapshottedAt: later });
      expect(await sweepKeepsakes(db, send, later, registry)).toEqual({ written: 0, sent: 0, stalled: 0, failures: [] });
    });
  });

  it("really gets one job from pg-boss 12.26.3 for many ticks, and a key alone would not", async () => {
    const boss = new PgBoss({ connectionString: TEST_DATABASE_URL, supervise: false, schedule: false });
    boss.on("error", () => {});
    await boss.start();
    try {
      const queue = `${ART_GENERATE}.test.${Date.now()}`;
      await boss.createQueue(queue, ART_QUEUE_OPTIONS);
      const first = await boss.send(queue, { keepsakeId: 7 }, artJobOptions(7));
      const second = await boss.send(queue, { keepsakeId: 7 }, artJobOptions(7));
      expect(first).toBeTruthy();
      expect(second).toBeNull();
      expect(await boss.send(queue, { keepsakeId: 8 }, artJobOptions(8))).toBeTruthy();

      const keyOnly = await boss.send(queue, { keepsakeId: 9 }, { singletonKey: "keepsake:9" });
      const keyOnlyAgain = await boss.send(queue, { keepsakeId: 9 }, { singletonKey: "keepsake:9" });
      expect(keyOnly).toBeTruthy();
      expect(keyOnlyAgain).toBeTruthy();
      await boss.deleteQueue(queue);
    } finally {
      await boss.stop({ graceful: false });
    }
  });
});
