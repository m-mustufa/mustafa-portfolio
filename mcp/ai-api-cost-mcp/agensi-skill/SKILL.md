---
name: ai-api-cost-mcp
description: Set up and use the ai-api-cost-mcp server when estimating or comparing OpenAI, Claude, and Gemini API costs, margin, or break-even for a SaaS feature. Use it to configure the local MCP server and calculate planning estimates.
---

# AI API Cost MCP

Use this skill to configure the local `ai-api-cost-mcp` stdio server in an MCP client. Agensi does not host this server. The client runs it locally through `npx`.

## What it does

The server has three read-only tools.

- `list_models`
  - Optional `provider`: `OpenAI`, `Anthropic`, or `Google`.
- `estimate_cost`
  - Optional `model`.
  - Optional `custom_rates` object with required numeric `input`, `cached`, and `output` values.
  - Optional workload fields: `use_case`, `users`, `requests_per_user`, `input_tokens`, `output_tokens`, `cached_input_pct`, `extra_cost_per_request`, `price_per_user`, `variable_cost_per_user`, and `fixed_monthly_cost`.
- `compare_models`
  - Optional `provider`: `OpenAI`, `Anthropic`, or `Google`.
  - Optional workload fields: `use_case`, `users`, `requests_per_user`, `input_tokens`, `output_tokens`, `cached_input_pct`, `extra_cost_per_request`, `price_per_user`, `variable_cost_per_user`, and `fixed_monthly_cost`.

## Requirements

Install Node.js 18.17 or newer. The server is installed and run locally through `npx`.

## Install

Add one of these templates to the MCP client configuration, then restart the client.

### Claude Desktop

In `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "ai-api-cost": {
      "command": "npx",
      "args": ["-y", "ai-api-cost-mcp"]
    }
  }
}
```

On Windows, if `npx` is not found:

```json
{
  "mcpServers": {
    "ai-api-cost": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "ai-api-cost-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add ai-api-cost -- npx -y ai-api-cost-mcp
```

### Cursor

In `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "ai-api-cost": {
      "command": "npx",
      "args": ["-y", "ai-api-cost-mcp"]
    }
  }
}
```

### Other MCP clients

Use this stdio `mcpServers` block:

```json
{
  "mcpServers": {
    "ai-api-cost": {
      "command": "npx",
      "args": ["-y", "ai-api-cost-mcp"]
    }
  }
}
```

## How to verify it works

Restart the MCP client after editing its configuration. Ask the agent to call `list_models`. A successful response lists the models and rates known by the server.

## How to use

- Call `list_models` to see available models and rates. Add `provider` to limit results to OpenAI, Anthropic, or Google.
- Call `estimate_cost` for one model or for your own `custom_rates`.
- Call `compare_models` to rank known models by monthly API cost for the same workload. Add `provider` to compare one provider.

Start a workload with one of these `use_case` presets: `chat`, `support`, `summarizer`, or `documents`. Override any of these fields when needed: `users`, `requests_per_user`, `input_tokens`, `output_tokens`, `cached_input_pct`, `extra_cost_per_request`, `price_per_user`, `variable_cost_per_user`, and `fixed_monthly_cost`.

Example prompts:

- "If 2,500 users each send 30 chat messages a month, what does Claude Sonnet 5.5 cost us?"
- "Compare every model for a support bot with 80 requests per user, priced at $49 a month."
- "At $1 input and $4 output per million tokens, what's our margin on the documents workload?"

## Rates and privacy

The package bundles rates verified against official OpenAI, Anthropic, and Google pricing pages. On start, it can fetch the public rates JSON at `https://aisaaswithmustafa.com/tools/ai-api-pricing.json` and use it if it is newer. Set `AI_API_COST_MCP_OFFLINE=1` to skip that request and use only bundled rates.

All tools are read-only. Nothing the user types is sent anywhere. Results are planning estimates, not billing guarantees.

## Troubleshooting

- If Windows cannot find `npx`, use the Claude Desktop `cmd /c npx` template above.
- If Node.js is older than 18.17, install Node.js 18.17 or newer.
- If the server must not fetch the public rates JSON, set `AI_API_COST_MCP_OFFLINE=1`.

## Links

- npm: https://www.npmjs.com/package/ai-api-cost-mcp
- GitHub: https://github.com/m-mustufa/ai-api-cost-mcp
- Web calculator: https://aisaaswithmustafa.com/tools/ai-api-cost-calculator.html
- License: MIT
