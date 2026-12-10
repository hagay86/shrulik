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
  image_visual: ["goal", "format", "tone", "platform"],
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
  basicScore: number;
  pro: { present: string[]; missing: { label: string; why: string; example: string }[] };
  blueprint: string;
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
  const basicScore = Math.max(0, Math.min(100, Math.round(score)));

  // Final score: 60% basics, 40% pro-level details. 100/100 needs both.
  const ex = expertCheck(text, taskType);
  const exTotal = (EXPERT[taskType] ?? []).length || 1;
  const proScore = (ex.present.length / exTotal) * 100;
  score = Math.round(basicScore * 0.6 + proScore * 0.4);
  score = Math.max(0, Math.min(100, score));

  const verdict = score >= 85 ? "clear" : score >= 55 ? "needs_details" : "too_vague";
  return {
    taskType, score, verdict, present, missing, vagueWords, wordCount, basicScore,
    pro: { present: ex.present, missing: ex.missing.map(({ label, why, example }) => ({ label, why, example })) },
    blueprint: BLUEPRINT[taskType],
  };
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
    a.basicScore >= 80 && a.pro.missing.length
      ? pick([
          "Bro... the basics are there. Now make it pro, or you'll get a generic result.",
          "Good start, bro. But 'good' isn't what you want. Here's what a pro would add.",
        ])
      : a.score < 30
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

// ---------- Pro level: what an expert would specify for each task type ----------
export type ExpertItem = { key: string; label: string; why: string; example: string; patterns: RegExp[] };

