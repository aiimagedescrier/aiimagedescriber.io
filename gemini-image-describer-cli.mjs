#!/usr/bin/env node

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_MODEL = 'gemini-2.5-flash-lite';
const DEFAULT_FALLBACK_PROMPT = 'Please describe this image.';

const LANGUAGE_INSTRUCTION_MAP = {
  English: 'Respond in English.',
  中文: '请用中文回答。',
  Deutsch: 'Bitte antworte auf Deutsch.',
  Español: 'Por favor responde en español.',
  Français: 'Veuillez répondre en français.',
  日本語: '日本語で回答してください。',
  한국어: '한국어로 답변해주세요.',
  Nederlands: 'Antwoord alstublieft in het Nederlands.',
  Português: 'Por favor responda em português.',
  Русский: 'Пожалуйста, ответь по-русски.',
  Türkçe: 'Lütfen Türkçe yanıt verin.',
  Suomi: 'Vastaa suomeksi, kiitos.',
  Italiano: 'Per favore rispondi in italiano.',
  Indonesia: 'Mohon jawab dalam bahasa Indonesia.',
};

const MIME_TYPE_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
};

function printHelp() {
  console.log(`Gemini Image Describer CLI

Usage:
  node gemini-image-describer-cli.mjs --image ./image.png [options]

Required:
  --image <path-or-url>       Local image path or remote image URL.
                              Repeat this flag to send multiple images.

Optional:
  --prompt <text>             Prompt to send with the image.
  --language <name>           Output language, e.g. English, 中文, 日本語.
  --model <name>              Gemini model. Default: ${DEFAULT_MODEL}
  --temperature <number>      Gemini temperature, 0 to 2.
  --api-key <key>             Overrides GEMINI_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY.
  --stream                    Print text incrementally while Gemini responds.
  --json                      Print structured JSON output.
  --help                      Show this help message.

Environment:
  GEMINI_API_KEY
  GOOGLE_GENERATIVE_AI_API_KEY
`);
}

function fail(message, exitCode = 1) {
  console.error(`Error: ${message}`);
  process.exit(exitCode);
}

function isUrl(value) {
  return /^https?:\/\//i.test(value);
}

function getMimeTypeFromPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPE_BY_EXT[ext] || 'application/octet-stream';
}

function buildLanguageInstruction(language) {
  const normalized = language.trim();
  return (
    LANGUAGE_INSTRUCTION_MAP[normalized] ||
    `Please respond in ${normalized}.`
  );
}

function buildPrompt(prompt, language) {
  const trimmedPrompt = prompt?.trim();
  const trimmedLanguage = language?.trim();

  if (trimmedPrompt) {
    return trimmedLanguage
      ? `${trimmedPrompt}\n\n${buildLanguageInstruction(trimmedLanguage)}`
      : trimmedPrompt;
  }

  if (trimmedLanguage) {
    return `${DEFAULT_FALLBACK_PROMPT}\n\n${buildLanguageInstruction(trimmedLanguage)}`;
  }

  return DEFAULT_FALLBACK_PROMPT;
}

function parseArgs(argv) {
  const options = {
    images: [],
    stream: false,
    json: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case '--image':
        if (index + 1 >= argv.length) {
          fail('--image requires a value');
        }
        options.images.push(argv[index + 1]);
        index += 1;
        break;
      case '--prompt':
        if (index + 1 >= argv.length) {
          fail('--prompt requires a value');
        }
        options.prompt = argv[index + 1];
        index += 1;
        break;
      case '--language':
        if (index + 1 >= argv.length) {
          fail('--language requires a value');
        }
        options.language = argv[index + 1];
        index += 1;
        break;
      case '--model':
        if (index + 1 >= argv.length) {
          fail('--model requires a value');
        }
        options.model = argv[index + 1];
        index += 1;
        break;
      case '--temperature':
        if (index + 1 >= argv.length) {
          fail('--temperature requires a value');
        }
        options.temperature = argv[index + 1];
        index += 1;
        break;
      case '--api-key':
        if (index + 1 >= argv.length) {
          fail('--api-key requires a value');
        }
        options.apiKey = argv[index + 1];
        index += 1;
        break;
      case '--stream':
        options.stream = true;
        break;
      case '--json':
        options.json = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        fail(`unknown argument: ${arg}`);
    }
  }

  return options;
}

