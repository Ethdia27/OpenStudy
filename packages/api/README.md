# OpenStudy API

The REST API: Fastify, PostgreSQL and the OpenStudy engine. Host it yourself; it is not published to npm.

- [How to run and use it](../../docs/api.md)
- [Deployment checklist](../../docs/security-and-privacy.md#deployment-checklist)

## Development

| Command, with `pnpm --filter @openstudy/api` | What it does                                            |
| -------------------------------------------- | ------------------------------------------------------- |
| `dev`                                        | Runs the server and restarts it when the code changes   |
| `db:migrate`                                 | Creates or updates the tables                           |
| `db:generate`                                | Writes a migration after a change to `src/db/schema.ts` |
| `db:seed`                                    | Creates an account with synthetic data                  |
| `user:create`                                | Creates an account and prints its key                   |
| `openapi`                                    | Updates `docs/openapi.json`                             |

Never edit a migration that has been released. Generate a new one.
