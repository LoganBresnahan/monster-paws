# ADR-0038: A source's fraud notice purges the records it names

Status: accepted (2026-12-07). Logan, choosing from the options in chat: "purge, reply that we purged, no prevention".

## Context
On 2026-12-05 RescueGroups told every API key that had pulled the data that someone took over an admin login for
Save the Satos (organization 10580). The hijacker posted 33 fake listings that asked adopters for deposits through
Google Forms, and changed the org's email, phone, website and Facebook fields. At least one adopter lost money.
RescueGroups asked us to hide the 33 ids, reload the org, and "delete anything you have stored" that holds the
hijacker's email address, phone number or a forms.gle link.

Our nightly polls of Dec 4 and 5 took all 33 in. They were visible on the site until Dec 6's poll marked them
disappeared, and each one's shelter-site link was the scammer's form (`doc/oplog/0039-…`, Why). Hiding was
already done by the lifecycle (ADR-0014), and the reload by the next poll. Deleting is not something
append-only allows. ADR-0006 sanctions two purges, both source-scoped and both only on termination or
revocation. Neither covers deleting a handful of records because the source says they were fraud.

## Decision
**When a source tells us that specific records it served were fraudulent and asks for them to be deleted, we
delete those records and every row derived from them, and we delete only the stored versions of genuine
records that carry the fraud.** This is a third sanctioned exception to append-only, beside ADR-0006's two.

1. **A fraudulent record goes whole.** That covers its `raw_payloads` rows and its `animals` row, which takes
   `animal_identities` and `animal_display` with it by cascade. It also covers its `embeddings` and its
   `event_log` rows, as ADR-0006 as amended 2026-09-28 §3 names for a source purge.
2. **A genuine record keeps its history, minus the versions that carry the fraud.** A `raw_payloads` version
   holding the hijacker's details is deleted, never edited. An edit would leave a row whose `content_hash` no
   longer matches its payload. The `event_log` rows whose `rawId` names a deleted version go with it, so no
   event points at a missing row. A version is deleted only when a later clean version of the same record
   exists, so replay still reaches the record's current state.
3. **Matching is by the notice's own terms.** That means the ids it names, and the strings it names *within
   the named organization*. Never purge a string corpus-wide: other shelters link real Google Forms (269
   display rows on 2026-12-07).
4. **Backups are not reached.** The vault's nightly pg_dumps keep the rows until they're deleted for another
   reason. A restore from a dump taken before a purge re-runs that purge.
5. **Every purge is an oplog entry** (ADR-0023). It counts the rows first and aborts unless the counts match,
   and it is never a standing command. The source's notice is cited by date and sender, and its wording and
   the hijacker's details are never copied into this public repo.

## Consequences
- Append-only now has three exceptions. This is the only one that is record-scoped, and it runs only on a
  source's written notice.
- The 11 genuine Save the Satos animals lose their Dec 4–5 versions and the 11 Dec 4 `animal.updated` events
  that said their org URL changed. The Dec 6 events that changed it back stay, so the ledger shows a change
  back with no change before it. That is the price of not keeping the fraud.
- No rebuild is needed this time. The genuine animals' derived rows already come from their clean Dec 6
  versions. A future purge whose genuine record has no later clean version can't use decision 2, and needs
  Logan's call.
- We keep no access log, so we can't tell a source how many people saw the fake pages.

## Alternatives
- **Hide only, and tell RescueGroups the corpus is append-only.** That keeps the ledger whole, but it refuses
  their request, and their API terms are what we hold the data under.
- **Edit the hijacked fields out of the genuine versions.** That keeps more history, but it is an UPDATE on
  the corpus, and it breaks the dedup key.
- **A gate that holds a burst of new listings, or a changed org website, for a poll.** That is prevention,
  not cleanup. Logan: "no prevention".

## Revisit triggers
- A second fraud notice: the procedure would then be in two oplog entries, one short of graduating into
  `doc/infra.md` (ADR-0023).
- A notice whose genuine records have no later clean version.
- A source asks for backups to be purged too.
