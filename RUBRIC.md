## Surfacing Rubric

### Bias
When in doubt, surface it. Prefer recall over precision during initial rollout.
A finding that turns out to be noise is cheaper than a finding that gets missed.
This bias will be dialed back over time as signal quality is calibrated.

### Always surface
- Any report of product failure or unexpected behavior from a customer or field operator
- Any ops or support thread that escalates without an engineering response
- Any thread where a workaround is the resolution (workaround = unmet need)
- Any disconnect between what product communicated and what engineering is building
- Repeated mentions of the same issue across multiple messages or threads, even if individually minor

### Surface if there's clear engineering action
- UX friction that a specific code change could fix
- Tooling gaps slowing down ops or support workflows
- Performance or reliability patterns (latency complaints, retry loops, dropped connections)
- Missing observability (team can't diagnose something because there are no logs/metrics)

### Use judgment
- General questions that ops resolves without eng involvement — skip unless the question reveals a documentation or UX gap
- Status updates with no friction signal — skip
- Off-topic chatter — skip
- Duplicate of a finding already surfaced in a previous digest — skip unless there is new evidence, escalation, or broader impact

### Severity calibration
- **High**: Customer or mission operator directly impacted, active incident, unresolved escalation to eng, or blocking a contractual delivery
- **Medium**: Friction or risk that will compound if not addressed, workaround in place but fragile
- **Low**: Proactive improvement, minor friction, nice-to-have

### Do not filter based on
- Whether a fix seems easy or hard
- Whether the issue is already "known" — if it is unresolved and recurring, surface it
- Whether it falls outside eng's immediate roadmap — that is the EM's call, not the bot's
