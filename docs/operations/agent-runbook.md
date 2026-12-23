# WhatsApp agent runbook

How to run the WhatsApp agent day to day, and what to do when it stops answering. The agent runs on a machine of its own, not on Render. [Its README](/agent/README.md) covers the first setup, the groups and the demo walk.

Never paste a sign-in link, phone number, group ID or key into a chat message, issue or log.

Contents:

1.  [Daily commands](#daily-commands)
1.  [The bot does not answer](#the-bot-does-not-answer)
1.  [WhatsApp is disconnected](#whatsapp-is-disconnected)
1.  [Pause updates before a demo](#pause-updates-before-a-demo)
1.  [Reset between practice runs](#reset-between-practice-runs)
1.  [Roll back a change](#roll-back-a-change)
1.  [Install automatic updates](#install-automatic-updates)

## Daily commands

The `mortar-agent` command works from any folder. When the agent has its own Linux user, the command goes through `sudo` for you.

| Command                 | What it does                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `mortar-agent open`     | Opens the dashboard in your browser, signed in. Over SSH it prints the link and a tunnel command |
| `mortar-agent login`    | Prints a sign-in link. It works once, for 10 minutes                                             |
| `mortar-agent status`   | Shows WhatsApp, the five parts, the version and updates. It fails when a part is down            |
| `mortar-agent doctor`   | Checks every part and says what to do. It changes nothing, and makes one small model request     |
| `mortar-agent logs 100` | Shows each part's last 100 lines, or 40 with no number. The bridge's log is left out             |
| `mortar-agent reset`    | Clears both groups' memory and restarts the gateway                                              |
| `mortar-agent hold`     | Stops automatic updates                                                                          |
| `mortar-agent resume`   | Starts them again                                                                                |

The command runs `setup.sh` from the checkout it was installed from. Automatic updates do not change that checkout: run `git pull` there to update the command.

## The bot does not answer

1. Run `mortar-agent status`. If WhatsApp is not connected, go to [WhatsApp is disconnected](#whatsapp-is-disconnected).
2. Run `mortar-agent doctor`, and do what each `fix:` line says.
3. If only one group is silent, run `mortar-agent open` and compare the group's members with the list on **Chats**. The bot posts nothing while someone in the group is not on it.
4. If a part is down, run `./setup.sh` in the `agent/` folder of the checkout, as the agent's Linux user. It repairs what is broken and changes no key.
5. If nothing helps, read `mortar-agent logs 100`.

**Over when.** `mortar-agent doctor` finds nothing to fix, and a mention gets an answer in each group.

## WhatsApp is disconnected

The bridge reconnects by itself after a short drop. After a refusal, five drops, or a stop, it waits for a person. Repeated tries can get the number restricted, so do not press the button again and again.

1. On the bot's phone, open WhatsApp and read any notice. If the account is restricted, stop here and tell the owner.
2. Check that the phone is online, and that the bot is still listed under **Linked devices**.
3. Run `mortar-agent open`, open **Phone** and read the reason.
4. Press **Try Again** or **Link** once. If a QR code appears, scan it from **Linked devices** on the bot's phone.
5. If WhatsApp refuses again, stop and tell the owner.

**Over when.** `mortar-agent status` shows WhatsApp as connected.

## Pause updates before a demo

1. Run `mortar-agent hold`.
2. Run `mortar-agent status`, and check that **Updates** says held.
3. After the demo, run `mortar-agent resume`.

## Reset between practice runs

1. Run `mortar-agent reset`. It prints `cleared:` and both groups.
2. In Mortar, sign in as Manager and open **Settings**. Press **Delete Demo Data**, then **Add Demo Data**. This also deletes every saved Mortar AI chat. [demo-data.md](demo-data.md) says what else it removes.

## Roll back a change

An update that is not healthy after the switch goes back to the version before it by itself, and that commit is not tried again. To undo a change that is healthy but wrong:

1. Open the merged pull request on GitHub and press **Revert**.
2. Merge the revert when its checks are green. The host installs it like any other update.
3. Run `mortar-agent status`, and check that **Version** shows the revert commit.

If updates are held, run `mortar-agent resume` first. Reverting a change to the bridge, the updater or a stored format needs a person on the host.

## Install automatic updates

`setup.sh` does not install the updater. Without it, `mortar-agent status` says that updates are not installed, and a person updates the agent with `git pull` and `./setup.sh`.

You need Linux with systemd, rootless Docker, Node at `~/node/bin/node`, and 10 GB of free disk. Run these as the agent's Linux user, in the `agent/` folder of the checkout, right after `./setup.sh`:

1. Copy the updater and the Compose file:

   ```sh
   mkdir -p -m 700 ~/.mortar-agent/updater ~/.config/systemd/user
   cp deploy/updater/compose-update.mjs deploy/mortar.compose.yml ~/.mortar-agent/updater/
   cp deploy/updater/mortar-compose-updater.* ~/.config/systemd/user/
   ```

2. Record the commit that runs now. Do this only once, before the first update:

   ```sh
   printf '{ "running": "%s" }\n' "$(git rev-parse HEAD)" > ~/.mortar-agent/updater/state.json
   ```

3. Start the timer, and keep it running while nobody is signed in:

   ```sh
   loginctl enable-linger
   systemctl --user daemon-reload
   systemctl --user enable --now mortar-compose-updater.timer
   ```

4. Run `mortar-agent status`, and check that **Updates** says on.

`~/.mortar-agent/updater/update.log` has one line for each decision. [The agent's contract](/agent/docs/trd/agent.md#updates) says what an update checks and which changes a person must install.
