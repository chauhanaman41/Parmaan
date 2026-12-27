// Language layer — Token Factory (sarvam-105b) in real mode, deterministic
// templates in mock ("rules") mode. Tasks: narrative, director_pick,
// notice_explain, summarize, translate. Prose answers carry claim citations;
// selection answers return JSON.
import { SARVAM_BASE_URL, SARVAM_API_KEY, SARVAM_LLM_MODEL, providerMode } from '../config.mjs';
import { safeJsonParse, inr, sleep } from '../util.mjs';

export const kind = providerMode() === 'sarvam' ? 'sarvam-105b' : 'rules';

// Mock reasoning budgets 1,500 input + 400 output tokens per task (BUSINESS_CASE §2).
const ESTIMATED_IN = 1500;
const ESTIMATED_OUT = 400;

function ledgerAdd(ledger, input, output, estimated) {
  if (!ledger) return;
  ledger.tasks += 1;
  ledger.input_tokens += input;
  ledger.output_tokens += output;
  if (estimated) ledger.estimated = true;
}

function fmt(value) {
  if (typeof value === 'number') return inr(value);
  return String(value ?? '');
}

function groupBy(list, key) {
  const map = new Map();
  for (const item of list) {
    const k = item[key];
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

function claimsOf(evidence) {
  return evidence.map((e) => ({ text: `${e.field_path}: ${fmt(e.value)}`, evidence_ids: [e.id] }));
}

function mockNarrative(evidence, ctx = {}) {
  const hi = ctx.language === 'hi-IN';
  const byDoc = groupBy(evidence, 'doc_id');
  const sentences = [];
  for (const evs of byDoc.values()) {
    const label = hi ? 'दस्तावेज़' : 'document';
    sentences.push(`${label} ${sentences.length + 1}: ` + evs.slice(0, 4).map((e) => `${e.field_path}=${fmt(e.value)}`).join(', '));
  }
  const intro = hi ? 'दस्तावेज़ सारांश: ' : 'Document highlights: ';
  return { text: intro + sentences.join('; ') + '.', json: { claims: claimsOf(evidence) } };
}

function mockNotice(evidence, ctx = {}) {
  const fields = {};
  for (const e of evidence) fields[e.field_path] = e;
  const amount = fmt(fields.amount_demanded?.value);
  const deadline = fmt(fields.deadline?.value);
  const text = `आपको एक विधिक नोटिस प्राप्त हुआ है जिसमें ₹${amount} की बकाया राशि का भुगतान मांगा गया है। नोटिस की अंतिम तिथि ${deadline} है।`;
  return { text, json: { claims: claimsOf(evidence) } };
}

function mockSummary(evidence, ctx = {}) {
  const fields = {};
  for (const e of evidence) fields[e.field_path] = e;
  const text = `Case ${fmt(fields.case_number?.value)} before ${fmt(fields.court?.value)}. Status: ${fmt(fields.status?.value)}. Next hearing: ${fmt(fields.next_hearing_date?.value)}.`;
  return { text, json: { claims: claimsOf(evidence) } };
}

function mockTranslate(evidence, ctx = {}) {
  const prefix = ctx.target_language === 'hi-IN' ? '(अनुवाद) ' : '(translated) ';
  return { text: prefix + (ctx.text || ''), json: { claims: [] } };
}

function mockPick(ctx = {}) {
  return { json: { type_ids: ctx.suggested || [] } };
}

export async function reasonMock(task, evidence = [], ctx = {}) {
  switch (task) {
    case 'narrative': return mockNarrative(evidence, ctx);
    case 'notice_explain': return mockNotice(evidence, ctx);
    case 'summarize': return mockSummary(evidence, ctx);
    case 'translate': return mockTranslate(evidence, ctx);
    case 'director_pick': return mockPick(ctx);
    default: return { text: '', json: { claims: [] } };
  }
}

async function chat(messages, { json = false } = {}) {
  const body = { model: SARVAM_LLM_MODEL, messages, max_tokens: json ? 256 : 1024 };
  if (json) body.response_format = { type: 'json_object' };
  let res;
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(`${SARVAM_BASE_URL}/v2/chat/completions`, {
      method: 'POST',
      headers: { 'api-subscription-key': SARVAM_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (attempt === 2 || (res.status !== 429 && res.status < 500)) break;
    await res.body?.cancel();
    await sleep(res.status === 429 ? (Number(res.headers.get('retry-after')) || 1) * 1000 : 1000 * 2 ** attempt);
  }
  if (res.status === 429) throw Object.assign(new Error('rate limited'), { code: 'RATE_LIMITED', status: 429 });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('unauthorized (bad api-subscription-key)'), { code: 'UNAUTHORIZED' });
  if (res.status === 402) throw Object.assign(new Error('insufficient_quota_error'), { code: 'INSUFFICIENT_CREDITS' });
  if (!res.ok) throw Object.assign(new Error(`llm ${res.status}`), { code: 'PROVIDER_ERROR', status: res.status });
  const data = await res.json();
  const usage = data.usage || {};
  return {
    content: data.choices?.[0]?.message?.content ?? '',
    input: Number.isFinite(usage.prompt_tokens) ? usage.prompt_tokens : null,
    output: Number.isFinite(usage.completion_tokens) ? usage.completion_tokens : null,
  };
}

function systemPrompt(ctx) {
  return `You are Pramaan, a document-intelligence assistant for regulated banking, insurance and legal work in India.
Answer in ${ctx.language === 'hi-IN' ? 'Hindi (Devanagari)' : 'English'}.
Never invent facts. Cite evidence ids for every claim. Only return facts present in the provided evidence.`;
}

export async function reasonSarvam(task, evidence = [], ctx = {}) {
  if (task === 'director_pick') {
    const hints = (ctx.typeHints || []).map((h) => `${h.id}. ${h.name} — ${h.when}`).join('\n');
    const { content, input, output } = await chat([
      { role: 'system', content: 'You choose answer types. Return only JSON.' },
      { role: 'user', content: `Question: ${ctx.question}\nAnswer types:\n${hints}\nReturn {"type_ids":[integer ids]}` },
    ], { json: true });
    ledgerAdd(ctx.ledger, input ?? ESTIMATED_IN, output ?? ESTIMATED_OUT, input == null || output == null);
    const parsed = safeJsonParse(content, {});
    return { json: { type_ids: Array.isArray(parsed.type_ids) ? parsed.type_ids : [] } };
  }
  const evLines = evidence.map((e) => `${e.id} ${e.field_path}=${fmt(e.value)}`).join('\n');
  const parseNote = ctx.parse_text ? `\nFull document text (parsed):\n${ctx.parse_text}` : '';
  const { content, input, output } = await chat([
    { role: 'system', content: systemPrompt({ language: ctx.target_language || ctx.language }) },
    { role: 'user', content: `${task}\n${ctx.question || ''}\nLanguage: ${ctx.target_language || ctx.language || 'en-IN'}\nEvidence:\n${evLines}${parseNote}` },
  ]);
  ledgerAdd(ctx.ledger, input ?? ESTIMATED_IN, output ?? ESTIMATED_OUT, input == null || output == null);
  return { text: content, json: { claims: [] } };
}

export async function reason(task, evidence = [], ctx = {}) {
  if (ctx.ledger?.localRevision) return reasonMock(task, evidence, ctx);
  if (ctx.forceMock || kind === 'rules') {
    const res = reasonMock(task, evidence, ctx);
    ledgerAdd(ctx.ledger, ESTIMATED_IN, ESTIMATED_OUT, true);
    return res;
  }
  return reasonSarvam(task, evidence, ctx);
}
