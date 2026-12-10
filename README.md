# 🧐 Shrulik — the prompt checker connector for Claude

Shrulik is a remote MCP connector. Before Claude works on a task it scores your prompt,
tells you exactly where to be more specific, and gives you a fixed prompt. Before Claude
uses any other connector it returns the best known way to use it (or tells Claude what to
research), and it learns from every result you rate.

## Tools
- `check_prompt` – clarity score 0-100, what's missing and where, examples that worked
- `connector_playbook` / `save_playbook` – best way to use a connector, learned + researched
- `pro_prompts` / `save_pro_prompts` – patterns from prompts AI creators shared publicly
- `record_outcome` – rate a result 1-5; Shrulik updates its weights and playbook scores
- `shrulik_stats` – what Shrulik has learned about you

## The learning (lib/learning.ts)
- Per-user detail weights: bad result + missing detail → Shrulik asks for that detail harder.
- Connector playbooks are ranked with Thompson sampling (Beta success counts).
- Great prompts become examples for that task type.

## Run locally
    npm install
    npm run dev          # http://localhost:3000/api/mcp?user=yourname

## Deploy to Vercel (from Claude Code on your Mac)
    npx vercel login
    npx vercel deploy --prod
    # In the Vercel dashboard: Storage → Create → Blob (private) → connect it to this
    # project, so BLOB_READ_WRITE_TOKEN is set. Then redeploy: npx vercel deploy --prod

## Connect to Claude
Claude → Customize → Connectors → Add custom connector →
URL: https://<your-project>.vercel.app/api/mcp?user=hagay
