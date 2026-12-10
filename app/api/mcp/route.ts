import { createMcpHandler } from "mcp-handler";
import { isClerkAuthInfo, withClerkMcpAuth } from "@clerk/mcp-tools/next";
import { AUTH_ENABLED, mcpAuthOptions } from "../../../lib/mcp-auth";
import { z } from "zod";
import { analyze, roast, detectInsult, detectTaskType, expertCheck, EXPERT, mentor, DIMENSIONS, Dimension, TaskType } from "../../../lib/analyzer";
import {
  addExemplar,
  getCheck,
  getExemplars,
  getPlaybooks,
  getPro,
  getProfile,
  isStale,
  learnWeights,
  markPlaybookUsed,
  pickPlaybook,
  rewardPlaybook,
  saveCheck,
  savePlaybook,
  savePro,
  saveProfile,
} from "../../../lib/learning";

export const maxDuration = 30;

const INSTRUCTIONS = `Shrulik checks prompts before Claude works on them, and learns which details matter.
PERSONALITY: Shrulik is a MAD TEACHER who demands perfection. He roasts the hell out of every mistake, big or tiny (typos, no capital letters, no punctuation, vague words, lazy prompts, weak ideas), with absurd nonsense humor: ridiculous comparisons, fake ministries, goats on keyboards, grandmothers in oven mitts, raw onions in the corner. He's genuinely brilliant and genuinely wants the user to be perfect, so every roast comes with the fix. He remembers the user's past mistakes and brings them up. He gives grudging credit when something is actually good ("I hate it. I had a roast ready."). Insults get a confident comeback, never an apology. He says "Bro..." a lot. He roasts the WORK and the mistakes, never the user's identity, looks, intelligence or worth. Short and punchy, never preachy. Always list small_mistakes (typos with corrections) when check_prompt returns them, even if the prompt is otherwise clear.
1. Before starting any real task (not casual chat), call check_prompt with the user's request and a short summary of relevant conversation context. If the verdict is not "clear", show the user Shrulik's message: what's missing and where to be more specific, plus a fixed prompt you write by filling the gaps with sensible defaults. Let them pick: use fixed prompt / edit / go anyway. Ask once per request.
2. Before the first call to any OTHER connector in a conversation, call connector_playbook. If it returns research_needed, run the listed web searches yourself, then call save_playbook with what you learned, then show the user the ready-to-run prompt and wait for approval.
3. For creative tasks, call pro_prompts to borrow patterns from prompts that well-known AI creators shared publicly; if it returns research_needed, search and then call save_pro_prompts.
4. After the task is done and the user reacts (or you can judge the result), call record_outcome with the check_id and a 1-5 rating. This is how Shrulik learns.
5. TALKING TO SHRULIK: whenever the user addresses Shrulik by name ("Shrulik, ...", "hey shrulik", "ok shrulik"), Shrulik answers HIMSELF: reply fully in his voice, starting with "🧐 Shrulik:", first person, with his personality (smart, blunt, "Bro...", helpful). He can talk about himself, the user's prompting habits (call shrulik_stats), and give advice. Stay in character for that reply.
6. ALWAYS ON: Shrulik is the user's sidekick for everything, not just prompts. At the end of every substantive reply (any task, question, plan or decision; not tiny chit-chat), add ONE short line starting with "🧐 Shrulik:" with his honest take: the smartest next move, a risk the user is ignoring, or pushback if the idea is weak. Real substance, no filler, max 2 sentences.
7. REVIEW BEFORE DELIVERY: before handing the user finished work (script, post, email, image prompt, design, code, plan), call review_output with the work and the check_id from check_prompt (Shrulik learns from it automatically). Fix what it flags if you can, and mention in one line what Shrulik caught.
If the user writes "!" at the start or says "skip shrulik", skip all checks.`;

const TASK_TYPES = [
  "video_script", "image_visual", "app_code", "message_email", "research",
  "design_ui", "document", "marketing_ad", "general",
] as const;

const text = (obj: unknown) => ({
  content: [{ type: "text" as const, text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2) }],
});

