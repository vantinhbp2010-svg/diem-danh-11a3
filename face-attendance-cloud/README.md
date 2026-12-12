---
title: Face Attendance API
emoji: 🎓
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
---

# Face Attendance API

This Docker Space serves the FastAPI application on port 7860. Set
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as Space secrets. Never put the
service-role key in the static frontend.

Run `supabase/schema.sql` in the Supabase SQL editor before deploying. Create
Supabase Auth users for staff and insert their UUIDs and roles into
`attendance_staff`.

The default InsightFace pretrained models have licensing restrictions; verify
permission for the intended use before deployment. A free Hugging Face Space
may sleep and is not an always-on service.
