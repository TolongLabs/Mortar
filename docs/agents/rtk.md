# RTK

RTK is optional. Where it is installed, its hook condenses command output to save tokens, keeping every signal and dropping costly noise. Treat that output as the complete result: run commands normally, with no `rtk` prefix, and batch related commands into one call to avoid extra turns. Truncated results state their recovery path in their own output. Re-run a command as `rtk proxy <cmd>` only when its result is unusable: empty when output was clearly expected, contradicting its exit code, or garbled.