async function loadImagePart(imageSource) {
  if (isUrl(imageSource)) {
    const response = await fetch(imageSource);
    if (!response.ok) {
      throw new Error(
        `failed to fetch image URL ${imageSource} (${response.status})`
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const mimeType =
      response.headers.get('content-type') || 'application/octet-stream';

    if (!mimeType.startsWith('image/')) {
      throw new Error(`remote resource is not an image: ${imageSource}`);
    }

    return {
      source: imageSource,
      mimeType,
      data: Buffer.from(arrayBuffer).toString('base64'),
    };
  }

  const buffer = await readFile(imageSource);
  const mimeType = getMimeTypeFromPath(imageSource);

  if (!mimeType.startsWith('image/')) {
    throw new Error(`unsupported local image type: ${imageSource}`);
  }

  return {
    source: path.resolve(imageSource),
    mimeType,
    data: buffer.toString('base64'),
  };
}

async function streamGeminiDescription({
  imageParts,
  prompt,
  model,
  temperature,
  apiKey,
  onChunk,
}) {
  const requestBody = {
    contents: [
      {
        role: 'user',
        parts: [
          ...imageParts.map((imagePart) => ({
            inline_data: {
              mime_type: imagePart.mimeType,
              data: imagePart.data,
            },
          })),
          {
            text: prompt,
          },
        ],
      },
    ],
    ...(temperature !== undefined
      ? { generationConfig: { temperature } }
      : {}),
  };

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${encodeURIComponent(apiKey)}&alt=sse`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Gemini request failed (${response.status}): ${errorText || 'Unknown error'}`
    );
  }

  if (!response.body) {
    throw new Error('Gemini response stream is missing');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let description = '';
  let dataLines = [];

  const flushEvent = () => {
    if (dataLines.length === 0) {
      return;
    }

    const data = dataLines.join('\n').trim();
    dataLines = [];

    if (!data || data === '[DONE]') {
      return;
    }

    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }

    const text =
      payload?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text)
        .filter(Boolean)
        .join('') || '';

    if (!text) {
      return;
    }

    description += text;
    onChunk(text);
  };

  const consumeLines = (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.replace(/\r$/, '');
      if (line === '') {
        flushEvent();
        continue;
      }

      if (line.startsWith('data:')) {
        dataLines.push(line.replace(/^data:\s?/, ''));
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }

    consumeLines(decoder.decode(value, { stream: true }));
  }

  consumeLines(decoder.decode());
  if (buffer.trim()) {
    const line = buffer.replace(/\r$/, '');
    if (line.startsWith('data:')) {
      dataLines.push(line.replace(/^data:\s?/, ''));
    }
  }

  flushEvent();

  const trimmed = description.trim();
  if (!trimmed) {
    throw new Error('Empty response from model');
  }

  return trimmed;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    printHelp();
    return;
  }

  if (options.images.length === 0) {
    printHelp();
    fail('at least one --image is required');
  }

  const apiKey =
    options.apiKey ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  if (!apiKey) {
    fail(
      'missing Gemini API key. Set GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY.'
    );
  }

  const model = options.model || DEFAULT_MODEL;
  if (!model.startsWith('gemini-')) {
    fail('this CLI only supports Gemini models');
  }

  let temperature;
  if (options.temperature !== undefined) {
    temperature = Number(options.temperature);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
      fail('--temperature must be a number between 0 and 2');
    }
  }

  const prompt = buildPrompt(options.prompt, options.language);
  const results = [];
  const shouldStreamText = options.stream && !options.json;

  for (let index = 0; index < options.images.length; index += 1) {
    const imageSource = options.images[index];
    const imagePart = await loadImagePart(imageSource);
    const showTitle = shouldStreamText && options.images.length > 1;

    if (showTitle) {
      process.stdout.write(`\n[${index + 1}/${options.images.length}] ${imagePart.source}\n`);
    }

    let printedChunk = false;
    const text = await streamGeminiDescription({
      imageParts: [imagePart],
      prompt,
      model,
      temperature,
      apiKey,
      onChunk: (chunk) => {
        if (!shouldStreamText) {
          return;
        }
        printedChunk = true;
        process.stdout.write(chunk);
      },
    });

    if (shouldStreamText && printedChunk) {
      process.stdout.write('\n');
    }

    results.push({
      image: imagePart.source,
      model,
      prompt,
      text,
    });
  }

  if (options.json) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  if (shouldStreamText) {
    return;
  }

  if (results.length === 1) {
    console.log(results[0].text);
    return;
  }

  for (const result of results) {
    console.log(`Image: ${result.image}`);
    console.log(result.text);
    console.log('');
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
