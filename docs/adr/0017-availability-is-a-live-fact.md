# Availability is a live fact, not a scan result

Status: accepted

[`scope.md`](../product/scope.md) promises that Setup discloses every folder Agent Hub will read before it reads one. The app broke that promise: composition ran the launch scan before the first window existed, so Setup's opening step described a pass that had already happened. The audit called the dead end F-05. The same defect made the selection step dishonest: the default was all five agents, while Setup disables the checkbox of an agent whose folder is missing, so an unavailable agent could start selected and could not be deselected.

The two symptoms have one cause: availability was treated as something the scan discovers. It is not. Whether an agent's own directory exists is a fact about the filesystem, and it can be answered without reading a file.

The decision:

- **Availability is a live descriptor-root probe.** One pure helper, `isAgentAvailable`, resolves each descriptor `rootPath` against the home root and answers whether any exists. The scan imports it before reading sources; state composition calls it on every composition. Neither remembers the previous answer. A directory that was unreadable at the last scan is still probed now.
- **Composition carries the probe as state.** `AppState.availability` is a closed list of `{ agentId, isAvailable }`, independent of the selection and of `scan`. It is present on the first composition, while `scan` is still `null`.
- **Setup is disclosure first.** Before `setupCompleted` is true, composition runs no launch scan. The first full pass is Setup's fourth step, over the selection the user confirmed. Skipping every step routes through `app:completeSetup`, which starts the same scoped pass, so finishing and skipping converge.
- **The selection defaults to observed availability, not the registry.** Before Setup finishes, the settings store's selection is derived from the live probe until the user changes it. An unavailable agent is never pre-checked. Nothing is persisted until the user acts or completes Setup, so the first scan and a later availability change can still correct an untouched default.
- **A completed install keeps its launch scan.** From the second launch onward composition scans immediately, and the first paint reads the warm index. Only the pre-Setup state changes.
- **No observation is not evidence of absence.** A missing availability entry means the state carried no fact, never that the agent is unavailable. Main always supplies every registry agent; the renderer can therefore render availability before any scan, and treats an absent fact as unknown rather than inventing one.
- **No permission prompt.** A root that cannot be inspected answers false. Setup says not available; it does not ask for Full Disk Access.

## Considered options

- **Run the launch scan after the window shows, so disclosure technically precedes it.** The scan still reads before the user reaches the selection step or can skip, and any later screen could race it. Timing is not consent.
- **Run a cheap scan before Setup that reads only directories.** It duplicates the scan, yields a partial result that looks like a scan, and still has to be thrown away when the real pass runs.
- **Keep availability in the scan result and show "Not scanned yet" before it arrives.** The selection step would not know which agents it may check, so it reverts to the all-five default and the disabled-checkbox trap. It also states uncertainty about a fact the app can know.
- **Persist the initial default selection at first launch.** A later first scan that finds a folder absent cannot correct the default, and an agent that was unavailable when Setup began stays selected after it becomes available.
- **Treat an unreadable root as an error dialog.** Violates the no-permission-prompt rule in `scope.md`; the user cannot act on a dialog that only reports a folder they cannot inspect.

## Consequences

- [`ipc.md`](../architecture/ipc.md) owns the schedule: no launch scan before Setup completes; completion starts the scoped pass; later launches scan at launch. `AppState` documents `availability` as a live probe.
- [`discovery.md`](../architecture/discovery.md) owns the distinction between availability and a scan observation. A scan repeats the same predicate; its observation is evidence about resources, not the source of the label.
- `src/main/adapters/availability.ts` is the one implementation, shared by composition and `collect.ts`.
- The Agents screen, the Dashboard's availability count, and the install target list all read `AppState.availability`; no surface derives availability from a scan observation.
- Setup's copy describes the first step as a directory check and the fourth as the first read. The first Setup never lets an unavailable agent be selected. Re-running Setup on a completed install shows a stored selected-but-unavailable agent checked and disabled, so a temporarily missing folder cannot silently rewrite the preference; Settings → Agents still lets it be deselected.
- The zero-agent machine has an empty default selection and still completes Setup. Its Dashboard says no agents are selected and points to Settings → Agents, rather than claiming a scan found nothing.
