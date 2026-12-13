// Node 20+. Run manually in a shell with OPENAI_API_KEY: node scripts/astra.cjs
// One request per sample. No recordings, history or app traffic.
const samples = [
  ["Swedish", "You were more or less offline the entire weekend."],
  ["English", "Finns det något bättre än att bjuda hem grannarna på middag och drinkar en sommarkväll?"],
  ["Norwegian Bokmål", "Jag hinner nog inte till sju, men vänta inte på mig."],
  ["Russian", "Jag hörde inte riktigt vad du sa. Kan du ta det en gång till?"],
  ["French", "Det vore kul att ses om du har tid i helgen."],
  ["Ukrainian", "Vi ses på fredag klockan 18.30, inte på torsdag."]
];

async function run(key, request = fetch) {
  if (!key?.trim()) throw Error("OPENAI_API_KEY missing");
  const model = "gpt-6.3-astra";
  for (const [language, input] of samples) {
    const start = performance.now();
    const response = await request("https://api.openai.com/v1/responses", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(45000),
      headers: { Authorization: "Bearer " + key.trim(), "Content-Type": "application/json" },
      body: JSON.stringify({
        model, input, store: false, max_output_tokens: 1024,
        instructions: "Translate into natural conversational " + language +
          ". Preserve meaning, uncertainty, negations, times and tone. Return only the translation."
      })
    }).catch(e => { throw Error(e.name === "TimeoutError" ? "Timeout" : "Network error"); });
    if (!response.ok) throw Error(language + ": HTTP " + response.status);
    const data = await response.json().catch(() => { throw Error("Invalid JSON"); });
    const output = data?.output?.filter(m => m.type === "message")
      .flatMap(m => m.content).filter(p => p.type === "output_text")
      .map(p => p.text).join("").trim();
    if (data?.status !== "completed" || !output) throw Error(language + ": incomplete response");
    console.log(JSON.stringify({ language, input, output, model: data.model,
      totalMs: Math.round(performance.now() - start) }));
  }
}

module.exports = run;
if (require.main === module) run(process.env.OPENAI_API_KEY).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
