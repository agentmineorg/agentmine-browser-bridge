/**
 * Local, zero-telemetry "Contra-Ruido con Matiz" (Nuance Analyzer) engine.
 * Helps humans & agents turn polarizing/half-true social media posts into:
 *  1) Validated truth (empathy first)
 *  2) Missing context / oversimplification signals
 *  3) Calm, respectful reply draft (NEVER auto-posted)
 *  4) 35-second short-form video script ready for AgentMine Shorts
 */

const ABSOLUTISM_PATTERNS = [
  { re: /\b(todos|todas|nadie|ninguno|ninguna|siempre|nunca|jam[aá]s|100%)\b/gi, label: 'Generalización absoluta' },
  { re: /\b(estafa|mentira total|basura|imposible|muerte de|el fin de|arruin[oó]|destruye)\b/gi, label: 'Lenguaje polarizante / extremo' },
  { re: /\b(el [uú]nico|la [uú]nica forma|no sirve para nada|jam[aá]s va a)\b/gi, label: 'Falsa dicotomía (blanco o negro)' },
  { re: /\b(everyone|nobody|always|never|scam|dead|destroyed|worthless|impossible)\b/gi, label: 'Absolute / polarizing framing' },
];

const TOPIC_RULES = [
  {
    id: 'work_and_economy',
    re: /\b(trabaj|empleo|jefe|salario|sueldo|emprend|sistema|productiv|burnout|cansad|sobreviv|work|job|hustle)\b/i,
    whatsTrue: 'Hay un agotamiento muy real con modelos laborales que exigen producir sin descanso y dejan poco margen para vivir con dignidad.',
    whatsMissing: 'El problema rara vez es "trabajar vs. no trabajar", sino la diferencia entre trabajo mecánico desgastante y trabajo con propósito, autonomía y retorno justo. Reducirlo a un extremo paraliza a quien hoy necesita soluciones concretas.',
    verifyHint: 'Contrastar con casos reales de reducción de fricción (herramientas, oficios locales o modelos mixtos) en lugar de generalizar a todo el mundo.',
  },
  {
    id: 'ai_and_robotics',
    re: /\b(ia|inteligencia artificial|robot|automatiz|agente|rwa|futuro|reemplaz|ai|llm|model)\b/i,
    whatsTrue: 'La automatización y la IA sí están transformando trabajos reales a una velocidad histórica y generan incertidumbre legítima.',
    whatsMissing: 'Mirar solo el miedo (o solo el hype) oculta el efecto más práctico: cuando el costo técnico cae 10x, equipos pequeños y personas comunes pueden acceder a servicios y capacidades que antes eran exclusivas de grandes corporaciones.',
    verifyHint: 'Revisar ejemplos verificables de costo real ($/hora o $/unidad) y casos concretos donde la herramienta amplifica criterio humano en vez de reemplazarlo a ciegas.',
  },
  {
    id: 'government_and_civic',
    re: /\b(gobierno|estado|pol[ií]tic|impuesto|corrup|alcald|contrato|p[uú]blic|refugio|albergue|secop)\b/i,
    whatsTrue: 'La desconfianza ciudadana frente a la opacidad y mala ejecución del gasto público tiene base real en demasiados casos documentados.',
    whatsMissing: 'Quedarse solo en la indignación no cambia la eficiencia del capital. Hoy existen datos abiertos oficiales (como SECOP II) y sistemas paralelos de transparencia que permiten auditar hechos concretos sin caer en peleas partidistas.',
    verifyHint: 'Verificar el contrato oficial, monto exacto, modalidad y fechas en fuentes públicas abiertas antes de concluir.',
  },
];

export function extractReadableTextFromSnapshot(snapshot = {}) {
  const nodes = snapshot?.data?.nodes || snapshot?.nodes || [];
  const pieces = [];
  const seen = new Set();
  for (const n of nodes) {
    const txt = String(n?.name || n?.value || '').trim();
    if (!txt || txt.length < 12) continue;
    if (txt === '[REDACTED_SECRET_FIELD]') continue;
    const key = txt.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    pieces.push(txt);
    if (pieces.join(' ').length > 1400) break;
  }
  return pieces.join('\n').slice(0, 1500);
}

export function analyzePostNuance({ text = '', title = '', url = '', tone = 'empathetic' } = {}) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  const cleanTitle = String(title || '').trim().slice(0, 240);
  const combined = `${cleanTitle} ${cleanText}`.trim();

  const absolutisms = [];
  for (const rule of ABSOLUTISM_PATTERNS) {
    const matches = combined.match(rule.re);
    if (matches && matches.length) {
      absolutisms.push({
        label: rule.label,
        matches: [...new Set(matches.map((m) => m.toLowerCase()))].slice(0, 4),
      });
    }
  }

  const matchedTopic = TOPIC_RULES.find((t) => t.re.test(combined)) || {
    id: 'general',
    whatsTrue: 'El planteamiento toca una frustración o experiencia real que explica por qué tanta gente reacciona al tema.',
    whatsMissing: 'Como ocurre en muchos hilos virales, comprime una realidad con varias capas en una sola frase absoluta, dejando fuera los casos intermedios y la evidencia práctica.',
    verifyHint: 'Preguntar por la fuente primaria, el tamaño real de la muestra y qué solución práctica funciona en el día a día.',
  };

  const snippet = cleanText.length > 150 ? `${cleanText.slice(0, 147)}…` : cleanText || cleanTitle || '(contenido de la pestaña)';

  const empatheticReply =
    tone === 'direct'
      ? `Hay una parte muy cierta aquí: ${matchedTopic.whatsTrue} Lo que suele faltar en esta discusión es el otro lado: ${matchedTopic.whatsMissing}`
      : `Entiendo totalmente el punto — ${matchedTopic.whatsTrue.charAt(0).toLowerCase()}${matchedTopic.whatsTrue.slice(1)} Solo sumaría un matiz que a veces se nos pasa: ${matchedTopic.whatsMissing.charAt(0).toLowerCase()}${matchedTopic.whatsMissing.slice(1)}`;

  const shortVideoScript35s = {
    duration_sec: 35,
    hook_0_5s: `Vi una publicación que mucha gente comparte con razón… pero le falta la mitad de la historia.`,
    validate_truth_5_15s: `La parte que sí es cierta: ${matchedTopic.whatsTrue}`,
    add_nuance_15_28s: `La parte que casi nadie cuenta: ${matchedTopic.whatsMissing}`,
    closing_28_35s: `Menos extremos y más datos reales: ${matchedTopic.verifyHint}`,
    source_excerpt: snippet,
  };

  return {
    trust: 'untrusted_web_content',
    never_auto_posted: true,
    topic: matchedTopic.id,
    source: { title: cleanTitle, url: String(url || '').trim() },
    excerpt: snippet,
    polarization_signals: absolutisms,
    whats_true: matchedTopic.whatsTrue,
    whats_missing: matchedTopic.whatsMissing,
    verify_hint: matchedTopic.verifyHint,
    empathetic_reply: empatheticReply,
    short_video_script_35s: shortVideoScript35s,
  };
}
