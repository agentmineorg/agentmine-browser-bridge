// Lightweight browser-side mirror of Contra-Ruido con Matiz (100% local, zero external calls)

const ABSOLUTISM_RE = /\b(todos|todas|nadie|siempre|nunca|jam[aá]s|estafa|imposible|basura|100%|everyone|nobody|always|never|scam)\b/gi;

const TOPICS = [
  {
    id: 'work_and_economy',
    re: /\b(trabaj|empleo|jefe|salario|sueldo|sistema|productiv|cansad|sobreviv|work|job)\b/i,
    whatsTrue: 'Hay un desgaste real con sistemas que exigen producir sin pausa y dejan poco margen para vivir bien.',
    whatsMissing: 'No es "trabajar vs. no trabajar": la clave está en quitar trabajo mecánico desgastante y abrir acceso a herramientas que devuelvan autonomía y valor real.',
    verifyHint: 'Revisar casos reales donde tecnología o acuerdos claros reducen carga sin depender de extremos.',
  },
  {
    id: 'ai_and_robotics',
    re: /\b(ia|inteligencia artificial|robot|automatiz|agente|rwa|reemplaz|ai|llm)\b/i,
    whatsTrue: 'La IA y la robótica están moviendo empleos reales muy rápido y la incertidumbre es completamente válida.',
    whatsMissing: 'Además del riesgo de concentración, bajar 10x el costo de servicios técnicos también puede hacer accesibles soluciones que hoy solo paga una minoría.',
    verifyHint: 'Comparar costos reales y casos verificables antes de comprar pánico o humo.',
  },
  {
    id: 'government_and_civic',
    re: /\b(gobierno|estado|pol[ií]tic|impuesto|corrup|alcald|contrato|p[uú]blic|refugio|albergue|secop)\b/i,
    whatsTrue: 'La frustración con la falta de transparencia en recursos públicos es legítima.',
    whatsMissing: 'Más efectivo que pelear en comentarios es auditar datos abiertos oficiales (como SECOP II) y construir alternativas transparentes con métricas verificables.',
    verifyHint: 'Revisar el contrato oficial, monto, modalidad y avance real en fuentes públicas.',
  },
];

export function analyzeLocalPostNuance({ text = '', title = '', url = '' } = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1800);
  const combined = `${title || ''} ${clean}`;
  const matches = [...new Set((combined.match(ABSOLUTISM_RE) || []).map((m) => m.toLowerCase()))].slice(0, 5);
  const topic = TOPICS.find((t) => t.re.test(combined)) || {
    id: 'general',
    whatsTrue: 'El post refleja una preocupación o vivencia real que conecta con mucha gente.',
    whatsMissing: 'Al comprimirlo en una frase tajante se pierden los matices, datos intermedios y soluciones prácticas.',
    verifyHint: 'Buscar la fuente primaria y ejemplos concretos antes de sacar conclusiones absolutas.',
  };

  const reply = `Entiendo totalmente el punto — ${topic.whatsTrue.charAt(0).toLowerCase()}${topic.whatsTrue.slice(1)} Solo sumaría un matiz: ${topic.whatsMissing.charAt(0).toLowerCase()}${topic.whatsMissing.slice(1)}`;
  const script35s = `[0-5s Gancho] Vi este post que muchos comparten con razón, pero le falta la otra mitad.\n[5-15s Verdad] ${topic.whatsTrue}\n[15-28s Matiz] ${topic.whatsMissing}\n[28-35s Cierre] ${topic.verifyHint}`;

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
