# Staging web continuity

This optional host bundle is for a **dedicated staging Dokploy host tracking dev**.
Nothing in a standard install, production CD or the default agent enables it.
The two web pairs use one database. Workers, the judge, LiveKit and storage are
not duplicated. A migration or a non-web service restart can still interrupt
an exam. Schedule changes outside real exams and keep schemas, queue payloads
and clients backward compatible.

## Render and review

Use a reviewed commit. On the host, keep the site file, rendered output,
backups and credentials outside Git. Adapt site.example.json using the actual
staging project, origin, runtime, checkout, network, unprivileged service user,
volume prefix and a dedicated green project. Set prune_default_builder only
on a host whose default builder is dedicated to staging. Never paste the agent
configuration into site.json. The renderer compares the pins against the
agent and creates a **new** directory. It never installs services.

```sh
umask 077
python3 deploy/dokploy/continuity/render.py "$RUNTIME/agent-config.json" "$RUNTIME/site.json" "$RUNTIME/candidate"
(cd "$RUNTIME/candidate" && sha256sum -c SHA256SUMS)
```

This layout requires Traefik on dokploy-network, loopback 18080 for blue,
18081 free for green, one frontend and backend, the default Dokploy container
naming convention and LiveKit on port 7880. Verify the Compose mounts, Nginx
upstream and access controls before enabling. The host user needs the existing
Docker and agent restart access plus scoped access to publish and remove the
green route under /etc/dokploy/traefik/dynamic. Keep the SSH forced command
owned by root. Do not grant general write access to Traefik.

## Activation and upgrades

1. Pause deployments. Hold the runtime .release.lock exclusively while replacing
   host files. Abort for a running job, pending deployment, agent restart,
   switch.json, existing green route or undrained green pair. Save the old
   wrapper, units, route and scripts privately. Copy only reviewed files from
   the manifest to runtime/continuity, preserving private state and backups.
   Check the hashes again. Release the lock before running the agent or tools.
2. Retention is independent. Run python3 continuity/retain.py from the runtime
   and inspect the preview. Install the rendered qjudge-staging-retention
   service and timer under /etc/systemd/system as root, reload systemd and
   enable the timer only after checking the preview. It protects live, previous,
   newest six, releases under 24 hours, backup references and container mounts.
   It checks reachable Git blobs before removing old releases and unused matching
   image tags. It never prunes volumes or backups. Default builder pruning is
   separately opt-in and affects shared cache older than 24 hours.
3. For web handoff, install qj-staging-livekit.yml into the dynamic Traefik
   directory first. Confirm /livekit/ has X-QJ-Staging-Media set to stable
   and test both media sources. Install the rendered reap service and timer,
   60-continuity.conf as a drop-in for the staging agent, and ssh-entry as the
   existing forced-command wrapper. Use root ownership, mode 0644 for units
   and route and 0755 for the wrapper. Reload systemd, restart the staging agent
   and enable qjudge-staging-reap.timer. Verify the agent and public health.
   Both entry points retain the agent's target SHA check, authentication,
   release lock and job journal. The switch adapter depends on compose.update,
   wait_deployment and healthy being called in that order.
4. For each change, render again and review differences before installation.
   Deploying dev updates agent-current but does not overwrite privileged host
   files. Changes to the adapter or unit templates require this host step.
   Check a standard request stays on blue during preview, then observe
   X-QJ-Staging-Slot set to green during handoff and absent after return.
   Run python3 continuity/probe.py for a bounded health sample. The optional
   exercise.py modes invalid, preview, switch and rehearse require revisions
   with identical application sources. Rehearse restarts the drained frontend.

## Recovery

If blue does not drain, abort before Dokploy updates it. If Dokploy fails
after receiving the update, keep green serving. Do not clear pending markers.
Inspect the job journal, deployed.json and actual Dokploy state, restore a
compatible permanent stack and verify its images, schema and readiness.
With no job running, use python3 continuity/exercise.py restore. This returns
traffic to healthy blue and checks ingress before retiring green. The reaper
retries when connections remain. This does not roll back database migrations.

To disable handoff once blue is serving and green has drained, restore the
saved SSH wrapper and unit configuration under the same lock, remove only the
staging drop-in, reload systemd and restart the agent after unlocking. Disable
the reaper timer. Retain the media route until all sessions end. Disable
the retention timer separately if required.

## Resident intake

The staging adapter defaults INTEGRITY_RESIDENT_RECEIPT_WAIT_MS to 350 in
the Resident container. Set it to "0" in the staging Compose environment to
return to immediate rejection. Other installs default to zero. Valid values
are 0 through 500 milliseconds. Requests wait only for same-run contention,
with at most 16 active and waiting requests per run and eight per worker
globally. Disk writes remain serialized. Saturation still returns retryable
503, and a checkpoint is acknowledged only after durable acceptance.

## Web updates while monitoring

The staging adapter compares the live Resident against the pinned candidate.
Only a healthy, correctly tagged container with the recorded image ID, matching
Compose settings and identical platform, layers and image configuration may
retain its old tag. Only the build revision label is ignored. The old tag is
expected in the rendered Compose and protected by retention while in use.

A real Resident change requires a quiet window. The adapter checks before
migration and again after blue drains, before sending the Dokploy update.
Recent admissions in live runs, unexpired pending upload grants or recent
active starts block replacement. A failed check is not permission to proceed.
Retry after monitoring and uploads settle. These checks do not lock out new
admissions or cover inactive clients and are not a guarantee against races.
Never run a second writer on the existing Resident data volume.
