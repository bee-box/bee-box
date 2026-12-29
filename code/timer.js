// The puzzle timer. It runs on Cloudflare, not here: this is the copy to paste into the Worker.
//
// GitHub starts scheduled jobs hours late, but starts a job at once when asked. So Cloudflare
// asks at 2:06, 2:20 and 2:35 AM Chicago time, and only while the day's puzzle is missing.
//
// The Worker needs:
//   - a secret named GITHUB_TOKEN: a fine-grained GitHub token for bee-box/bee-box only,
//     with "Actions: Read and write" and nothing else
//   - a cron trigger: 6,20,35 7,8 * * *
//     (Cloudflare's clock is UTC. 2 AM in Chicago is 7 or 8 there, depending on the season.)

const REPO = "https://api.github.com/repos/bee-box/bee-box";
const JOB = "run_harvest.yaml";

// The date and hour in New York, where a new puzzle comes out at 3 AM (2 AM in Chicago)
function newYork(time) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
  }).formatToParts(new Date(time));
  const get = type => parts.find(p => p.type === type).value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

function github(env, path, options = {}) {
  return fetch(REPO + path, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "User-Agent": "puzzle-timer",
    },
  });
}

export default {
  async scheduled(event, env) {
    const { date, hour } = newYork(event.scheduledTime);
    if (hour !== 3) return;   // the other season's hour

    // Anything but a clear yes counts as missing: an extra run does no harm
    const saved = await github(env, `/contents/data/${date}.json?ref=main`);
    if (saved.ok) {
      console.log(`${date} is already up`);
      return;
    }

    const started = await github(env, `/actions/workflows/${JOB}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: "main" }),
    });
    if (!started.ok) {
      throw new Error(`GitHub said ${started.status}: ${await started.text()}`);
    }
    console.log(`Started the puzzle job for ${date}`);
  },
};
