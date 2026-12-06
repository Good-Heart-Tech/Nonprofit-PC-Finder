// Posts a short message to a Teams channel (Workflows / incoming webhook URL).
// Set TEAMS_WEBHOOK_URL in Sliplane. Without it, messages only go to the log.
export async function notify(title, lines) {
  const text = `**${title}**\n\n${lines.map((l) => `- ${l}`).join('\n')}`;
  console.log(text);
  const url = process.env.TEAMS_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'message',
        attachments: [{
          contentType: 'application/vnd.microsoft.card.adaptive',
          content: {
            $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
            type: 'AdaptiveCard',
            version: '1.4',
            body: [
              { type: 'TextBlock', text: title, weight: 'Bolder', size: 'Medium' },
              ...lines.slice(0, 30).map((l) => ({ type: 'TextBlock', text: l, wrap: true })),
            ],
          },
        }],
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error('Teams notify failed:', err.message);
  }
}
