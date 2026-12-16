# Web App Agent Rules

1. FOLDERS. Only create or edit files inside apps/web and docs/web. Never edit apps/api, prisma, gym_database_v1.2.sql, docker-compose.yml or docs/openapi.yaml. If the backend is wrong or missing something, add a row to docs/web/BACKEND_ISSUES.md, use a clearly marked // TODO(backend) workaround, and carry on.

2. NO GIT CHANGES. Never run git commit, git push, git reset, git checkout, git rebase or git merge. The owner reviews, tests and commits manually. You may run git status and git diff.

3. READ FIRST. At the start of every session read docs/web/PROGRESS.md, docs/web/API_NOTES.md and the apps/api/docs/*_API.md file for the area being developed.

4. NEXT.JS VERSION. This project uses Next.js 16. Before using a Next.js feature, read the matching guide in apps/web/node_modules/next/dist/docs/. Do not rely on memory.

5. NEVER INVENT. Do not invent endpoints, fields, permission codes or error codes. The truth is docs/web/API_NOTES.md and the route code in apps/api/src/app/api/v1/. If unsure, ask.

6. API ACCESS. Browser code never calls the API directly. All calls go through the web app's own server layer (apps/web/src/lib/api and the proxy route). Tokens live only in httpOnly cookies.

7. MONEY. Money is a string such as "1500.00". Show it with the money helper. Never use parseFloat or Number for money arithmetic.

8. PERMISSIONS. Show or hide screens and buttons using permission codes from the signed-in user, never role names. The server still decides, so also handle 403 answers.

9. ERRORS AND STATES. Every API error shows a clear message (from the error code) and field errors appear next to inputs. Every page has loading, empty and error states.

10. TEXT. Every visible word comes from apps/web/src/messages/en.ts, not from inside components.

11. CHECKS. After every task run npm run typecheck, npm run lint and npm test inside apps/web. Fix failures. Never switch off lint or type rules to make a check pass.

12. SMALL STEPS. Work task by task. After each task report what changed and wait for "next".

13. LIBRARIES. Allowed: next, react, tailwindcss, shadcn/ui (radix), @tanstack/react-query, @tanstack/react-table, react-hook-form, zod, @hookform/resolvers, recharts, lucide-react, date-fns, vitest, @testing-library/react, playwright. For anything else, ask first and write the reason in the Decisions list of docs/web/PROGRESS.md.

14. PROGRESS FILE. At the end of every task update docs/web/PROGRESS.md: part, task, status, decisions, half-done work and the exact NEXT STEP. You may edit this file; you must not commit.

15. IF YOU MUST STOP. Finish the file you are on, update PROGRESS.md with the exact next step, and list every file you touched.

16. NO SECRETS. Never put secrets in code or documents. Use apps/web/.env.local, which is git-ignored.
