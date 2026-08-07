import { Hono } from "hono";
import type { AppBindings } from "../utils/config";

const privacy = new Hono<AppBindings>();

const PRIVACY_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy Policy — Instagram Reply Automation</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 720px; margin: 3rem auto; padding: 0 1rem; line-height: 1.6; color: #222; }
  h1 { font-size: 1.6rem; }
  h2 { font-size: 1.1rem; margin-top: 2rem; }
</style>
</head>
<body>
<h1>Privacy Policy</h1>
<p>This application automatically responds to comments on the owner's own
Instagram posts by sending a direct message and a public reply.</p>

<h2>Data we process</h2>
<p>When you comment on one of the owner's Instagram posts, Instagram sends us
the comment ID, comment text, your username, and your user ID. We use this
data only to decide whether to reply and to send that reply.</p>

<h2>Data we store</h2>
<p>We store only the comment ID (for up to 7 days) to avoid replying to the
same comment twice. We do not store comment text, usernames, profiles, or any
other personal data. We do not sell or share any data with third parties.</p>

<h2>Data deletion</h2>
<p>Stored comment IDs expire automatically after 7 days. To request earlier
deletion of data related to your comment, contact the account owner via
Instagram direct message.</p>

<h2>Contact</h2>
<p>For questions about this policy, contact the account owner on Instagram.</p>
</body>
</html>`;

privacy.get("/privacy", (c) => c.html(PRIVACY_HTML));

export default privacy;
