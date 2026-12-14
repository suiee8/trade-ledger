const models = new Map([
  ["glm-4.7-flash", "https://api.z.ai/api/paas/v4/chat/completions"],
  ["kimi-k2.6", "https://api.moonshot.ai/v1/chat/completions"],
  ["z-ai/glm-4.7-flash", "https://openrouter.ai/api/v1/chat/completions"],
  ["gpt-4.1-mini", "https://api.openai.com/v1/chat/completions"],
]);
export default async function review(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const { model, stats } = req.body ?? {};
  const auth = req.headers.authorization || "";
  if (
    req.method !== "POST" ||
    req.headers.origin !== "https://" + req.headers.host ||
    !/^Bearer [!-~]{8,500}$/.test(auth) ||
    !models.has(model) ||
    !Array.isArray(stats) ||
    stats.length !== 33 ||
    !stats.every(Number.isFinite)
  )
    return res.status(400).json({});
  try {
    const response = await fetch(models.get(model), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(45000),
      headers: { "Content-Type": "application/json", Authorization: auth },
      body: JSON.stringify({
        model,
        ...(model === "glm-4.7-flash"
          ? { thinking: { type: "disabled" } }
          : {}),
        messages: [
          {
            role: "system",
            content:
              "Review historical trading results in plain English under 400 words. The first value is 1 for estimated gross before fees and funding or 0 for net. Four groups follow: all, long, short, most recent 20 closes (overlaps). Each has count, wins, losses, total P&L, sum of positive outcomes, absolute sum of losses, max drawdown, longest losing streak. Amounts in account units. Explain expectancy, payoff, concentration by direction, recent performance and risk using the numbers. Flag small samples, unknown directions and limitations. Suggest two concrete journal checks. No forecasts or investment recommendations.",
          },
          { role: "user", content: JSON.stringify(stats) },
        ],
      }),
    });
    if (!response.ok)
      return res
        .status(
          [401, 403, 429, 402].includes(response.status)
            ? response.status
            : 502,
        )
        .json({});
    const text = (await response.json()).choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) throw Error();
    return res.status(200).json({ text: text.slice(0, 10000) });
  } catch {
    return res.status(502).json({});
  }
}