export const EXPERT: Record<TaskType, ExpertItem[]> = {
  video_script: [
    { key: "scenes", label: "Scene-by-scene breakdown", why: "Claude can only nail the video if every scene is spelled out. Otherwise it invents the flow.", example: "Scene 1 (0-3s): hook, close-up... Scene 2 (3-10s): problem...", patterns: [/\bscenes?\s*\d|scene[- ]by[- ]scene|\bshot list\b|\(\d+\s*-\s*\d+\s*s(ec)?\)|\b\d+\s*scenes\b/i] },
    { key: "visuals", label: "What we SEE in each scene", why: "A script without visuals is just a voiceover. Say the shots, angles, b-roll.", example: "close-up of my face, then screen recording of the app, b-roll of a street", patterns: [/\b(close[- ]?up|wide shot|b[- ]?roll|camera|angle|zoom|pan|cut to|screen recording|footage|shot of|we see|visuals?)\b/i] },
    { key: "hook", label: "The hook (first 3 seconds)", why: "On social, the first 3 seconds decide if anyone watches the rest.", example: "Open with: 'This is the last video you'll ever need about X'", patterns: [/\bhook\b|first (2|3|three|two) seconds|opening line|open with/i] },
    { key: "onscreen", label: "On-screen text / captions", why: "Most people watch muted. Tell Claude what text appears on screen.", example: "Big caption: '6 WAYS TO MAKE MONEY ONLINE'", patterns: [/\bon[- ]screen text|captions?|subtitles?|text overlay|title card\b/i] },
    { key: "cta", label: "Call to action", why: "A video without a CTA is entertainment, not marketing.", example: "end with 'comment which one you're picking'", patterns: [/\bcta\b|call to action|end with|comment|subscribe|follow|download|link in bio|sign up/i] },
  ],
  image_visual: [
    { key: "subject", label: "Exact subject & action", why: "Say exactly who/what is in the frame and what they're doing.", example: "a 30-year-old man in a black hoodie holding a glowing necklace", patterns: [/\b(holding|held by|wearing|standing|sitting|looking|walking|featuring|of an? (\w+ )?(man|woman|person|girl|boy|product|bottle|phone|necklace|shoe|car|dog|cat))\b/i] },
    { key: "style", label: "Visual style / medium", why: "'Photo' vs '3D render' vs 'anime' changes everything.", example: "photorealistic product photo, 35mm film look", patterns: [/\b(photorealistic|realistic|3d|render|illustration|anime|cartoon|cinematic|film|watercolor|minimal|editorial|studio photo|35mm)\b/i] },
    { key: "camera", label: "Camera & composition", why: "Angle and framing decide whether it looks pro or amateur.", example: "low angle, centered, shallow depth of field, 50mm", patterns: [/\b(angle|close[- ]?up|wide|top[- ]down|overhead|centered|rule of thirds|depth of field|bokeh|\d{2,3}mm|framing)\b/i] },
    { key: "lighting", label: "Lighting & mood", why: "Lighting is 80% of how an image feels.", example: "soft golden-hour light, dark moody background", patterns: [/\b(light|lighting|golden hour|neon|sunset|studio light|backlit|shadows?|moody|bright|dark)\b/i] },
    { key: "colors", label: "Colors / palette", why: "Without colors you get random ones, not your brand.", example: "black and orange palette", patterns: [/\b(colou?rs?|palette|black|white|red|blue|green|orange|purple|pink|gold|pastel|monochrome)\b/i] },
  ],
  app_code: [
    { key: "stack", label: "Tech stack", why: "Name the language/framework or Claude picks one you don't use.", example: "Next.js + TypeScript, deployed on Vercel", patterns: [/\b(next\.?js|react|vue|swift|swiftui|kotlin|python|node|typescript|javascript|flutter|django|supabase|firebase|tailwind)\b/i] },
    { key: "features", label: "Exact features list", why: "List every feature. Anything unlisted won't exist.", example: "1) sign up 2) step counter 3) blackjack table unlocked at 5,000 steps", patterns: [/\b(features?|1\)|1\.|- |screens?:|user can|users can)\b/i] },
    { key: "io", label: "Inputs → outputs / example", why: "One concrete example of input and expected output removes most bugs.", example: "input: 'make me a video' → output: score 15 + missing fields", patterns: [/\b(input|output|returns?|example|e\.g\.|→|->|expected)\b/i] },
    { key: "edge", label: "Edge cases & errors", why: "Say what happens when things go wrong, or Claude ignores it.", example: "if the user has no steps today, show 0, don't crash", patterns: [/\b(edge case|error|fails?|if .* (empty|missing|null)|validation|handle)\b/i] },
  ],
  message_email: [
    { key: "relationship", label: "Who they are to you", why: "Cold lead, client or friend = totally different message.", example: "a cold lead, marketing manager at an ad-tech company", patterns: [/\b(cold|client|customer|boss|friend|lead|manager|ceo|recruiter|colleague|partner)\b/i] },
    { key: "ask", label: "The ONE thing you want them to do", why: "One clear ask gets answers. Three asks get ignored.", example: "book a 15-minute call this week", patterns: [/\b(book|reply|call|meeting|schedule|pay|sign|approve|confirm|ask (him|her|them) to)\b/i] },
    { key: "length", label: "Length", why: "Short messages get read. Say how short.", example: "under 80 words, 3 short paragraphs", patterns: [/\b\d+\s*(words?|lines?|sentences?|paragraphs?)\b|\bshort\b/i] },
    { key: "subject", label: "Subject line / opener", why: "The first line decides if it's opened.", example: "subject: 'Quick question about your ad revenue'", patterns: [/\bsubject( line)?|opener|first line\b/i] },
  ],
  marketing_ad: [
    { key: "offer", label: "The offer", why: "What exactly are they getting, and why now?", example: "free 7-day trial, 20% off this week", patterns: [/\b(offer|discount|% off|free|trial|deal|bonus|price)\b/i] },
    { key: "hook", label: "Hook", why: "The first line or first second has to stop the scroll.", example: "'Stop scrolling: this app pays you to walk'", patterns: [/\bhook|headline|first line|stop (the )?scroll/i] },
    { key: "pain", label: "Pain point / desire", why: "Ads sell the problem solved, not the features.", example: "people who feel guilty about 5 hours of screen time", patterns: [/\b(pain|problem|struggle|frustrat|tired of|want to|wish|desire)\b/i] },
    { key: "cta", label: "Call to action", why: "Tell them exactly what to click.", example: "'Download free on the App Store'", patterns: [/\bcta\b|call to action|download|sign up|shop now|book|link in bio|click/i] },
  ],
  design_ui: [
    { key: "screens", label: "Which screens / sections", why: "List every screen or section, or you'll get half a design.", example: "home, swipe screen, match screen, profile", patterns: [/\b(screens?|sections?|pages?|hero|header|footer|navbar|onboarding|dashboard)\b/i] },
    { key: "brand", label: "Brand colors & fonts", why: "Without them you get a generic template look.", example: "black + neon green, font: Inter", patterns: [/\b(colou?rs?|palette|font|typeface|brand|#[0-9a-f]{3,6})\b/i] },
    { key: "reference", label: "A reference you like", why: "One reference beats ten adjectives.", example: "feel like Tinder meets Instagram", patterns: [/\b(like|similar to|inspired by|reference|vibe of|in the style of)\b/i] },
    { key: "device", label: "Device / size", why: "Mobile and desktop layouts are different designs.", example: "iPhone 15, 393×852", patterns: [/\b(mobile|iphone|android|desktop|tablet|ipad|responsive|\d{3,4}\s*[x×]\s*\d{3,4})\b/i] },
  ],
  document: [
    { key: "outline", label: "Sections / outline", why: "Give the skeleton and Claude fills it well. No skeleton, random structure.", example: "1) problem 2) solution 3) pricing 4) next steps", patterns: [/\b(sections?|outline|structure|1\)|1\.|chapters?|headings?)\b/i] },
    { key: "keypoints", label: "Key points that must be in it", why: "Claude can't include facts it doesn't have.", example: "mention: 2 years running Gunner X Media, ad-tech clients", patterns: [/\b(include|mention|must have|key points?|cover)\b/i] },
    { key: "action", label: "What the reader should do after", why: "Every document should push the reader to a next step.", example: "hire me / approve the budget", patterns: [/\b(so that|reader should|goal is|to convince|to get|call to action|next steps?)\b/i] },
  ],
  research: [
    { key: "scope", label: "Scope & timeframe", why: "'Research X' with no scope gives you a shallow overview.", example: "only 2026, only Israel, only apps under $10/month", patterns: [/\b(20\d\d|last (year|month|week)|only|in (israel|the us|europe)|under \$?\d+)\b/i] },
    { key: "criteria", label: "Comparison criteria", why: "Say what to compare on, or Claude picks random criteria.", example: "compare by price, free tier, API, reviews", patterns: [/\b(compare|by price|criteria|pros and cons|versus|vs\.?)\b/i] },
    { key: "output", label: "How you want the answer", why: "Table, ranked list, or one recommendation?", example: "a table + your top pick", patterns: [/\b(table|ranked|top \d+|list|recommend|summary|bullet)\b/i] },
  ],
  general: [
    { key: "example", label: "An example of what you want", why: "One example is worth a paragraph of explanation.", example: "something like: ...", patterns: [/\b(e\.g\.|for example|like this|example)\b/i] },
  ],
};

export type ExpertResult = { present: string[]; missing: ExpertItem[] };

export function expertCheck(text: string, taskType: TaskType): ExpertResult {
  const items = EXPERT[taskType] ?? [];
  const present: string[] = [];
  const missing: ExpertItem[] = [];
  for (const it of items) {
    if (it.patterns.some((re) => re.test(text))) present.push(it.key);
    else missing.push(it);
  }
  return { present, missing };
}

// Blueprints: the shape of a 100/100 prompt for each task type.
export const BLUEPRINT: Record<TaskType, string> = {
  video_script:
    "Write a [LENGTH] [PLATFORM + FORMAT] script for [WHO APPEARS / avatar] about [TOPIC], for [AUDIENCE], tone: [TONE], based on [SOURCE].\nHOOK (0-3s): [exact opening line + visual]\nSCENE 1 ([time]): VISUAL: [shot] | VOICE: [what's said] | ON-SCREEN TEXT: [text]\nSCENE 2 ([time]): ...\nCTA (last 3s): [exact ask]",
  image_visual:
    "[STYLE] image of [SUBJECT doing ACTION], [SETTING]. Camera: [angle, lens, framing]. Lighting: [light + mood]. Colors: [palette]. Aspect ratio [ratio] for [PLATFORM]. Avoid: [what you don't want].",
  app_code:
    "Build [WHAT] in [STACK] for [WHO]. Features: 1) ... 2) ... 3) .... Example: input [X] → output [Y]. Edge cases: [...]. Done when: [success test]. Deploy to [WHERE].",
  message_email:
    "Write a [LENGTH] [email/DM] to [WHO + relationship] to get them to [ONE ASK]. Context: [facts]. Tone: [TONE]. Subject/opener: [idea]. End with: [exact CTA].",
  marketing_ad:
    "Write a [PLATFORM] ad for [PRODUCT] aimed at [AUDIENCE] who [PAIN]. Offer: [OFFER]. Hook: [first line]. Tone: [TONE]. Length: [LENGTH]. CTA: [exact action].",
  design_ui:
    "Design [SCREENS/SECTIONS] for [PRODUCT] on [DEVICE], for [AUDIENCE]. Brand: [colors, fonts]. Feel like [REFERENCE]. Must include: [elements].",
  document:
    "Write a [LENGTH] [DOC TYPE] for [READER] so that they [ACTION]. Sections: 1) ... 2) .... Must include: [key facts]. Tone: [TONE]. Format: [FORMAT].",
  research:
    "Research [TOPIC], scope: [time/place/limits]. Compare by: [criteria]. Sources: [preferred]. Give me: [table / ranked list / one pick] with links.",
  general: "[WHAT you want] for [WHO], in [FORMAT], [LENGTH]. Example of what I mean: [example]. Avoid: [...].",
};

// ---------- Mad-teacher mode: nitpicks every small mistake ----------
const TYPOS: Record<string, string> = {
  dont: "don't", doesnt: "doesn't", dosent: "doesn't", dosnt: "doesn't", didnt: "didn't", cant: "can't", wont: "won't",
  isnt: "isn't", wasnt: "wasn't", arent: "aren't", im: "I'm", ive: "I've", youre: "you're", thats: "that's", whats: "what's",
  theyre: "they're", shouldnt: "shouldn't", couldnt: "couldn't", wouldnt: "wouldn't", lets: "let's (if you mean 'let us')",
  teh: "the", recieve: "receive", definately: "definitely", seperate: "separate", alot: "a lot", untill: "until", wich: "which",
  becuase: "because", becasue: "because", beacuse: "because", freind: "friend", beleive: "believe", goverment: "government",
  tommorow: "tomorrow", tomorow: "tomorrow", wierd: "weird", perferc: "perfect", perfrect: "perfect", nonesesnse: "nonsense",
  nonsence: "nonsense", humore: "humor", buisness: "business", bussiness: "business", bussines: "business", adress: "address",
  occured: "occurred", accross: "across", begining: "beginning", calender: "calendar", enviroment: "environment",
  existance: "existence", experiance: "experience", independant: "independent", knowlege: "knowledge", neccessary: "necessary",
  occassion: "occasion", posible: "possible", recomend: "recommend", reccomend: "recommend", succesful: "successful",
  thier: "their", truely: "truly", writting: "writing", whitch: "which", promt: "prompt", prompet: "prompt", scrip: "script",
  vidoe: "video", viedo: "video", improove: "improve", u: "you", ur: "your", pls: "please", plz: "please", thx: "thanks",
  remebers: "remembers", remeber: "remember", everytime: "every time", agecny: "agency", expirience: "experience",
  followerd: "followers", devekopers: "developers", oportunities: "opportunities", chanel: "channel", distrubution: "distribution",
  imprtant: "important", altter: "alter", answerd: "answered", dosen: "doesn't",
};

export type Nitpick = { kind: string; detail: string };

export function nitpicks(prompt: string): Nitpick[] {
  const out: Nitpick[] = [];
  const words = prompt.match(/[A-Za-z']+/g) ?? [];
  const seen = new Set<string>();
  for (const w of words) {
    const fix = TYPOS[w.toLowerCase()];
    if (fix && !seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); out.push({ kind: "typo", detail: `"${w}" → "${fix}"` }); }
  }
  for (const m of prompt.matchAll(/\b(\w)\1{2,}\w*/g)) out.push({ kind: "typo", detail: `"${m[0]}" (letter stuck on repeat)` });
  const letters = prompt.replace(/[^A-Za-z]/g, "");
  if (letters.length > 25 && prompt === prompt.toLowerCase() && /^[a-z]/.test(prompt.trim())) out.push({ kind: "style", detail: "zero capital letters" });
  if (letters.length > 15 && prompt === prompt.toUpperCase()) out.push({ kind: "style", detail: "ALL CAPS (why are we yelling)" });
  if (words.length > 25 && !/[.!?,;:]/.test(prompt)) out.push({ kind: "style", detail: `${words.length} words and not one punctuation mark` });
  if (/\b(\w+) \1\b/i.test(prompt)) out.push({ kind: "typo", detail: `doubled word: "${prompt.match(/\b(\w+) \1\b/i)![0]}"` });
  if (/\?{3,}|!{3,}/.test(prompt)) out.push({ kind: "style", detail: "punctuation spam" });
  return out.slice(0, 6);
}

// Mad teacher with nonsense humor. Roasts the mistake, never the person.
const ROASTS_TYPO = [
  "Bro... I counted {n} typo{s}. My grandmother types with oven mitts on and she'd have caught these.",
  "{n} typo{s}, bro. A goat once walked across my keyboard and produced cleaner English.",
  "Bro... '{first}'?? I had to call three linguists and a fortune teller to decode that.",
  "I found {n} typo{s}. I'm not angry. I'm just going to stand in the corner and eat a raw onion about it.",
  "Bro... '{first}'. Shakespeare just rolled over in his grave, sat up, and asked for a refund.",
];
const ROASTS_STYLE = [
  "Bro... {detail}. Punctuation is free. FREE. Like oxygen. Use it.",
  "{detail}?! I'm adding this to the list of crimes I'll be reporting to the Ministry of Sentences.",
  "Bro... {detail}. My pet cactus writes more carefully than this, and it doesn't have hands.",
];
const ROASTS_VAGUE = [
  "Bro... this prompt is so vague, the weather forecast is more specific. And the weather forecast is guessing.",
  "Bro... I asked for a prompt, you sent me a fortune cookie.",
  "Bro... if this prompt were a map, it would just say 'Earth'.",
  "Bro... I've seen more detail on a blank page. And I've seen a lot of blank pages. It's a hobby.",
  "Bro... you wrote 'make me a {thing}' like I'm a vending machine. Even vending machines need a button number.",
];
const ROASTS_GOOD = [
  "Bro... this is actually good. I hate it. I had a whole roast ready. Fine. Proceed.",
  "100/100?! Who are you and what did you do with the guy who writes 'make me a video'?",
];

const fill = (t: string, v: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const pickOne = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

export function roast(prompt: string, a: Analysis): { roast: string; nitpicks: Nitpick[] } {
  const np = nitpicks(prompt);
  const typos = np.filter((n) => n.kind === "typo");
  const style = np.filter((n) => n.kind === "style");
  const thing = (prompt.match(/make (me )?an? (\w+)/i)?.[2] ?? "thing").toLowerCase();
  let r: string;
  if (a.score >= 95 && !np.length) r = pickOne(ROASTS_GOOD);
  else if (typos.length) r = fill(pickOne(ROASTS_TYPO), { n: typos.length, s: typos.length > 1 ? "s" : "", first: typos[0].detail.split('"')[1] });
  else if (style.length) r = fill(pickOne(ROASTS_STYLE), { detail: style[0].detail });
  else if (a.score < 55) r = fill(pickOne(ROASTS_VAGUE), { thing });
  else r = "Bro... almost. 'Almost' is what people say right before the cake falls on the floor.";
  return { roast: r, nitpicks: np };
}
