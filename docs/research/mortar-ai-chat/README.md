# Mortar AI Chat: What Chat-Centric Agent Apps Do

What chat-centric agent apps do and why, and whether a chat page fits Mortar's queue-driven staff. The Mortar AI page (#713) starts from these findings.

Contents:

1.  [Questions](#questions)
1.  [Pass Rule](#pass-rule)
1.  [1. Antigravity's Interface](#1-antigravitys-interface)
1.  [2. How A Task Is Laid Out](#2-how-a-task-is-laid-out)
1.  [3. Actions That Need A Person's Approval](#3-actions-that-need-a-persons-approval)
1.  [4. Chat-First Home For Queue-Driven Staff](#4-chat-first-home-for-queue-driven-staff)
1.  [5. Phone Width, Keyboard And Screen Readers](#5-phone-width-keyboard-and-screen-readers)
1.  [What W6 Takes](#what-w6-takes)
1.  [Sources](#sources)

## Questions

1.  What changed in Google Antigravity's interface, when, and what reason its makers gave.
1.  How the Codex desktop app, the Claude desktop app and ChatGPT lay out a task: thread, sidebar, side panel, background work.
1.  How they show an action that needs a person's approval, and what Mortar's proposals can take from that.
1.  Whether a chat-first home fits queue-driven staff, checked against [Today](/docs/research/today/README.md).
1.  What chat interfaces do at phone width and for keyboard and screen reader users.

## Pass Rule

Each question has 2 or more primary sources, or is marked unknown. A primary source is the maker's own documentation, release notes, blog post, changelog, source code or a standard such as WCAG and WAI-ARIA. A press article or a third-party review is not one. A finding with one primary source says so.

Every question passes. Findings below that rest on one source, or on none, are marked. Sources were read and images captured on 22 December 2026. Each image is a crop of the cited public page, with no account shown.

## 1. Antigravity's Interface

| When                    | What changed                                                                                                                                                                                                                                                                                   | Sources                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 18 November 2025        | Launch with two surfaces in one app: the Editor, an IDE with an agent side panel, and the Agent Manager, a "mission control" for running many agents with an Inbox for background progress                                                                                                     | [S1] (one source)      |
| 19 May 2026             | Antigravity 2.0: the Agent Manager becomes a standalone desktop app with no IDE. Conversations group by project. Scheduled tasks, subagents and voice input arrive. The IDE stays as a separate app                                                                                            | [S2], [S3], [S4]       |
| August to December 2026 | Redesigned side panel (15 October), a new-conversation page that "greets you at the top and pins the message box to the bottom" (3 November), a "Knowledge Work" layout for non-coding work (9 November), and a left sidebar with "status-based conversation grouping by default" (8 December) | [S5] (one source each) |

**The reason they gave.** At launch, agents "deserve a form factor that exposes this autonomy optimally and allows users to interact with them more asynchronously" [S1]. For 2.0, putting both surfaces in one app "would be confusing and potentially daunting", and the app was rebuilt "agent-first from the ground up, independent of an IDE" [S2]. Google's I/O post calls it "a central home for agent interaction" [S3]. Google's Cloud blog keeps both: the app is for orchestrating agents in parallel, and the IDE is for people "who want to write code directly alongside an agent" [S4].

**What the reason does not say.** Google did not replace the editor with chat. It split the agent surface out and kept the direct-work surface beside it. Its plan to remove the Agent Manager from the IDE [S2] has no dated notice that it shipped: unknown. The changelog gives no reason for the later redesigns.

![Antigravity 2.0: a left rail with New Conversation, history, scheduled tasks and projects, a centred thread with the composer at the bottom, and a side panel](images/antigravity-2-agent-first-layout.webp)

_Antigravity 2.0's agent-first layout. Source: [S2], captured 22 December 2026._

## 2. How A Task Is Laid Out

All three share one shape: a left sidebar of threads, one thread per task, a composer under the thread, and a side panel for the work the thread produces.

| Part            | Codex (now inside the ChatGPT desktop app)                                                                                  | Claude desktop app                                                                                                                      | ChatGPT                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Thread          | "Agents run in separate threads organized by projects" [S6]; one chat per outcome [S7]                                      | One session per task, several in parallel [S15], [S16]                                                                                  | One chat per conversation; Work runs tasks [S9]                                         |
| Sidebar         | Pinned, Projects, Recents and New chat; entries for Work, Codex, Scheduled and Sites [S7], [S8], [S9]                       | "Every active and recent session in one place", filtered by status or project [S15], [S16]                                              | Same desktop sidebar as Codex [S9], [S10]                                               |
| Side panel      | Review pane for diffs and pull requests; files open "alongside the chat" [S6], [S11], [S12]                                 | Drag-and-drop panes: diff, browser, terminal, file, plan, tasks [S15], [S16]. Artifacts open beside the conversation [S18] (one source) | Canvas opens in a separate window [S20] (one source; the help page for it returned 404) |
| Background work | Scheduled view "acts as your inbox"; a bell lists chats "unread, running, or waiting for your response" [S13], [S14], [S10] | Background tasks pane; cloud sessions continue after the app closes; a Scheduled sidebar item [S15], [S19], [S21]                       | Work runs "in the background across your apps, tools, and browser" [S9], [S22]          |

A task list inside a thread is unknown for Codex and ChatGPT. Claude's Cowork shows one with progress indicators [S19] (one source).

![OpenAI's Codex app post: agents run in separate threads organized by projects, with changes reviewed in the thread](images/codex-app-threads-by-project.webp)

_Codex threads by project. Source: [S6], captured 22 December 2026._

## 3. Actions That Need A Person's Approval

| App            | How it asks                                                                                                                                                                                                                            | Sources                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Codex          | A mode control under the composer: Ask for approval, Approve for me, Full access. A request is approved once or for the session. An automatic reviewer's decision shows in the chat as "Auto-review approved", "denied" or "timed out" | [S23], [S24], [S25]        |
| Claude desktop | A permission-mode selector under the prompt box. In Manual, "You see a diff and can accept or reject each change". Approval cards offer Allow once, Allow for this session, Always allow and Deny                                      | [S15], [S26]               |
| Claude Cowork  | "Claude pauses until you choose Allow once or decline." Ctrl or Cmd+Enter allows once and Esc declines. A scheduled run's unanswered request "is declined after two hours"                                                             | [S27], [S17], [S19], [S21] |
| ChatGPT        | "If an action needs your approval, review and approve or decline it using the on-screen controls." The retired agent asked before purchases and emails                                                                                 | [S22], [S28], [S29]        |

The common pattern is a card inline in the thread, one request at a time, where the work was asked for. A request that needs a person also surfaces outside the thread: the Codex bell lists chats waiting for a response [S14], [S10], and Claude's agent view groups sessions under "Needs input" [S30] (one source). A queue or batch approval of pending requests is unknown for all three. Codex's exact button labels, and where ChatGPT web puts its controls, are unknown.

What Mortar can take: the inline card fits Mortar's rule that a person approves every write one by one, in the chat where it was proposed. "Always allow" and "Approve for me" do not fit: they let a later write run with no click, which `docs/agents/invariants.md` rules out. The two-hour decline is the same idea as Mortar's Expired state.

![Claude Cowork docs: Claude pauses until you choose Allow once or decline](images/cowork-approval-allow-once.webp)

_Cowork pauses on each request. Source: [S27], captured 22 December 2026._

![Claude Code desktop docs: the permission mode selector sits in the row under the prompt box](images/claude-desktop-permission-modes.webp)

_The permission mode sits under the prompt box. Source: [S15], captured 22 December 2026._

![Codex docs: in the ChatGPT desktop app, check the action in the chat for the review decision](images/codex-auto-review-in-chat.webp)

_Codex shows each review decision in the chat. Source: [S24], captured 22 December 2026._

## 4. Chat-First Home For Queue-Driven Staff

Checked against [Today](/docs/research/today/README.md) and the Antigravity reason above.

- Staff open Today to answer three things in order: which booking, what blocks it, and what to do next. Today's redesign puts the first booking right after the figures, because a page that first asks people to read other lists delays the next move ([Today, section 1](/docs/research/today/README.md#1-what-is-overloading-today)).
- An empty chat with only a composer and suggested questions answers none of the three. It adds a step: the person must ask before they see their work.
- Antigravity did not make chat the only surface. It moved agent work to its own app and kept the editor beside it for direct work [S2], [S4]. Its new-conversation page greets at the top and pins the composer to the bottom [S5].
- Codex's Scheduled view and bell, and Claude's status-grouped sidebar, show waiting work before the person types [S13], [S14], [S16].

A chat-first home fits only when its first screen shows the person's queue from Today's own selectors, with the composer below it, and the dashboard stays one click away. This is a reading of the sources against Today, not a user test: no Mortar staff tried a chat-first home.

## 5. Phone Width, Keyboard And Screen Readers

**Phone.**

- The sidebar hides behind a menu button: ChatGPT [S31], [S32] and Claude [S33], [S34].
- Side-panel content opens full screen on a phone: Claude artifacts "full screen in the Artifacts tab" [S35], [S36] (read from search excerpts).
- The browser shrinks the visual viewport for the on-screen keyboard by default [S37], [S38]. `enterkeyhint="send"` labels the phone Enter key [S39] (one source).
- Content must reflow at 320 CSS px with no two-way scroll [S40], [S41]. A sticky composer must not fully hide a focused control [S42] (one source). Do not disable pinch zoom [S38] (one source).
- Where ChatGPT and claude.ai place the composer on a phone is not stated in a primary source: unknown.

![ChatGPT help at 390 px: select the menu icon to open the sidebar](images/chatgpt-phone-sidebar-menu.webp)

_ChatGPT's phone sidebar sits behind the menu icon. Source: [S31], captured at 390 px on 22 December 2026._

**Keyboard.**

- Enter sends and Shift+Enter adds a line in Claude's products [S43], [S44]. The same rule for ChatGPT and claude.ai chat: unknown.
- Do not move focus to a finished reply. A status message reaches assistive technology "without receiving focus" [S45], [S46].
- Where focus lands after Send in ChatGPT or claude.ai: unknown. Claude's VS Code panel offers a command to jump to the newest message or a waiting permission prompt [S47] (one source).
- Single-character shortcuts must be possible to turn off or remap [S48] (one source).

**Screen readers.**

- A chat transcript uses `role="log"`, which is polite and not atomic [S49], [S50], [S51], with an accessible name [S50].
- Create the live region empty, before content arrives [S52], [S53].
- `aria-busy="true"` while the region changes, then `false` [S49], [S54].
- Announcing every streamed token is too chatty and assertive regions interrupt [S45], [S52], [S49]. No source names tokens; applying this to streaming is our reading.
- Announce a finished reply once: Claude's VS Code panel does this [S47] (one source). A hidden heading per prompt and reply lets users jump between turns [S47], [S55], [S56].
- Whether ChatGPT or claude.ai uses `role="log"` or `aria-busy`: unknown.

![WCAG technique ARIA23: a chat history region marked role="log" so new messages are announced](images/wcag-role-log-chat.webp)

_WCAG's chat example uses `role="log"`. Source: [S51], captured 22 December 2026._

## What W6 Takes

1.  Open on the person's queue from Today's selectors, with the composer below it, never on an empty chat ([4](#4-chat-first-home-for-queue-driven-staff)).
1.  Keep the dashboard one click away, as Antigravity kept the editor beside the agent app ([1](#1-antigravitys-interface)).
1.  Lay out a left rail of chats with New Chat, a centred thread and the composer pinned to the bottom ([2](#2-how-a-task-is-laid-out)).
1.  Show each proposal as a card inline in the thread, one at a time, with no "always allow" and no approve-for-me ([3](#3-actions-that-need-a-persons-approval)).
1.  Show the card's outcome in the thread: Approved, Dismissed, Expired or Failed ([3](#3-actions-that-need-a-persons-approval)).
1.  Mark a past chat that holds a waiting proposal in the rail ([3](#3-actions-that-need-a-persons-approval)).
1.  At phone width, put the rail behind a menu button and keep the composer clear of the focused control ([5](#5-phone-width-keyboard-and-screen-readers)).
1.  Enter sends, Shift+Enter adds a line, and focus stays in the composer after Send ([5](#5-phone-width-keyboard-and-screen-readers)).
1.  Mark the thread `role="log"` with a name, set `aria-busy` while streaming, and announce each finished answer once ([5](#5-phone-width-keyboard-and-screen-readers)).
1.  Give each turn a hidden heading so screen reader users can jump between answers ([5](#5-phone-width-keyboard-and-screen-readers)).

## Sources

- [S1] [Introducing Google Antigravity](https://antigravity.google/blog/introducing-google-antigravity/), Antigravity blog, 18 November 2025
- [S2] [Introducing Google Antigravity 2.0](https://antigravity.google/blog/introducing-google-antigravity-2/), Antigravity blog, 19 May 2026
- [S3] [I/O 2026 developer highlights](https://blog.google/innovation-and-ai/technology/developers-tools/google-io-2026-developer-highlights/), Google blog, 19 May 2026
- [S4] [Choosing your surface: Antigravity 2.0, CLI, IDE, or SDK](https://cloud.google.com/blog/topics/developers-practitioners/choosing-your-surface-antigravity-20-antigravity-cli-antigravity-ide-or-antigravity-sdk), Google Cloud blog, 10 June 2026
- [S5] [Antigravity changelog](https://antigravity.google/docs/changelog)
- [S6] [Introducing the Codex app](https://openai.com/index/introducing-the-codex-app/), OpenAI
- [S7] [Organize work with projects](https://learn.chatgpt.com/docs/projects), ChatGPT Learn
- [S8] [ChatGPT desktop features](https://learn.chatgpt.com/docs/features), ChatGPT Learn
- [S9] [ChatGPT is now a partner for your most ambitious work](https://openai.com/index/chatgpt-for-your-most-ambitious-work/), OpenAI
- [S10] [What's new](https://learn.chatgpt.com/docs/whats-new), ChatGPT Learn
- [S11] [Code review](https://learn.chatgpt.com/docs/code-review.md?surface=app), ChatGPT Learn
- [S12] [Create and inspect files](https://learn.chatgpt.com/docs/artifacts-viewer), ChatGPT Learn
- [S13] [Scheduled tasks](https://learn.chatgpt.com/docs/automations), ChatGPT Learn
- [S14] [Notifications](https://learn.chatgpt.com/docs/notifications), ChatGPT Learn
- [S15] [Claude Code desktop](https://code.claude.com/docs/en/desktop), Claude Code docs
- [S16] [Redesigning Claude Code on desktop for parallel agents](https://claude.com/resources/articles/claude-code-desktop-redesign), Anthropic, 14 April 2026
- [S17] [Cowork and Desktop changelog](https://claude.com/docs/cowork/changelog), Claude docs
- [S18] [What are artifacts](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them), Claude Help Center
- [S19] [Get started with Claude Cowork](https://support.claude.com/en/articles/13345190-get-started-with-claude-cowork), Claude Help Center
- [S20] [Introducing canvas](https://openai.com/index/introducing-canvas/), OpenAI
- [S21] [Schedule recurring tasks](https://claude.com/docs/cowork/scheduled-tasks), Claude docs
- [S22] [Agentic tools in ChatGPT](https://help.openai.com/en/articles/20001275-agentic-tools-in-chatgpt), OpenAI Help Center
- [S23] [Sandbox](https://learn.chatgpt.com/docs/sandboxing), ChatGPT Learn
- [S24] [Agent approvals and security](https://learn.chatgpt.com/docs/agent-approvals-security), ChatGPT Learn
- [S25] [Running Codex safely at OpenAI](https://openai.com/index/running-codex-safely/), OpenAI
- [S26] [Choose a permission mode](https://code.claude.com/docs/en/permission-modes), Claude Code docs
- [S27] [Use Cowork safely](https://claude.com/docs/cowork/safety), Claude docs
- [S28] [ChatGPT agent](https://help.openai.com/en/articles/11752874-chatgpt-agent), OpenAI Help Center
- [S29] [Introducing ChatGPT agent](https://openai.com/index/introducing-chatgpt-agent/), OpenAI
- [S30] [Agent view](https://code.claude.com/docs/en/agent-view), Claude Code docs
- [S31] [Using the ChatGPT mobile app (classic experience)](https://help.openai.com/en/articles/8142208-using-the-chatgpt-mobile-app-classic-experience), OpenAI Help Center
- [S32] [ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes), OpenAI Help Center
- [S33] [Customizing your appearance settings](https://support.claude.com/en/articles/8887527-customizing-your-appearance-settings), Claude Help Center
- [S34] [Get started with the new look in Claude](https://support.claude.com/en/articles/18694317-get-started-with-the-new-look-in-claude), Claude Help Center
- [S35] [Get started with Claude Design](https://support.claude.com/en/articles/14604416-get-started-with-claude-design), Claude Help Center
- [S36] [Use interactive connectors in Claude](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude), Claude Help Center
- [S37] [VirtualKeyboard API](https://developer.mozilla.org/en-US/docs/Web/API/VirtualKeyboard_API), MDN
- [S38] [The viewport meta tag](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport), MDN
- [S39] [enterkeyhint](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/enterkeyhint), MDN
- [S40] [Understanding SC 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), W3C
- [S41] [Accessibility and inclusion for agents](https://learn.microsoft.com/en-us/agents/design-guidelines/accessibility-inclusion), Microsoft Learn
- [S42] [Understanding SC 2.4.11 Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html), W3C
- [S43] [Use Claude Code in VS Code](https://code.claude.com/docs/en/vs-code-guide.md), Claude Code docs
- [S44] [Claude Docs keyboard shortcuts](https://support.claude.com/en/articles/17458093-claude-docs-keyboard-shortcuts), Claude Help Center
- [S45] [Understanding SC 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html), W3C
- [S46] [ARIA status role](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/status_role), MDN
- [S47] [VS Code settings](https://code.claude.com/docs/en/vs-code-settings.md), Claude Code docs
- [S48] [Understanding SC 2.1.4 Character Key Shortcuts](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html), W3C
- [S49] [WAI-ARIA 1.2](https://www.w3.org/TR/wai-aria-1.2/), W3C
- [S50] [ARIA log role](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/log_role), MDN
- [S51] [ARIA23: Using role=log](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA23), W3C
- [S52] [ARIA live regions](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions), MDN
- [S53] [ARIA22: Using role=status](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22), W3C
- [S54] [aria-busy](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-busy), MDN
- [S55] [Accessibility](https://code.claude.com/docs/en/accessibility), Claude Code docs
- [S56] [Anthropic Trust Center updates](https://trust.anthropic.com/updates), Anthropic
