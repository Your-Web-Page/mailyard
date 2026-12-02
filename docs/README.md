# Mailyard documentation

Mailyard is a self-hosted, Resend-compatible email API. It stores messages, domains, audiences,
contacts and webhooks in MongoDB and delivers mail through an SMTP relay that you control.

If you are evaluating it, start with the [main README](../README.md) and the in-app
[documentation](https://mail.example.com/docs). If you are deploying it, read the pages below in
order.

| Page | Use it for |
| --- | --- |
| [Deployment](deployment.md) | Docker Compose, Dokploy, GHCR, TLS, first boot, health checks, backups, upgrades |
| [Configuration](configuration.md) | SMTP servers in the admin panel, every environment variable, roles, secret storage and rotation |
| [Operations](operations.md) | Day-two work: domains, keys, sending, scheduling, webhooks, incidents |
| [Architecture](architecture.md) | How a send is processed, data model, scaling and failure semantics |
| [Development](development.md) | Local setup, checks, smoke tests, CI and release work |

## Production status

This is a complete self-hosted application, not a mock-up: it has authentication, persistent data,
a production image, a CI smoke suite and operational documentation. It is deliberately modest in
scope. Payload 4 is pinned to `4.0.0-beta.12` while 4.x is in beta; read the
[compatibility notes](../README.md#limitations-honest-list) before you depend on it for high-volume
or regulated mail. The supported API surface is listed in the README; the rest of Resend's API is
not implemented.

There is no Deno runtime, Deno deployment target or Deno seed data in this repository. The runtime
is Node.js 24.22.3 and the container image is Debian slim based.
