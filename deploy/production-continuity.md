# Managed Edu web handoff

Only the managed installation at /srv/qjudge-app/deploy uses this path.
Its Compose project must be qjudge-app, origin https://q-judge.com or https://edu.q-judge.com and network
qjudge. Use the normal main CD workflow or the release-locked deploy/qjudge
upgrade. Keep the standard .env, .version and .agent directory private. Leave
Staging on its Dokploy adapter.

## Edu origin cutover

Keep both tunnel hosts on the same ingress. Set QJUDGE_PUBLIC_ORIGIN to
https://edu.q-judge.com only after the new hostname is routed and the
release is installed. Register https://edu.q-judge.com/auth/{provider}/callback
for google, github and nycu before switching. Retain old callbacks during
the ten-minute login window. In-flight sessions use their original redirect
URI during code exchange. Advertise Edu as the OAuth issuer and MCP origin. The apex answers
/mcp, /o/ and OAuth discovery with 410, and services reject tokens it issued.
Wait at least eight hours after the origin switch before installing a release
with this rule, so no running AI task still holds an apex token. Preserve the
historical AI owner key. Test a complete login, an old invitation link and MCP
discovery. On rollback restore the old origin and the previous web pair.
Reconcile writes before reverting any independent object storage change.

## Layout

Cloudflared continues to reach frontend:80. The existing frontend becomes
the long-lived Nginx ingress with its original loopback binding. Graceful
reloads select a private frontend in qjudge-app-web. The initial container
keeps its image tag. Check the edu-blue frontend and the canonical backend
for the release images. LiveKit and bundled storage stay on the outer proxy.
The green frontend contacts only edu-green-api for web API traffic. Other
services retain the canonical backend address. Only one Resident may write
the monitoring volume. Unchanged healthy non-web services can keep earlier
tags. The blue and green frontend entrypoints take turns publishing assets
to the existing history volume. The ingress skips that entrypoint on restart.

Before a release confirm no students are active, check the public login page,
health, exam activity, monitoring and capacity. The CLI also checks recent
work, upcoming starts and monitoring before migrations and again around
handoff. Submissions and page views in a practice contest do not block: a
published coding contest open for more than seven days, with no time limit, no
monitoring and nobody who started in the last eight hours without submitting.
Submissions still being judged always block, and the judge worker gets 60
seconds to finish before it is replaced. Checks cannot lock out new starts. Keep schemas, clients, messages,
background jobs and internal APIs compatible across both revisions. Changes
to shared infrastructure, tunnel, ingress binary, host bindings, secrets or
service environment require a separately planned maintenance window. Do not
use a project-wide compose up/down or recreate the ingress during an exam.
A fresh ingress replacement boots in standalone mode. Reapply the
verified blue route and disable the ingress asset-history script before use.

## Verify and recover

Sample /api/health/ and /login through both the tunnel and 127.0.0.1:8080
with Host set to the configured public host and X-Forwarded-Proto https. Expect X-QJudge-Slot to
move from edu-blue (absent on first activation) to edu-green and back.
Check database readiness, a built JS chunk and the exact active image IDs.
Check for dropped connections and 5xx responses separately.

If green fails validation before traffic moves, leave the existing site up.
During preview a failed check restores the previous route. After application
replacement begins keep green serving. Inspect deploy/.agent/production-switch,
the ingress default.conf and running image IDs under the release lock.
A journal in green phase allows the same target to resume after correcting
the underlying fault. Never run an older CLI that lacks the handoff while
green serves traffic. For an interrupted preview check which side is serving
and verify the original backend and assets before restoring default.before-switch
with nginx -t and a graceful reload. Confirm the route before retiring the
preview journal. A failed return to blue leaves green available. Retained
green connections drain before removal or are checked on the next preflight.
Never remove a serving pair or a data volume. Web recovery does not undo a
schema migration. Keep the pre-migration backups for operator-directed recovery.
