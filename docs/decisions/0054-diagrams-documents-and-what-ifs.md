# 0054. Mortar AI describes diagrams and documents as parts, and code checks and draws them

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff used to other chat assistants expect a process drawn, a memo written and a "what if" answered on the spot. Those assistants write SVG or HTML themselves. Markup from a model that has read buyers' messages is a way into the page, its words escape the checks on names and figures, and its layout breaks on a phone or in dark mode.

## Decision

On the web stream the model sends the parts of a diagram, the words of a document, or the percent of a what-if. Code checks them, lays them out and draws them as SVG in Mortar's own style. A diagram says what it rests on: records, playbooks, general knowledge or a suggested plan.

## Consequences

- A diagram's figures meet the same rule as [ADR 0053](/docs/decisions/0053-projections-and-composed-drawings.md)'s drawings. A general process needs no record, and says it is general.
- There are five forms. Anything else, such as an org chart with photos or a free sketch, is said in words or set in the nearest form.
- A document's figures are not checked, as in an answer's own words, so the person reads it before using it. Mortar sends nothing.
- A what-if covers the pace of signings, new bookings and their value, because code can work those out. It is named an assumption, never the forecast.
- Slack, `POST /api/assistant`, MCP and the WhatsApp agent are never offered these.

## Alternatives

| Option                                    | Why not                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| Let the model write SVG or HTML           | It has to be cleaned before it is safe, and its words and figures cannot be checked.          |
| Run the model's page in a sandboxed frame | It is safe, but the figures stay unchecked, and it cannot follow the theme or link to a case. |
| Have the model write Mermaid text         | It adds a large library, draws in its own style and still needs every label checked.          |
| Generate a picture                        | Words in it come out wrong, a screen reader cannot read it, and it is slow.                   |

## References

- #863: the plan and its pass rule.
- [`server/src/assistant/diagram.ts`](/server/src/assistant/diagram.ts), [`document.ts`](/server/src/assistant/document.ts) and [`what-if.ts`](/server/src/assistant/what-if.ts): the checks.
- [Diagrams, documents and what-ifs](/docs/architecture/mortar-ai.md#diagrams-documents-and-what-ifs).
