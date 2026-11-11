# Milestone 3: database migration checkpoint

Status: owner confirmed the revised migration was applied successfully. Do not rerun it.
The migration design below is retained for reference. See milestone-3-acceptance.md for implementation status.
Authentication, Profile, five-tab navigation and the existing profiles migration remain unchanged.

## Original manual application instructions (already completed by owner)

In the existing project's Supabase Dashboard, open SQL Editor > New query.
Paste the ENTIRE contents of
`supabase/migrations/20261002000100_create_health_measurements.sql`
and run once, including BEGIN and COMMIT. Do not rerun the profiles migration.
Confirm success before any database-dependent Milestone 3 implementation.
If it fails, report the error without credentials; do not bypass a failing constraint.

The transaction creates its objects from scratch and fails on conflicting objects.
It contains no inserts, backfill, seeds, extensions, or changes to existing profiles.
Reproducible means a fresh compatible Supabase schema produces the same objects;
this is deliberately not an idempotent script that hides existing schema differences.
Remote application succeeded per owner confirmation. Cross-account RLS verification remains an acceptance item.

## Schema contract

UUID primary key; required user_id references auth.users with cascade on account deletion.
metric_type, unit, source and recorded_at are required.
created_at/updated_at are server-managed. Ownership, identity and source are immutable.
No metadata JSON is needed yet. Profile weight is not copied into measurement history.

| Metric | Unit | Values |
| --- | --- | --- |
| weight | kg | value |
| resting_heart_rate | bpm | value |
| blood_pressure | mmHg | systolic and diastolic; value NULL |
| blood_oxygen | % | value |
| body_temperature | °C | value |
| blood_glucose | mg/dL | value |

Scalar rows require NULL blood-pressure fields; blood pressure requires both components.
These are deliberately broad manual INPUT/PHYSICAL PLAUSIBILITY limits, not healthy
ranges, diagnostic thresholds, device measurement ranges, or claims about survival.
They leave room for unusual readings while rejecting obvious unit mistakes/corruption.

| Field | Accepted bounds | Precision |
| --- | --- | --- |
| Weight (kg) | > 0 through 1000 inclusive | Up to 4 decimal places |
| Resting heart rate (bpm) | 1 through 400 inclusive | Integer |
| Systolic pressure (mmHg) | 1 through 500 inclusive | Integer |
| Diastolic pressure (mmHg) | 1 through 350 inclusive | Integer |
| Blood oxygen (%) | > 0 through 100 inclusive | Up to 4 decimal places |
| Body temperature (Celsius) | 10 through 50 inclusive | Up to 4 decimal places |
| Blood glucose (mg/dL) | > 0 through 3000 inclusive | Up to 4 decimal places |

Bounds are product input policy, not a medical standard. Positive lower bounds avoid
excluding very small weights or extreme low readings; percentage is capped at 100.
The temperature envelope allows profound hypothermia and extreme hyperthermia.
The weight, pulse, pressure and glucose ceilings deliberately exceed ordinary manual
device ranges. No systolic/diastolic ordering rule or clinical interpretation is added.
Four decimal places preserve normalized scalar precision; pulse and pressure use
whole numbers for manual entry. NaN/infinities fail the metric bounds. The existing
required-value/shape constraints prevent NULL from bypassing the metric checks.
Unconstrained numeric plus precision checks reject excess precision without rounding.

recorded_at remains a finite timezone-aware instant from year 1 onward.
The database rejects times later than statement_timestamp() + interval '5 minutes',
on both INSERT and UPDATE. Exactly five minutes ahead is allowed to accommodate small
device/server clock differences. This is not permission to schedule measurements:
the future UI must reject intentionally future-dated input against the device's current
time, without exposing the tolerance as a selectable future window. The server still
caps clock skew at five minutes. No timestamp is silently clamped or rewritten.
The later form must report rejected values and mirror the input bounds above.

Context checked while choosing broad product bounds (not sources of these exact limits):
- https://www.guinnessworldrecords.com/world-records/heaviest-man
- https://www.merckmanuals.com/professional/injuries-poisoning/cold-injury/hypothermia
- https://www.niddk.nih.gov/-/media/Files/Strategic-Plans/Diabetes-in-America-3rd-Edition/DIA_Ch17.pdf

## Access and history

RLS is enabled AND forced. PUBLIC/anon/authenticated grants are reset; authenticated
receives only SELECT, INSERT, UPDATE, DELETE, each restricted to auth.uid() = user_id.
Writes additionally require manual source. UPDATE checks both existing and new rows.
No anonymous access, extra RPC, SECURITY DEFINER function, or client service credential.
Trigger function execution is revoked from client roles.
Database administrative/BYPASSRLS roles are outside the client security boundary.

Indexes:
- Primary key on id.
- (user_id, metric_type, recorded_at DESC, id DESC): latest by metric and metric history.
- (user_id, recorded_at DESC, id DESC): all-metric history.
No uniqueness on owner/metric/time: repeated readings are supported.

## Later source normalization

source is checked text, currently only manual. A future migration can explicitly add
whoop/apple_health/health_connect and extend the TypeScript source union. Manual-only
write policies already prevent clients from forging or editing imported records after
that extension. Trusted ingestion will normalize metric names, units, value shape and
timestamps into this table. Provider IDs/deduplication and extra metric types need an
explicit integration migration when requirements are known. No integration exists now.

The discriminated TypeScript contract lives in src/types/health-measurement.ts.
The active Supabase Database type now includes the confirmed health_measurements schema. Cursor ordering is timestamp plus UUID, descending.

Security design follows https://supabase.com/docs/guides/database/postgres/row-level-security .
Numeric precision design follows https://www.postgresql.org/docs/current/datatype-numeric.html .
