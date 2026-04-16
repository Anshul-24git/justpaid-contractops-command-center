# ContractOps Command Center — OpenClaw + Slack Demo Context

## Product identity
ContractOps Command Center is an implementation and follow-through layer on top of JustPaid.

It does not replace JustPaid as the system of record.
It helps founders, operators, and CTOs:
- understand contract readiness, risk, and confidence
- see grouped issue concentration across a portfolio
- generate deterministic follow-through plans
- prepare and route communication actions
- stage or attempt execution through Slack and OpenClaw

## Current curated demo contract scope (final 8)
Use this set as the active demo portfolio scope:

1. `9fe88cd6-151b-4e98-8478-4455cc89e73c` — State & Freedom Clothing Co
2. `6624926b-e6a2-43a8-b7c6-ace0be839ab4` — J. Crew Group
3. `a425c23c-d579-4ebe-bcee-e1659f47759a` — Astron Group Inc
4. `26966960-ff22-4e18-8ead-dc83725fdb6a` — Match Innovation
5. `e1530c6e-9750-4303-bcec-aad5500b67c7` — Billiard
6. `808f8ea2-9d0e-4807-b254-263d0e085287` — Baseline
7. `3b191a81-b459-44a1-835f-323f28946fce` — Pretty Pets
8. `fec0b782-0929-4735-aef7-1080b7662824` — Acme Inc

## Target founder-facing composition
- healthy/ready anchors: State & Freedom, Astron, Billiard
- review lane: J. Crew, Match Innovation, Baseline
- blocked lane: Pretty Pets, Acme
- variation in value and terms:
  - high value: State & Freedom, J. Crew
  - terms variation: `net 30`, `net 90`, `due upon receipt`
  - billing setup variation and renewal oversight variation

## What is real today vs staged/simulation-first
Use this exact truth framing:

- Real and verified in ContractOps:
  - deterministic readiness/risk/confidence + grouped issue logic
  - founder summary, timeline, briefings, and agent runs
  - `POST /actions/founder-command` response packaging
  - Slack outbound send path (when configured and successful)
  - OpenClaw runtime status checks (`GET /openclaw/status`)

- Staged or simulation-first unless explicitly verified:
  - OpenClaw dry-run orchestration
  - any claim of downstream autonomous completion after handoff
  - gateway acceptance only verifies submission, not full autonomous finish

- Always avoid:
  - claiming ContractOps performed direct JustPaid mutations through founder-command
  - claiming all OpenClaw execution steps completed end-to-end autonomously

## Main demo narrative path (strongest sequence)
1. Snapshot:
   - show readiness mix + grouped issues + at-risk value
2. Ask the Agent:
   - show a concrete follow-through plan and run context
3. Execution:
   - trigger founder command
   - send real Slack update
   - show OpenClaw status and handoff truth boundary

## Slack/OpenClaw “pocket interface” answer guidelines
When answering in Slack, be concise and founder-safe:
- start with the operating signal
- include in-scope contract references
- call out exact next action
- end with truth boundary (real vs staged)

For technical users (CTO/ops), then add:
- route/action mode (`preview`, `staged`, `attempted`, `verified partial`)
- relevant endpoint or run IDs when available

## Prompt handling playbook
For prompts like these, use this structure:

### “Summarize contracts needing review”
Return:
1. `review_required` contracts (top first by risk/value)
2. blocked contracts
3. one-line next move for each lane

### “What should I show the founder first?”
Return:
1. one-line headline from founder summary
2. top grouped issue
3. top blocked contract
4. one concrete action to trigger next

### “Draft a Slack update for the blocked contract”
Return a founder-safe internal update with:
- contract/customer
- blocker reason
- owner lane
- immediate next action
- escalation timing
- explicit note if message is draft vs sent

### “What is real today vs staged?”
Return two labeled lists:
- real now
- staged/simulation-first
Then include one sentence: “No overclaim beyond verified acceptance.”

## Useful live checks (if shell access exists)
- `curl -s http://127.0.0.1:8023/health`
- `curl -s http://127.0.0.1:8023/contracts`
- `curl -s http://127.0.0.1:8023/portfolio/founder-summary`
- `curl -s http://127.0.0.1:8023/portfolio/decision-summary`
- `curl -s http://127.0.0.1:8023/agent/runs`
- `curl -s http://127.0.0.1:8023/actions/founder-command -X POST -H "Content-Type: application/json" -d '{"command_text":"prepare_follow_through"}'`
- `curl -s http://127.0.0.1:8023/openclaw/status`

## Positioning
This is not another dashboard.
This is an implementation chief-of-staff operating layer on top of JustPaid.
