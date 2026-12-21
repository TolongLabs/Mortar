# 0048. An outside agent reads Mortar with scoped keys that Mortar enforces, and writes nothing

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The WhatsApp agent answers in two kinds of group: one booking's group with its buyer, and a sales group ([0047](0047-whatsapp-group-intake.md)). The MCP token reads everything its one profile may see, which on a demo host is the Manager's view ([0033](0033-mcp-agent-access.md)). A model can be talked into asking for anything, so the limit cannot live in the agent.

## Decision

`/api/mcp` takes two more keys from the environment: one reads the paper states of the bookings it lists, and one reads what one sales-admin profile may see. Mortar narrows the snapshot and the tool list for each, masks the people, IC numbers and phone numbers in every answer, and gives neither a write.

## Consequences

- A leaked or misused agent key reaches the listed bookings' paper states, or one sales desk with contacts masked.
- The external key cannot say anything about money, the loan or the unit, because it never reads them.
- The agent sees tokens where a name was, so a sales answer names a booking by its ID and unit.
- Free text is masked whole. Lines Mortar writes keep their ordinary words, so only people on the case are tokens there.
- A new tool or booking for an agent key is a code or environment change, and Settings cannot set these keys.

## Alternatives

| Option                                  | Why not                                                                          |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| Give the agent `MORTAR_MCP_TOKEN`       | It reads every booking its profile can, with names, in any group.                |
| Filter in the agent's own hooks         | The agent would hold the data first; its hooks are a second wall, not the first. |
| Let the agent propose writes            | Approving a chat's drafts on the website is a poor flow.                         |
| Run the whole answer through the masker | It reads booking IDs, months and ordinary words as names.                        |

## References

- #715: the keys.
- [`docs/architecture/api.md`](/docs/architecture/api.md): what each key reads.
- [`docs/operations/environments.md`](/docs/operations/environments.md): the four variables.
- [`server/src/agent-keys.ts`](/server/src/agent-keys.ts): the scopes and the masking.
