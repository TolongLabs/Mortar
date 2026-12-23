# Operations

Runbooks and references for deploying Mortar, managing demo data, and handling live demo incidents.

| File                                                   | What it answers                                                                                                        |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| [deployment.md](deployment.md)                         | How `main` reaches the live demo on Render, environment variables, health checks, and rollbacks.                       |
| [demo-data.md](demo-data.md)                           | What Add and Delete Demo Data write and remove, access rules, `MORTAR_DEMO_RESET`, and demo resets.                    |
| [incident-runbook.md](incident-runbook.md)             | What to do when the live demo breaks: tell the team, read Render logs, revert, and recover AI or DB outages.           |
| [environments.md](environments.md)                     | Local, CI and the live demo: what runs where, which database each uses, and every environment variable.                |
| [monitoring.md](monitoring.md)                         | `/api/health` and each field it returns, Render logs and deploys, workflows, and what is not monitored.                |
| [database.md](database.md)                             | Schema on boot, databases in use, reset, back up and inspect, and retention rules.                                     |
| [provisioning-checklist.md](provisioning-checklist.md) | Every outside service Mortar depends on and who holds it.                                                              |
| [agent-runbook.md](agent-runbook.md)                   | How to run the WhatsApp agent: its commands, a silent bot, a lost WhatsApp link, updates and roll back.                |
| [connections-runbook.md](connections-runbook.md)       | How a Manager connects Slack and an AI agent in Settings, each AI app's setup, and what to do when a connection fails. |
