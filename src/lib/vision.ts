import 'server-only';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { InferenceSession, Tensor } from 'onnxruntime-common';
import sharp from 'sharp';
import model from '../../models/vision.json';

/**
 * بصمة الصورة (embedding) داخل خادم الموقع نفسه: بلا خدمة خارجية ولا مفاتيح ولا تكلفة لكل بحث.
 * النموذج يُنزَّل وقت البناء (scripts/fetch-vision-model.mjs) ويُتحقق من بصمته SHA-256.
 * تنبيه: أي تغيير في النموذج أو المعالجة هنا يستلزم تغيير الاسم في models/vision.json وفي إعداد image_search بقاعدة البيانات
 * حتى تُعاد فهرسة الصور؛ البصمات من معالجتين مختلفتين لا تُقارن.
 */
export const VISION_MODEL = model.name;
export class VisionUnavailable extends Error {}

const { size: SIZE, mean: MEAN, std: STD } = model;
type Engine = { session: InferenceSession; tensor: (x: Float32Array) => Tensor };
let engine: Promise<Engine> | null = null;

async function start(): Promise<Engine> {
  const buf = await readFile(path.join(process.cwd(), 'models', model.file));
  if (createHash('sha256').update(buf).digest('hex') !== model.sha256) throw new Error('model checksum mismatch');
  const shape = [1, 3, SIZE, SIZE];
  try {
    const ort = await import('onnxruntime-node');
    const session = await ort.InferenceSession.create(buf);
    return { session, tensor: (x) => new ort.Tensor('float32', x, shape) };
  } catch (e) {
    // المحرك الأصلي لا يعمل على هذه البيئة: ننتقل إلى WASM (النتيجة نفسها عمليًا لكنه أبطأ نحو 5 مرات)
    console.warn('[vision] native runtime unavailable, using WASM:', (e as Error).message);
    const ort = await import('onnxruntime-web');
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
    return { session, tensor: (x) => new ort.Tensor('float32', x, shape) };
  }
}

function getEngine() {
  engine ??= start().catch((e) => { engine = null; throw new VisionUnavailable(`vision model: ${(e as Error).message}`); });
  return engine;
}

/** center: نسبة وسط الصورة المستخدمة (بلا قيمة = الصورة كاملة). يعيد بصمة موحّدة الطول (norm = 1). يرمي خطأ عاديًا إن كانت الصورة غير صالحة، و VisionUnavailable إن تعذّر تشغيل النموذج */
export async function embedImage(input: Buffer, center?: number): Promise<number[]> {
  let img = sharp(input, { limitInputPixels: 50_000_000, failOn: 'error' }).rotate(); // يحترم اتجاه الكاميرا
  if (center) {
    const { data, info } = await img.toBuffer({ resolveWithObject: true });
    const w = Math.max(1, Math.round(info.width * center)); const h = Math.max(1, Math.round(info.height * center));
    img = sharp(data).extract({ left: (info.width - w) >> 1, top: (info.height - h) >> 1, width: w, height: h });
  }
  const rgb = await img
    .flatten({ background: '#ffffff' }).toColourspace('srgb').removeAlpha()
    .resize(SIZE, SIZE, { fit: 'fill', kernel: 'cubic' })
    .raw().toBuffer();
  if (rgb.length !== SIZE * SIZE * 3) throw new Error('unexpected pixel layout');

  const n = SIZE * SIZE;
  const x = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgb[i * 3 + c] / 255 - MEAN[c]) / STD[c];

  const { session, tensor } = await getEngine();
  let out: Float32Array;
  try {
    const r = await session.run({ [session.inputNames[0]]: tensor(x) }, [model.output]);
    out = r[model.output].data as Float32Array;
  } catch (e) { throw new VisionUnavailable(`inference: ${(e as Error).message}`); }

  const v = out.subarray(0, model.dim);
  let norm = 0;
  for (const a of v) norm += a * a;
  norm = Math.sqrt(norm);
  if (v.length !== model.dim || !(norm > 0)) throw new VisionUnavailable('bad embedding');
  return Array.from(v, (a) => Number((a / norm).toFixed(6)));
}
