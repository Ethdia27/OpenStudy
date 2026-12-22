# Security

## Reporting a vulnerability

Please do not open a public issue. Use [the private report form](https://github.com/Ethdia27/OpenStudy/security/advisories/new) instead. Include:

- what an attacker could do,
- the steps to reproduce it, and
- the version or commit.

Do not include real student data, and do not test against a service you do not own.

This project is maintained by volunteers. We aim to answer within a week, agree on a date for publishing the fix, and credit you if you wish.

## Supported versions

Until 1.0, only the latest release receives fixes.

## Scope

In scope: the packages in this repository, the API, the demo and the workflows.

Most serious are problems that let someone read or change another account's students, get around API keys, or that put student data into logs or errors.

[Security and privacy](docs/security-and-privacy.md) describes the protections and what remains the job of whoever runs OpenStudy.
