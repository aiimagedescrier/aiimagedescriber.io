# Gemini Image Describer CLI

`Gemini Image Describer CLI` is a minimal extraction of the core backend logic from [ai imagede scriber](https://aiimagedescriber.io/). It keeps only the essential path:

1. Read a local image or remote image URL
2. Build the final prompt with an optional language instruction
3. Call Gemini `streamGenerateContent`
4. Print the generated image description

This version does not include the original site's auth, quota control, KV, database, object storage, or frontend UI. It is intended to be a clean standalone project for GitHub.

## Files

- `gemini-image-describer-cli.mjs`: single-file CLI with zero third-party dependencies

## Requirements

- Node.js 18+
- A valid Gemini API key

Use either of these environment variables:

- `GEMINI_API_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`

## Quick Start

```bash
export GEMINI_API_KEY="your_api_key_here"
node gemini-image-describer-cli.mjs --image ./demo.png
```

## Usage

```bash
node gemini-image-describer-cli.mjs --image <path-or-url> [options]
```

### Required

- `--image <path-or-url>`
  - A local image path, such as `./cat.png`
  - Or a remote image URL, such as `https://example.com/cat.jpg`
  - You can repeat it, for example: `--image a.png --image b.png`

### Optional

- `--prompt <text>`: custom prompt
- `--language <name>`: output language, such as `English`, `中文`, or `日本語`
- `--model <name>`: Gemini model name, default is `gemini-2.5-flash-lite`
- `--temperature <number>`: sampling temperature, from `0` to `2`
- `--api-key <key>`: pass the API key directly and override environment variables
- `--stream`: print the Gemini response incrementally
- `--json`: print structured JSON output
- `--help`: show help

## Examples

Basic usage:

```bash
node gemini-image-describer-cli.mjs --image ./demo.png
```

With a custom prompt:

```bash
node gemini-image-describer-cli.mjs \
  --image ./demo.png \
  --prompt "Describe the product, visible text, and likely use case."
```

Chinese output:

```bash
node gemini-image-describer-cli.mjs \
  --image ./demo.png \
  --prompt "Please analyze the main subject, scene, text, and likely use case." \
  --language 中文
```

Streaming output:

```bash
node gemini-image-describer-cli.mjs \
  --image ./demo.png \
  --prompt "Describe this image in detail." \
  --stream
```

JSON output:

```bash
node gemini-image-describer-cli.mjs \
  --image ./demo.png \
  --prompt "Return a concise alt text and a detailed caption." \
  --json
```

Batch processing multiple images:

```bash
node gemini-image-describer-cli.mjs \
  --image ./a.png \
  --image ./b.png \
  --prompt "Describe each image with a short summary and key objects."
```

Remote image URL:

```bash
node gemini-image-describer-cli.mjs \
  --image "https://example.com/sample.jpg" \
  --prompt "Describe the scene, people, actions, and text."
```

## Behavior Notes

- If `--prompt` is omitted, the default prompt is `Please describe this image.`
- If only `--language` is provided, the CLI appends the language instruction to the default prompt
- This implementation supports only `gemini-*` models
- `--stream` uses Gemini's SSE streaming endpoint

## Security

- Do not commit real API keys to the repository
- Prefer environment variables or private local scripts for secret injection
- This project does not include any sensitive configuration from the original site

## Suggested GitHub Project Description

> A single-file Node.js CLI that sends an image plus prompt to the Gemini API and streams back image descriptions.
