# 0047. The WhatsApp agent answers only through four safeguard stages, and a script decides whose booking it reads

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The WhatsApp group bot ([#659](https://github.com/TolongLabs/Mortar/issues/659)) posts Mortar's own sentence, and buyers and agents in a group also ask open questions about their booking. An AI that reads Mortar to answer them meets text written by anyone in the group, files they send, and a model that can be talked into things. A mistake here leaks one buyer's data to another, sends data out, or changes a booking without a person.

## Decision

`packages/wa-agent` answers a group message only after four stages: `resolveIdentity` maps the WhatsApp group and sender IDs to one booking from a local config, `quarantine` fences the client's words as data, every tool call runs in a per-question bubblewrap sandbox inside a systemd scope after `checkToolCall` rules it, and the answer is built by `renderReplies` from fixed templates whose values Mortar's own case text must confirm, then checked again by `filterReply`. Any failure returns nothing, and the bot falls back to Mortar's sentence or silence.

## Consequences

- The model never names a booking, a phone or a group: its tools take no such argument, and the gate refuses any that tries.
- The sandbox has no network, holds only the masked case text and the sent files, caps memory, tasks, CPU, wall time, scratch space and output, and is deleted when the question ends. It needs Linux with `bwrap` and a systemd user session, and refuses to run without them.
- Edits follow fixed rules: more than RM50, a name, IC or phone, a loan approval, an SPA signing or any delete always goes to a person; RM50 or less goes to a fixed allow-list that only ever allows an agent's edit on an unflagged question. At most one edit per question. Edits are records for a person: no write route exists, so the "AI is advisory" invariant holds.
- The model never writes the reply: it picks templates and values, so a message cannot make the bot claim a false stage, paper, amount or date, or spell out a link or a number.
- At most two questions run at once, one per group; a flood gets silence, not more sandboxes.

## Alternatives

| Option                                    | Why not                                                                                                           |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Let the model call the MCP tools directly | It could name any booking the key can see.                                                                        |
| Docker per question                       | Not installed on the bot's machine, and slower to start; bubblewrap gives the same isolation with nothing to add. |
| A second AI judges small edits            | A model can be talked into a yes; a fixed list cannot.                                                            |
| Free-text replies behind a filter only    | Five review rounds each found a new spelling past the filter; templates close the channel.                        |
| Mortar matches the sender's phone         | Mortar would hold WhatsApp IDs; the bot's local config keeps them off the server, as #659 requires.               |

## References

- #686: the epic, with the plan review findings this design answers.
- [`docs/architecture/security-privacy.md`](/docs/architecture/security-privacy.md#whatsapp-agent): the stages as enforced.
