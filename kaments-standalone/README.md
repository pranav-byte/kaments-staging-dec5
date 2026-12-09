# Kaments

The original Kaments React frontend and FastAPI community app, with
email/password authentication, MongoDB Atlas, and Cloudflare R2.

## Deploy on Render

Upload this directory to a GitHub repository. The folders `backend` and
`frontend` and the file `render-build.sh` should appear at the repository root.

Create one **Python Web Service** on Render and select that repository.

| Setting | Value |
| --- | --- |
| Root Directory | Leave blank |
| Build Command | `bash render-build.sh` |
| Start Command | `python -m uvicorn backend.server:app --host 0.0.0.0 --port "$PORT"` |
| Health Check Path | `/healthz` |

Add these variables in Render's **Environment** tab.

| Name | Value |
| --- | --- |
| `MONGO_URL` | Atlas Drivers connection string with your rotated password |
| `DB_NAME` | `kaments` |
| `R2_BUCKET_NAME` | `kaments-storage` |
| `R2_ENDPOINT_URL` | `https://4cab4c67bb54a3086e9e7e051bfec713.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | Your R2 token's access key ID |
| `R2_SECRET_ACCESS_KEY` | Your R2 token's secret access key |
| `ADMIN_EMAIL` | Email for the first administrator account |
| `ADMIN_INITIAL_PASSWORD` | Private 10–128 character password for the first administrator |
| `RESEND_API_KEY` | Resend API key with sending access |
| `RESEND_FROM_EMAIL` | Sender on a domain verified in Resend, such as `Kaments <accounts@example.com>` |
| `APP_ENV` | `live` |

Give your Atlas database user read/write access to `kaments`. Add your Render
service's outbound IP ranges to the Atlas project's IP Access List. Use a
bucket-scoped R2 token with Object Read & Write permissions.

FastAPI serves the React build and API from the same Render URL, so leave
`REACT_APP_BACKEND_URL` unset. The backend provisions the first admin account
when the admin variables are present. After signing in successfully, remove
`ADMIN_INITIAL_PASSWORD` from Render and keep `ADMIN_EMAIL` set.

## Test the temporary Render URL

1. Open the homepage and check that the original feed and logo load.
2. Sign in as admin, then use a private browser window to register a test user
   and enter the six-digit code sent by Resend.
3. Open a community, publish a post, and add a comment. Reload the post link in
   another tab.
4. Upload an image and reopen the post to confirm that R2 is working.

Use a fresh database for testing. Local account registration does not link old
accounts or import passwords. New sign-ups require a verification code that
expires after 10 minutes. For local development, set the Resend variables in
`backend/.env`. Resend's test sender `onboarding@resend.dev` only delivers
to the email address on your Resend account.

## Deploy on a VPS with Docker

Use a fresh Atlas database for testing. Give the Atlas user read/write access
to that database and add the VPS public outbound IP to the Atlas IP Access List.
Create `.env.vps` on the VPS using Docker's `NAME=value` format, with the
variables from the Render table above. Enter the values without shell quotes,
and set `DB_NAME=kaments_vps_test` if using that database name. This file is
ignored by Git and excluded from the Docker build.

From the repository root on the VPS:

```bash
chmod 600 .env.vps
docker build -t kaments:vps .
docker run -d --name kaments --restart unless-stopped \
  --env-file .env.vps -p 127.0.0.1:8000:8000 kaments:vps
curl -fsS http://127.0.0.1:8000/healthz
```

Once startup completes, the health endpoint returns `{"status":"ok"}`.
Use `docker logs kaments` to check startup errors.

For a private browser test, run `ssh -N -L 8000:127.0.0.1:8000 user@your-vps`
from your computer and open `http://localhost:8000`. Use the sign-in,
registration, posting, and upload checks in the Render test section above.
After the initial admin signs in, remove `ADMIN_INITIAL_PASSWORD` from
`.env.vps`. Run `docker stop kaments` and `docker rm kaments`, then repeat
the `docker run` command to load the updated environment.

For public or Android testing, configure an HTTPS reverse proxy on the VPS
to forward to `127.0.0.1:8000`. Use that HTTPS origin when building the
Android app as described in [the Android README](mobile/README.md).

## Enable similar-post suggestions

Set the server-side `OPENAI_API_KEY` environment variable in Render and deploy.
Kaments sends up to the first 8,000 UTF-8 bytes of the combined title and body
to OpenAI for embedding. It compares the draft with
active posts from the same community in the last 48 hours. Existing posts in
that window are embedded on demand and their vectors are reused.

To test, publish an English post and submit a Roman Hindi draft in the same
community that asks the same question. Check the suggested links and try
**Post anyway**. Test an exact title or link as well to confirm it is blocked.
The similarity threshold is in `backend/post_similarity.py`.

## Test mature-post approval

With **Allow mature posts** turned off, submit a post marked **Mature**.
Open **Moderator dashboard → Post approvals** as a moderator and approve
or reject it. The author sees the decision in Notifications.
Use a private R2 bucket so unpublished attachments are accessible only
through the Kaments API to authorized users.

## Test direct messages

Sign in with two accounts in separate browser windows. From the first account,
open the second user's profile, choose **Message**, then **Request DM**. Open
**Messages** from the second account and accept the request. Both users can now
send text messages and use the paperclip to share an image, video, or document
up to 200 MB per file. Open an image or video preview and download a document
from the receiving account. Confirm that a third account cannot request a file
link. DM attachments require the private R2 bucket and use links valid for 15
minutes. Block either account from the conversation page and confirm
that neither can send messages. Unblocking allows a new request. The other user
must accept it before messaging can resume. Existing messages remain visible to
the two participants. The feature uses MongoDB transactions, which require
Atlas or a MongoDB replica set for local testing.

## Test post appeals

Remove a test post from the moderator dashboard. As the author, open the post
from the removal notification or your profile's **Removed posts** tab and
submit an appeal. As an admin, open **Admin dashboard → Post appeals**, review
the post, removal reason and appeal, then choose **Approve appeal and restore**
or **Uphold removal**. The author receives a notification and can see the decision on the
post. Use a second post to check the other outcome. The app allows one appeal
per removal. After the team restores a post on appeal, only site admins can
remove it again. After the team upholds a removal, only site admins can
override the decision.
