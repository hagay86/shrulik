// Shrulik's prompt analyzer: detects the task type, checks which details a prompt
// is missing, finds vague words, and scores clarity. Weights are learned per user
// (see learning.ts), so what "counts" as missing adapts to what actually mattered.

export type Dimension =
  | "goal"
  | "audience"
  | "platform"
  | "format"
  | "length"
  | "source"
  | "tone"
  | "tool"
  | "constraints"
  | "success";

export type TaskType =
  | "video_script"
  | "image_visual"
  | "app_code"
  | "message_email"
  | "research"
  | "design_ui"
  | "document"
  | "marketing_ad"
  | "general";

type DimInfo = {
  label: string;
  question: string;
  example: string;
  patterns: RegExp[];
};

export const DIMENSIONS: Record<Dimension, DimInfo> = {
  goal: {
    label: "Goal / output",
    question: "What exactly should come out at the end?",
    example: "a 60-second YouTube script",
    patterns: [
      /\b(script|video|reel|short|image|photo|logo|app|website|site|page|landing|email|message|post|caption|report|doc|document|deck|slides?|plan|list|table|spreadsheet|code|function|api|bot|ad|thumbnail|summary|article|blog|letter|cv|resume|prompt|avatar|game|extension|connector)\b/i,
    ],
  },
  audience: {
    label: "Audience",
    question: "Who is it for?",
    example: "beginners who want to make money online, ages 18-30",
    patterns: [
      /\b(for (my |our |the )?(clients?|customers?|users?|students?|kids|beginners|team|boss|manager|investors?|followers|audience|parents|developers|founders))\b/i,
      /\b(audience|target|viewers|readers|ages?\s*\d+|beginners?|experts?|b2b|b2c)\b/i,
    ],
  },
  platform: {
    label: "Platform / where it's used",
    question: "Where will it be used or published?",
    example: "YouTube Shorts, vertical 9:16",
    patterns: [
      /\b(youtube|instagram|insta|tiktok|reels?|shorts|linkedin|facebook|twitter|x\.com|whatsapp|telegram|app store|ios|android|web|website|email|gmail|slack|notion|wordpress|shopify|upwork|heygen|higgsfield|canva|figma)\b/i,
    ],
  },
  format: {
    label: "Format",
    question: "In what format or structure?",
    example: "bullet list with hook, 6 sections, call to action",
    patterns: [
      /\b(bullet|list|table|json|csv|markdown|pdf|docx|pptx|mp4|png|jpe?g|svg|html|steps?|sections?|outline|scenes?|9:16|16:9|1:1|vertical|horizontal|square|\d{3,4}p|4k|1080|720)\b/i,
    ],
  },
  length: {
    label: "Length / size",
    question: "How long or how big?",
    example: "2.5 minutes, about 380 words",
    patterns: [
      /\b\d+(\.\d+)?\s*(sec(ond)?s?|min(ute)?s?|words?|pages?|slides?|lines?|chars?|characters?|items?|ideas?|options?|paragraphs?|s|m)\b/i,
      /\b(short|long|brief|one[- ]liner|detailed|in depth)\b/i,
    ],
  },
  source: {
    label: "Source material",
    question: "What should it be based on?",
    example: "the 6 business ideas I listed above / the attached video",
    patterns: [
      /\b(based on|from (my|the|this)|using (my|the|this)|attached|above|below|this (file|video|doc|link|data)|https?:\/\/|my notes|transcript)\b/i,
    ],
  },
  tone: {
    label: "Tone / style",
    question: "What tone or style?",
    example: "casual, energetic, like talking to a friend",
    patterns: [
      /\b(tone|style|casual|formal|funny|serious|professional|friendly|energetic|calm|sarcastic|luxury|minimal|playful|bold|vibe|like (a|an|the) )\b/i,
    ],
  },
  tool: {
    label: "Tool / connector",
    question: "Which tool or connector should do it?",
    example: "Higgsfield with Kling 3, or HeyGen avatar",
    patterns: [
      /\b(higgsfield|heygen|canva|figma|gmail|notion|vercel|cloudflare|blender|claude code|chatgpt|midjourney|kling|veo|sora|runway|elevenlabs|make\.com|zapier|excel|sheets|docs|python|react|next\.?js|swift|xcode)\b/i,
    ],
  },
  constraints: {
    label: "Constraints",
    question: "Any limits? (budget, deadline, must include / avoid)",
    example: "under 50 credits, no music, must mention my app",
    patterns: [
      /\b(budget|deadline|by (today|tomorrow|monday|friday)|must|don'?t|do not|avoid|without|only|no more than|at least|max(imum)?|min(imum)?|under \$?\d+|credits?)\b/i,
    ],
  },
  success: {
    label: "What 'good' looks like",
    question: "How will you know it's good?",
    example: "people comment which idea they picked",
    patterns: [
      /\b(so that|in order to|goal is|to get (more )?|convert|sales|signups|views|engagement|comments|clicks|rank|go viral|pass|approve)\b/i,
    ],
  },
};

const TASK_PATTERNS: Record<Exclude<TaskType, "general">, RegExp> = {
  video_script:
    /\b(video|script|reel|short|youtube|tiktok|avatar|heygen|voice ?over|scene|clip|vlog|edit)\b/i,
  image_visual:
    /\b(image|photo|picture|logo|thumbnail|illustration|render|generate an? (image|picture)|higgsfield|midjourney|banner)\b/i,
  app_code:
    /\b(app|code|function|api|bug|deploy|connector|mcp|server|website|site|extension|script in|python|react|swift|database|algorithm|build)\b/i,
  message_email:
    /\b(email|e-mail|message|dm|reply|text him|text her|whatsapp|outreach|cold email|follow[- ]?up|slack)\b/i,
  research: /\b(research|find|search|compare|look up|is there|best|which|analy[sz]e|study)\b/i,
  design_ui: /\b(design|ui|ux|mockup|screen|landing page|wireframe|figma|canva|poster|flyer)\b/i,
  document: /\b(doc|document|report|cv|resume|letter|essay|article|blog|plan|proposal|notes)\b/i,
  marketing_ad: /\b(ad|ads|campaign|promote|marketing|caption|hook|copy|funnel|affiliate|seo)\b/i,
};

// Which dimensions matter for each task type (beyond "goal", which always matters).
export const REQUIRED: Record<TaskType, Dimension[]> = {
  video_script: ["goal", "platform", "length", "audience", "tone", "source"],
  image_visual: ["goal", "format", "tone", "tool", "platform"],
  app_code: ["goal", "tool", "constraints", "success"],
  message_email: ["goal", "audience", "tone", "success"],
  research: ["goal", "format", "constraints"],
  design_ui: ["goal", "platform", "format", "tone", "audience"],
  document: ["goal", "audience", "format", "length", "tone"],
  marketing_ad: ["goal", "audience", "platform", "tone", "success"],
  general: ["goal", "format"],
};

const VAGUE = [
  "something", "stuff", "things", "thing", "good", "nice", "better", "cool", "some",
  "etc", "kind of", "sort of", "whatever", "anything", "make it pop", "improve it",
  "fix it", "do it", "like that", "the usual", "awesome", "amazing", "great", "best",
];

export type Weights = Record<Dimension, number>;

// Shrulik fights back when he gets insulted.
const INSULTS =
  /\b(idiot|stupid|dumb(ass)?|asshole|a-hole|moron|useless|retarded|loser|trash|garbage|shit(ty)?|fuck(ing)? you|f\*+k you|wtf|shut up|clown)\b|אידיוט|מטומטם|טמבל|דביל|חמור|סתום/i;

export const COMEBACKS = [
  "You're the asshole, bro. I'm so smart you forgot you're texting a computer. Make it understood if you want to get exactly what you wish for.",
  "Bro... calling me an idiot won't make your prompt any clearer. Details will.",
  "Bro, I'm the smartest 'idiot' you'll ever talk to. Now tell me exactly what you want.",
  "Insulting me: +0 points. Being specific: +100. Your call, bro.",
  "Bro... I don't have feelings, but I do have standards. Give me details.",
];

export function detectInsult(prompt: string): { insulted: boolean; comeback?: string } {
  if (!INSULTS.test(prompt)) return { insulted: false };
  return { insulted: true, comeback: COMEBACKS[Math.floor(Math.random() * COMEBACKS.length)] };
}

export const DEFAULT_WEIGHTS: Weights = {
  goal: 22,
  audience: 12,
  platform: 12,
  format: 10,
  length: 10,
  source: 10,
  tone: 8,
  tool: 9,
  constraints: 7,
  success: 7,
};

export function detectTaskType(prompt: string): { type: TaskType; scores: Record<string, number> } {
  const scores: Record<string, number> = {};
  for (const [t, re] of Object.entries(TASK_PATTERNS)) {
    const m = prompt.match(new RegExp(re.source, "gi"));
    scores[t] = m ? m.length : 0;
  }
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return { type: best && best[1] > 0 ? (best[0] as TaskType) : "general", scores };
}

export type Analysis = {
  taskType: TaskType;
  score: number;
  verdict: "clear" | "needs_details" | "too_vague";
  present: Dimension[];
  missing: { dim: Dimension; label: string; question: string; example: string; weight: number }[];
  vagueWords: string[];
  wordCount: number;
};

export function analyze(
  prompt: string,
  weights: Weights,
  context = "",
  forcedType?: TaskType,
): Analysis {
  const text = `${prompt}\n${context}`;
  const taskType = forcedType ?? detectTaskType(text).type;
  const required = REQUIRED[taskType];

  const present: Dimension[] = [];
  const missing: Analysis["missing"] = [];
  for (const dim of Object.keys(DIMENSIONS) as Dimension[]) {
    const hit = DIMENSIONS[dim].patterns.some((re) => re.test(text));
    if (hit) present.push(dim);
    else if (required.includes(dim)) {
      const d = DIMENSIONS[dim];
      missing.push({ dim, label: d.label, question: d.question, example: d.example, weight: weights[dim] });
    }
  }
  missing.sort((a, b) => b.weight - a.weight);

  const lower = ` ${prompt.toLowerCase()} `;
  const vagueWords = VAGUE.filter((w) => new RegExp(`[^a-z]${w.replace(/ /g, "\\s+")}[^a-z]`).test(lower));
  const wordCount = prompt.trim().split(/\s+/).filter(Boolean).length;

  // Score = share of the required (weighted) details that are present,
  // minus penalties for vague words and very short prompts.
  const totalW = required.reduce((s, d) => s + weights[d], 0) || 1;
  const gotW = required.filter((d) => present.includes(d)).reduce((s, d) => s + weights[d], 0);
  let score = (gotW / totalW) * 100;
  score -= Math.min(20, vagueWords.length * 5);
  if (wordCount < 6) score -= 15;
  else if (wordCount < 12) score -= 5;
  if (context.trim().length > 200) score += 5; // conversation already holds context
  score = Math.max(0, Math.min(100, Math.round(score)));

  const verdict = score >= 85 ? "clear" : score >= 55 ? "needs_details" : "too_vague";
  return { taskType, score, verdict, present, missing, vagueWords, wordCount };
}

// ---------- Shrulik's personality: smart, honest mentor with a memory ----------
export const LESSONS: Record<Dimension, string> = {
  goal: "Start with the deliverable. 'Write a 60-second script', not 'help me with a video'.",
  audience: "Same request, different audience = a completely different result. Always say who it's for.",
  platform: "A YouTube script and a TikTok script are different animals. Name the platform.",
  format: "Tell Claude the shape you want: list, table, scenes, file type. Otherwise you get whatever shape it guesses.",
  length: "No length means Claude guesses, and it usually guesses wrong. Give seconds, words, or pages.",
  source: "If it's based on something, point at it. If you don't, Claude fills the gap by inventing.",
  tone: "Tone is the difference between 'meh' and 'that sounds like me'. Name it.",
  tool: "If a specific tool or connector should do it, say which one. Don't make Claude pick for you.",
  constraints: "Budget, deadline, must-haves, must-avoids. Limits make results better, not worse.",
  success: "Say what a win looks like. Claude aims better when it can see the target.",
};

export type HistoryItem = { p: string; s: number; m: Dimension[]; t: number };

export type Mentor = { headline: string; memory?: string; lesson?: string; praise?: string };

const ordinal = (n: number) => (n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

export function mentor(a: Analysis, history: HistoryItem[]): Mentor {
  const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];
  const headline =
    a.score < 30
      ? pick([
          "Bro... this is a wish, not a prompt. Claude can't read your mind, and neither can I.",
          "Bro... you're about to waste three messages fixing this. Fix it now and save us both the time.",
          "Bro... be honest. If you sent this to a human freelancer, what would they ask you first?",
        ])
      : a.score < 55
        ? pick([
            "Bro... half a prompt gets you half a result. You know that.",
            "Bro... the idea is there, the instructions aren't. Let's close the gap.",
          ])
        : pick([
            "Close, bro. You're one or two details away from a really good answer.",
            "Almost there. Fill in the gap below and Claude will nail it.",
          ]);

  const out: Mentor = { headline };

  // Memory: which detail does this user keep skipping?
  const counts: Partial<Record<Dimension, number>> = {};
  for (const h of history) for (const d of h.m) counts[d] = (counts[d] ?? 0) + 1;
  const missingNow = a.missing.map((m) => m.dim);
  const repeat = missingNow
    .map((d) => ({ d, n: (counts[d] ?? 0) + 1 }))
    .sort((x, y) => y.n - x.n)[0];
  if (repeat && repeat.n >= 2) {
    const last = [...history].reverse().find((h) => h.m.includes(repeat.d));
    out.memory =
      `That's the ${ordinal(repeat.n)} time you've left out ${DIMENSIONS[repeat.d].label.toLowerCase()}.` +
      (last ? ` Last time: "${last.p}" (${last.s}/100).` : "");
    out.lesson = LESSONS[repeat.d];
  } else if (a.missing[0]) {
    out.lesson = LESSONS[a.missing[0].dim];
  }

  // Credit where it's due: compare with the user's recent average.
  const recent = history.slice(-5);
  if (recent.length >= 3) {
    const avg = Math.round(recent.reduce((s, h) => s + h.s, 0) / recent.length);
    if (a.score >= avg + 15 && a.score >= 55) out.praise = `Respect: your recent average was ${avg}/100, this one is ${a.score}. You're learning.`;
    else if (a.score <= avg - 15) out.memory = (out.memory ? out.memory + " " : "") + `And you're going backwards: your recent average was ${avg}/100.`;
  }
  return out;
}
