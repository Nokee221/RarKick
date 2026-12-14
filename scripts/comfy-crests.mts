/**
 * Generates crest candidates with ComfyUI (Z-Image Turbo) into the local asset
 * folder, outside the repo (docs/ARCHITECTURE.md § 9).
 *
 * Usage: npx tsx scripts/comfy-crests.mts <batch-name> <prompts.json>
 *   prompts.json: [{ "id": "vuk-stit", "prompt": "..." }, ...]
 * Output: D:\fq-assets\raw\crests\<batch-name>\<id>.png
 *
 * Fixed seed per id, so the same prompt gives the same image.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COMFY = process.env.COMFY_URL ?? "http://127.0.0.1:8188";
const OUT_ROOT = process.env.ASSETS_DIR ?? "D:/fq-assets/raw/crests";

const [batch, promptsFile] = process.argv.slice(2);
if (!batch || !promptsFile) {
  console.error("Usage: npx tsx scripts/comfy-crests.mts <batch-name> <prompts.json>");
  process.exit(1);
}
const items: Array<{ id: string; prompt: string; seed?: number }> = JSON.parse(readFileSync(promptsFile, "utf8"));
const outDir = join(OUT_ROOT, batch);
mkdirSync(outDir, { recursive: true });

function seedOf(id: string): number {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function workflow(prompt: string, seed: number) {
  return {
    "1": { class_type: "UNETLoader", inputs: { unet_name: "z_image_turbo_bf16.safetensors", weight_dtype: "default" } },
    "2": { class_type: "CLIPLoader", inputs: { clip_name: "qwen_3_4b.safetensors", type: "lumina2" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: "ae.safetensors" } },
    "4": { class_type: "ModelSamplingAuraFlow", inputs: { model: ["1", 0], shift: 3 } },
    "5": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: prompt } },
    "6": { class_type: "ConditioningZeroOut", inputs: { conditioning: ["5", 0] } },
    "7": { class_type: "EmptySD3LatentImage", inputs: { width: 1024, height: 1024, batch_size: 1 } },
    "8": {
      class_type: "KSampler",
      inputs: {
        model: ["4", 0], positive: ["5", 0], negative: ["6", 0], latent_image: ["7", 0],
        seed, steps: 8, cfg: 1, sampler_name: "res_multistep", scheduler: "simple", denoise: 1,
      },
    },
    "9": { class_type: "VAEDecode", inputs: { samples: ["8", 0], vae: ["3", 0] } },
    "10": { class_type: "SaveImage", inputs: { images: ["9", 0], filename_prefix: `fq_crest_${batch}` } },
  };
}

async function run(prompt: string, seed: number): Promise<Buffer> {
  const res = await fetch(`${COMFY}/prompt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: workflow(prompt, seed) }) });
  if (!res.ok) throw new Error(`ComfyUI ${res.status}: ${await res.text()}`);
  const { prompt_id } = (await res.json()) as { prompt_id: string };
  for (;;) {
    await new Promise((r) => setTimeout(r, 1000));
    const h = (await (await fetch(`${COMFY}/history/${prompt_id}`)).json()) as Record<string, { status?: { status_str?: string; messages?: unknown }; outputs?: Record<string, { images?: Array<{ filename: string; subfolder: string; type: string }> }> }>;
    const entry = h[prompt_id];
    if (!entry) continue;
    if (entry.status?.status_str === "error") throw new Error(JSON.stringify(entry.status.messages).slice(0, 500));
    const img = entry.outputs?.["10"]?.images?.[0];
    if (!img) continue;
    const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder, type: img.type });
    return Buffer.from(await (await fetch(`${COMFY}/view?${q}`)).arrayBuffer());
  }
}

for (const item of items) {
  const started = Date.now();
  const png = await run(item.prompt, item.seed ?? seedOf(item.id));
  writeFileSync(join(outDir, `${item.id}.png`), png);
  console.log(`${item.id}.png  ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
