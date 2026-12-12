// Lightweight browser-side read-only nuance analyzer (100% local, zero external calls)

const ABSOLUTISM_RE = /\b(todos|todas|nadie|siempre|nunca|jam[aá]s|estafa|imposible|basura|100%|everyone|nobody|always|never|scam|impossible|trash)\b/gi;

const TOPICS = [
  {
    id: 'work_and_economy',
    re: /\b(trabaj|empleo|jefe|salario|sueldo|sistema|productiv|cansad|sobreviv|work|job|salary|boss|burnout)\b/i,
    whatsTrue: 'There is genuine burnout with systems that demand non-stop output and leave little margin to live well.',
    whatsMissing: 'It is not "work vs. no work": the real lever is removing repetitive mechanical grind and opening access to tools that restore autonomy and real value.',
    verifyHint: 'Check concrete examples where better tooling or clear agreements reduced workload without relying on extremes.',
  },
  {
    id: 'ai_and_robotics',
    re: /\b(ia|inteligencia artificial|robot|automatiz|agente|rwa|reemplaz|ai|llm|automation)\b/i,
    whatsTrue: 'AI and robotics are reshaping real jobs quickly, and uncertainty around that transition is completely valid.',
    whatsMissing: 'Alongside concentration risks, cutting the cost of technical services by 10x also makes capabilities accessible that previously only large organizations could afford.',
    verifyHint: 'Compare real costs and verifiable outcomes before buying into either panic or hype.',
  },
  {
    id: 'government_and_civic',
    re: /\b(gobierno|estado|pol[ií]tic|impuesto|corrup|alcald|contrato|p[uú]blic|refugio|albergue|secop|government|tax|contract|public)\b/i,
    whatsTrue: 'Frustration over opaque public spending and weak accountability is legitimate.',
    whatsMissing: 'More effective than arguing in comment threads is auditing official open datasets and building transparent alternatives with verifiable metrics.',
    verifyHint: 'Verify the official contract record, exact amount, procurement method, and delivery status in public sources.',
  },
];

export function analyzeLocalPostNuance({ text = '', title = '', url = '' } = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1800);
  const combined = `${title || ''} ${clean}`;
  const matches = [...new Set((combined.match(ABSOLUTISM_RE) || []).map((m) => m.toLowerCase()))].slice(0, 5);
  const topic = TOPICS.find((t) => t.re.test(combined)) || {
    id: 'general',
    whatsTrue: 'The post captures a real frustration or lived experience that resonates with many people.',
    whatsMissing: 'Compressing a multi-layered issue into a single sweeping claim leaves out nuance, middle-ground data, and practical solutions.',
    verifyHint: 'Look for the primary source and concrete examples before drawing absolute conclusions.',
  };

  const reply = `I completely understand this point — ${topic.whatsTrue.charAt(0).toLowerCase()}${topic.whatsTrue.slice(1)} One nuance worth adding: ${topic.whatsMissing.charAt(0).toLowerCase()}${topic.whatsMissing.slice(1)}`;
  const script35s = `[0-5s Hook] I saw this post getting widely shared for good reason, though it leaves out the other half.\n[5-15s Truth] ${topic.whatsTrue}\n[15-28s Nuance] ${topic.whatsMissing}\n[28-35s Takeaway] ${topic.verifyHint}`;

  return {
    topic: topic.id,
    url,
    absolutisms: matches,
    whatsTrue: topic.whatsTrue,
    whatsMissing: topic.whatsMissing,
    reply,
    script35s,
  };
}
