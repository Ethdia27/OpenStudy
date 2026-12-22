# Security and privacy

Marks are personal data, and most students are children. This page says what OpenStudy does to protect them, and what remains your job.

**OpenStudy is not certified, and using it does not make you compliant with any law.** Whether your use complies depends on your service, contracts and jurisdiction. Ask someone qualified.

## What OpenStudy does

**Collects little.** A student is an ID and an optional label. There are no fields for a name, email, date of birth or school. Do not put them in labels, titles or `metadata`.

**Stays local.** The libraries make no network requests and there is no telemetry. In the demo, data stays in the browser's local storage. The [hosted demo](https://ethdia27.github.io/OpenStudy/) is for trying things out, so use invented data there: GitHub serves the files and can see visitors' IP addresses, and any other site under the same `github.io` address shares that storage.

**Lets people leave.** Everything held about a student can be exported or erased with one call. Erasure removes the rows rather than marking them as deleted.

In the API:

| Risk                           | Protection                                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reading another account's data | One access check that every route uses. Other accounts' records answer `404`. Tests cover every endpoint that takes an ID.                           |
| Stolen keys                    | 256-bit random keys, stored only as SHA-256 hashes, with read-only scope, expiry and revocation. There are no passwords.                             |
| Injection                      | Input is validated against strict schemas, and SQL is always parameterised                                                                           |
| Leaks through logs             | Logs hold the route pattern, status and time. They leave out addresses with IDs, headers, bodies and database error messages, which can quote marks. |
| Leaks through errors           | Unexpected errors return a general message and a request ID                                                                                          |
| Leaks through caches           | Responses are sent with `Cache-Control: no-store`                                                                                                    |
| Guessing and overload          | Rate limit for each IP address, including failed logins, and a limit on request size                                                                 |
| Other websites                 | Cross-origin requests are off unless you allow an origin                                                                                             |
| Spreadsheet formulas in CSV    | Exported text that looks like a formula is made harmless                                                                                             |

## What remains yours

- **Who may see which student.** An API key can reach every student in its account. Your application must check who is asking.
- **Lawful basis, consent and notices.** This includes parental consent where the law requires it.
- **Retention.** OpenStudy keeps records until you delete them. There is no automatic expiry.
- **Backups.** Erasing a student does not remove them from your database backups. Give backups a limited life.
- **Encryption.** Use HTTPS in front of the API, TLS to the database and encrypted disks. `JsonFileStorage` writes plain text, readable only by the current user.
- **Fair use.** Do not use these figures alone to make decisions that matter to a student, such as setting or entry for exams.

### If the GDPR or UK GDPR applies

These features can help you meet its requirements. They do not meet them for you.

| Topic                  | Feature                                       |
| ---------------------- | --------------------------------------------- |
| Access and portability | `exportData()`, `GET /v1/students/:id/export` |
| Erasure                | `deleteAllData()`, `DELETE /v1/students/:id`  |
| Rectification          | Delete the assessment and record it again     |
| Data minimisation      | Opaque IDs, and no fields for identity        |
| Meaningful explanation | Every figure includes its evidence and method |

Pseudonymous data is still personal data if you can link the ID to a person. A service aimed at children will probably need a data protection impact assessment.

## Deployment checklist

- [ ] The API is only reachable over HTTPS, through a reverse proxy.
- [ ] `TRUSTED_PROXIES` matches the number of proxies. If it is too low, everyone shares one rate limit; if too high, clients can evade it.
- [ ] The rate limiter counts in memory, for each process. With several instances, add a limit at the proxy.
- [ ] The database is not public, uses TLS, and the API has its own user.
- [ ] `DATABASE_URL` comes from a secret store, and the password in `compose.yaml` is not used.
- [ ] API keys are held on servers, are read-only where possible, and expire.
- [ ] `/docs` and `/openapi.json` are blocked at the proxy if you do not want them public. They show the API's shape but no data.
- [ ] Backups are encrypted and expire, and restoring one has been tested.
- [ ] Someone watches [releases](https://github.com/Ethdia27/OpenStudy/releases) for security fixes.

## Reporting a problem

See [SECURITY.md](../SECURITY.md).