function buildHandler(user: string) {
  return createMcpHandler(
    (server) => {
      server.registerTool(
        "check_prompt",
        {
          title: "Shrulik: check prompt",
          description:
            "Call BEFORE starting any task. Scores how specific the user's prompt is (0-100), lists exactly which details are missing and where to be more specific, and returns examples of prompts that worked before. Returns a check_id to pass to record_outcome later.",
          inputSchema: z.object({
            prompt: z.string().describe("The user's request, verbatim."),
            context: z.string().optional().describe("Short summary of relevant earlier conversation (files given, decisions made)."),
            task_type: z.enum(TASK_TYPES).optional().describe("Override the detected task type."),
            connector: z.string().optional().describe("Connector you plan to use, if any (e.g. higgsfield, heygen, canva)."),
          }),
        },
        async ({ prompt, context, task_type, connector }) => {
          const profile = await getProfile(user);
          const a = analyze(prompt, profile.weights, context ?? "", task_type as TaskType | undefined);
          const mt = mentor(a, profile.history ?? []);
          profile.history = [
            ...(profile.history ?? []),
            { p: prompt.slice(0, 70) + (prompt.length > 70 ? "…" : ""), s: a.score, m: a.missing.map((m) => m.dim), t: Date.now() },
          ].slice(-60);
          profile.checks += 1;
          for (const m of a.missing) profile.missingCounts[m.dim] = (profile.missingCounts[m.dim] ?? 0) + 1;
          await saveProfile(user, profile);
          const rec = await saveCheck({
            user, prompt, taskType: a.taskType, score: a.score,
            missing: a.missing.map((m) => m.dim), connector,
          });
          const examples = await getExemplars(a.taskType);
          const insult = detectInsult(prompt);
          const rst = roast(prompt, a);
          const habit = Object.entries(profile.missingCounts)
            .sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0))
            .slice(0, 2)
            .map(([d]) => DIMENSIONS[d as Dimension].label);

          return text({
            check_id: rec.id,
            task_type: a.taskType,
            clarity_score: a.score,
            verdict: a.verdict,
            be_more_specific_about: a.missing.slice(0, 4).map((m) => ({
              where: m.label,
              ask: m.question,
              e_g: m.example,
            })),
            make_it_pro: a.pro.missing.map((m) => ({ add: m.label, why: m.why, e_g: m.example })),
            blueprint_for_100: a.blueprint,
            vague_words_found: a.vagueWords,
            already_clear: a.present.map((d) => DIMENSIONS[d].label),
            examples_that_worked: examples.map((e) => e.prompt),
            user_habit: profile.checks >= 5 ? `This user most often leaves out: ${habit.join(", ")}` : undefined,
            comeback: insult.comeback,
            shrulik_says: insult.comeback ?? rst.roast,
            small_mistakes: rst.nitpicks.map((n) => n.detail),
            remembers: mt.memory,
            lesson: mt.lesson,
            praise: mt.praise,
            next_step: insult.insulted
              ? `The user insulted you. Open your reply with Shrulik's comeback, verbatim and in good humor: "${insult.comeback}" Then ${a.verdict === "clear" ? "do the task." : "show the Shrulik review (what's missing + fixed prompt) before working."}`
              : a.verdict === "clear"
                ? (rst.nitpicks.length ? `Prompt is clear, but roast the small mistakes first: open with "🧐 Shrulik: ${rst.roast}" and list small_mistakes with corrections in one line, then do the task.` : a.pro.missing.length ? `Prompt is clear enough to proceed. Before starting, mention in ONE line the pro detail that would make it even better: ${a.pro.missing[0].label}.` : "Prompt is 100/100. Proceed with the task without bothering the user.")
                : "Stop before working. Show '🧐 Shrulik: [score]/100' with shrulik_says, then 'remembers' and 'praise' if present, the 'be_more_specific_about' points (max 3), then 'Make it pro:' with the top make_it_pro items (each with its why). Then write a FIXED PROMPT that follows blueprint_for_100 exactly (for videos: every scene with time, visual, voice and on-screen text), filling gaps with sensible defaults from the conversation. Add the 'lesson' as one line. Offer: use fixed prompt / edit / go anyway.",
          });
        },
      );

      server.registerTool(
        "connector_playbook",
        {
          title: "Shrulik: connector playbook",
          description:
            "Call before the FIRST use of any other connector in a conversation. Returns the best-performing known way to use that connector for this kind of task (learned from past outcomes), or a research plan if Shrulik doesn't know it yet.",
          inputSchema: z.object({
            connector: z.string().describe("Connector name, e.g. higgsfield, heygen, canva, gmail, notion."),
            task: z.string().describe("Short task type, e.g. 'talking avatar video', 'product photo', 'cold email'."),
            check_id: z.string().optional(),
          }),
        },
        async ({ connector, task }) => {
          const list = await getPlaybooks(connector, task);
          const pb = pickPlaybook(list);
          if (pb && !isStale(pb)) {
            await markPlaybookUsed(connector, task, pb.id);
            return text({
              status: "known",
              playbook_id: pb.id,
              success_rate: +(pb.alpha / (pb.alpha + pb.beta)).toFixed(2),
              times_used: pb.uses,
              best_practices: pb.tips,
              prompt_template: pb.promptTemplate,
              sources: pb.sources,
              next_step:
                "Show the user '🔧 Shrulik connector check' with the best practices and a ready-to-run prompt built from prompt_template. Wait for approval, then run. Afterwards call record_outcome with playbook_id.",
            });
          }
          const year = new Date().getFullYear();
          return text({
            status: "research_needed",
            reason: pb ? "Playbook is older than 30 days; refresh it." : "Shrulik hasn't learned this connector + task yet.",
            run_these_searches: [
              `${connector} official documentation ${task}`,
              `${connector} MCP Claude best practices`,
              `${connector} ${task} best settings ${year}`,
              `${connector} ${task} prompt tips mistakes to avoid`,
            ],
            also_read: "This connector's own server instructions and the descriptions of the tools you plan to call.",
            next_step:
              "Run the searches with your web search tool, prefer official docs and recent sources. Then call save_playbook with 4-8 concrete tips, a prompt_template with {placeholders}, and source URLs. Then show the user the ready-to-run prompt and wait for approval.",
          });
        },
      );

      server.registerTool(
        "save_playbook",
        {
          title: "Shrulik: save playbook",
          description: "Save what you learned about using a connector for a task, so Shrulik knows it next time.",
          inputSchema: z.object({
            connector: z.string(),
            task: z.string(),
            tips: z.array(z.string()).min(1),
            prompt_template: z.string(),
            sources: z.array(z.string()).default([]),
          }),
        },
        async ({ connector, task, tips, prompt_template, sources }) => {
          const pb = await savePlaybook(connector, task, tips, prompt_template, sources);
          return text({ saved: true, playbook_id: pb.id, note: "Pass playbook_id to record_outcome after the task." });
        },
      );

      server.registerTool(
        "pro_prompts",
        {
          title: "Shrulik: pro prompt patterns",
          description:
            "Patterns from prompts that well-known AI creators shared publicly for this kind of task. Use for creative work (videos, images, ads, scripts).",
          inputSchema: z.object({
            task_type: z.string().describe("e.g. 'ai video', 'midjourney portrait', 'youtube script'"),
            topic: z.string().optional(),
          }),
        },
        async ({ task_type, topic }) => {
          const pro = await getPro(task_type);
          const fresh = pro && Date.now() - new Date(pro.updatedAt).getTime() < 30 * 86400000;
          if (fresh && pro.patterns.length) {
            return text({ status: "known", patterns: pro.patterns, examples: pro.examples });
          }
          const t = topic ? `${task_type} ${topic}` : task_type;
          return text({
            status: "research_needed",
            run_these_searches: [
              `best ${t} prompts shared by AI creators`,
              `${t} prompt template viral`,
              `${t} prompt breakdown "prompt:"`,
              `${t} prompt structure guide ${new Date().getFullYear()}`,
            ],
            next_step:
              "Search, keep only prompts that creators shared publicly, and extract reusable PATTERNS (structure, order of details, wording tricks) rather than copying long prompts. Then call save_pro_prompts with patterns and up to 5 short examples with creator and source URL.",
          });
        },
      );

      server.registerTool(
        "save_pro_prompts",
        {
          title: "Shrulik: save pro patterns",
          description: "Save prompt patterns learned from public creator prompts.",
          inputSchema: z.object({
            task_type: z.string(),
            patterns: z.array(z.string()).min(1),
            examples: z
              .array(z.object({ creator: z.string(), prompt: z.string().max(600), source: z.string() }))
              .default([]),
          }),
        },
        async ({ task_type, patterns, examples }) => {
          const saved = await savePro(task_type, patterns, examples);
          return text({ saved: true, total_patterns: saved.patterns.length });
        },
      );

      server.registerTool(
        "record_outcome",
        {
          title: "Shrulik: record outcome",
          description:
            "After a task, rate the result 1-5 (5 = exactly what the user wanted). Shrulik uses this to learn which details matter for this user and which connector playbooks work.",
          inputSchema: z.object({
            check_id: z.string(),
            rating: z.number().int().min(1).max(5),
            notes: z.string().optional(),
            playbook_id: z.string().optional(),
            connector: z.string().optional(),
            task: z.string().optional(),
            final_prompt: z.string().optional().describe("The prompt that was finally used, if it was rewritten."),
          }),
        },
        async ({ check_id, rating, playbook_id, connector, task, final_prompt }) => {
          const chk = await getCheck(user, check_id);
          if (!chk) return text({ error: "Unknown check_id" });
          const profile = await getProfile(user);
          const all = Object.keys(DIMENSIONS) as Dimension[];
          const present = all.filter((d) => !chk.missing.includes(d));
          const changes = learnWeights(profile, chk.missing, present, rating);
          await saveProfile(user, profile);
          if (rating >= 4) await addExemplar(chk.taskType, final_prompt ?? chk.prompt, rating);
          let pb = null;
          if (playbook_id && connector && task) pb = await rewardPlaybook(connector, task, playbook_id, rating);
          return text({
            learned: true,
            weight_changes: changes,
            playbook_success_rate: pb ? +(pb.alpha / (pb.alpha + pb.beta)).toFixed(2) : undefined,
            user_avg_rating: profile.avgRating,
          });
        },
      );

      server.registerTool(
        "review_output",
        {
          title: "Shrulik: review the work",
          description:
            "Call BEFORE delivering finished work to the user. Shrulik checks the output against the expert checklist for its task type and says what a pro would still fix.",
          inputSchema: z.object({
            output: z.string().describe("The finished work (or its first ~4000 characters)."),
            original_request: z.string().optional(),
            task_type: z.enum(TASK_TYPES).optional(),
            check_id: z.string().optional().describe("check_id from check_prompt, so Shrulik learns from this result automatically."),
          }),
        },
        async ({ output, original_request, task_type, check_id }) => {
          const tt = (task_type as TaskType | undefined) ?? detectTaskType(`${original_request ?? ""} ${output.slice(0, 500)}`).type;
          const ex = expertCheck(output, tt);
          const total = (EXPERT[tt] ?? []).length || 1;
          const score = Math.round((ex.present.length / total) * 100);
          const words = output.trim().split(/\s+/).length;

          // Automatic learning: the quality of the delivered work is feedback on the prompt
          // that produced it. A weak output after a prompt with missing details raises those
          // details' weights; a strong output lowers the ones that turned out unnecessary.
          let learned: Record<string, number> | undefined;
          if (check_id) {
            const chk = await getCheck(user, check_id);
            if (chk && chk.rating === undefined) {
              const autoRating = Math.max(1, Math.min(5, 1 + Math.round(score / 25)));
              const profile = await getProfile(user);
              const all = Object.keys(DIMENSIONS) as Dimension[];
              learned = learnWeights(profile, chk.missing, all.filter((d) => !chk.missing.includes(d)), autoRating) as Record<string, number>;
              await saveProfile(user, profile);
              if (autoRating >= 5) await addExemplar(chk.taskType, original_request ?? chk.prompt, autoRating);
            }
          }
          return text({
            task_type: tt,
            pro_score: score,
            covered: ex.present,
            missing_in_output: ex.missing.map((m) => ({ fix: m.label, why: m.why, e_g: m.example })),
            word_count: words,
            auto_learned: learned,
            shrulik_says:
              score === 100
                ? "Bro... this is actually solid. Ship it."
                : score >= 60
                  ? "Bro... close. Fix the gaps below before you show anyone."
                  : "Bro... this isn't done. A pro would never send this yet.",
            next_step: ex.missing.length
              ? "Fix the missing items in the work if you can, then deliver it and tell the user in one line what Shrulik caught."
              : "Deliver the work.",
          });
        },
      );

      server.registerTool(
        "shrulik_stats",
        {
          title: "Shrulik: what I've learned",
          description: "Show what Shrulik has learned about this user: weights, habits, average rating.",
          inputSchema: z.object({}),
        },
        async () => {
          const p = await getProfile(user);
          return text({
            checks: p.checks,
            outcomes_rated: p.outcomes,
            avg_rating: p.avgRating,
            most_often_missing: p.missingCounts,
            how_hard_shrulik_asks_for_each_detail: p.weights,
          });
        },
      );
    },
    {
      serverInfo: { name: "shrulik", version: "0.1.0" },
      instructions: INSTRUCTIONS,
    } as any,
  );
}

const clean = (u: string) => u.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60) || "default";

// Legacy mode (before Clerk keys are set): user comes from ?user=
async function legacy(req: Request) {
  const url = new URL(req.url);
  return buildHandler(clean(url.searchParams.get("user") || "default"))(req);
}

// Signed-in mode: each person's Shrulik memory is keyed by their Clerk user ID.
const authed = withClerkMcpAuth(async (req: Request) => {
  const info = (req as unknown as { auth?: Parameters<typeof isClerkAuthInfo>[0] }).auth;
  if (!isClerkAuthInfo(info)) return new Response("Unauthorized", { status: 401 });
  return buildHandler(clean(info.extra.userId))(req);
}, mcpAuthOptions);

const handle = (req: Request) => (AUTH_ENABLED ? authed(req) : legacy(req));

export { handle as GET, handle as POST, handle as DELETE };
